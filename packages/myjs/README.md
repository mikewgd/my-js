# @mikewgd/myjs

Dependency-free UI components written in TypeScript and compiled to ES5, targeting IE10 and newer.
Each component ships as its own file, so you load only what you use.

Documentation, live demos and the API reference: https://myjs.mikewgd.com

> **Not published to npm yet.** Until it is, build it from source (`npm run build:lib` in the
> repository root) and use the files in `dist/`.

## With a script tag

Classic scripts that define a global, `ML`. No bundler needed.

```html
<link rel="stylesheet" href="css/modal.css">
<script src="js/modal.js"></script>
<script>
  var modals = new ML.Modal();
  modals.init();
</script>
```

- `global/<component>.js` (and `.min.js`) is one component plus the helpers it needs.
- `global/ml.js` (and `.min.js`) is every component; `css/myjs.css` is every component's styles.
- Several single-component scripts can share a page; they all extend the same `ML`.
- The CSS provides structure only (positioning, show/hide). Colors, borders and spacing are yours.

## With a bundler

ES modules (ES5 syntax) and TypeScript declarations:

```ts
import { Modal } from '@mikewgd/myjs';
// or, for just one component (a utility is in `utilities`, the helpers are in `core`):
import { Modal } from '@mikewgd/myjs/components/modal';
import { Ajax } from '@mikewgd/myjs/utilities/ajax';
import { ready } from '@mikewgd/myjs/core';

const modals = new Modal();
modals.init();
```

## What's in `dist/`

| Folder | Contents |
| --- | --- |
| `global/` | script-tag bundles, plain and minified, with source maps |
| `esm/` | ES modules, one file per source module |
| `types/` | `.d.ts` files |
| `css/` | one stylesheet per component, plus `myjs.css` with all of them |
| `manifest.json` | every component's files, sizes and the core modules it uses |

## Browser support

Targets IE10 and newer; the output is ES5.

## Contributing

Source, build and the migration plan live in the repository:
https://github.com/mikewgd/my-js
