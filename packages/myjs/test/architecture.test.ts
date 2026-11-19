// Guards the conventions the build and the docs rely on, so a half-wired
// component fails here instead of silently missing from a bundle.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(import.meta.dirname, '..', 'src');
const components = readdirSync(join(src, 'components'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

describe('component folders', () => {
  it('finds at least one component', () => {
    expect(components.length).toBeGreaterThan(0);
  });

  it.each(components)('%s has index.ts and global.ts', (name) => {
    expect(existsSync(join(src, 'components', name, 'index.ts'))).toBe(true);
    expect(existsSync(join(src, 'components', name, 'global.ts'))).toBe(true);
  });

  it.each(components)('%s is exported from src/index.ts', (name) => {
    const barrel = readFileSync(join(src, 'index.ts'), 'utf8');

    expect(barrel).toContain(`./components/${name}`);
  });

  it.each(components)('%s global.ts goes through installGlobals', (name) => {
    const entry = readFileSync(join(src, 'components', name, 'global.ts'), 'utf8');

    expect(entry).toContain('installGlobals');
  });
});

// Every component needs a page on the docs site. This stands in for a per-component
// README: the guide and demo live in the MDX page, the API is generated from TSDoc.
const docsPages = join(import.meta.dirname, '..', '..', '..', 'apps', 'docs', 'src', 'content', 'docs', 'components');

describe('component docs', () => {
  it.each(components)('%s has a docs page', (name) => {
    const hasPage = ['.mdx', '.md'].some((ext) => existsSync(join(docsPages, name + ext)));

    expect(hasPage, `missing apps/docs/src/content/docs/components/${name}.mdx`).toBe(true);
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
