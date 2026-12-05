# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## State of the repo

This is a monorepo rewrite of an older Jekyll + gulp site. The rewrite was done on the `rearchitect` branch and merged
into `main`, the default branch, on 2026-12-01. The port of the old seven scripts is finished. The old code was deleted
(it is in git: the history of `main` has it, and the tag `legacy-reference`, commit `d36866d`, is the last commit that
has it). This file has the architecture and the conventions, and `CHANGELOG.md` has what changed from the old
behavior. `MIGRATION.md`, the record of the port (the decisions, the quirks backlog, the cutover checklist and the
plans for npm and CI), was deleted on 2026-12-02: `git show bd9112a:MIGRATION.md`.

This history was copied from an earlier repository, with the author email addresses and the old image files removed.
The pull request numbers in its merge commits (`#15` and so on) are from that repository.

## Commands (repo root; Node >= 22.23.4)

```
npm install
npm run dev          # library rebuild-on-change + docs dev server (concurrently)
npm run check        # typecheck, lint, format check, tests, build:lib, then verify (ES5 check + smoke). Run before committing
npm run format       # Prettier, on the TypeScript, JavaScript, Sass and CSS (format:check only looks)
npm run build        # library, then docs (apps/docs/dist). Library must build first
npm run test:browser # tests that need a real browser, in Chrome, against the built library (not part of check)
npm run test:browser -- carousel   # only the suites whose file name has that in it
```

One test file, or tests matching a name, from the repo root:

```
npm run test -w @mikewgd/myjs -- test/components/modal.test.ts
npm run test -w @mikewgd/myjs -- test/components/modal.test.ts -t "destroy"
```

### Running the dev servers from an agent

Astro 7 detects when an agent launched it and auto-backgrounds `astro dev`: the command prints JSON and
**exits 0 immediately**, so `npm run dev`'s `concurrently -k` then kills the library watcher. In a normal
terminal this does not happen. From an agent, either append `--ignore-lock` to the docs script (a plain
foreground server, untracked by `astro dev stop`) or run the two workspace `dev` scripts separately.
A backgrounded server is stopped with `astro dev stop` (run in `apps/docs`) and its errors are in
`apps/docs/.astro/dev.log`, not on stdout. Never leave one running on port 4321.

## Architecture

npm workspaces: `packages/myjs` (library `@mikewgd/myjs`, private for now) and `apps/docs` (Starlight).

### The library build is custom (`packages/myjs/scripts/build.mjs`)

It is plain Node + Rollup, not a config file. Steps: `tsc` writes `.d.ts` to `dist/types`; Rollup + Babel
produce `dist/esm` (ES5 syntax, one file per module) and `dist/global` (classic-script IIFE bundles, plain +
`.min`); Sass + PostCSS (autoprefixer, cssnano) produce `dist/css`; `dist/manifest.json` records files,
sizes and which core modules each component pulls in.

Components and utilities are **discovered**: every `src/components/<name>/` and `src/utilities/<name>/` needs
`index.ts` and `global.ts`, and optionally `<name>.scss`. A **component** has markup or CSS (Modal, Carousel); a
**utility** is behavior only, with no CSS (Ajax, Breakpoints); a **helper** is a function in `src/core`, with no
page of its own. Adding a component or utility means no build edit, but it does need one line in `src/index.ts` and a
docs page at `apps/docs/src/content/docs/<group>/<name>.mdx`, in the folder of its own group, with a Files section
(`<Files name="<name>" />`) after the demo (`test/architecture.test.ts` fails otherwise). There is no per-module README by design: the guide is the MDX
page, its Enhancements checklist holds what is not built (a ticked item is built), and the API is generated from TSDoc.

### Why TypeScript does not emit the JS

TypeScript 7 removed `target: ES5`, and TypeScript 6 only keeps it behind a deprecation flag. So `tsc` is
type-check + declarations only (`target: ES2015`), and **Babel** lowers syntax to ES5 using the
`browserslist` in `packages/myjs/package.json` (`ie >= 10`). `typescript` is pinned `~6.0.3` because
`typescript-eslint` and TypeDoc don't support 7 yet. Don't "upgrade" it without checking both.

### IE10 rules

Write modern syntax freely (Babel lowers it) but the **runtime API surface is ES5 + DOM**. No
`Promise`/`Map`/`Set`/`Symbol`, no ES2015+ static or method (`Object.assign`, `Array.from`, `Number.isNaN`,
`.includes`, `.find`, ...), no `#private` fields (they compile to `WeakMap`), no `closest`/`matches`/
`dataset`/`append`/`prepend`/`replaceWith`/`remove()`, no `new Event()`, no `classList.toggle(name, force)`.
**TypeScript does not catch any of this**: `lib: ["ES5","DOM",...]` is only a statement of intent, because
TS 6.0.3's `lib.dom.d.ts` pulls in all of ES2015. Lint is the gate: `eslint-plugin-compat` (it misses calls
directly inside an `if (...)` and methods on variables) plus the explicit rules in
`packages/myjs/eslint.config.js`, whose header lists what each layer misses. Extend those rules when you find
another gap. Lint bans array-literal spread and call/`new` spread mixed with other arguments: they compile to
`[].concat(x)`, so `[...nodeList]` silently gives `[nodeList]`. Use `nodeArr()` or `.concat()`. `es-check`
only checks output syntax (+ partial built-ins). **Nothing runs in a real IE10**; jsdom is not IE. IE10
support is intentional for now. Dropping it is its own change, because it changes what the library promises:
`grep -ri ie10` finds the wording, the lint rules, and the code that exists only for old browsers.

### Source layout (`packages/myjs/src`)

- `core/{utils,dom}/`: the helpers, one concern per file, re-exported from `core/index.ts`. They are in the module
  build only: the script build has no `ML.El`. Importing core must have **no side effects** (never assign to
  `window`); a test enforces it. Polyfills are ponyfills (feature-detect and fall back), not patches. Before writing
  a helper inline, check core: `ready`, `assertElement`, `toInt`, `toBool`, `clamp` and `triggerEvent` exist
  because components kept repeating them.
- `components/<name>/` and `utilities/<name>/`: `<name>.ts` (class), `index.ts` (re-exports), `global.ts`
  (`installGlobals({ Name })` for the script-tag build; anything that runs at load time goes here, never at import
  time), and for a component `<name>.scss` (structure only).
- `global/install.ts`: puts the classes on `window.ML` for the script-tag build, and nothing else. The module build
  is the primary API (`import { Modal }`); `ML.Modal` is the same class.
- `components/modal/` is the reference implementation.

The port of the old library is finished: each old behavior that was changed is in `CHANGELOG.md`. Old bundle names are
kept (`ajax`, `animate`, `breakpoints`, `carousel`, `modal`, `tooltip`), and the old `select` bundle is `dropdown`.

### Conventions

What a tool can check is checked, and the config is the documentation: ESLint (`packages/myjs/eslint.config.js`)
requires a comment on every function and method (a line is enough), orders class members (fields, constructor,
public methods, private methods), bans the name `params`, and holds the IE10 rules; Prettier fixes the layout (single
quotes, 120 columns); `test/architecture.test.ts` checks the files of a component or utility. What is left is judgment:

- A constructor takes `settings`; a method that takes overrides for one call takes `options`. Validated settings are
  `Resolved...Options`, made by a `resolveOptions()` that replaces a value that is not valid with the default.
- The constructor holds what the class is given and does not touch the page. `init()` reads and builds, and calling
  it again starts from scratch. `destroy()` undoes `init()`, can be called twice, and keeps the settings.
- A function that uses `this` is a private method. A function that only uses its arguments is a plain `function`
  above the class, not exported (so it is not public API). Event handlers are arrow-function properties named
  `handleX` (timer callbacks are arrow properties too), so `removeEvt()` gets the same function that `evt()` got.
- A custom event is `component.verb` (`carousel.slide.end`), with the element and its options as its `detail`
  (`{ carousel, options }`). A class the library sets on markup starts with `js-`. An error is a plain sentence that
  ends with a period.
- Do not put state on a DOM element. A handle on an instance is a static `get(element)`, like `Carousel.get()`.

### Tests

Vitest + jsdom, in `packages/myjs/test/` (mirrors `src/`, own `tsconfig.json` so tests may use modern APIs).
`scripts/smoke.mjs` loads the **built** bundles (plain and minified) in jsdom and runs one behavior scenario
per component, because the unit tests only exercise the TypeScript source, not Babel's output. Add a
scenario when you port a component. jsdom has no layout (every `offsetWidth` is 0), so anything that measures,
scrolls or hit-tests goes in `packages/myjs/test-browser/` instead: a small dependency-free client that drives
the installed Chrome over the DevTools protocol (`npm run test:browser`, after `npm run build:lib`; it skips
without Chrome).

### Docs site (`apps/docs`)

Astro Starlight. One MDX page per component in `src/content/docs/components/`, and per utility in
`src/content/docs/utilities/`; each ends with an Enhancements checklist (`- [ ]` not built, `- [x]` built). Live demos use
`src/components/Demo.astro` with `src/demos/<name>.{html,js}` imported via `?raw`, so the shown code is
exactly the code that runs. A page's Files section (`src/components/Files.astro`) links the page's own scripts and
stylesheet with their sizes, read from `packages/myjs/dist/manifest.json` at build time, so they cannot drift. The API
reference is generated at build time by `starlight-typedoc` from the
library's TSDoc into `src/content/docs/api/` (gitignored). `integrations/myjs-assets.mjs` serves
`packages/myjs/dist` at `/myjs/js` and `/myjs/css` in dev and copies it into the build; every page loads
`ml.js`, but **not** the CSS: a page that needs a component's CSS adds `/myjs/css/<name>.css` with a `head`
entry in its frontmatter (see `components/modal.mdx`), because the library's generic class names (`.dropdown`)
collide with Starlight's. Library CSS is structure only; all demo theming is in `src/styles/demo.css`.
Use TSDoc (`@param name - text`, no `{Type}`); an `@example` title line must be plain text.

Starlight wraps page content in `isolation: isolate` (one stacking context), so anything the library
appends to `<body>` (the modal overlay) paints over demo markup that lives inside the content. A demo
for an overlay-style component must move its markup to `<body>` first (see `src/demos/modal.js`), and
its demo CSS then can't be scoped under `.demo-stage`. jsdom cannot see layout or stacking bugs: open
the real page in a browser (`playwright-core` with `executablePath` set to the installed Chrome works).

### Deploy

`netlify.toml`: `npm run build`, publish `apps/docs/dist`. The URLs of the old Jekyll site are redirected there.
There is no CMS and no CI yet.
