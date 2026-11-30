import { afterEach, describe, expect, it } from 'vitest';
import { installGlobals } from '../../src/global/install';

const w = window as unknown as { ML?: Record<string, unknown> };

afterEach(() => {
  delete w.ML;
});

describe('installGlobals', () => {
  it('creates window.ML and puts the members on it', () => {
    const Thing = function () {};

    installGlobals({ Thing: Thing });

    expect(w.ML?.Thing).toBe(Thing);
  });

  it('puts nothing else on it: the old ML.El helpers are gone', () => {
    installGlobals({ Thing: function () {} });

    expect(Object.keys(w.ML as object)).toEqual(['Thing']);
  });

  it('merges, so bundles can be loaded together', () => {
    const A = function () {};
    const B = function () {};

    installGlobals({ A: A });
    const first = w.ML;
    installGlobals({ B: B });

    expect(w.ML).toBe(first);
    expect(w.ML?.A).toBe(A);
    expect(w.ML?.B).toBe(B);
  });

  it('replaces a member that is installed again, as a later bundle should', () => {
    const one = function () {};
    const two = function () {};

    installGlobals({ Thing: one });
    installGlobals({ Thing: two });

    expect(w.ML?.Thing).toBe(two);
  });

  it('ignores what the members object inherits', () => {
    const members = Object.create({ inherited: 1 }) as Record<string, unknown>;

    members.own = 2;
    installGlobals(members);

    expect(w.ML).toEqual({ own: 2 });
  });
});
