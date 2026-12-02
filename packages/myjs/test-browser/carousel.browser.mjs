// Carousel in a real browser: the slides lining up, the transitions, the links and dots, a swipe, the keys. jsdom has
// neither layout nor transitions, so the unit tests finish every slide by hand. Runs the BUILT bundle and CSS. What the
// original did wrong was first measured in Chrome: see the Carousel section of MIGRATION.md (callbacks that ran 1 + 2 + 3
// times, a carousel that locked for ever, autoplay that could not be stopped, ...).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const name = 'carousel (real browser)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const slides = (count = 6) =>
  Array.from({ length: count }, (_, i) => `<li class="carousel-slide"><span>${i}</span></li>`).join('');

// The script is in <head>, as it is on the docs site: the carousel that has `data-carousel` has to wait for the DOM.
function writePage(dist) {
  const dir = mkdtempSync(join(tmpdir(), 'myjs-carousel-'));
  const css = pathToFileURL(join(dist, 'css', 'carousel.css')).href;
  const js = pathToFileURL(join(dist, 'global', 'carousel.js')).href;

  writeFileSync(
    join(dir, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${css}">
    <style>
      body { margin: 0; padding: 8px; font: 14px sans-serif }
      .carousel { max-width: 300px; position: relative; margin-bottom: 16px }
      .carousel-slide { width: 300px; height: 60px; margin-right: 10px; flex: none; box-sizing: border-box; background: #e8e8e8; text-align: center; line-height: 60px }
      .carousel-slide span { transition: opacity 60ms }
      .carousel-nav { margin-right: 12px }
      .carousel-dots a { background: #ccc }
      .carousel-dots .active a { background: #000 }
      .noanim .carousel * { transition: none !important }
    </style>
    <script src="${js}"></script></head><body>
    <div class="carousel" id="auto" data-carousel="dots:true:touch:false"><ul>${slides()}</ul></div>
    <div class="carousel" id="a"><ul>${slides()}</ul></div>
    <div class="carousel" id="b"><ul>${slides()}</ul></div>
    <script>
      window.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      window.log = { events: {}, cb: [] };
      ['next', 'prev', 'slide', 'slide.end'].forEach(function (n) {
        document.addEventListener('carousel.' + n, function () { log.events[n] = (log.events[n] || 0) + 1; });
      });
      // Resolves at the n-th next carousel.slide.end. Call it BEFORE the move that causes it.
      window.waitEnd = function (n, ms) {
        return new Promise(function (resolve, reject) {
          var count = 0;
          var timer = setTimeout(function () { document.removeEventListener('carousel.slide.end', on); reject(new Error('no carousel.slide.end')); }, ms || 3000);
          function on() { if (++count >= (n || 1)) { clearTimeout(timer); document.removeEventListener('carousel.slide.end', on); resolve(); } }
          document.addEventListener('carousel.slide.end', on);
        });
      };
      // The slide whose left edge is nearest to the viewer's, and how far off it is.
      window.align = function (el) {
        var v = el.querySelector('.carousel-viewer').getBoundingClientRect(), label = null, off = 1e9;
        [].forEach.call(el.querySelectorAll('li.carousel-slide'), function (li) {
          var d = Math.abs(li.getBoundingClientRect().left - v.left);
          if (d < off) { off = d; label = li.textContent; }
        });
        return { label: label, off: Math.round(off * 10) / 10 };
      };
      window.swipe = function (target, dx) {
        function t(type, x) {
          var touch = new Touch({ identifier: 1, target: target, clientX: x, clientY: 50 });
          target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] }));
        }
        t('touchstart', 200); t('touchmove', 200 + dx / 2); t('touchmove', 200 + dx); t('touchend', 200 + dx);
      };
      window.key = function (code) { document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: code, bubbles: true })); };
      window.make = function (id, settings, cb) {
        var el = document.getElementById(id);
        var c = new ML.Carousel(el, settings, cb);
        c.init();
        return c;
      };
    </script></body></html>`
  );

  return { dir, url: pathToFileURL(join(dir, 'index.html')).href };
}

export async function run(browser, t) {
  const page = writePage(t.dist);

  const load = async () => {
    await browser.navigate(page.url);
    await sleep(100);
  };

  /** Runs async code in the page, and gives back what it returns (as JSON). */
  const run = async (code) => {
    try {
      return JSON.parse(
        await browser.evaluate(
          `(async function () { return JSON.stringify(await (async function () { ${code} })()); })()`
        )
      );
    } catch (error) {
      // A check that fails says why, and the ones after it still run.
      return { error: error.message };
    }
  };

  /** A real click, in the middle of an element. */
  const click = async (selector) => {
    const { x, y } = await run(
      `var r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };`
    );

    await browser.mouseClick(x, y);
  };

  const aligned = (state) => state.off <= 1;

  try {
    await browser.resize(1000, 700);

    // ---------------------------------------------------------------- start
    await load();
    const auto = await run(
      `var el = document.getElementById('auto'); return { started: el.classList.contains('js-carousel-initialized'), dots: el.querySelectorAll('.carousel-dots li').length, ...align(el), pitch: el.querySelectorAll('.carousel-slide')[1].getBoundingClientRect().left - el.querySelectorAll('.carousel-slide')[0].getBoundingClientRect().left };`
    );

    t.check(
      'a data-carousel element starts by itself, also when the script is in <head>, with the settings of the attribute',
      auto.started && auto.dots === 6 && aligned(auto) && auto.pitch === 310,
      JSON.stringify(auto)
    );

    await load();
    const every = await run(`
      var c = make('a', { dots: true });
      var out = [];
      for (var i = 1; i < 6; i++) { var done = waitEnd(); c.goTo(i); await done; out.push(align(document.getElementById('a'))); }
      var done = waitEnd(); c.goTo(0); await done; out.push(align(document.getElementById('a')));
      return out;`);

    t.check(
      'every slide lines up with the carousel when it is shown (the width and the gap are read right)',
      every.every(aligned) && every.map((s) => s.label).join() === '1,2,3,4,5,0',
      JSON.stringify(every)
    );

    await load();
    const start = await run(
      `make('a', { current: 2 }); var one = align(document.getElementById('a')); make('b', { current: 99 }); return [one, align(document.getElementById('b'))];`
    );

    t.check(
      'current starts on that slide, and on the last one when it is past the last',
      aligned(start[0]) && start[0].label === '2' && aligned(start[1]) && start[1].label === '5',
      JSON.stringify(start)
    );

    // ---------------------------------------------------------------- slides, callbacks
    await load();
    const calls = await run(`
      var c = make('a', {}, function (i) { log.cb.push(i); });
      for (var n = 0; n < 4; n++) { var done = waitEnd(); c.next(); await done; }
      return { cb: log.cb, events: log.events };`);

    t.check(
      'the callback and carousel.slide.end happen once for each slide (the original ran them 1 + 2 + 3 + 4 times)',
      calls.cb.join() === '1,2,3,4' &&
        calls.events['slide.end'] === 4 &&
        calls.events.slide === 4 &&
        calls.events.next === 4,
      JSON.stringify(calls)
    );

    await load();
    const child = await run(`
      var c = make('a', {}, function (i) { log.cb.push(i); });
      c.next();
      await sleep(60);
      document.querySelector('#a .carousel-slide span').style.opacity = '0.5';  // its transition ends inside the slide, and bubbles
      await sleep(200);
      var done = waitEnd(); c.next(); await done;                  // ignored while the slide is moving: this waits for the first
      await sleep(100);
      return { cb: log.cb, shows: align(document.getElementById('a')) };`);

    t.check(
      'a transition inside a slide does not end the slide: the next slide cannot start in the middle of it',
      child.cb.join() === '1' && child.shows.label === '1' && aligned(child.shows),
      JSON.stringify(child)
    );

    await load();
    await browser.evaluate(`document.body.className = 'noanim'`);
    const noanim = await run(`
      var c = make('a', {}, function (i) { log.cb.push(i); });
      var done = waitEnd(); c.next(); await done;
      var first = align(document.getElementById('a'));
      done = waitEnd(); c.next(); await done;
      return { cb: log.cb, first: first, second: align(document.getElementById('a')) };`);

    t.check(
      'with transitions turned off by the page, a slide still finishes and the next can start (the original locked for ever)',
      noanim.cb.join() === '1,2' &&
        aligned(noanim.first) &&
        noanim.first.label === '1' &&
        aligned(noanim.second) &&
        noanim.second.label === '2',
      JSON.stringify(noanim)
    );

    // ---------------------------------------------------------------- links and dots, with the real mouse
    await load();
    await run(`make('a', { dots: true }); return 0;`);
    await click('#a .carousel-nav.next');
    await sleep(700);
    await click('#a .carousel-nav.next');
    await sleep(700);
    const links = await run(
      `var el = document.getElementById('a'); return { ...align(el), prevInactive: el.querySelector('.prev').classList.contains('inactive') };`
    );
    await click('#a .carousel-nav.prev');
    await sleep(700);
    const back = await run(`return align(document.getElementById('a'));`);

    t.check(
      'a real click on Next and Previous moves the carousel',
      aligned(links) && links.label === '2' && !links.prevInactive && aligned(back) && back.label === '1',
      JSON.stringify({ links, back })
    );

    await click('#a .carousel-dots li:nth-child(5) a');
    await sleep(700);
    const dot = await run(
      `var el = document.getElementById('a'); return { ...align(el), active: [].map.call(el.querySelectorAll('.carousel-dots li'), function (li) { return li.className === 'active' ? 1 : 0; }).join('') };`
    );

    t.check(
      'a real click on a dot goes to its slide, and marks the dot',
      aligned(dot) && dot.label === '4' && dot.active === '000010',
      JSON.stringify(dot)
    );

    await load();
    await run(`make('a', { dots: true }); return 0;`);
    await click('#a .carousel-nav.next');
    await sleep(700);
    await click('#a .carousel-dots li:nth-child(2) a'); // the dot of the slide that is showing
    await sleep(700);
    await click('#a .carousel-nav.next');
    await sleep(700);
    const lock = await run(`return align(document.getElementById('a'));`);

    t.check(
      'clicking the dot of the slide that is showing does not lock the carousel (the original did)',
      aligned(lock) && lock.label === '2',
      JSON.stringify(lock)
    );

    await load();
    const ends = await run(`
      var c = make('a', { dots: true });
      for (var i = 0; i < 5; i++) { var done = waitEnd(); c.next(); await done; }
      var el = document.getElementById('a');
      var atEnd = { next: el.querySelector('.next').classList.contains('inactive'), prev: el.querySelector('.prev').classList.contains('inactive') };
      c.next();
      await sleep(700);
      return { atEnd: atEnd, shows: align(el) };`);

    t.check(
      'at the last slide Next is marked inactive and does nothing',
      ends.atEnd.next && !ends.atEnd.prev && ends.shows.label === '5' && aligned(ends.shows),
      JSON.stringify(ends)
    );

    // ---------------------------------------------------------------- infinite
    await load();
    const laps = await run(`
      var c = make('a', { infinite: true });
      var el = document.getElementById('a'), forward = [], backward = [], bad = 0;
      for (var i = 0; i < 8; i++) { var done = waitEnd(); c.next(); await done; var s = align(el); forward.push(s.label); if (s.off > 1) bad++; }
      for (var j = 0; j < 8; j++) { done = waitEnd(); c.prev(); await done; s = align(el); backward.push(s.label); if (s.off > 1) bad++; }
      return { forward: forward.join(), backward: backward.join(), bad: bad };`);

    t.check(
      'with infinite the slides go round, both ways, each one lined up',
      laps.forward === '1,2,3,4,5,0,1,2' && laps.backward === '1,0,5,4,3,2,1,0' && laps.bad === 0,
      JSON.stringify(laps)
    );

    await load();
    const infiniteGoTo = await run(`
      var c = make('a', { infinite: true }, function (i) { log.cb.push(i); });
      var el = document.getElementById('a');
      var done = waitEnd(); c.goTo(4); await done;
      var one = align(el);
      for (var i = 0; i < 2; i++) { done = waitEnd(); c.next(); await done; }
      done = waitEnd(); c.goTo(2); await done;
      return { one: one, two: align(el), cb: log.cb, events: log.events };`);

    t.check(
      'with infinite, goTo() slides to the slide, with carousel.slide and carousel.slide.end',
      aligned(infiniteGoTo.one) &&
        infiniteGoTo.one.label === '4' &&
        aligned(infiniteGoTo.two) &&
        infiniteGoTo.two.label === '2' &&
        infiniteGoTo.cb.join() === '4,5,0,2' &&
        infiniteGoTo.events.slide === 4,
      JSON.stringify(infiniteGoTo)
    );

    // ---------------------------------------------------------------- autoplay
    await load();
    const stopped = await run(`
      var c = make('a', { autoplay: true, autoplaySpeed: 600 });
      await sleep(250); c.autoplay(false);
      await sleep(1700);
      return align(document.getElementById('a'));`);

    t.check(
      'autoplay can be stopped before its first slide (the original could not)',
      stopped.label === '0' && aligned(stopped),
      JSON.stringify(stopped)
    );

    await load();
    const interrupted = await run(`
      var c = make('a', { autoplay: true, autoplaySpeed: 600 });
      await sleep(250);
      var done = waitEnd(); c.next(); await done;
      await sleep(1800);
      return align(document.getElementById('a'));`);

    t.check(
      'using the carousel stops autoplay, also in the first interval',
      interrupted.label === '1' && aligned(interrupted),
      JSON.stringify(interrupted)
    );

    await load();
    const running = await run(`
      var done = waitEnd(2);
      make('a', { autoplay: true, autoplaySpeed: 600 });
      await done;
      return { shows: align(document.getElementById('a')), next: log.events.next || 0 };`);

    t.check(
      'autoplay moves on by itself, every autoplaySpeed, without carousel.next',
      running.shows.label === '2' && aligned(running.shows) && running.next === 0,
      JSON.stringify(running)
    );

    await load();
    const direction = await run(`
      var c = make('a', { infinite: true, autoplaySpeed: 600 });
      var done = waitEnd(); c.prev(); await done;
      var back = align(document.getElementById('a'));
      done = waitEnd(); c.autoplay(true); await done;
      return { back: back, then: align(document.getElementById('a')) };`);

    t.check(
      'with infinite, autoplay goes forward, also after prev() (the original went on backwards)',
      direction.back.label === '5' && direction.then.label === '0' && aligned(direction.then),
      JSON.stringify(direction)
    );

    // ---------------------------------------------------------------- swipe, with touch events
    await load();
    const swiped = await run(`
      var c = make('a', { touch: true }, function (i) { log.cb.push(i); });
      var ul = document.querySelector('#a ul');
      var done = waitEnd(); swipe(ul, -160); await done;
      var one = align(document.getElementById('a'));
      swipe(ul, 60);                       // too short
      await sleep(400);
      var short = align(document.getElementById('a'));
      var events = JSON.stringify(log.events);
      done = waitEnd(); swipe(ul, 160); await done;
      return { one: one, short: short, back: align(document.getElementById('a')), events: events, cb: log.cb };`);

    t.check(
      'a swipe of more than 100px changes the slide once, a short one snaps back, and one to the right goes back',
      aligned(swiped.one) &&
        swiped.one.label === '1' &&
        aligned(swiped.short) &&
        swiped.short.label === '1' &&
        aligned(swiped.back) &&
        swiped.back.label === '0' &&
        swiped.cb.join() === '1,0' &&
        JSON.parse(swiped.events).slide === 1,
      JSON.stringify(swiped)
    );

    await load();
    const edges = await run(`
      var c = make('a', { touch: true });
      var ul = document.querySelector('#a ul');
      swipe(ul, 160); await sleep(400);
      var first = align(document.getElementById('a'));
      var done = waitEnd(); c.goTo(5); await done;
      swipe(ul, -160); await sleep(400);
      return { first: first, last: align(document.getElementById('a')), events: log.events };`);

    t.check(
      'a swipe past the first or last slide snaps back',
      aligned(edges.first) &&
        edges.first.label === '0' &&
        aligned(edges.last) &&
        edges.last.label === '5' &&
        edges.events.next === undefined,
      JSON.stringify(edges)
    );

    await load();
    const infiniteSwipe = await run(`
      make('a', { touch: true, infinite: true });
      var ul = document.querySelector('#a ul');
      var out = [];
      for (var i = 0; i < 7; i++) { var done = waitEnd(); swipe(ul, -160); await done; var s = align(document.getElementById('a')); out.push(s.label + (s.off > 1 ? '?' : '')); }
      return out.join();`);

    t.check(
      'with infinite, a swipe goes from the last slide to the first, each one lined up',
      infiniteSwipe === '1,2,3,4,5,0,1',
      infiniteSwipe
    );

    await load();
    const noTouch = await run(`
      var el = document.getElementById('auto');   // data-carousel="dots:true:touch:false"
      swipe(el.querySelector('ul'), -160);
      await sleep(600);
      return align(el);`);

    t.check(
      'touch:false in data-carousel does not turn swipe on (the original read the string "false" as true)',
      noTouch.label === '0' && aligned(noTouch),
      JSON.stringify(noTouch)
    );

    // ---------------------------------------------------------------- keys
    await load();
    const keys = await run(`
      var a = make('a', { arrowKeys: true }), b = make('b', { arrowKeys: true });
      document.getElementById('b').focus();
      var done = waitEnd(); key(39); await done;
      var second = [a.currentSlideIndex, b.currentSlideIndex];
      a.destroy();
      document.getElementById('b').focus();
      done = waitEnd(); key(39); await done;
      var third = b.currentSlideIndex;
      b.destroy(); b.init();
      document.getElementById('b').focus();
      done = waitEnd(); key(39); await done;
      return { second: second, third: third, after: b.currentSlideIndex, shows: align(document.getElementById('b')) };`);

    t.check(
      'the arrow keys move only the carousel that has the focus, once, also after another is destroyed and after init() again',
      keys.second.join() === '0,1' && keys.third === 2 && keys.after === 1 && aligned(keys.shows),
      JSON.stringify(keys)
    );

    // ---------------------------------------------------------------- start, stop
    await load();
    const lifecycle = await run(`
      var el = document.getElementById('a'), html = el.innerHTML, out = {};
      var c = new ML.Carousel(el, { nav: false, dots: true });
      c.destroy();                                                   // before init()
      c.init(); c.init();                                            // twice
      out.viewers = el.querySelectorAll('.carousel-viewer').length;
      out.navs = el.querySelectorAll('.carousel-nav').length;
      out.dots = el.querySelectorAll('.carousel-dots').length;
      var done = waitEnd(); c.goTo(3); await done;
      c.destroy(); c.destroy();                                      // twice
      out.restored = el.innerHTML === html;
      c.init();
      out.again = align(el);
      var d = new ML.Carousel(document.getElementById('b'), { autoplay: true, autoplaySpeed: 600 });
      d.init(); await sleep(250); d.destroy();                       // with the first autoplay timer pending
      await sleep(900);
      out.afterDestroy = document.getElementById('b').innerHTML.length > 0;
      return out;`);

    t.check(
      'init() twice builds one carousel, destroy() twice and before init() do nothing, destroy() puts the markup back, and init() can start again',
      lifecycle.viewers === 1 &&
        lifecycle.navs === 0 &&
        lifecycle.dots === 1 &&
        lifecycle.restored &&
        lifecycle.again.label === '0' &&
        aligned(lifecycle.again) &&
        lifecycle.afterDestroy,
      JSON.stringify(lifecycle)
    );

    const errors = browser.exceptions();

    t.check('no uncaught exceptions on the page', errors.length === 0, errors.join(' | '));
  } finally {
    rmSync(page.dir, { recursive: true, force: true });
  }
}
