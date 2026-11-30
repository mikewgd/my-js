// Progress report for the migration: compares the legacy code in legacy/_source
// with what has been ported, so you can see what is left.
//
//   every legacy raw/*.js vs src/components/* and src/utilities/*
//
// Usage: npm run status

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(pkgRoot, '../..');
const legacyJs = join(repoRoot, 'legacy/_source/js');

// legacy raw/<file>.js -> [group, folder in src/<group>]. Names follow the old bundle file names
// (assets/js/<name>.js). A component has markup or CSS; a utility is behavior only.
const MODULES = {
  ajax: ['utilities', 'ajax'],
  animate: ['utilities', 'animate'],
  bpEvent: ['utilities', 'breakpoints'],
  carousel: ['components', 'carousel'],
  modal: ['components', 'modal'],
  select: ['components', 'dropdown'], // the old bundle was select.js; the class is Dropdown, and the component is named after it
  tooltip: ['components', 'tooltip']
};

console.log('\nLegacy raw/*.js -> src/components and src/utilities\n');

let count = 0;

for (const [file, [group, dir]] of Object.entries(MODULES)) {
  const folder = join(pkgRoot, 'src', group);
  const ported = existsSync(folder) && statSync(folder).isDirectory() && readdirSync(folder).includes(dir);

  if (ported) count++;

  const lines = readFileSync(join(legacyJs, 'raw', `${file}.js`), 'utf8').split('\n').length;

  console.log(`  ${ported ? '[x]' : '[ ]'} ${dir.padEnd(12)} ${group.padEnd(11)} (${file}.js, ${lines} lines)`);
}

console.log(`\n  ${count}/${Object.keys(MODULES).length} ported`);
console.log('');
