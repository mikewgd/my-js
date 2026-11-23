// Loads every built classic-script bundle into a fresh jsdom window, the way a
// <script> tag would, and checks that it defines what it should.
// This catches wiring mistakes (a missing global.ts, a broken IIFE) that unit
// tests on the TypeScript source can't. It does NOT prove anything about IE10:
// jsdom is not IE. See "Testing in IE10" in MIGRATION.md.
//
// Usage: node scripts/smoke.mjs   (after `npm run build`)

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const dist = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist');

if (!existsSync(join(dist, 'manifest.json'))) {
  console.error('dist/manifest.json not found. Run `npm run build` first.');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

function load(file) {
  // A real URL, not about:blank: Ajax refuses to run when `location.host` is empty (file://).
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    runScripts: 'outside-only',
    url: 'http://localhost/'
  });
  dom.window.eval(readFileSync(join(dist, file), 'utf8'));
  return dom.window;
}

// A component global is a capitalised function on ML (ML.Modal). ML.El is an
// object of helpers, so it is not one.
const componentGlobals = (ML) => Object.keys(ML).filter((key) => /^[A-Z]/.test(key) && typeof ML[key] === 'function');
const expected = [];
let bundles = 0;

// Behavior checks on the BUILT bundles. The unit tests run against the TypeScript
// source; this proves the Babel ES5 output (and its minified form) still behaves,
// e.g. that class-property arrow handlers survived compilation. One scenario per
// component, keyed by folder name; add one when you port a component.
const scenarios = {
  // jsdom would make real requests, so XMLHttpRequest is replaced by a minimal fake on the
  // window the bundle runs in. This proves the built code (not the TypeScript source) sends
  // the request from the constructor, URL-encodes data, calls back, and cleans up after itself.
  ajax(window) {
    const { document, ML } = window;
    const requests = [];

    window.XMLHttpRequest = function () {
      const listeners = [];
      this.headers = {};
      this.addEventListener = (type, cb) => listeners.push(cb);
      this.removeEventListener = (type, cb) => {
        const index = listeners.indexOf(cb);
        if (index > -1) listeners.splice(index, 1);
      };
      this.open = (method, url) => {
        this.opened = [method, url];
      };
      this.setRequestHeader = (name, value) => {
        this.headers[name] = value;
      };
      this.send = (body) => {
        this.body = body;
      };
      this.finish = (status) => {
        this.readyState = 4;
        this.status = status;
        listeners.slice().forEach((cb) => cb());
      };
      requests.push(this);
    };

    const results = [];
    const ajax = new ML.Ajax({
      url: 'http://localhost/api',
      method: 'post',
      data: { a: 1, b: 'x y' },
      success: (...args) => results.push(['success', args.length, args[0]]),
      error: (...args) => results.push(['error', args.length, args[0]])
    });

    const xhr = requests[0];
    check(Boolean(xhr), 'ajax: new ML.Ajax() did not send a request');
    check(xhr.opened[0] === 'POST' && xhr.opened[1] === 'http://localhost/api', 'ajax: wrong method or url');
    check(xhr.body === 'a=1&b=x%20y', 'ajax: data was not URL-encoded into the body');
    check(ajax.xhr === xhr, 'ajax: ajax.xhr is not the XHR that was used');

    xhr.finish(200);
    check(results.length === 1 && results[0][0] === 'success', 'ajax: success was not called for status 200');
    check(results[0][1] === 1 && results[0][2] === xhr, 'ajax: success was not called with only the xhr');
    check(ML.El.Events.length === 0, 'ajax: the readystatechange listener was left in ML.El.Events');

    new ML.Ajax({ url: 'http://localhost/api', error: (xhr2) => results.push(['error', 1, xhr2]) });
    requests[1].finish(500);
    check(results.length === 2 && results[1][0] === 'error', 'ajax: error was not called for status 500');

    new ML.Ajax({ url: 'http://localhost/jsonp', method: 'JSONP', data: { n: 1 }, jsonpCallback: 'cb' });
    const script = document.querySelector('script');
    check(requests.length === 2, 'ajax: JSONP used an XHR');
    check(script && script.getAttribute('src') === 'http://localhost/jsonp?n=1&callback=cb', 'ajax: wrong JSONP script url');
  },

  modal({ document, ML }) {
    document.body.innerHTML =
      '<a href="#" id="open" rel="m" data-modal="width:700">open</a>' +
      '<div class="modal" id="m"><a href="#" class="modal-close">x</a></div>';

    const modals = new ML.Modal();
    modals.init();

    document.getElementById('open').click();
    const modal = document.getElementById('m');
    check(modal.classList.contains('active'), 'modal: data-modal link did not open the modal');
    check(modal.style.maxWidth === '700px', 'modal: width from data-modal was not applied');

    document.querySelector('.modal-close').click();
    check(!modal.classList.contains('active'), 'modal: close link did not close the modal');

    modals.destroy();
    check(document.querySelector('.modal-overlay') === null, 'modal: destroy() left the overlay behind');
  }
};

for (const [name, entry] of Object.entries(manifest.components)) {
  for (const file of [entry.global.file, entry.global.min]) {
    bundles++;
    const window = load(file);
    const { ML } = window;
    check(ML && ML.El && typeof ML.El.$q === 'function', `${file}: window.ML.El.$q is missing`);

    if (scenarios[name]) {
      try {
        scenarios[name](window);
      } catch (error) {
        failures.push(`${file}: ${name} scenario threw: ${error.message}`);
      }
    } else {
      console.warn(`note: no smoke scenario for "${name}" (add one to scripts/smoke.mjs)`);
    }

    const globals = ML ? componentGlobals(ML) : [];
    check(globals.length > 0, `${file}: defines no ML.<Component> constructor`);

    if (file === entry.global.file) expected.push(...globals);
  }
}

for (const file of [manifest.all.global.file, manifest.all.global.min]) {
  bundles++;
  const { ML } = load(file);
  for (const key of expected) {
    check(ML && typeof ML[key] === 'function', `${file}: ML.${key} is missing`);
  }
}

if (failures.length > 0) {
  console.error(`Smoke test failed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}

console.log(`Smoke test passed: ${bundles} bundles load and define ${[...new Set(expected)].map((k) => 'ML.' + k).join(', ')}`);
