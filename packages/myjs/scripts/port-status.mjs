// Progress report for the migration: compares the legacy code in legacy/_source
// with what has been ported, so you can see what is left.
//
//   core:       every function in legacy globals.js vs window.ML / window.ML.El
//               in the built dist/global/ml.js
//   components: every legacy raw/*.js vs src/components/*
//
// Usage: npm run status   (needs `npm run build` first for the core numbers)

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(pkgRoot, '../..');
const legacyJs = join(repoRoot, 'legacy/_source/js');
const dist = join(pkgRoot, 'dist');

// legacy raw/<file>.js -> src/components/<dir>. Names follow the old bundle file
// names (assets/js/<name>.js) so existing <script> tags keep working.
const COMPONENTS = {
  ajax: 'ajax',
  animate: 'animate',
  bpEvent: 'breakpoints',
  carousel: 'carousel',
  modal: 'modal',
  select: 'dropdown', // the old bundle was select.js; the class is ML.Dropdown, and the component is named after it
  tooltip: 'tooltip'
};

// ---- core helpers
const source = readFileSync(join(legacyJs, 'globals.js'), 'utf8');
const split = source.indexOf('ML.El = {');
const names = (text) => [...text.matchAll(/^ {2}(\$?\w+): function/gm)].map((m) => m[1]);
const legacy = { ML: names(source.slice(0, split)), El: names(source.slice(split)) };

let built = null;
if (existsSync(join(dist, 'global/ml.js'))) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  dom.window.eval(readFileSync(join(dist, 'global/ml.js'), 'utf8'));
  built = dom.window.ML;
}

console.log('\nCore helpers: legacy/_source/js/globals.js -> src/core\n');

if (built === null) {
  console.log('  (dist not built; run `npm run build` first)\n');
} else {
  for (const [label, list, target] of [
    ['ML   ', legacy.ML, built],
    ['ML.El', legacy.El, built.El || {}]
  ]) {
    const done = list.filter((n) => typeof target[n] !== 'undefined');
    const todo = list.filter((n) => typeof target[n] === 'undefined');
    console.log(`  ${label}  ${done.length}/${list.length} ported`);
    if (todo.length > 0) console.log(`         todo: ${todo.join(', ')}`);
  }
  console.log('');
}

// ---- components
console.log('Components: legacy/_source/js/raw -> src/components\n');

const componentsDir = join(pkgRoot, 'src/components');
const ported = existsSync(componentsDir)
  ? readdirSync(componentsDir).filter((n) => statSync(join(componentsDir, n)).isDirectory())
  : [];
let count = 0;

for (const [file, dir] of Object.entries(COMPONENTS)) {
  const done = ported.includes(dir);
  if (done) count++;
  const lines = readFileSync(join(legacyJs, 'raw', `${file}.js`), 'utf8').split('\n').length;
  console.log(`  ${done ? '[x]' : '[ ]'} ${dir.padEnd(12)} (${file}.js, ${lines} lines)`);
}

console.log(`\n  ${count}/${Object.keys(COMPONENTS).length} components ported`);
console.log('  New (no legacy code): input, radiocheck. See MIGRATION.md, "New components".\n');
