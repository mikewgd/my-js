# Changelog

All notable changes to `@mikewgd/myjs` are in this file. The format follows
[Keep a Changelog](https://keepachangelog.com), and the version numbers follow [Semantic Versioning](https://semver.org)
with one rule for the `0.` versions: a new feature, or a change that someone could depend on, raises the middle number,
and a fix raises the last one. From `1.0.0` on, a breaking change raises the first number.

A change goes under "Unreleased" when it is made. A release renames that heading to the version and the date.

## [Unreleased]

## [0.1.0] - 2026-12-01

The first version: the scripts of the old site, rewritten in TypeScript and compiled to ES5. It is not published to npm
yet. `MIGRATION.md` has the full record of what each script did and what was changed.

### Added

- Components, which have markup or CSS: **Modal**, **Dropdown**, **Tooltip** and **Carousel**. Utilities, which are
  behavior only: **Ajax**, **Animate** and **Breakpoints**. Each ships as its own script (plain and minified) and its own
  stylesheet, and `ml.js` has them all.
- ES modules and TypeScript declarations (`@mikewgd/myjs`, with `/components/<name>`, `/utilities/<name>` and
  `/core` for the helpers). The output is ES5.
- Helpers for your own code (in the module build): finding elements, classes, events, styles, and reading
  options, including `ready`, `triggerEvent`, `assertElement`, `toInt`, `toBool` and `clamp`.
- `destroy()` on every class that has `init()`, `Carousel.get(element)` to reach a carousel that `data-carousel` started,
  and custom events (`modal.opened`, `carousel.slide.end`, `tooltip.closed`, `switch`, ...).
- A documentation site with a live demo for each component and utility, the API reference generated from the source,
  and an Enhancements checklist on every page.
- The MIT license.

### Changed

These are differences from the old scripts that someone could have depended on:

- The script build defines `ML` with the classes and nothing else. The old `ML.El.*` and `ML.*` helper functions are
  not in it any more.
- The old `select` script is `dropdown`. The Dropdown fires a real `change` event on the `<select>`, which bubbles. It
  no longer calls handlers it finds in the list that `evt()` keeps, and no longer passes on `click`, `focus` and `blur`.
  The marker class on a converted `<select>` is `js-styled`, and the old `styled` class means nothing.
- The properties `el.MLCarousel` and `tooltip.MLTooltip` are gone. A carousel is found with `Carousel.get(element)`, and the
  options a tooltip was opened with are in its events.
- `Ajax`: the data of a `GET` goes in the URL, `data` can be a query string, `headers` are added to the default
  `Content-type`, and a URL that ends in `/` is accepted. `Animate`: a camelCase property name such as `marginLeft`
  works. Tooltip and Modal: a click or hover on something inside the link works.
- `init()` can be called again on every class: Modal, Tooltip and Carousel start from scratch, the Dropdown converts the
  `<select>`s added since, and Breakpoints does nothing. `destroy()` can be called twice or before `init()`. The
  Carousel and Tooltip validate their settings, and a value that is not valid is replaced by the default.
- The CSS is structure only: colors, borders and spacing belong to the page. A component's stylesheet is its own file.

### Fixed

Bugs of the old scripts. The list is in `MIGRATION.md` (the quirks backlog); the main ones:

- Tooltip: `smart: true` froze the page when it was scrolled, and `smart: false` turned smart on.
- Carousel: the callback ran 1 + 2 + 3 times for the first, second and third slide, the carousel could lock for ever,
  `nav: false` threw, `touch: "false"` turned swipe on, autoplay could not be stopped in its first interval, and
  `init()` twice built it twice.
- Dropdown: the menu got shorter the further the page was scrolled.
- Modal: the overlay covered only the top of a page that was scrolled.
- Animate: the settings given to the constructor were ignored.
- Breakpoints: the widths were sorted as text, so a wide window got the wrong name, and a page with no `min-width` query
  made it throw.
- Ajax: `ajax.xhr` was always `null`, and every request stayed in memory.

[Unreleased]: https://github.com/mikewgd/my-js/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/mikewgd/my-js/releases/tag/v0.1.0
