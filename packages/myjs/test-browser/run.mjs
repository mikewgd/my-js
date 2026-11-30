// Runs the tests in test-browser/*.browser.mjs in a real browser, against the BUILT library (dist/).
//
//   npm run build -w @mikewgd/myjs   (once, and after every change to the library)
//   npm run test:browser
//   npm run test:browser -- carousel     (only the suites whose file name contains "carousel")
//
// It needs Chrome. Without one it says so and exits 0, so it never blocks anyone who has none; set
// CHROME_PATH to use a Chrome that is not in the usual places. It is not part of `npm run check`.

import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findChrome, launch } from './cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '..', 'dist');

const chrome = findChrome();

if (!chrome) {
  console.log('test-browser: SKIPPED. No Chrome found. Install Chrome, or set CHROME_PATH.');
  process.exit(0);
}

if (!existsSync(join(dist, 'global', 'tooltip.js'))) {
  console.error('test-browser: dist/ is missing. Run `npm run build -w @mikewgd/myjs` first.');
  process.exit(1);
}

const only = process.argv[2];
const files = readdirSync(here)
  .filter((name) => name.endsWith('.browser.mjs') && (!only || name.includes(only)))
  .sort();
let passed = 0;
const failed = [];

for (const file of files) {
  const suite = await import(pathToFileURL(join(here, file)).href);
  const browser = await launch(chrome, { width: 1000, height: 700 });

  console.log(`\n${suite.name}`);

  const t = {
    dist,
    check(name, ok, detail = '') {
      if (ok) {
        passed++;
        console.log(`  PASS  ${name}`);
      } else {
        failed.push(`${suite.name}: ${name}${detail ? ` (${detail})` : ''}`);
        console.log(`  FAIL  ${name}${detail ? `\n          ${detail}` : ''}`);
      }
    }
  };

  try {
    await suite.run(browser, t);
  } catch (error) {
    failed.push(`${suite.name}: threw ${error.message}`);
    console.log(`  FAIL  the suite threw: ${error.message}`);
  } finally {
    await browser.close();
  }
}

console.log(`\n${passed} passed, ${failed.length} failed`);

if (failed.length > 0) {
  console.log(failed.map((line) => `  - ${line}`).join('\n'));
  process.exit(1);
}
