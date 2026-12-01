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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Keeps a list of the listeners that were added to this window's event targets and not removed since, so a
// scenario can check that destroy() cleans up after itself. (The library does not show its own list.)
function trackListeners(window) {
  const bound = [];
  const proto = window.EventTarget.prototype;
  const add = proto.addEventListener;
  const remove = proto.removeEventListener;
  const capture = (options) => Boolean(options && typeof options === 'object' ? options.capture : options);
  const find = (target, type, listener, c) =>
    bound.findIndex((b) => b[0] === target && b[1] === type && b[2] === listener && b[3] === c);

  proto.addEventListener = function (type, listener, options) {
    if (find(this, type, listener, capture(options)) === -1) bound.push([this, type, listener, capture(options)]);
    return add.call(this, type, listener, options);
  };
  proto.removeEventListener = function (type, listener, options) {
    const index = find(this, type, listener, capture(options));
    if (index > -1) bound.splice(index, 1);
    return remove.call(this, type, listener, options);
  };

  return bound;
}

function load(file) {
  // A real URL, not about:blank: Ajax refuses to run when `location.host` is empty (file://).
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true, // provides requestAnimationFrame, which Breakpoints uses
    url: 'http://localhost/'
  });
  dom.window.listeners = trackListeners(dom.window);
  dom.window.eval(readFileSync(join(dist, file), 'utf8'));
  return dom.window;
}

// A component global is a capitalised function on ML (ML.Modal).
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
      this.listenerCount = () => listeners.length;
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
    check(xhr.listenerCount() === 0, 'ajax: the readystatechange listener was left on the request');

    // Data of a GET is in the URL, headers are added to the default one, and a URL may end in a slash.
    new ML.Ajax({ url: 'http://localhost/api/', data: { q: 'a b' }, headers: { Accept: 'x' } });
    const getRequest = requests[requests.length - 1];
    check(
      getRequest.opened[1] === 'http://localhost/api/?q=a%20b',
      `ajax: the data of a GET was not added to the url: ${getRequest.opened[1]}`
    );
    check(
      getRequest.headers.Accept === 'x' && getRequest.headers['Content-type'] === 'application/x-www-form-urlencoded',
      'ajax: the headers were not added to the default one'
    );
    requests.pop();

    new ML.Ajax({ url: 'http://localhost/api', error: (xhr2) => results.push(['error', 1, xhr2]) });
    requests[1].finish(500);
    check(results.length === 2 && results[1][0] === 'error', 'ajax: error was not called for status 500');

    new ML.Ajax({ url: 'http://localhost/jsonp', method: 'JSONP', data: { n: 1 }, jsonpCallback: 'cb' });
    const script = document.querySelector('script');
    check(requests.length === 2, 'ajax: JSONP used an XHR');
    check(
      script && script.getAttribute('src') === 'http://localhost/jsonp?n=1&callback=cb',
      'ajax: wrong JSONP script url'
    );
  },

  // Animates real inline styles with short durations. This proves the built code chains, honors the
  // settings of the constructor, waits for delay(), and runs overlapping animations independently.
  // The unit tests cover the rest.
  async animate(window) {
    const { document, ML } = window;
    document.body.innerHTML = '<div id="box" style="width:10px;height:10px"></div>';
    const box = document.getElementById('box');
    const done = [];

    const animation = new ML.Animate(box, { duration: 60 });
    const chained = animation
      .to({ width: 100 }, {}, () => done.push('a'))
      .delay(250)
      .to({ height: 50 }, {}, () => done.push('b'));
    check(chained === animation, 'animate: to() and delay() did not return the instance (chaining)');

    // Only finishes this early if the 60ms of the constructor is used, not the 200ms default.
    await sleep(140);
    check(
      box.style.width === '100px' && done.join() === 'a',
      `animate: first animation did not finish on time: ${box.style.width} [${done}]`
    );
    check(box.style.height === '10px', `animate: the call after delay(250) started early: ${box.style.height}`);

    await sleep(300);
    check(
      box.style.height === '50px' && done.join() === 'a,b',
      `animate: the call after delay() did not run: ${box.style.height} [${done}]`
    );

    animation.to({ width: '+20' }, {}, () => done.push('c'));
    animation.to({ height: '-10' }, {}, () => done.push('d'));
    await sleep(200);
    check(
      box.style.width === '120px' && box.style.height === '40px',
      `animate: overlapping relative animations ended at ${box.style.width} / ${box.style.height}`
    );
    check(done.slice(2).sort().join() === 'c,d', `animate: overlapping animations lost a callback: [${done}]`);

    // A camelCase property name means the same as the hyphenated one.
    box.style.marginLeft = '0px';
    animation.to({ marginLeft: 30 });
    await sleep(200);
    check(
      box.style.marginLeft === '30px',
      `animate: a camelCase property name did not animate: ${box.style.marginLeft}`
    );
  },

  // The bundle converts the page when the DOM is ready, and `ML.Dropdown` is a function that converts
  // the <select>s added since, as the original's was. Drives the built code: convert, open, choose,
  // call again, and the handler bound to the <select> before it was converted.
  async dropdown(window) {
    const { document, ML } = window;
    check(typeof ML.Dropdown === 'function', 'dropdown: ML.Dropdown is not a function');

    await sleep(50);
    document.body.innerHTML =
      '<select id="s" name="s"><option value="a">Apple</option><option value="b" selected>Banana</option></select>';
    let changes = 0;
    document.getElementById('s').addEventListener('change', () => changes++);

    ML.Dropdown();
    const custom = document.querySelector('.dropdown');
    check(
      custom && custom.previousElementSibling.id === 's',
      'dropdown: ML.Dropdown() did not add a custom select after the <select>'
    );
    check(
      document.getElementById('s').classList.contains('js-styled'),
      'dropdown: the <select> was not marked js-styled'
    );

    custom.querySelector('.dropdown-link').click();
    check(
      custom.className === 'dropdown focus active',
      `dropdown: the link did not open the menu: ${custom.className}`
    );

    custom.querySelector('li[data-value="a"] a').click();
    check(document.getElementById('s').value === 'a', 'dropdown: choosing an option did not change the <select>');
    check(
      custom.querySelector('.dropdown-link').innerHTML === 'Apple',
      'dropdown: the link did not show the chosen option'
    );
    check(custom.className === 'dropdown', `dropdown: the menu did not close: ${custom.className}`);
    check(changes === 1, `dropdown: the change handler of the <select> was called ${changes} times, not 1`);

    ML.Dropdown();
    check(
      document.querySelectorAll('.dropdown').length === 1,
      'dropdown: calling ML.Dropdown() again converted the <select> twice'
    );

    const added = document.createElement('select');
    added.innerHTML = '<option>New</option>';
    document.body.appendChild(added);
    ML.Dropdown();
    check(
      document.querySelectorAll('.dropdown').length === 2,
      'dropdown: ML.Dropdown() did not convert a <select> added later'
    );
  },

  // Checks the wiring of the built code in jsdom, which has no layout: positions are checked in a real
  // browser by test-browser/tooltip.browser.mjs. jsdom cannot compute a pseudo-element, which the
  // tooltip reads the size of its arrow from, so that is stubbed.
  tooltip(window) {
    const { document, ML } = window;
    const original = window.getComputedStyle;
    window.getComputedStyle = (el, pseudo) => (pseudo ? { getPropertyValue: () => '7px' } : original.call(window, el));

    document.body.innerHTML =
      '<a id="a" href="#" rel="t1" data-tooltip="align:top">A</a>' +
      '<a id="b" href="#" data-tooltip="" title="From the title">B</a>' +
      '<div class="tooltip" id="t1"><div class="tooltip-content"><p>One</p></div></div>';

    const opened = [];
    document.addEventListener('tooltip.opened', (e) => opened.push(e.detail));

    const listeners = window.listeners.length;
    const tooltips = new ML.Tooltip({ width: 220 });
    tooltips.init();

    const a = document.getElementById('a');
    const b = document.getElementById('b');
    const t1 = document.getElementById('t1');
    const event = (type) => new window.MouseEvent(type, { bubbles: true });

    check(
      b.getAttribute('data-title') === 'From the title' && !b.hasAttribute('title'),
      'tooltip: the title was not moved to data-title'
    );
    check(document.querySelectorAll('.tooltip').length === 2, 'tooltip: no tooltip was made from the title');

    a.dispatchEvent(event('mouseover'));
    check(
      t1.classList.contains('active') && t1.classList.contains('tooltip-top-align'),
      'tooltip: hovering the link did not open the tooltip, aligned top'
    );
    check(t1.style.width === '220px', `tooltip: the width of the constructor was not used: ${t1.style.width}`);
    check(
      opened.length === 1 && opened[0].tooltip === t1 && opened[0].options.width === 220,
      'tooltip: tooltip.opened was not fired once, with the options'
    );

    a.dispatchEvent(event('mouseout'));
    check(!t1.classList.contains('active'), 'tooltip: leaving the link did not close the tooltip');

    // Something inside the link opens the tooltip of the link.
    a.innerHTML = 'A <span id="inner">icon</span>';
    const inner = document.getElementById('inner');
    inner.dispatchEvent(event('mouseover'));
    check(t1.classList.contains('active'), 'tooltip: hovering an element inside the link did not open the tooltip');
    inner.dispatchEvent(event('mouseout'));
    check(!t1.classList.contains('active'), 'tooltip: leaving an element inside the link did not close the tooltip');

    b.dispatchEvent(event('mouseover'));
    check(
      document.querySelector('.tooltip.active p').textContent === 'From the title',
      'tooltip: the tooltip made from the title did not open'
    );

    tooltips.destroy();
    check(
      b.getAttribute('title') === 'From the title' && !b.hasAttribute('rel'),
      'tooltip: destroy() did not give back the title'
    );
    check(
      document.querySelectorAll('.tooltip').length === 1,
      'tooltip: destroy() did not remove the tooltip made from the title'
    );
    check(
      window.listeners.length === listeners,
      `tooltip: destroy() left ${window.listeners.length - listeners} listeners: ${window.listeners
        .slice(listeners)
        .map((b) => b[1])
        .join()}`
    );

    window.getComputedStyle = original;
  },

  // The bundle starts every [data-carousel] element when the DOM is ready, and the DOM here is ready by the
  // time the bundle runs. So the markup is put in the page, and the bundle is run again. jsdom has no layout
  // and no transitions: the width is stubbed, a browser's `matrix(...)` is made from what was set, and the
  // slides are finished by hand with `transitionend`. Real layout and transitions are checked by
  // test-browser/carousel.browser.mjs.
  async carousel(window, file) {
    const { document, ML } = window;
    const original = window.getComputedStyle;

    window.getComputedStyle = (el, pseudo) => {
      const style = original.call(window, el, pseudo);
      if (el.tagName !== 'UL') return style;
      const x = /translateX\((-?[\d.]+)px/.exec(el.style.transform);
      return {
        transform: `matrix(1, 0, 0, 1, ${x ? x[1] : 0}, 0)`,
        getPropertyValue: (name) => style.getPropertyValue(name)
      };
    };
    Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 300 });

    const slides = [0, 1, 2].map((i) => `<li class="carousel-slide" style="margin-right:10px">${i}</li>`).join('');
    document.body.innerHTML =
      `<div class="carousel" id="auto" data-carousel="dots:true:touch:false"><ul>${slides}</ul></div>` +
      `<div class="carousel" id="js"><ul>${slides}</ul></div>`;

    const listeners = window.listeners.length;

    window.eval(readFileSync(join(dist, file), 'utf8'));

    const auto = document.getElementById('auto');
    check(
      auto.classList.contains('js-carousel-initialized'),
      'carousel: a [data-carousel] element was not started when the DOM was ready'
    );
    check(
      auto.querySelectorAll('.carousel-dots li').length === 3,
      'carousel: the settings of data-carousel were not used (no dots)'
    );
    check(
      ML.Carousel.get(auto) && typeof ML.Carousel.get(auto).next === 'function',
      'carousel: ML.Carousel.get() did not give the carousel that data-carousel started'
    );
    check(
      !document.getElementById('js').classList.contains('js-carousel-initialized'),
      'carousel: an element without data-carousel was started'
    );

    const called = [];
    const ended = [];
    const onEnd = (e) => ended.push(e.detail.options.currentSlideIndex);
    document.addEventListener('carousel.slide.end', onEnd);

    const js = document.getElementById('js');
    const html = js.innerHTML;
    const carousel = new ML.Carousel(js, { infinite: true }, (index, el) =>
      called.push(index + (el === js ? '' : '?'))
    );
    const finish = () => js.querySelector('ul').dispatchEvent(new window.Event('transitionend', { bubbles: true }));

    carousel.init();
    check(
      js.querySelector('ul').style.transform === 'translateX(-310px)',
      `carousel: infinite did not start on the first slide: ${js.querySelector('ul').style.transform}`
    );

    for (let i = 0; i < 3; i++) {
      carousel.next();
      finish();
    }

    check(called.join() === '1,2,0', `carousel: the callback was not called once for each slide: ${called.join()}`);
    check(ended.join() === '1,2,0', `carousel: carousel.slide.end was not fired once for each slide: ${ended.join()}`);
    check(
      js.querySelector('ul').style.transform === 'translateX(-310px)',
      'carousel: infinite did not go from the last slide to the first'
    );

    carousel.destroy();
    check(js.innerHTML === html && ML.Carousel.get(js) === null, 'carousel: destroy() did not put the markup back');

    ML.Carousel.get(auto).destroy();
    document.removeEventListener('carousel.slide.end', onEnd);
    check(
      window.listeners.length === listeners,
      `carousel: destroy() left ${window.listeners.length - listeners} listeners: ${window.listeners
        .slice(listeners)
        .map((b) => b[1])
        .join()}`
    );

    window.getComputedStyle = original;
  },

  // The bundle starts a Breakpoints itself when it loads, as the original did. This checks
  // that, then starts a second one with CSS in place and drives it by resizing the window.
  // The events are asynchronous, which is why scenarios are awaited.
  async breakpoints(window) {
    const { document, ML } = window;
    const setWidth = (value) =>
      Object.defineProperty(window, 'innerWidth', { value, configurable: true, writable: true });

    const started = [];
    window.addEventListener('switch', (e) => started.push(e.detail));
    await sleep(100);
    check(
      started.length === 1 && started[0].name === 'bp-0',
      'breakpoints: the bundle did not start itself and fire switch (bp-0) on load: ' + JSON.stringify(started)
    );

    const style = document.createElement('style');
    style.textContent = [576, 768, 992, 1200].map((w) => `@media (min-width: ${w}px) { a { color: red } }`).join('\n');
    document.head.appendChild(style);
    setWidth(800);

    const switches = [];
    window.addEventListener('switch', (e) => switches.push(e.detail));
    const breakpoints = new ML.Breakpoints();
    breakpoints.init();
    await sleep(100);
    check(
      switches.length === 1 && switches[0].name === 'bp-768' && switches[0].size === 768,
      'breakpoints: wrong breakpoint at 800px: ' + JSON.stringify(switches)
    );

    // 1200 sorts before 576 as text, which gave bp-992 here in the original.
    setWidth(1300);
    window.dispatchEvent(new window.Event('resize'));
    await sleep(100);
    check(
      switches.length === 2 && switches[1].name === 'bp-1200',
      'breakpoints: wrong breakpoint at 1300px: ' + JSON.stringify(switches)
    );

    breakpoints.destroy();
    setWidth(300);
    window.dispatchEvent(new window.Event('resize'));
    await sleep(100);
    check(switches.length === 2, 'breakpoints: still fires switch after destroy()');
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

    // Something inside the link that opens the modal, and inside the close link, works like the link.
    document.getElementById('open').innerHTML = '<span id="icon">*</span> open';
    document.getElementById('icon').click();
    check(
      modal.classList.contains('active'),
      'modal: a click on an element inside the data-modal link did not open the modal'
    );

    document.querySelector('.modal-close').innerHTML = '<span id="x">&times;</span>';
    document.getElementById('x').click();
    check(
      !modal.classList.contains('active'),
      'modal: a click on an element inside the close link did not close the modal'
    );

    modals.destroy();
    check(document.querySelector('.modal-overlay') === null, 'modal: destroy() left the overlay behind');
  }
};

for (const [name, entry] of Object.entries({ ...manifest.components, ...manifest.utilities })) {
  for (const file of [entry.global.file, entry.global.min]) {
    bundles++;
    const window = load(file);
    const { ML } = window;
    check(ML && typeof ML === 'object', `${file}: window.ML is missing`);
    check(ML && !('El' in ML), `${file}: window.ML.El exists: the old helpers were removed`);

    if (scenarios[name]) {
      try {
        await scenarios[name](window, file);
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

console.log(
  `Smoke test passed: ${bundles} bundles load and define ${[...new Set(expected)].map((k) => 'ML.' + k).join(', ')}`
);
