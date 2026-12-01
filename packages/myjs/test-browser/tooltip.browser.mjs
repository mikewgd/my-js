// Tooltip in a real browser: where it goes, and whether it fits, which jsdom cannot tell. Runs the BUILT
// bundle and CSS. The expected values were first measured on the original code in Chrome: see the Tooltip
// section of MIGRATION.md for what that found (a page that froze, 2 unique ids out of 30, ...).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const name = 'tooltip (real browser)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Links at fixed places on a page that is much taller than the window, and one tooltip they share.
const TIPS = [
  ['center', 450, 300],
  ['edge', 930, 300],
  ['mid', 450, 900],
  ['topleft', 4, 4]
];

function writePage(dist) {
  const dir = mkdtempSync(join(tmpdir(), 'myjs-tooltip-'));
  const css = pathToFileURL(join(dist, 'css', 'tooltip.css')).href;
  const js = pathToFileURL(join(dist, 'global', 'tooltip.js')).href;
  const links = TIPS.map(
    ([id, x, y]) =>
      `<a id="${id}" href="#" rel="t1" data-tooltip="" style="position:absolute;left:${x}px;top:${y}px">${id}</a>`
  ).join('\n');

  writeFileSync(
    join(dir, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>
      body { margin: 0; height: 3200px; font: 14px sans-serif }
      .tooltip-content { padding: 8px; background: #fff; border: 2px solid #ccc }
      .tooltip:after { background: #fff; border: 2px solid #ccc }
      .tooltip p { margin: 0 }
    </style></head><body>
    ${links}
    <a id="withicon" href="#" rel="t1" data-tooltip="" style="position:absolute;left:300px;top:500px">some words <i id="icon" style="display:inline-block;width:24px;height:16px;background:#ccc"></i></a>
    <div class="tooltip" id="t1"><div class="tooltip-content"><p>Hello, I am a tooltip with some text.</p></div></div>
    <script src="${js}"></script>
    <script>window.tooltips = new ML.Tooltip(); window.tooltips.init();</script>
    </body></html>`
  );

  return { dir, url: pathToFileURL(join(dir, 'index.html')).href };
}

/** Hovers a link with these `data-tooltip` options, and reports where the tooltip ended up. */
const hover = (id, options) => `(function () {
  var tip = document.getElementById('${id}');
  tip.setAttribute('data-tooltip', '${options}');
  window.__opened = 0;
  tip.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  var tooltip = document.getElementById('t1');
  var a = tip.getBoundingClientRect();
  var b = tooltip.getBoundingClientRect();
  var box = function (r) { return [r.left, r.top, r.right, r.bottom]; };
  return JSON.stringify({
    align: (tooltip.className.match(/tooltip-(\\w+)-align/) || [])[1],
    active: tooltip.classList.contains('active'),
    width: b.width, tip: box(a), tooltip: box(b), opened: window.__opened,
    inWindow: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight
  });
})()`;

export async function run(browser, t) {
  const page = writePage(t.dist);

  const load = async () => {
    await browser.navigate(page.url);
    await browser.evaluate(
      `window.__opened = 0; document.addEventListener('tooltip.opened', function () { window.__opened++; });`
    );
  };

  const show = async (id, options) => {
    const result = await browser.guarded(hover(id, options));

    return result.hung ? { hung: true } : { hung: false, ...JSON.parse(result.value) };
  };

  try {
    await browser.resize(1000, 700);
    await load();

    // The four alignments: the tooltip sits beside the link, the arrow's width (7px) away.
    for (const align of ['right', 'left', 'top', 'bottom']) {
      const r = await show('center', `align:${align}`);
      const [tl, tt, tr, tb] = r.tip;
      const [ol, ot, or, ob] = r.tooltip;
      const gap = { right: ol - tr, left: tl - or, top: tt - ob, bottom: ot - tb }[align];
      const centered =
        align === 'top' || align === 'bottom'
          ? Math.abs((ol + or) / 2 - (tl + tr) / 2) <= 1
          : Math.abs((ot + ob) / 2 - (tt + tb) / 2) <= 8;

      t.check(
        `align:${align} puts the tooltip beside the link, 7px away, centered`,
        r.align === align && Math.abs(gap - 7) <= 1 && centered,
        JSON.stringify(r)
      );
    }

    const wide = await show('center', 'width:300');
    t.check('width:300 makes the tooltip 300px wide', wide.width === 300, `width ${wide.width}`);

    // smart: keeps the tooltip in the window
    const fits = await show('center', 'smart:true');
    t.check(
      'smart leaves a tooltip that fits where it is, and fires tooltip.opened once',
      fits.align === 'right' && fits.inWindow && fits.opened === 1,
      JSON.stringify(fits)
    );

    await load();
    const edge = await show('edge', 'align:right');
    t.check(
      'without smart, a tooltip at the edge of the window overflows it',
      edge.inWindow === false,
      JSON.stringify(edge)
    );

    await load();
    const flipped = await show('edge', 'smart:true');
    t.check(
      'smart moves a tooltip at the right edge to the left, inside the window, firing tooltip.opened once',
      flipped.align === 'left' && flipped.inWindow && flipped.opened === 1,
      JSON.stringify(flipped)
    );

    await load();
    const off = await show('edge', 'smart:false');
    t.check(
      'smart:false is read as false (the original read it as true)',
      off.hung === false && off.align === 'right' && off.inWindow === false,
      JSON.stringify(off)
    );

    // The original froze the page here: it compared the position on the page with the window, so once the
    // page was scrolled the tooltip seemed to collide on every side.
    // The link is at y 900 on the page. At 300 and 600 it is well inside the window, so right fits. At 900 it is
    // at the very top edge, where a tooltip centered on it would stick out above: only bottom fits.
    for (const [scroll, expected] of [
      [300, 'right'],
      [600, 'right'],
      [900, 'bottom']
    ]) {
      await load();
      await browser.evaluate(`window.scrollTo(0, ${scroll})`);
      await sleep(100);
      const r = await show('mid', 'smart:true');

      t.check(
        `smart works with the page scrolled ${scroll}px (${expected}), and does not hang`,
        r.hung === false && r.align === expected && r.inWindow && r.opened === 1,
        JSON.stringify(r)
      );
    }

    await load();
    await browser.evaluate('window.scrollTo(0, 890)');
    await sleep(100);
    const top = await show('mid', 'smart:true:align:top');
    t.check(
      'smart moves a tooltip that would be above the top of a scrolled window',
      top.hung === false && top.align !== 'top' && top.inWindow,
      JSON.stringify(top)
    );

    // The original froze here too: it tried the alignments for ever.
    await load();
    await browser.resize(200, 150);
    await sleep(100);
    const none = await show('topleft', 'smart:true:width:400');
    t.check(
      'smart gives up, instead of hanging, when nothing fits',
      none.hung === false && none.active && none.opened === 1,
      JSON.stringify(none)
    );
    await browser.resize(1000, 700);

    // Real pointer movement, so the browser does its own hit-testing for mouseover and mouseout.
    await load();
    const center = JSON.parse(
      await browser.evaluate(
        `(function () { var r = document.getElementById('center').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`
      )
    );

    await browser.mouseMove(center.x, center.y);
    await sleep(150);
    const opened = await browser.evaluate(`document.getElementById('t1').classList.contains('active')`);
    await browser.mouseMove(5, 650);
    await sleep(150);
    const closed = await browser.evaluate(`!document.getElementById('t1').classList.contains('active')`);
    t.check(
      'moving the real mouse over the link opens the tooltip, and away from it closes it',
      opened === true && closed === true,
      `opened ${opened}, closed ${closed}`
    );

    // An icon inside the link: the `rel` and `data-tooltip` are read from the link, and moving between the parts of the
    // link does not close the tooltip and open it again. (It used to throw, because the icon has neither.)
    await load();
    const spots = JSON.parse(
      await browser.evaluate(
        `(function () { var i = document.getElementById('icon').getBoundingClientRect(), a = document.getElementById('withicon').getBoundingClientRect(); return JSON.stringify({ iconX: i.left + i.width / 2, iconY: i.top + i.height / 2, textX: a.left + 4, textY: a.top + a.height / 2 }); })()`
      )
    );
    const state = async () =>
      JSON.parse(
        await browser.evaluate(
          `JSON.stringify({ active: document.getElementById('t1').classList.contains('active'), opened: window.__opened })`
        )
      );

    await browser.mouseMove(spots.iconX, spots.iconY);
    await sleep(150);
    const onIcon = await state();
    await browser.mouseMove(spots.textX, spots.textY);
    await sleep(150);
    const onText = await state();
    await browser.mouseMove(5, 650);
    await sleep(150);
    const away = await state();

    t.check(
      'the real mouse over an icon inside the link opens the tooltip once, keeps it open over the rest of the link, and closes it away from it',
      onIcon.active && onIcon.opened === 1 && onText.active && onText.opened === 1 && !away.active,
      JSON.stringify({ onIcon, onText, away })
    );

    // Tooltips made from a title: the original gave 30 of them 2 ids, because it used the time in ms.
    await load();
    const unique = await browser.evaluate(`(function () {
      var tips = document.querySelectorAll('a[data-tooltip]');
      for (var i = 0; i < tips.length; i++) { tips[i].removeAttribute('data-tooltip'); }
      document.getElementById('t1').parentNode.removeChild(document.getElementById('t1'));
      for (var n = 0; n < 30; n++) {
        var a = document.createElement('a');
        a.href = '#'; a.title = 'Tip ' + n; a.setAttribute('data-tooltip', '');
        document.body.appendChild(a);
      }
      new ML.Tooltip().init();
      var ids = [].map.call(document.querySelectorAll('.tooltip'), function (el) { return el.id; });
      return ids.filter(function (id, i) { return ids.indexOf(id) === i; }).length + '/' + ids.length;
    })()`);
    t.check('30 tooltips made from titles in one init() get 30 different ids', unique === '30/30', unique);

    const errors = browser.exceptions();
    t.check('no uncaught exceptions on the page', errors.length === 0, errors.join(' | '));
  } finally {
    rmSync(page.dir, { recursive: true, force: true });
  }
}
