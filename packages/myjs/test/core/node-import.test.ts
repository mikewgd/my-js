// @vitest-environment node
//
// core/index.ts promises that importing core needs no DOM: nothing touches
// `window` or `document` until a helper is called. This runs without jsdom to
// keep that true (SSR, the docs build and TypeDoc all import the library in Node).

import { describe, expect, it } from 'vitest';

describe('core in a plain Node environment', () => {
  it('has no window or document', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('can be imported without a DOM', async () => {
    const core = await import('../../src/core');

    expect(typeof core.$q).toBe('function');
    expect(typeof core.windowDimen).toBe('function');
    expect(core.Events).toEqual([]);
  });

  it('fails only when a DOM helper is called', async () => {
    const core = await import('../../src/core');

    expect(() => core.windowDimen()).toThrow();
    // The pure helpers work anywhere.
    expect(core.urlParams({ a: 1 })).toBe('a=1');
    expect(core.bool('true')).toBe(true);
  });
});
