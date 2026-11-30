// Dropdown in a real browser: the height of the menu, and clicking it for real. jsdom has no layout, so it cannot
// tell: the menu used to be sized from a position on the page, and was too short on a page that was scrolled.
// Runs the BUILT bundle and CSS.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const name = 'dropdown (real browser)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

// A select 900px down a page that is 3000px tall, in normal flow: nothing on the page is positioned, so the
// offsetParent of the dropdown is <body> and its offsetTop is its position on the page, as on most pages.
function writePage(dist) {
  const dir = mkdtempSync(join(tmpdir(), 'myjs-dropdown-'));
  const css = pathToFileURL(join(dist, 'css', 'dropdown.css')).href;
  const js = pathToFileURL(join(dist, 'global', 'dropdown.js')).href;
  const options = MONTHS.map((month, i) => `<option value="${i + 1}">${month}</option>`).join('');

  writeFileSync(
    join(dir, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>
      body { margin: 0; height: 3000px; font: 14px sans-serif }
      .dropdown-link { padding: 2px 24px 2px 6px; border: 1px solid #999; background: #fff }
      .dropdown-menu { border: 1px solid #999; background: #fff }
      .dropdown-menu li a { padding: 2px 24px 2px 6px; color: #000 }
    </style></head><body>
    <div style="height:900px"></div>
    <div style="margin-left:100px"><select id="s" name="s">${options}</select></div>
    <script src="${js}"></script>
    </body></html>`
  );

  return { dir, url: pathToFileURL(join(dir, 'index.html')).href };
}

/** Opens the menu, and reports how tall it is and how much room there is for it. */
const open = `(function () {
  var d = document.querySelector('.dropdown'), link = d.querySelector('.dropdown-link'), menu = d.querySelector('.dropdown-menu');
  link.click();
  var room = innerHeight - d.getBoundingClientRect().top - link.offsetHeight - 20;
  var rect = menu.getBoundingClientRect();
  // clientHeight, not offsetHeight: the room and scrollHeight do not include the border.
  return JSON.stringify({ room: room, height: menu.clientHeight, content: menu.scrollHeight, bottom: rect.bottom, windowHeight: innerHeight, top: d.getBoundingClientRect().top });
})()`;

export async function run(browser, t) {
  const page = writePage(t.dist);

  try {
    await browser.resize(1000, 700);

    // Scrolled so that the dropdown is at y 500, 300 and 100 in the window.
    for (const scroll of [400, 600, 800]) {
      await browser.navigate(page.url);
      await browser.evaluate(`window.scrollTo(0, ${scroll})`);
      await sleep(100);
      const r = JSON.parse(await browser.evaluate(open));
      const expected = Math.min(r.room, r.content);

      t.check(
        `with the page scrolled ${scroll}px the menu is as tall as the room below it in the window, or all of its options`,
        Math.abs(r.height - expected) <= 1 && r.bottom <= r.windowHeight,
        JSON.stringify(r)
      );
    }

    // Clicking for real: the browser finds the elements, so the menu has to be on top and clickable.
    await browser.navigate(page.url);
    await browser.evaluate('window.scrollTo(0, 600)');
    await sleep(100);

    const center = (selector) =>
      `(function () { var r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`;
    const link = JSON.parse(await browser.evaluate(center('.dropdown-link')));

    await browser.mouseClick(link.x, link.y);
    await sleep(100);
    const opened = await browser.evaluate(`document.querySelector('.dropdown').classList.contains('active')`);

    const march = JSON.parse(await browser.evaluate(center('li[data-value="3"] a')));

    await browser.mouseClick(march.x, march.y);
    await sleep(100);
    const state = JSON.parse(
      await browser.evaluate(
        `JSON.stringify({ value: document.getElementById('s').value, shown: document.querySelector('.dropdown-link').textContent, open: document.querySelector('.dropdown').classList.contains('active') })`
      )
    );

    t.check('a real click on the link opens the menu', opened === true);
    t.check(
      'a real click on an option chooses it, and closes the menu',
      state.value === '3' && state.shown === 'March' && state.open === false,
      JSON.stringify(state)
    );

    const errors = browser.exceptions();

    t.check('no uncaught exceptions on the page', errors.length === 0, errors.join(' | '));
  } finally {
    rmSync(page.dir, { recursive: true, force: true });
  }
}
