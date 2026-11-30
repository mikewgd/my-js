# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## State of the repo

This is the `rearchitect` branch: a monorepo rewrite of an older Jekyll + gulp site. **`master` is still
the old live site.** The old code was moved to `legacy/` (read-only reference, deleted at cutover) and is
being ported component by component. `MIGRATION.md` is the source of truth for the plan, the checklist,
the decisions and the known-quirks backlog; read it before changing the architecture. `npm run status`
prints what is left to port.

## Commands (repo root; Node >= 22.23.4)

```
npm install
npm run dev          # library rebuild-on-change + docs dev server (concurrently)
npm run check        # typecheck, lint, tests, build:lib, then verify (ES5 check + smoke). Run before committing
npm run build        # library, then docs (apps/docs/dist). Library must build first
npm run status       # legacy vs ported progress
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

Components are **discovered**: every `src/components/<name>/` needs `index.ts` and `global.ts`, and
optionally `<name>.scss`. Adding a component means no build edit, but it does need one line in
`src/index.ts` and a docs page at `apps/docs/src/content/docs/components/<name>.mdx`
(`test/architecture.test.ts` fails otherwise). There is no per-component README by design: the guide
is the MDX page and the API is generated from TSDoc.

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
support is intentional for now; see "Drop IE10" in `MIGRATION.md` for what removing it involves.

### Source layout (`packages/myjs/src`)

- `core/{utils,dom}/`: the helpers from the old `globals.js`, one concern per file, re-exported from
  `core/index.ts`. Importing core must have **no side effects** (never assign to `window`); a test enforces it.
  Polyfills are ponyfills (feature-detect and fall back), not patches.
- `components/<name>/`: `<name>.ts` (class), `index.ts` (re-exports), `global.ts` (`installGlobals({ Name })`
  for the script-tag build; anything that runs at load time goes here, never at import time), `<name>.scss`
  (structure only).
- `global/compat.ts`: maps old `ML.*` / `ML.El.*` names to core functions for the classic-script bundles.
  Port a helper to core -> add it here too.
- `components/modal/` is the reference implementation for porting.

Port **1:1 first** (same names, same behavior), record oddities in the quirks backlog in `MIGRATION.md`,
and fix them deliberately afterwards. Keep old bundle names (`ajax`, `animate`, `breakpoints`, `carousel`,
`modal`, `tooltip`) so existing `<script src>` tags keep working. The one exception is the old `select` bundle,
now `dropdown` (named after `ML.Dropdown`).

### Tests

Vitest + jsdom, in `packages/myjs/test/` (mirrors `src/`, own `tsconfig.json` so tests may use modern APIs).
`scripts/smoke.mjs` loads the **built** bundles (plain and minified) in jsdom and runs one behavior scenario
per component, because the unit tests only exercise the TypeScript source, not Babel's output. Add a
scenario when you port a component. jsdom has no layout (every `offsetWidth` is 0), so anything that measures,
scrolls or hit-tests goes in `packages/myjs/test-browser/` instead: a small dependency-free client that drives
the installed Chrome over the DevTools protocol (`npm run test:browser`, after `npm run build:lib`; it skips
without Chrome).

### Docs site (`apps/docs`)

Astro Starlight. One MDX page per component in `src/content/docs/components/`. Live demos use
`src/components/Demo.astro` with `src/demos/<name>.{html,js}` imported via `?raw`, so the shown code is
exactly the code that runs. The API reference is generated at build time by `starlight-typedoc` from the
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

`netlify.toml`: `npm run build`, publish `apps/docs/dist`. Old URLs need redirects at cutover (list in
`MIGRATION.md`). There is no CMS and no CI yet.
