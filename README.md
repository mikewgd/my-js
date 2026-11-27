# myjs

Dependency-free UI components written in TypeScript and compiled to ES5, targeting IE10 and newer.
Live documentation and demos: https://myjs.mikewgd.com

Components use classic `<script>` tags (a global `ML`) or ES modules, and each ships as its own file, so
you load only what you use.

> **Work in progress.** This branch (`rearchitect`) is a rewrite of the original site. Six components
> (Modal, the reference, Ajax, Breakpoints, Animate, Dropdown and Tooltip) are ported; the rest are in [`legacy/`](legacy) waiting to be ported.
> See [MIGRATION.md](MIGRATION.md) for the plan, the checklist and the decisions.

## Repository layout

| Path | What |
| --- | --- |
| `packages/myjs` | the library (`@mikewgd/myjs`): TypeScript source, tests, build |
| `apps/docs` | the documentation site (Astro Starlight + TypeDoc) |
| `legacy` | the old Jekyll site and ES5 scripts, kept for reference until cutover |

## Getting started

Requires Node 22.23.4 or newer (see `.nvmrc`).

```sh
npm install
npm run dev      # rebuilds the library on change and runs the docs site
```

| Command | What it does |
| --- | --- |
| `npm run check` | typecheck, lint, tests, library build, ES5 output check and smoke test |
| `npm run build` | build the library, then the docs site into `apps/docs/dist` |
| `npm run status` | what is left to port from `legacy/` |

## Using a built component

```html
<link rel="stylesheet" href="css/modal.css">
<script src="js/modal.js"></script>
<script>
  var modals = new ML.Modal();
  modals.init();
</script>
```

Build output is in `packages/myjs/dist`: `global/` (script tags), `esm/` and `types/` (bundlers),
`css/`, and `manifest.json`. The package is not published to npm yet.

## Feedback

Bugs and ideas: [GitHub issues](https://github.com/mikewgd/my-js/issues).
