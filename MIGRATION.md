# Migration plan

Rearchitecture of `my-js`: from a Jekyll + gulp 3 site with ES5 scripts to a monorepo with a
TypeScript library (ES5 output, IE10+) and a Starlight docs site.

This file is the record of the port (the decisions, and what changed from the old code) and the cutover checklist.

- **Branch:** all of this was done on `rearchitect`, and merged into `main`, the default branch, on 2026-12-01 (PR #15,
  merge commit `6fec6c7`). Until then `main` held the old Jekyll site.
- **Old code:** kept in `legacy/` while it was ported, and deleted on 2026-11-30. It is in git: the tag
  `legacy-reference` (commit `9d8c8b3`) points at the last commit that has it
  (`git show legacy-reference:legacy/_source/js/raw/carousel.js`), and so does the history of `main`.

## Where things stand

**Done and verified** (`npm run check` and `npm run build` both pass from a clean checkout):

- Monorepo, workspaces, toolchain: typecheck, lint, tests, ES5 build, output verification, smoke test.
- Core helpers: all of `globals.js` is ported into modules (see [Core helpers](#core-helpers)). **2026-11-30:** the old
  `ML.*` and `ML.El.*` names are gone from the script build, which now holds the classes and nothing else, and
  each single-component bundle is about 2 to 3.5 kB (minified) smaller for it (Ajax 6.9 to 3.7, Modal 7.0 to 3.9).
- **Modal ported end to end as the reference example**: TypeScript class, SCSS, unit tests, a smoke
  scenario against the built bundle, a docs page with a live demo, and a generated API page.
- **Ajax**, **Breakpoints**, **Animate**, **Dropdown**, **Tooltip** and **Carousel** ported the same way. Ajax, Breakpoints
  and Animate have no SCSS (no styles). Quirks: see [Known quirks](#known-quirks-backlog). That is every component
  that had code in the old site: 7 of 7.
- Docs site (Starlight + TypeDoc) building, with the built library served to the demos.
- **Components and utilities** (2026-11-30): a component has markup or CSS (Modal, Dropdown, Tooltip, Carousel); a
  utility is behavior only (Ajax, Animate, Breakpoints). Each has its own source folder, docs folder and sidebar
  group; the core functions are the helpers (a guide page, and the API reference). See decision 12.
- An **Enhancements** checklist (`- [ ]` not built, `- [x]` built) on every component and utility page, and on the Helpers page, holds the ideas
  that are not built.

**Not done:**

- Cutover (redirects, Netlify settings, branch cleanup).

**Not verified:** nothing here has run in a real IE10. See [Testing in IE10](#testing-in-ie10).

## Layout

```
package.json, netlify.toml, .nvmrc     workspaces root; Netlify builds `npm run build`
packages/myjs/                         the library, @mikewgd/myjs (private for now)
  src/core/{utils,dom}/                the helpers, one concern per file
  src/components/<name>/               a component: index.ts, <name>.ts, global.ts, <name>.scss
  src/utilities/<name>/                a utility: index.ts, <name>.ts, global.ts (no CSS)
  src/global/install.ts                the `window.ML` object for classic <script> builds
  src/index.ts                         ESM entry: one line per component or utility
  scripts/                             build.mjs, smoke.mjs
  test/                                vitest (jsdom), mirrors src/
apps/docs/                             Starlight site
  src/content/docs/components/*.mdx    one page per component
  src/content/docs/utilities/*.mdx     one page per utility
  src/content/docs/guides/             Getting started, Helpers
  src/demos/<name>.{html,js}           demo source, both run AND shown on the page
  src/styles/demo.css                  all demo theming (the library ships structure only)
  integrations/myjs-assets.mjs         serves/copies packages/myjs/dist at /myjs/{js,css}
```

Build output goes to `packages/myjs/dist/` (`types/`, `esm/`, `global/`, `css/`, `manifest.json`),
all gitignored.

## Commands

Run from the repo root.

| Command | What it does |
| --- | --- |
| `npm run dev` | rebuild the library on change and run the docs dev server |
| `npm run check` | typecheck, lint, tests, library build, ES5 check + smoke test. Run before committing |
| `npm run build` | library, then docs site (`apps/docs/dist`) |
| `npm run test:browser` | tests that need a real browser (layout, scrolling), in Chrome, against the built library. Needs Chrome and skips without it; run `npm run build:lib` first. Not part of `check`. `npm run test:browser -- carousel` runs only the suites with that in their file name |
| `npm run test:watch -w @mikewgd/myjs` | vitest in watch mode |

## Decisions, and why

 1. **Monorepo, same repo, branch.** One repo so demos always run the current code; a branch so `main`
    kept working (it held the old site) until the rewrite was merged. GitHub repo renames redirect, so a rename can
    happen at cutover.
 2. **TypeScript only checks types; Babel produces the ES5.** `target: ES5` was removed in TypeScript 7
    (`error TS5108`) and is deprecated in 6.0 (needs `ignoreDeprecations`). So `tsc` runs with
    `target: ES2015` and emits only `.d.ts` files, and Babel (`@babel/preset-env`, targets from
    `browserslist`) lowers syntax. This was checked against the real packages, not assumed.
 3. **TypeScript is pinned to** `~6.0.3`**.** As of 2026-11-17, `typescript-eslint` (`<6.1.0`) and TypeDoc
    (up to `6.0.x`) cannot use TypeScript 7. Revisit when they do; nothing in our config depends on the
    removed option, so the move should be a version bump (untested).
 4. **Syntax is free, runtime APIs are not.** Write ES2015+ (classes, arrows, `let`/`const`, template
    strings, `for...of`, object spread, rest parameters); Babel lowers it. The one exception is spread that
    compiles to `concat` (array literals, and calls with other arguments): it is a lint error, because it is
    only right for real arrays (see [Spread](#spread)). The API surface is ES5 + DOM, enforced by lint and
    **not** by TypeScript (see [IE10: rules and their limits](#ie10-rules-and-their-limits)), so `Promise`,
    `Map`, `Object.assign`, `Array.from` etc. are lint errors.
 5. **The global** `ML` **is a build artifact, not how source is written.** Source is ES modules. Each
    component has a 3-line `global.ts` that calls `installGlobals({ Name })`. The build finds them, so
    adding a component never touches the build.
 6. **Polyfills are internal ponyfills, not patches of** `window`**.** E.g. `customEventTrigger` feature-detects
    `CustomEvent` instead of replacing it. `src/core` must not assign to `window` at import time
    (a test enforces it).
 7. **Port 1:1 first.** Keep old function names and behavior while porting. Renaming and fixing come after,
    recorded in [Known quirks](#known-quirks-backlog). (The port is finished: since 2026-11-30 the old names are
    free to change, see decision 11.)
 8. **Old bundle file names are kept** (`ajax`, `animate`, `breakpoints`, `carousel`, `modal`, `tooltip`) so
    existing `<script src=".../modal.js">` tags keep working. **One exception, decided 2026-11-24:** the old
    `select` bundle is now `dropdown`, named after its class `ML.Dropdown`. So `select.js` URLs stop working;
    if old script URLs are redirected at cutover, add `select.js` -> `dropdown.js`.
 9. **Docs: Starlight + TypeDoc, no CMS.** Pages are MDX in the repo. Netlify CMS only edited Jekyll
    front matter, so it goes away.
10. **npm publish is a later step.** `@mikewgd/myjs` is `private` but already has `exports`, `types` and
    `files`, so publishing is a small change later. See [Later](#later).
11. **The old library is overwritten, not kept alive (2026-11-30).** The `ML.*` and `ML.El.*` compatibility layer
    (`src/global/compat.ts`) is removed. The module build is the primary API (`import { Modal }`); the script build
    exposes the same classes under one global, `ML` (`new ML.Modal()`), and nothing else. The name `ML` stays for
    now; it can be renamed any time before publishing. One consequence: the Dropdown used to call the handlers it
    found in the `evt()` registry, which a script page could no longer reach, so it now fires a real `change`
    event on the `<select>`.
12. **Components, utilities and helpers (2026-11-30).** A *component* has markup or CSS, and lives in
    `src/components/<name>/` with its page in `docs/components/`. A *utility* is behavior only, with no CSS, and lives
    in `src/utilities/<name>/` with its page in `docs/utilities/`. A *helper* is a function in `src/core`, with no
    page of its own: the generated API reference lists it, and the Helpers guide groups them. The build finds both
    folders; `test/architecture.test.ts` checks a utility has no stylesheet and that every page is in its own group.
    A name cannot be in both, because the bundles are named after them. A new non-UI class goes in
    `src/utilities/`, the same way.

## Adding a component or utility

`src/components/modal/` is the reference. A component has markup or CSS; a utility is behavior only, with no
`.scss` (decision 12). For `<name>` in `src/<group>/`:

 1. **Create** `src/<group>/<name>/<name>.ts`**.** A class with typed options. Bind handlers as arrow-function
    properties (one stable reference each) so `removeEvt` works. Write TSDoc: `@param name - text`, no `{Type}`;
    `@example` titles must be plain text (TypeDoc warns on backticks in the first line). The constructor holds the
    settings, `init()` reads the page and builds, `destroy()` undoes `init()` (see Conventions in `CLAUDE.md`).
 2. **Add** `index.ts` (re-export the class and its option/event types) and `global.ts`
    (`installGlobals({ Name })`). Anything that runs at load time (starting itself, as Breakpoints does, or starting
    the `[data-carousel]` elements) goes in `global.ts`, **never** at import time in `<name>.ts`.
 3. **Add one line to** `src/index.ts`**.**
 4. **CSS (a component):** `<name>.scss` next to the code. Structure only: positioning, show/hide. Colors, sizes
    and spacing go into `apps/docs/src/styles/demo.css`.
 5. **Helpers:** use the ones in `src/core` (check first). A helper two things need goes in core, and is exported
    from `src/core/index.ts`.
 6. **Write tests** in `test/<group>/<name>.test.ts`. `test/architecture.test.ts` fails if `index.ts`, `global.ts`,
    the `src/index.ts` export or the docs page (`apps/docs/src/content/docs/<group>/<name>.mdx`) is missing, or if a
    utility has a stylesheet. The docs page is required as soon as the folder exists, so add a stub early. Anything
    that measures, scrolls or hit-tests also gets a suite in `test-browser/`.
 7. **Add a smoke scenario** for it in `scripts/smoke.mjs`. It runs against the built, minified
    bundles, which is what actually ships.
 8. **Docs:** see [Docs pages](#docs-pages).
 9. **Done when:** `npm run check` passes (ESLint wants a comment on every function and the class members in
    order, Prettier formats), the docs page works in a browser, and its Enhancements checklist says what is not built.

A thing to plan for: a component that scans the page in `init()` (like Modal) can only be initialized once per docs page.

## Core helpers

Ported helpers live in `src/core/` and are exported from `src/core/index.ts`. All of them are ported. They are in the
module build only: the script build has no `ML.El` (decision 11). The table keeps the legacy names for reference.

Added since (2026-11-30), because components repeated the same code: `ready` (three copies of the DOM-ready wait),
`assertElement` (two element checks, with different messages), `toInt`, `toBool` and `clamp` (the same option parsing
in four places), and `triggerEvent` (a plain event that bubbles, made with `createEvent` because IE10 has no
`new Event()`).

| Legacy | Suggested file | Notes |
| --- | --- | --- |
| `ML.isUndef` `isString` | `utils/types.ts` | done |
| `ML.isBool` `isNum` | `utils/types.ts` | done |
| `ML.bool` | `utils/convert.ts` | done |
| `ML.nodeArr` | `utils/array.ts` | done |
| `ML.parObj` | `utils/parse.ts` | done |
| `ML.urlParams` | `utils/url.ts` | done |
| `ML.extend` | `utils/object.ts` | done |
| `ML.windowDimen` | `dom/geometry.ts` | done |
| `El.$q` `$qAll` | `dom/query.ts` | done |
| `El.findParent` | `dom/query.ts` | done |
| `El.hasClass` `addClass` `removeClass` | `dom/classes.ts` | done |
| `El.toggleClass` | `dom/classes.ts` | done, see note 1 |
| `El.evt` `removeEvt` `customEventTrigger` `clicked` `Events` | `dom/events.ts` | done |
| `El.isBound` | `dom/events.ts` | done, see note 2 |
| `El.create` | `dom/elements.ts` | done |
| `El.clean` | `dom/elements.ts` | done |
| `El.data` | `dom/attributes.ts` | done |
| `El.getAttr` | `dom/attributes.ts` | done, see note 3 |
| `El.cssTransition` `cssTransform` `getStyle` `setStyles` | `dom/styles.ts` | done |
| `El.position` `dimens` `collides` | `dom/geometry.ts` | done |

1. `classList.toggle(name, force)`: IE10/11 ignore the second argument, so `toggleClass` is built from
   `hasClass` + `addClass`/`removeClass`. (The lint rule blocks the two-argument call.) It returns the
   new state; the legacy function returned nothing.
2. `isBound` compared against `Function.name`, which IE does not support, and the legacy `removeEvt`
   never removed registry entries, so it could report removed listeners as bound. The port's `removeEvt`
   now keeps `Events` accurate, and `isBound` compares the **function itself**. A string name is still
   accepted for old callers (`isBound(document, 'keydown', 'name')`), but it needs `Function.name`
   and so never matches in IE10. It returns a boolean; the legacy one returned the registry entry or
   `false`, and its only caller (carousel) just tested truthiness.
3. Legacy `getAttr(el, 'style')` returned the style object while everything else returned a string. The
   port returns a string for every attribute (`style` gives the attribute text). `getAttr` and `getStyle`
   also take an array and return a record; that form is new, and no legacy code uses it. Both are
   overloads, not a union return type, so `getStyle(el, 'margin-right').replace('px', '')` type-checks.
4. Parameter types: a helper that only needs `Element` APIs takes `Element`; one that needs `style` or
   `offset*` takes `HTMLElement`. Every type used by an exported signature is exported from
   `core/index.ts`, because TypeDoc warns otherwise.

## Dropped: radios, checkboxes and the placeholder polyfill

Decided 2026-11-30: nothing is ported. `input.js` and `radiocheck.js` were empty in the old site, and the old pages
(custom radio buttons and checkboxes, placeholder polyfill) were CSS only ("No JS needed"). The only JavaScript is on the
`ie67` branch, and it is IE6/7 code: it replaced each input with a `<span>` and the `checkbox.gif` and `radio.gif`
sprites, because those browsers had no `:checked` or `:focus`. IE10 has both, so CSS does the job, and IE10 has the
native `placeholder`. The pages were in the `legacy/` folder, which is gone (see the top of this file).

## Docs pages

A page for each component or utility lives in `apps/docs/src/content/docs/<group>/<name>.mdx`: `components/` for a
component, `utilities/` for a utility. Use `components/modal.mdx` and `src/demos/modal.*` as the template: a description
in the frontmatter, a short list of what it does, the Demo, the Settings, the Events, the Notes (limits that are not
fixed), the API link, and last the Enhancements checklist (`- [ ]` not built, `- [x]` built).

- The demo is `src/demos/<name>.html` and `<name>.js` (without `<script>` tags), rendered by `<Demo>`: it runs, and it
  is shown on the page.
- Every page loads `ml.js`. If the component has CSS, add its file to the page's frontmatter `head` (see
  `modal.mdx`); `myjs.css` is not loaded globally because `.dropdown` collides with Starlight's own.
- The API reference is regenerated on every docs build from the TSDoc in `src/index.ts`'s exports, and a page links to
  it as `/api/classes/<name>/`. Nothing to write by hand.
- Demo-only CSS goes in `src/styles/demo.css`, scoped under `.demo-stage` and themed with Starlight
  variables so it follows light and dark mode.
- Every docs build prints two warnings from Starlight/Astro (no optional `i18n` collection, no
  optional custom 404 entry). The build succeeds. Not checked: whether a fresh Starlight template
  prints the same.

## IE10: rules and their limits

What is enforced, and where it stops. Every row was checked with probe snippets (2026-11-23, TypeScript
6.0.3), not assumed: an earlier version of this table claimed the compiler caught ES2015 APIs, and it does not.

| Layer | Catches | Does **not** catch |
| --- | --- | --- |
| `tsconfig` `lib: ES5 + DOM` | nothing of this. TypeScript 6.0.3's `lib.dom.d.ts` includes the whole ES2015 lib, so `Object.assign`, `Array.from`, `Promise` and `Number.isNaN` all compile. They only error once `"DOM"` is removed from `lib`. | everything below |
| `eslint-plugin-compat` | Web globals and ES built-ins missing from `browserslist`: `Promise`, `Map`, `Symbol`, `Object.assign`, `Array.from`, and methods on **literals** (`[1].includes(1)`) | anything called directly in an `if (...)` condition (that is how `if (!Number.isNaN(x))` got through), methods on **variables** (`list.includes(x)`: it has no types), and DOM methods (`el.closest()`) |
| explicit lint rules (`eslint.config.js`) | `#private`, `classList.toggle(x, bool)`, `globalThis` (ES2020; found when it passed typecheck and lint), `new Event()`, `.remove()` with no arguments, spread that compiles to `concat` (see [Spread](#spread)), `closest`, `matches`, `dataset`, `append`, `prepend`, `replaceWith`, and every ES2015+ static and method name on the list (`Number.isNaN`, `Object.assign`, `.includes`, `.find`...), also inside `if (...)` | anything not on the list. Method names match on **any** object. `normalize`, `fill` and `repeat` are left off because IE10 has DOM members with those names |
| `es-check es5` + `--checkFeatures` | ES2015+ **syntax** in the output; some built-ins | partial: on a probe it missed `Object.assign` and `Array.from` |

When you hit another IE10 gap, add it to the explicit rules in `packages/myjs/eslint.config.js`.

Still only caught by review: `NodeList.forEach` and `Function.name`. Prefer an index loop over
`nodeArr(...)`, `parentNode.removeChild`, `document.createEvent`, and plain checks.

### Spread

Babel is told every iterable is an array (`iterableIsArray` in `scripts/build.mjs`), so the output needs no
`Symbol.iterator`. The price is that spread which compiles to `concat` is only right for real arrays. Checked
by compiling with the project's settings and running the result on a NodeList (2026-11-23):

| Form | Compiles to | On a NodeList |
| --- | --- | --- |
| `[...x]`, `[1, ...x]` | `[].concat(x)` | **silently wrong**: `[nodeList]`. Same for a string. |
| `f(0, ...x)`, `new C(0, ...x)` | `concat`, then `apply` | **silently wrong**: the NodeList is one argument |
| `f(...x)`, `new C(...x)` (lone) | `apply` | fine: `apply` accepts array-likes |
| `for (const n of x)` | an index loop | fine |
| `{ ...o }`, `(...rest) => ...`, `const [a, ...r] = array`, `[...arguments]` | helpers / `slice` | fine |

The lint rule bans the two wrong rows outright, so `[...a, b]` on a real array is an error too: write
`a.concat([b])`, or `nodeArr(x)` for an array-like. Nothing in `src` used any of them. Not tried: removing the
`iterableIsArray` assumption so Babel emits the full helpers.

## Testing in IE10

The unit tests run in jsdom, and the smoke test loads the built bundles in jsdom. **jsdom is not IE.**
They prove logic and wiring, not browser compatibility. The one IE-specific path covered is the
`CustomEvent` fallback (a test makes jsdom look like IE).

Options for real coverage, none set up yet:

- A hosted device cloud, if one still offers IE10 images (check before relying on it).
- A local Windows VM with IE10.
- A static ES5-only page that loads `dist/global/ml.min.js` plus a demo, opened by hand before releases.

Until then, treat "IE10 support" as "designed for it and statically checked", not "tested".

## Known quirks backlog

Found while reading the legacy code or porting Modal. **Kept as-is on purpose** unless marked
"fixed", per decision 7. Pin them with a test, then fix deliberately.

**Modal**

- `init()` calls `destroy()` first, so `modal.destroyed` fires on every `init()` (pinned by a test).
- `destroy()` while a modal is open leaves `js-modal-opened` on `<html>`.
- Clicking a child element of a `data-modal` link (a `<span>` inside the `<a>`) read `rel` from the
  child, found none, and `show('')` threw on the invalid selector `#` (verified against the built
  bundle in jsdom). The close button had the same fault: a click on an icon inside a `.modal-close` element did not
  close the modal. The link is read from `e.currentTarget` now, and a click anywhere inside a `.modal-close` element
  closes the modal. **(fixed 2026-11-30)**
- The overlay was `position: absolute; top: 0; height: 100%`, anchored to the top of the page. Verified
  in Chrome: with the page scrolled 450px it covered only the top 350px of an 800px window, and clicks
  below it did not close the modal. Now `position: fixed`. **(fixed)**
- Layering depends on where the markup is. A modal inside any ancestor that creates a stacking context
  (`z-index`, `transform`, `opacity` below 1, `isolation`) paints **under** the overlay, which is appended
  to `<body>`. Verified in Chrome on the docs site, where Starlight sets `isolation: isolate` on the page
  content. The docs demo moves its modals to `<body>`; the library does not. **Decided: no behavior
  change.** It is documented on the Modal page (Notes) instead.
- `z-index` is hardcoded to 1 (overlay) and 2 (modal), so a site header with a higher one (Starlight's
  is 10) is drawn above the overlay and is not dimmed. **Decided: leave as is, no Sass variables.** The
  legacy component CSS never used any, and the limit is documented on the Modal page.
- `show()` before `init()`, `hide()` before `init()`: legacy threw a `TypeError` in both. Now `show`
  throws a clear error and `hide` is a no-op. **(changed)**

**Ajax**

- The request is sent from the constructor, so there is no way to make an `Ajax` without sending it. Kept:
  existing pages call `new ML.Ajax({...})` and nothing else.
- `GET` ignored `data`. It was sent as the body, which XHR drops for `GET`, and never added to the URL. Since
  2026-11-30 it is added to the URL (`?` or `&`). **(fixed)**
- A string `data` was discarded (`typeof data !== 'object'`), although the old docs said `Object|String`. It is used as
  it is now (the encoded query string, without the `?`), and `data` is typed `object | string`. **(fixed)**
- `POST` with no `data` sends `''`, not `null` (`typeof null` is `'object'`).
- `headers` replaced the default `Content-type` instead of merging with it (`extend` is shallow), so any header
  removed it. They are added to it now, and a header with the same name, whatever the case, replaces it (two values
  for one name would be joined by `setRequestHeader`). **(fixed)**
- A URL that ended in `/` threw "Not a valid URL." (the check was `/[^/]+$/`), so `/api/users/` and `/` were
  rejected. Any URL that is not empty is accepted now. **(fixed)**
- A missing `url` now throws "Not a valid URL.". The original defaulted it to `null`, which passed the check
  (`/[^/]+$/.test(null)` tests the text "null") and requested the relative URL `null`. **(changed)**
- An unknown method silently becomes `GET`.
- `cors` sets `xhr.withCredentials`, which sends cookies, so the name promises more than it does. With a
  server that answers `Access-Control-Allow-Origin: *` it makes the request fail. Documented on the page.
- JSONP: with no `data` the URL is `...?&callback=name`; the `<script>` is never removed; the callback name
  is not encoded; a failure cannot be detected; `success` and `error` are never called.
- `ajax.xhr` was always `null`: it was assigned before `init()` created the XHR. Now it is the XHR (still
  `null` for JSONP). **(fixed)**
- The `readystatechange` listener was never removed, so `Events` kept every request for the life of the
  page. It is now removed when the request completes. **(fixed)**
- The `ActiveXObject` and `XDomainRequest` fallbacks (IE9 and older) are gone. **(dropped, dead code on
  IE10+.)** The "CORS is not supported." error stays, for a browser without `withCredentials`.
- **Not verified:** IE10 and IE11 are believed not to support `xhr.responseType = 'json'`, and the demos use it.
  If so, `xhr.response` is not parsed there. Check this before relying on `'json'` in IE.

**Breakpoints**

- Only `min-width` queries are read, and the number is taken as pixels, so `min-width: 50em` becomes
  `bp-50`. The range syntax `(width >= 768px)` (which Starlight's own CSS uses) is not read. Only the
  top-level `@media` rules of each sheet are scanned, so queries inside `@layer`, `@supports` or another
  `@media` are not seen. Kept; documented on the page.
- `ML.Breakpoints` is now a class, so `ML.Breakpoints()` called without `new` throws. The original only
  ever called it itself, at load. The script build still starts one instance when it loads (in
  `global.ts`), so pages that only listen for `switch` keep working. **(changed)**
- Two instances fire every event twice. Loading `breakpoints.js` and `ml.js` together starts two; the
  original had the same problem, with a copy of the code in each file.
- With no `min-width` query on the page, the original threw `TypeError: Cannot read properties of
  undefined (reading 'size')` while loading. It now has just `bp-0`. This mattered: `ml.js` starts
  Breakpoints, and the docs site has no `min-width` queries of its own. **(fixed)**
- The widths were sorted as text, so `1200` came before `576` and a 1300px window reported `bp-992`
  instead of `bp-1200`. Now sorted as numbers. Pages will see the correct name where they used to see a
  wrong one. **(fixed)**
- `debounce.resize` was not a debounce: the callback cancelled the id of the *latest* frame, not its own, so
  N resizes in one frame fired N-1 events. It now cancels the pending frame, giving one. **(fixed)**
- The CSS is read, and the first `switch` fired, when the DOM is ready, not when the script runs. The
  original read at script time and fired after 1 ms. On the docs site `ml.js` runs in `<head>` before the
  site's CSS, and the 1 ms event fired before the demo script had added its listener (measured in Chrome),
  so neither would have worked. A page whose script is at the end of `<body>` sees no difference. **(changed)**
- Added `destroy()`: the original had no way to stop. It removes the listeners and cancels what is
  pending; `init()` afterwards reads the CSS again. **(added)**
- `event.detail` is now a copy, so a listener that changes it cannot corrupt the comparison for the next
  event. (The original handed out its internal object.) **(fixed)**
- The original read each rule's `conditionText`, which IE10 is believed to lack, so it would have thrown there.
  The port reads `media.mediaText`. **Not verified** in IE. It also skips a stylesheet the browser will not
  let it read (cross-origin) instead of throwing.

**Animate**

- The settings given to the constructor were never used: `to()` always started from the defaults (checked: a
  constructor `{duration: 700}` finished as fast as the default). Now they are the defaults for every `to()`,
  and `to()` can override them per call. Pages that passed constructor settings and saw them ignored will now
  see them applied; the old demo's easing select had no effect for this reason. **(fixed)**
- The `delay` setting was accepted and never used. It is gone from the types, and passing it is still
  ignored. **(dropped)**
- An absolute target is eased from the value read on **every frame**, so the easing is applied to the
  distance that is left, not to the whole move: "linear" from 0 to 100 over 400 ms is at 97px after 200 ms.
  A relative target (`'+25'`) uses the start value and follows the curve exactly. Kept. Fixing it needs a
  decision about what two overlapping animations of the same property should do.
- Each `delay()` releases exactly one waiting `to()` and then holds the rest back again, so two `to()` calls
  after one `delay()` leave the second waiting until another `delay()` comes. Kept.
- Delays are counted from their own call, so they add up (`delay(1000)` then `delay(2000)` is one second
  apart). Kept; the original notes documented it.
- A negative number is relative, because the check is on the first character: `to({ left: -10 })` can never
  mean "to -10". Kept.
- Only px values and `opacity` work. Every other property is written as `<n>px`, so unitless ones such as
  `z-index` cannot be animated (from reading the code). Kept.
- Property names needed hyphens. The current value is read with `getPropertyValue`, which only knows the
  hyphenated name, so `marginLeft` read as NaN and nothing happened. A camelCase name is turned into the hyphenated one
  now, and the two spellings of one property are one property. **(fixed)**
- A property whose current value or target is not a number (`auto`, a typo) is skipped. The original wrote
  `NaNpx`, which the browser ignores, so the result is the same.
- A target like `'100px'` did nothing in the original (the subtraction gave NaN); it is now accepted.
  **(changed)**
- `new ML.Animate()` with no element threw `TypeError: Cannot read properties of undefined`. It now throws
  the usual "You can only animate a valid element on the page." **(fixed)**
- `to()` and `delay()` still return the instance, so calls chain. (A draft port had lost this, which broke
  the demo's sequence.) Overlapping animations still run independently, each with its own callback.
- Your own easing function is accepted; the original silently used `linear`. **(added)**
- A duration of 0 or less is treated as 1 ms; the original could compute a progress of NaN.
- `validateSettings` was a public, undocumented method on every instance, and `delayCount` was counted and
  never read. Both are gone. **(dropped)**
- There is no way to cancel an animation or the delay queue. Kept.

**Dropdown**

- `ML.Dropdown` is a plain function in the script build, as before: calling it converts the `<select>`s that
  are not converted yet, and the old demo's button does exactly that. It wraps one shared instance. The class
  is what the module build exports. (Calling the class without `new` would have broken the documented usage.)
- The marker class on a converted `<select>` is now `js-styled`; the original used `styled`. A `<select>` with the
  class `styled` used to be left alone: since 2026-11-30 it is converted like any other. CSS keyed on
  `select.styled` must change; the library's own CSS is updated. **(changed)**
- Converts when the DOM is ready, not when the script runs. The docs site loads `ml.js` in `<head>`, where
  there are no `<select>`s yet. **(changed)**
- An option value containing a double quote broke the markup (`data-value="a"b"`), because the `<li>`s were
  built from strings. They are now built with the DOM. The markup is otherwise identical, and a test pins it
  against the markup in the original docs. **(fixed)**
- Clicking the link of an empty `<select>` threw. **(fixed)**
- Added `destroy()`: it removes the custom selects and every listener, and gives the `<select>`s back. The
  `window` blur listener was also added again on every re-scan. **(added)**
- Handlers bound to the `<select>` with `evt()` **before** it was converted used to be called by hand for the custom
  select: with no arguments and no event, only the last of each type, never the ones bound later, and a `focus`
  or `blur` handler ran twice. The Dropdown found them in the `Events` registry. Since 2026-11-30 (decision 11)
  choosing a different option fires a **real `change` event on the `<select>`**, which bubbles, so any listener
  hears it once, with the event, whenever it was bound. `click`, `focus` and `blur` are no longer passed on:
  the browser's own `focus` and `blur` of the `<select>` still fire. **(changed)**
- The `<li>` of the current option has its whole `className` replaced when the menu opens, so it loses
  `disabled`. Kept.
- Clicking a disabled option does not close the menu. Kept.
- The width is measured once, when the custom select is created, so it is `1px` if the `<select>` is hidden or
  the styles are not loaded yet. Kept; documented.
- It removes the whitespace-only text nodes from the parent of the `<select>`. Kept.
- `optgroup`, multiple selection and keyboard access are not supported. Kept; documented.
- It converts **every** `<select>` on the page, and the CSS class names are generic (`.dropdown`, `.dropdown-link`,
  `.dropdown-menu`). On the docs site, which loads `ml.js` on every page, that converted Starlight's two theme-picker
  `<select>`s, and the all-in-one `myjs.css` made Starlight's own `<div class="dropdown">` (its mobile table of
  contents) 94px wide instead of 700px (both found in real Chrome). The site now marks the `<select>`s outside
  a demo as `system` first (a script before `ml.js` in `astro.config.mjs`), loads component CSS per page instead of
  `myjs.css`, and turns the table of contents off on the Dropdown page. The library itself is unchanged.
- Dead IE8 code is gone: `window.event`, the `preventDefault` check, and the `return false` of the listeners.
  **(dropped)**
- The `max-height` of the menu was `window height - div.offsetTop - link height - 20`, where `offsetTop` is the
  position on the **page**, not in the window. Scrolled down the page, the menu got shorter the further you
  scrolled: in real Chrome, 491px of room below the link at scroll 400 gave a 91px menu (4 of 12 rows), and at
  the bottom of a long page, one row. It is now measured in the window with `getBoundingClientRect()`.
  **(fixed)**

**Tooltip**

- `smart: true` could **freeze the page**. `collides` compared the tooltip's position on the page with
  rectangles the size of the window, so once the page was scrolled a little (300 to 900px, in real Chrome) the
  tooltip seemed to collide on every side, and the loop that tried the alignments never ended. Far down the
  page (2000px) it never collided, so smart did nothing. It also looped for ever when nothing fits. Now the
  position in the window is used, and the loop is bounded: each alignment once at the width asked for, again at
  the default width, then back to what was asked for. A touching edge now counts as fitting (it counted as a
  collision, from reading the code). **(fixed)**
- `data-tooltip="smart:false"` turned smart mode **on**: the options were never validated, so `"false"` stayed
  a string, and a string is truthy. This is what froze a page in jsdom too. They are validated now: numbers,
  booleans, `align` (case does not matter), and a value that is not valid becomes the default. **(fixed)**
- The settings given to the constructor were never used (`{width: 300}` gave 150px, and `{delay: true}` did not
  delay). They are now the defaults for every tooltip, and `data-tooltip` overrides them. **(fixed)**
- `tooltip.opened` was fired for every alignment that smart mode tried (twice for one move). It is fired once,
  after the tooltip is placed. **(fixed)**
- Tooltips made from a `title` got their id from `new Date().getTime()`, so elements made in the same
  millisecond shared one: 30 of them got **2** ids in Chrome, and all showed the first one's text. The ids are
  `MLTooltip-<n>`, from a counter. **(fixed)**
- The text of a `title` was put in as HTML, so a title with a tag in it made an element. It is text now.
  **(fixed)**
- The options a tooltip was shown with were stored on its element, as `MLTooltip`. Since 2026-11-30 they are kept in
  the class, and the `tooltip.opened` and `tooltip.closed` events carry them. A tooltip is closed with the options
  it was opened with, also if its link's `data-tooltip` changed in between. **(changed)**
- The documented `tooltips.show('unique-id1', {...})` threw, because `show` needs the link the tooltip is
  placed next to, not an id; and `show(link)` without options threw `Parameters must be objects.`. The docs
  now say the link, and the options are optional. **(changed)**
- Hovering an element **inside** the link (an icon) threw, because the `rel` and `data-tooltip` were read from
  the element under the mouse. They are read from the link now (`e.currentTarget`), and moving the mouse between
  the parts of one link neither closes nor reopens the tooltip (`relatedTarget`). **(fixed)** Modal had the same
  quirk, fixed too.
- Moving the mouse to another link while a delayed hide is waiting cancels the hide, so both tooltips stay
  open until the mouse leaves the second one, which closes every tooltip. Kept.
- `destroy()` now cancels a delayed hide that is waiting (the timer leaked), keeps the settings of the
  constructor for the next `init()`, and does not look for a tooltip for every link (the original threw for a
  link whose `rel` pointed nowhere, from reading the code). **(fixed)**
- An `init()` that throws, for an element with neither a `rel` nor a `title`, used to leave the titles of the
  tooltips it had already made taken. It gives them back. **(fixed)**
- `smart` only looks at the **window**. It does not know about a fixed header, a side navigation or anything
  else drawn over the page, so a tooltip can end up under it (the docs site's sidebar and header did this to the
  demo) or over it. Kept: the original documented the same. A tooltip that lives inside a stacking context (the
  Starlight content has `isolation: isolate`) is drawn under whatever is outside it, so the docs demo moves its
  tooltip to `<body>`. If it is wanted, an option naming the elements to avoid (a selector) can be added to
  the `fit()` step of `tooltip.ts`, which already tries each side.
- The vertical position of a `left` or `right` tooltip is `|height / 2 - top - linkHeight| - arrow`, which
  centers it on a link about 16px high (measured in Chrome: within 8px). Taller links are off. `left` uses a
  fixed `7` where `right` uses the size of the arrow, which is the same while the arrow is 7px. Kept.
- The documented `arrow` option never existed. Dropped.
- Mouse only: no keyboard or focus support. Kept; documented.

**Carousel**

All of this was measured on the original in Chrome, with the original's own CSS, before the port.

- Every slide added a `transitionend` listener to the list, and none were removed, so the callback, `complete()` and
  `carousel.slide.end` ran once for the first slide, twice for the second, three times for the third: 6 calls after
  three slides. The event also bubbles, so a transition of anything inside a slide (a hover effect on an image)
  ended the slide early. There is one listener now, and it only counts the `transform` of the list itself. **(fixed)**
- The carousel locked for ever (`animating` was never cleared) when a slide had nothing to move to: `goTo()` with the
  slide it is on, and a click on the dot of the slide that is showing. The guard in the dot handler read
  `self.animating` and `self.curr`, which do not exist. It also locks when the transition never runs, which is what
  a page that turns transitions off (`transition: none`, reduced motion) does. Now `goTo()` ignores the slide it is on and
  a slide that cannot move or has no transition finishes at once. A timer, the length of the transition and 500 ms,
  is the last resort when the event does not come. **(fixed)**
- `nav: false` threw from `init()` (`Cannot read properties of null (reading 'addEventListener')`): it bound the
  links it had not made. **(fixed)**
- `touch` was the one boolean that was never converted, so `data-carousel="touch:false"` (the string `"false"`)
  turned swipe on. **(fixed)**
- Autoplay: the id of the first timer was kept in a local variable, so `autoplay(false)`, and any `next()` or click, did
  not stop it: autoplay ran on every 2 s after the user had used the carousel in the first interval. `destroy()`
  in that interval left a timer that threw (`Cannot set properties of undefined`) when it fired. With `infinite`, autoplay
  went the way of the last move, so after `prev()` it moved backwards while the index went forward (it showed slide
  4 and said 0). **(fixed)**
- `init()` twice on one element built the viewer, the links and the dots twice. It now starts from scratch, and
  takes apart another `Carousel` that is running on the same element. **(fixed)**
- `destroy()` twice threw, `destroy()` before `init()` emptied the element (`innerHTML = null`), and
  `tabindex="0"` stayed on the element unless `arrowKeys` was on. The first two do nothing now, and the `tabindex` it
  found is put back. **(fixed)**
- Arrow keys: there was one `keydown` handler for the page, found by the name of its function, so after `destroy()` and
  `init()` the keys never worked again (the registry kept the name, because `destroy()` used `removeEventListener`
  and not `removeEvt`), and destroying the first of two carousels stopped the keys of the second. Every carousel
  listens for itself now, and answers when the focus is on it or inside it. **(fixed)**
- A swipe called `next()`, which slides, and then slid again: two `carousel.slide` and two `carousel.slide.end`
  events and two callbacks. One now. A touch that starts while a slide is moving is ignored. **(fixed)**
- The code for dragging with the mouse never ran: `mousedown` was never bound, and the document listeners were
  removed under the names `onmouseup` and `onmouseove`. Swipe is touch only. **(dropped)**
- The width and the gap are measured once, so after the window is resized the slides no longer line up (210 px off
  after 1000 px to 600 px, in Chrome). `destroy()` and `init()` measure again. Kept; documented.
- `current` and `goTo()` were not checked: `current: 10` with 6 slides showed blank space with no dot active, `goTo(99)`
  did the same, and `goTo('2')` made the index a string. Now `current` is limited to the last slide, and `goTo()` ignores
  what is not a slide, and a call while a slide is moving. **(fixed)**
- A slide was an `<li>` whose `className` was exactly `carousel-slide`, so a second class hid it from the carousel (2
  dots for 4 slides). Any `li.carousel-slide` is a slide now. **(fixed)**
- A `null` or `undefined` element threw a `TypeError` from `init()`, a carousel with no slide threw one from
  `getComputedStyle`, and a `margin-right` of `auto` made the width `NaN`. Now the constructor throws `The carousel
  element must be an HTMLElement.`, `init()` throws `The carousel needs at least one slide`, and the gap is 0. **(changed)**
- With one slide the Next link stayed usable, and did nothing. Both are inactive. **(fixed)**
- With `infinite`, `goTo()` fired no `carousel.slide` or `carousel.slide.end`, and right after a wrap it moved
  without a transition (the transition had been left at `none`). It is like any other slide now. **(fixed)**
- `el.MLCarousel` was a copy with the options, the methods (but `init` was `true`) and `currentSlideIndex`, put on the
  element so that a carousel started by `data-carousel` could be reached. Since 2026-11-30 nothing is put on the
  element: `Carousel.get(element)` gives the carousel that is running on it, or `null`. (The two bundles of one
  page, `ml.js` and `carousel.js`, would each have their own list; the property on the element was shared.)
  `event.detail.options` is the settings and `currentSlideIndex` for every event: `carousel.init` had only the
  settings and the others had the methods too. **(changed)**
- `autoplaySpeed` of `''`, `0` or less was accepted (`isNum('')` is true), and `''` makes autoplay run with no wait. It
  needs at least 1 now. **(fixed)**
- The callbacks run after the carousel is brought up to date (the move from the copy of a slide to the real one,
  with `infinite`), and not before it, so a callback that throws cannot leave it half-way. **(changed)**
- `[data-carousel]` elements are started when the DOM is ready, not when the script runs. The docs site loads
  `ml.js` in `<head>`, where there are none. **(changed)**
- The position of the list was read with `WebKitCSSMatrix`, or `MSCSSMatrix` for IE. It is now taken from the computed
  `matrix(...)` (or `matrix3d(...)`) text, which needs neither. **Not verified** in IE10.
- `carousel.next` and `carousel.prev` are fired by `next()`, `prev()`, a swipe and the arrow keys. A dot, `goTo()`
  and autoplay only fire `carousel.slide` and `carousel.slide.end`. Kept; documented.
- The Next link comes before Previous in the markup, so in tab order. The original docs showed Previous first, which is
  not what the code makes. Kept; documented.
- The slides are made again from `innerHTML`, so listeners on what is inside a slide are lost, and with `infinite`
  the copies repeat any `id`. `destroy()` puts the original markup back. Kept; documented.
- `touchstart` is cancelled, so the page does not scroll when a touch starts on the carousel, and (from reading the
  code, not tried on a touch screen) a link inside a slide cannot be tapped. `touchcancel` is not handled. Kept.
- The CSS: `.carousel ul` also made the dots' list a flex container, `overflow-x: scroll` was dead (the inline
  `overflow: hidden` wins), and the dots had colors. The slide list is `.carousel-viewer > ul` now, the viewer is
  `overflow: hidden`, and the two colors of the dots moved to the docs skin (structure only). The original demo's
  `.animals li` rule also matched the dots' `<li>`s: the docs skin styles `.carousel-slide`. **(changed)**
- The markup (`<ul>` and `<li class="carousel-slide">`), and the dots' size of 8px, are kept. They are in the page's
  Enhancements.

**Core**

- `$qAll` documented that it throws; it never could. **(docs fixed, behavior kept)**
- `removeEvt` never updated the `Events` registry and ignored `capture`. **(fixed)**
- `create` compared `[attr] === 'class'` (an array against a string, never true). Harmless, since
  `setAttribute('class')` works in IE10. The port uses `className`. **(fixed)**
- `clicked` handled `window.event` and `srcElement` for IE8 and below. **(dropped, dead code on IE10+)**
- `CustomEvent` was polyfilled by overwriting `window.CustomEvent` at load. **(replaced with a ponyfill)**
- `isUndef` also returns `true` for `false`. Kept; the name is misleading.
- `isNum` is `!isNaN(val)`: `true` for numeric strings, and also for `''`, `null`, `true` and `[]`. Kept on
  purpose, because options from `data-*` attributes are strings and tooltip `delayTime` and carousel
  `autoplaySpeed` are validated without being parsed first. A strict `typeof val === 'number'` version was
  tried and reverted: it would have silently reset those options to their defaults. Pinned by a test.
  Not a type guard, for the same reason.
- `isBool` is also `true` for the strings `'true'` and `'false'` (it calls `bool` first). Kept; not a type guard.
- `urlParams` leaves out `null` and `undefined` values; the legacy one sent `a=undefined`. **(changed)**
- `getAttr(el, 'style')` returns the attribute text, not the style object. **(changed, see note 3)**
- `getStyle` takes CSS property names (`margin-right`, it uses `getPropertyValue`) but `setStyles` takes DOM
  names (`marginLeft`, it assigns to `element.style`). Kept, and documented on both. A `setProperty`
  version was tried and reverted: it silently ignores camelCase names, in Chrome too. Later: accept both
  spellings in both. `setStyles` now clears a property for `null` and `undefined`. **(changed)**
- `findParent` takes one tag name, which must be upper case (`'DIV'`), and one class name. Merging them
  into a single selector (`'div.test'`) was considered and **deferred**: IE10 only has
  `msMatchesSelector`, so it needs a `matches` ponyfill, and only carousel calls it.
- `collides(null, x)` returned `undefined`; it now throws a `TypeError` (the types do not allow it). **(changed)**

**CSS**

- The old library CSS never defined `.hidden`, but `modal.js` adds it to the overlay. Only the demo
  site's `main.css` defined it, so using the library CSS alone, the overlay never hid.
  `modal.scss` now defines it. **(fixed)**

**Build size**

- Every classic-script bundle used to contain the whole of core, because `src/global/compat.ts` referenced every
  helper. With the compat layer gone (decision 11) a bundle holds only what its component uses. **(fixed)**

## Cutover checklist

These were for the day the branch replaced the old site on `main`. The merge was done on 2026-12-01; what is left
is the cleanup that follows it.

- [ ] Compare every demo against the live old site (https://myjs.mikewgd.com) side by side.

- [x] Before the repo is public: the history was scanned for secrets (370 commits, every branch: none), and no private
  file or local path is tracked (2026-12-01).

- [x] Before the repo is public: the license is MIT (2026-12-01): `LICENSE`, and the `license` field of the package.

- [ ] Make the GitHub repo public (Settings, General, Danger Zone). The description and topics are already set
  (2026-12-01).

- [x] Redirects in `netlify.toml` (old Jekyll URLs; each exists with and without `.html`). Done 2026-12-01: the pages
  below, and the old script files `assets/js/<name>.js` and `.min.js` (the old `select` is `dropdown`) to `/myjs/js/`. The
  old stylesheets (`assets/css`) are not redirected: the new CSS is one file for each component, not the same rules.

  | Old | New |
  | --- | --- |
  | `/carousel` `/modal` `/tooltip` | `/components/<name>/` |
  | `/ajax` `/animate` `/breakpoints` | `/utilities/<name>/` |
  | `/custom-select-menu` | `/components/dropdown/` |
  | `/custom-radio-buttons-checkboxes`, `/placeholder-polyfill` | `/` (dropped), or let them 404 |
  | `/docs/ML.<X>.html` (`Breakpoints`, `Dropdown`, `Ajax`, `Modal`, `Animate`, `Tooltip`, `Carousel`) | `/api/classes/<x>/` |
  | `/docs/`, `/docs/index.html` | `/api/readme/` |

- [ ] Netlify: confirm production branch is `main`; enable branch deploys for `rearchitect` to get a
  preview URL first; the build command and publish dir come from `netlify.toml`.

- [ ] Netlify: turn off Identity and Git Gateway (only the CMS used them). Dashboard setting.

- [ ] `ie67`: `git tag ie67-final origin/ie67 && git push origin ie67-final`, then
  `git push origin --delete ie67`. Do this only at cutover. The tag keeps every commit.
  Its separate Netlify site (`ie67.myjs.mikewgd.com`, if it exists) is in the dashboard.

- [ ] The 8 `dependabot/*` branches on origin: delete. They target the old `package.json`.

- [x] Delete `legacy/`. Done 2026-11-30, early: the tag `legacy-reference` keeps it.

- [x] Update the GitHub repo description. Done 2026-12-01 (with the topics). The old README linked to the `ie67` branch;
  the new one does not.

- [ ] Re-read `CLAUDE.md` and this file; remove what is finished.

- [x] Merge `rearchitect` into `main`. Done 2026-12-01: PR #15, merge commit `6fec6c7` (a merge commit, not a
  fast-forward, so every commit is kept).

## Later

- **CI.** A GitHub Actions workflow running `npm run check` on pull requests. Not added yet.
- **npm publish.** Pick the scope and name and check they are free; remove `"private": true`; add
  `license` (`repository`, `homepage` and `bugs` are there; the versioning and changelog policy is in
  `CHANGELOG.md`); test the package with
  `npm pack` and an install into a scratch project (check that every `exports` path resolves).
  jsDelivr will then serve the global builds for `<script>` tags straight from npm.
- **Custom-bundle tool.** `dist/manifest.json` already lists, per component, the files, sizes and the
  core modules it pulls in. A CLI (`myjs build carousel tooltip`) is the natural first version, built on
  the same Rollup pipeline. A web UI needs a server function (Rollup + Babel is heavy for one) or a
  different output shape: a shared core chunk plus per-component chunks designed to be concatenated,
  instead of self-contained scripts. If a component ever imports another component, add a `requires`
  field to the manifest.
- **Real-browser tests.** jsdom has no layout, and a real Chrome check found two Modal bugs it could not
  see (stacking and overlay position). **Done for `tooltip`, `dropdown` and `carousel`** (2026-11-27 to 11-29): `npm run test:browser` runs
  `packages/myjs/test-browser/*.browser.mjs` in the installed Chrome, against the built `dist/`. It is a small
  dependency-free client for the DevTools protocol (`cdp.mjs`), not `playwright-core`, which would add a
  dependency for about 100 lines. It can move the real mouse, and a watchdog turns an infinite loop into a
  failed test, and a command that Chrome does not answer in 30 s fails instead of hanging. It needs Chrome and skips
  without it, so it is not part of `npm run check`. Next: decide whether a docs-page check, like the sweep of every
  page that found the Dropdown problems, belongs here. Until then, **check every overlay-type component
  (dropdown, carousel) by eye on its docs page**.
- **Renames and fixes** from the quirks backlog, after the port.
- **Drop IE10.** **Decided 2026-11-23: keep IE10 support for now.** The ES5 output, the lint rules above and
  the IE-only code paths all stay on purpose. When it is time to remove IE10 from the supported list, do it as
  its own change (the library's public promise changes). This is everything that mentions or depends on it,
  from a grep on that date:
  - **Decide how far to go.** Moving to IE11 changes little: it has the same gaps (no `Promise`,
    `Object.assign`, `Array.from`, `CustomEvent` constructor, `classList.toggle` second argument...). Dropping
    IE entirely is what makes ES2015+ APIs, `closest`, `dataset` and `Element.remove()` usable, and lets the
    ponyfills, the lint rules and the ES5 output go.
  - **The target:** `browserslist` (`ie >= 10`) in `packages/myjs/package.json`.
  - **Wording that promises IE10:** `README.md`, `packages/myjs/README.md` (twice), `description` in both
    `package.json` files, `apps/docs/astro.config.mjs`, `apps/docs/src/content/docs/index.mdx` (description and
    tagline), `apps/docs/src/content/docs/guides/getting-started.mdx` (twice), and the top of this file.
  - **Docs about the constraint:** `CLAUDE.md` ("IE10 rules"), this file (decision 4, "IE10: rules and their
    limits", "Testing in IE10", open question 5), and the comments in `tsconfig.json`,
    `test/tsconfig.json` and `scripts/build.mjs`.
  - **Lint:** the header and the rules in `packages/myjs/eslint.config.js`, and `eslint-plugin-compat`.
  - **Code that exists only for old browsers** (grep `IE` in `src/core`): the `CustomEvent` fallback in
    `dom/events.ts` and its test; `toggleClass` and `removeClass(..., true)` in `dom/classes.ts`; `data()` in
    `dom/attributes.ts` (instead of `dataset`); `nodeArr()` in `utils/array.ts` (instead of `Array.from`);
    `findParent` in `dom/query.ts` (instead of `closest`); the string-name caveat on `isBound`.
  - **Build settings:** the Babel `assumptions` (`iterableIsArray`) in `scripts/build.mjs`, which exist so the
    output needs no `Symbol.iterator`, and the `es-check es5` step in `npm run check`.

## Open questions

1. Package scope and name: `@mikewgd/myjs` is a placeholder.
2. ~~License~~: MIT (decided 2026-12-01).
3. The script-tag global, `ML`: keep the name, rename it (for example to `MyJS`) before publishing, or drop the script
   builds and ship modules only. See decision 11.
4. Is a real IE10 test setup worth it, and which one? ([Testing in IE10](#testing-in-ie10)) Related: when to
   drop IE10 altogether (see "Drop IE10" under [Later](#later)).
