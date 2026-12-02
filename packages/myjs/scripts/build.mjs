// Builds the library into dist/:
//
//   dist/types/    .d.ts files (tsc, declarations only)
//   dist/esm/      ES modules, ES5 syntax, one file per source module (for bundlers)
//   dist/global/   classic <script> bundles that define window.ML:
//                    <name>.js / .min.js        one component or utility (+ the core it uses)
//                    ml.js / ml.min.js          all of them
//   dist/css/      <name>.css / .min.css and myjs.css / myjs.min.css
//   dist/manifest.json   what was built, sizes, and which core modules each
//                        one pulls in (input for a future custom-bundle tool)
//
// Usage: node scripts/build.mjs [--watch]
//
// A component has markup or CSS, a utility is behavior only (docs/ explains the difference). Adding either
// needs no change here: every folder in src/components/ and src/utilities/ that has an index.ts + global.ts
// is picked up, plus <name>.scss if present.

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
const groupDirs = { components: join(srcDir, 'components'), utilities: join(srcDir, 'utilities') };
const dist = join(root, 'dist');

const toPosix = (p) => p.split(sep).join('/');
const rel = (p) => toPosix(relative(dist, p));
const banner = (label) => `/*! ${pkg.name} ${pkg.version} | ${label} */`;

// ---------------------------------------------------------------- discovery

/** Every folder in src/components and src/utilities, as `{ group, name, dir }`, sorted by name. */
function discoverModules() {
  const modules = [];

  for (const [group, groupDir] of Object.entries(groupDirs)) {
    if (!existsSync(groupDir)) {
      continue;
    }

    for (const d of readdirSync(groupDir, { withFileTypes: true })) {
      if (!d.isDirectory()) {
        continue;
      }

      for (const required of ['index.ts', 'global.ts']) {
        if (!existsSync(join(groupDir, d.name, required))) {
          throw new Error(`src/${group}/${d.name}/${required} is missing`);
        }
      }

      if (modules.some((m) => m.name === d.name)) {
        throw new Error(`"${d.name}" is in both src/components and src/utilities`);
      }

      modules.push({ group, name: d.name, dir: join(groupDir, d.name) });
    }
  }

  return modules.sort((a, b) => (a.name < b.name ? -1 : 1));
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

async function buildEsm(modules) {
  // Every barrel is an explicit entry. Otherwise Rollup drops pure re-export
  // modules and e.g. esm/components/modal/index.js would not exist, even though
  // package.json "exports" and the manifest point at it.
  const bundle = await rollup({
    input: [join(srcDir, 'index.ts'), join(srcDir, 'core', 'index.ts'), ...modules.map((m) => join(m.dir, 'index.ts'))],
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
  const modules = discoverModules();

  if (clean) {
    rmSync(dist, { recursive: true, force: true });
  }
  mkdirSync(join(dist, 'global'), { recursive: true });
  mkdirSync(join(dist, 'css'), { recursive: true });

  buildTypes();
  await buildEsm(modules);

  const manifest = {
    name: pkg.name,
    version: pkg.version,
    browsers: pkg.browserslist,
    components: {},
    utilities: {},
    all: {}
  };

  // One global bundle per component or utility, plus one with everything.
  for (const { group, name, dir } of modules) {
    const chunk = await buildGlobal(name, `import ${JSON.stringify(join(dir, 'global.ts'))};`, name);

    manifest[group][name] = {
      esm: `esm/${group}/${name}/index.js`,
      types: `types/${group}/${name}/index.d.ts`,
      global: sizes(join(dist, 'global', `${name}.js`), join(dist, 'global', `${name}.min.js`)),
      css: null,
      coreModules: coreModulesOf(chunk)
    };
  }

  // The explicit call keeps the bundle non-empty (and ML defined) even with nothing in it.
  const allEntry = [
    `import { installGlobals } from ${JSON.stringify(join(srcDir, 'global', 'install.ts'))};`,
    'installGlobals({});',
    ...modules.map((m) => `import ${JSON.stringify(join(m.dir, 'global.ts'))};`)
  ].join('\n');
  await buildGlobal('ml', allEntry, 'everything');
  manifest.all.global = sizes(join(dist, 'global', 'ml.js'), join(dist, 'global', 'ml.min.js'));

  // CSS: <name>/<name>.scss, optional.
  const withCss = modules.filter((m) => existsSync(join(m.dir, `${m.name}.scss`)));
  const loadPaths = Object.values(groupDirs);

  for (const { group, name, dir } of withCss) {
    const result = sass.compile(join(dir, `${name}.scss`), {
      style: 'expanded',
      loadPaths: loadPaths,
      quietDeps: true
    });
    manifest[group][name].css = await compileCss(name, result);
  }

  if (withCss.length > 0) {
    const all = sass.compileString(withCss.map((m) => `@use ${JSON.stringify(`${m.name}/${m.name}`)};`).join('\n'), {
      style: 'expanded',
      loadPaths: loadPaths
    });
    manifest.all.css = await compileCss('myjs', all);
  } else {
    manifest.all.css = null;
  }

  writeFileSync(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // ------------------------------------------------------------- summary
  const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' kB';
  console.log(
    `\nBuilt ${modules.length} component(s) and utility(ies) in ${((Date.now() - started) / 1000).toFixed(1)}s\n`
  );
  console.log('  bundle         js (min)    js (gzip)   css (min)');
  const row = (label, g, c) =>
    console.log(`  ${label.padEnd(12)} ${kb(g.minBytes)}  ${kb(g.gzipBytes)}  ${c ? kb(c.minBytes) : '       -'}`);
  for (const { group, name } of modules) {
    row(name, manifest[group][name].global, manifest[group][name].css);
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
