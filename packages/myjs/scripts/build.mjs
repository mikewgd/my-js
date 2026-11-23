// Builds the library into dist/:
//
//   dist/types/    .d.ts files (tsc, declarations only)
//   dist/esm/      ES modules, ES5 syntax, one file per source module (for bundlers)
//   dist/global/   classic <script> bundles that define window.ML:
//                    <component>.js / .min.js   one component (+ the core it uses)
//                    ml.js / ml.min.js          every component
//   dist/css/      <component>.css / .min.css and myjs.css / myjs.min.css
//   dist/manifest.json   what was built, sizes, and which core modules each
//                        component pulls in (input for a future custom-bundle tool)
//
// Usage: node scripts/build.mjs [--watch]
//
// Adding a component needs no change here: every folder in src/components/ that
// has an index.ts + global.ts is picked up, plus <name>.scss if present.

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { rollup } from 'rollup';
import { babel } from '@rollup/plugin-babel';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';
import * as sass from 'sass';
import postcss from 'postcss';
import autoprefixer from 'autoprefixer';
import cssnano from 'cssnano';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const srcDir = join(root, 'src');
const componentsDir = join(srcDir, 'components');
const dist = join(root, 'dist');

const toPosix = (p) => p.split(sep).join('/');
const rel = (p) => toPosix(relative(dist, p));
const banner = (label) => `/*! ${pkg.name} ${pkg.version} | ${label} */`;

// ---------------------------------------------------------------- discovery

function discoverComponents() {
  const names = readdirSync(componentsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const name of names) {
    for (const required of ['index.ts', 'global.ts']) {
      if (!existsSync(join(componentsDir, name, required))) {
        throw new Error(`src/components/${name}/${required} is missing`);
      }
    }
  }

  return names;
}

// ------------------------------------------------------------ rollup helpers

// Syntax lowering happens here, not in tsc: TypeScript 7 removed `target: ES5`.
// Babel strips the types and compiles ES2015+ syntax down to what
// `browserslist` (package.json) needs. It reads that list, so the JS, CSS
// prefixes and the ESLint compat rule all share one definition of "supported".
function babelPlugin() {
  return babel({
    babelHelpers: 'bundled',
    babelrc: false,
    configFile: false,
    extensions: ['.ts'],
    include: [join(srcDir, '**')],
    presets: [
      ['@babel/preset-env', { targets: pkg.browserslist, modules: false, bugfixes: true }],
      ['@babel/preset-typescript', { onlyRemoveTypeImports: true, allowDeclareFields: true }]
    ],
    // Without these, for...of / spread compile to Symbol.iterator helpers,
    // which IE10 does not have. The price: they are only right on real arrays.
    // for...of over an array-like (a NodeList) happens to work, but `[...nodeList]`
    // compiles to `[].concat(nodeList)` and silently gives `[nodeList]`. Lint bans the
    // spread forms that compile to concat (see eslint.config.js): use nodeArr() or concat().
    assumptions: {
      iterableIsArray: true,
      setPublicClassFields: true,
      noDocumentAll: true
    }
  });
}

function onwarn(warning, warn) {
  if (['UNRESOLVED_IMPORT', 'CIRCULAR_DEPENDENCY', 'EMPTY_BUNDLE'].includes(warning.code)) {
    throw new Error(`[${warning.code}] ${warning.message}`);
  }
  warn(warning);
}

// Tiny in-memory module loader, so generated entry files don't have to exist on disk.
function virtual(modules) {
  const prefix = '\0virtual:';
  return {
    name: 'virtual',
    resolveId: (id) => (id in modules ? prefix + id : null),
    load: (id) => (id.startsWith(prefix) ? modules[id.slice(prefix.length)] : null)
  };
}

const resolvePlugin = () => nodeResolve({ extensions: ['.ts', '.js'] });

// -------------------------------------------------------------------- steps

function buildTypes() {
  const tsc = require.resolve('typescript/bin/tsc');
  const result = spawnSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { stdio: 'inherit' });

  if (result.status !== 0) {
    throw new Error('tsc failed (type errors above)');
  }
}

async function buildEsm(components) {
  // Every barrel is an explicit entry. Otherwise Rollup drops pure re-export
  // modules and e.g. esm/components/modal/index.js would not exist, even though
  // package.json "exports" and the manifest point at it.
  const bundle = await rollup({
    input: [
      join(srcDir, 'index.ts'),
      join(srcDir, 'core', 'index.ts'),
      ...components.map((name) => join(componentsDir, name, 'index.ts'))
    ],
    plugins: [resolvePlugin(), babelPlugin()],
    onwarn
  });

  await bundle.write({
    dir: join(dist, 'esm'),
    format: 'es',
    preserveModules: true,
    preserveModulesRoot: 'src',
    generatedCode: 'es5',
    sourcemap: true
  });
  await bundle.close();
}

/** Builds one classic-script bundle (plain + minified). Returns the Rollup chunk. */
async function buildGlobal(name, entryCode, label) {
  const id = `entry-${name}`;
  const bundle = await rollup({
    input: id,
    plugins: [virtual({ [id]: entryCode }), resolvePlugin(), babelPlugin()],
    onwarn
  });

  const common = {
    format: 'iife',
    generatedCode: 'es5',
    sourcemap: true,
    banner: banner(label)
  };

  const { output } = await bundle.write({ ...common, file: join(dist, 'global', `${name}.js`) });
  await bundle.write({
    ...common,
    file: join(dist, 'global', `${name}.min.js`),
    plugins: [terser({ ecma: 5, format: { comments: /^!/ } })]
  });
  await bundle.close();

  return output[0];
}

async function compileCss(name, result) {
  const css = (await postcss([autoprefixer]).process(result.css, { from: undefined })).css;
  const min = (await postcss([cssnano()]).process(css, { from: undefined })).css;
  const file = join(dist, 'css', `${name}.css`);
  const minFile = join(dist, 'css', `${name}.min.css`);

  writeFileSync(file, css);
  writeFileSync(minFile, min);

  return sizes(file, minFile);
}

function sizes(file, minFile) {
  const min = readFileSync(minFile);

  return {
    file: rel(file),
    min: rel(minFile),
    bytes: statSync(file).size,
    minBytes: min.length,
    gzipBytes: gzipSync(min).length
  };
}

const coreModulesOf = (chunk) =>
  Object.keys(chunk.modules)
    .filter((id) => id.startsWith(join(srcDir, 'core') + sep))
    .map((id) => toPosix(relative(srcDir, id)).replace(/\.ts$/, ''))
    .sort();

// --------------------------------------------------------------------- main

async function build({ clean }) {
  const started = Date.now();
  const components = discoverComponents();

  if (clean) {
    rmSync(dist, { recursive: true, force: true });
  }
  mkdirSync(join(dist, 'global'), { recursive: true });
  mkdirSync(join(dist, 'css'), { recursive: true });

  buildTypes();
  await buildEsm(components);

  const manifest = {
    name: pkg.name,
    version: pkg.version,
    browsers: pkg.browserslist,
    components: {},
    all: {}
  };

  // One global bundle per component, plus one with everything.
  for (const name of components) {
    const entry = join(componentsDir, name, 'global.ts');
    const chunk = await buildGlobal(name, `import ${JSON.stringify(entry)};`, name);

    manifest.components[name] = {
      esm: `esm/components/${name}/index.js`,
      types: `types/components/${name}/index.d.ts`,
      global: sizes(join(dist, 'global', `${name}.js`), join(dist, 'global', `${name}.min.js`)),
      css: null,
      coreModules: coreModulesOf(chunk)
    };
  }

  // The explicit call keeps the bundle non-empty (and ML defined) even with no components.
  const allEntry = [
    `import { installGlobals } from ${JSON.stringify(join(srcDir, 'global', 'install.ts'))};`,
    'installGlobals({});',
    ...components.map((name) => `import ${JSON.stringify(join(componentsDir, name, 'global.ts'))};`)
  ].join('\n');
  await buildGlobal('ml', allEntry, 'all components');
  manifest.all.global = sizes(join(dist, 'global', 'ml.js'), join(dist, 'global', 'ml.min.js'));

  // CSS: <component>/<component>.scss, optional.
  const withCss = components.filter((name) => existsSync(join(componentsDir, name, `${name}.scss`)));

  for (const name of withCss) {
    const result = sass.compile(join(componentsDir, name, `${name}.scss`), {
      style: 'expanded',
      loadPaths: [componentsDir],
      quietDeps: true
    });
    manifest.components[name].css = await compileCss(name, result);
  }

  if (withCss.length > 0) {
    const all = sass.compileString(withCss.map((name) => `@use ${JSON.stringify(`${name}/${name}`)};`).join('\n'), {
      style: 'expanded',
      loadPaths: [componentsDir]
    });
    manifest.all.css = await compileCss('myjs', all);
  } else {
    manifest.all.css = null;
  }

  writeFileSync(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // ------------------------------------------------------------- summary
  const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' kB';
  console.log(`\nBuilt ${components.length} component(s) in ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
  console.log('  bundle         js (min)    js (gzip)   css (min)');
  const row = (label, g, c) =>
    console.log(
      `  ${label.padEnd(12)} ${kb(g.minBytes)}  ${kb(g.gzipBytes)}  ${c ? kb(c.minBytes) : '       -'}`
    );
  for (const name of components) {
    row(name, manifest.components[name].global, manifest.components[name].css);
  }
  row('ml (all)', manifest.all.global, manifest.all.css);
  console.log('');
}

let running = false;
let pending = false;

async function buildSafely(options) {
  if (running) {
    pending = true;
    return;
  }
  running = true;

  try {
    await build(options);
  } catch (error) {
    console.error(`\nBuild failed: ${error.message}\n`);
    if (!process.argv.includes('--watch')) {
      process.exitCode = 1;
    }
  } finally {
    running = false;
    if (pending) {
      pending = false;
      await buildSafely({ clean: false });
    }
  }
}

if (process.argv.includes('--watch')) {
  // No clean here: `npm run dev` starts the docs server at the same time, and
  // wiping dist/ would pull the files out from under it. Files are overwritten in
  // place; a stale file from a removed component is cleared by the next `npm run build`.
  await buildSafely({ clean: false });
  let timer;
  watch(srcDir, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => buildSafely({ clean: false }), 150);
  });
  console.log('Watching src/ for changes...');
} else {
  await buildSafely({ clean: true });
}
