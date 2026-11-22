// Guards that every helper from the old globals.js is still reachable under its
// old name in the classic-script build, and that no core helper is left unwired.
// `npm run status` does the first check against legacy/, which is deleted at
// cutover; this list is the permanent copy.

import { describe, expect, it } from 'vitest';
import * as core from '../../src/core';
import { installCompat } from '../../src/global/compat';
import type { MLGlobal } from '../../src/global/compat';

// Every member of `ML` in legacy/_source/js/globals.js.
const ML_NAMES = [
  'urlParams',
  'bool',
  'isUndef',
  'isBool',
  'isNum',
  'isString',
  'extend',
  'windowDimen',
  'nodeArr',
  'parObj'
];

// Every function of `ML.El` in legacy/_source/js/globals.js (plus the `Events` array, checked below).
const EL_NAMES = [
  'findParent',
  'isBound',
  'collides',
  'evt',
  'removeEvt',
  'customEventTrigger',
  'clean',
  'clicked',
  '$q',
  '$qAll',
  'cssTransition',
  'cssTransform',
  'removeClass',
  'hasClass',
  'addClass',
  'toggleClass',
  'position',
  'dimens',
  'create',
  'getStyle',
  'setStyles',
  'getAttr',
  'data'
];

function install(): MLGlobal & { El: Record<string, unknown> } {
  const ML: MLGlobal = {};
  installCompat(ML);
  return ML as MLGlobal & { El: Record<string, unknown> };
}

describe('installCompat', () => {
  it.each(ML_NAMES)('ML.%s is a function', (name) => {
    expect(typeof install()[name]).toBe('function');
  });

  it.each(EL_NAMES)('ML.El.%s is a function', (name) => {
    expect(typeof install().El[name]).toBe('function');
  });

  it('ML.El.Events is the live registry that evt() writes to', () => {
    expect(install().El.Events).toBe(core.Events);
  });

  it('maps each old name to the matching core function', () => {
    const ML = install();

    for (const name of ML_NAMES) {
      expect(ML[name], `ML.${name}`).toBe((core as Record<string, unknown>)[name]);
    }
    for (const name of EL_NAMES) {
      expect(ML.El[name], `ML.El.${name}`).toBe((core as Record<string, unknown>)[name]);
    }
  });

  it('wires up every function core exports', () => {
    const ML = install();
    const wired = new Set<unknown>([...ML_NAMES.map((n) => ML[n]), ...EL_NAMES.map((n) => ML.El[n])]);

    for (const [name, value] of Object.entries(core)) {
      if (typeof value === 'function') {
        expect(wired.has(value), `core.${name} is not in installCompat()`).toBe(true);
      }
    }
  });

  it('does not replace an ML.El that already exists, so bundles can be combined', () => {
    const El = { existing: 1 };
    const ML: MLGlobal = { El };

    installCompat(ML);

    expect(ML.El).toBe(El);
    expect(El.existing).toBe(1);
    expect(typeof (El as Record<string, unknown>).$q).toBe('function');
  });
});
