// Guards the conventions the build and the docs rely on, so a half-wired
// component fails here instead of silently missing from a bundle.
//
// A component has markup or CSS (a Modal, a Carousel). A utility is behavior only (Ajax, Breakpoints). Each lives in
// src/<group>/<name>/ and has its docs page in apps/docs/src/content/docs/<group>/<name>.mdx.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(import.meta.dirname, '..', 'src');
const docs = join(import.meta.dirname, '..', '..', '..', 'apps', 'docs', 'src', 'content', 'docs');
const GROUPS = ['components', 'utilities'];

const modules = GROUPS.flatMap((group) =>
  readdirSync(join(src, group), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => ({ group, name: d.name, label: `${group}/${d.name}` }))
);

describe('components and utilities', () => {
  it('finds at least one of each', () => {
    expect(modules.filter((m) => m.group === 'components').length).toBeGreaterThan(0);
    expect(modules.filter((m) => m.group === 'utilities').length).toBeGreaterThan(0);
  });

  it('has no name in both groups, because the bundles are named after them', () => {
    const names = modules.map((m) => m.name);

    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it.each(modules)('$label has index.ts and global.ts', ({ group, name }) => {
    expect(existsSync(join(src, group, name, 'index.ts'))).toBe(true);
    expect(existsSync(join(src, group, name, 'global.ts'))).toBe(true);
  });

  it.each(modules)('$label is exported from src/index.ts', ({ group, name }) => {
    const barrel = readFileSync(join(src, 'index.ts'), 'utf8');

    expect(barrel).toContain(`./${group}/${name}'`);
  });

  it.each(modules)('$label global.ts goes through installGlobals', ({ group, name }) => {
    const entry = readFileSync(join(src, group, name, 'global.ts'), 'utf8');

    expect(entry).toContain('installGlobals');
  });

  // A utility has no markup, so it has no CSS: a module with a stylesheet is a component.
  it.each(modules.filter((m) => m.group === 'utilities'))('$label has no stylesheet', ({ name }) => {
    expect(
      existsSync(join(src, 'utilities', name, `${name}.scss`)),
      `src/utilities/${name} has a stylesheet: move it to src/components`
    ).toBe(false);
  });
});

// Every component and utility needs a page on the docs site. This stands in for a per-module
// README: the guide and demo live in the MDX page, the API is generated from TSDoc.
describe('docs pages', () => {
  it.each(modules)('$label has a docs page in its own group', ({ group, name }) => {
    const hasPage = ['.mdx', '.md'].some((ext) => existsSync(join(docs, group, name + ext)));

    expect(hasPage, `missing apps/docs/src/content/docs/${group}/${name}.mdx`).toBe(true);
  });

  it.each(modules)('$label has no page in the other group', ({ group, name }) => {
    const other = GROUPS.filter((g) => g !== group)[0];

    expect(['.mdx', '.md'].some((ext) => existsSync(join(docs, other, name + ext)))).toBe(false);
  });

  // The page is where a visitor finds the files of one module, so it needs the <Files> list of them
  // (apps/docs/src/components/Files.astro, which reads the sizes and names from dist/manifest.json).
  it.each(modules)('$label page lists its own files with <Files>', ({ group, name }) => {
    const page = join(docs, group, name + '.mdx');
    const listsFiles = existsSync(page) && readFileSync(page, 'utf8').includes(`<Files name="${name}" />`);

    expect(listsFiles, `${group}/${name}.mdx needs a "Files" section with <Files name="${name}" />`).toBe(true);
  });
});

describe('no import-time side effects in core', () => {
  // Core must stay tree-shakable and safe to import anywhere. Anything that
  // touches `window` at import time belongs in src/global/.
  it('src/core never assigns to window', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (path.endsWith('.ts')) files.push(path);
      }
    };
    walk(join(src, 'core'));

    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/window\.[A-Za-z_$]+\s*=[^=]/);
    }
  });
});
