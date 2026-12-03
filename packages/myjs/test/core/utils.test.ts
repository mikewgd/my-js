import { describe, expect, it } from 'vitest';
import {
  bool,
  clamp,
  extend,
  isBool,
  isNum,
  isString,
  isUndef,
  nodeArr,
  parObj,
  toBool,
  toInt,
  urlParams
} from '../../src/core';

describe('isUndef', () => {
  it('treats null, undefined and false as undefined', () => {
    expect(isUndef(null)).toBe(true);
    expect(isUndef(undefined)).toBe(true);
    expect(isUndef(false)).toBe(true);
  });

  it('does not treat 0, "" or objects as undefined by default', () => {
    expect(isUndef(0)).toBe(false);
    expect(isUndef('')).toBe(false);
    expect(isUndef({})).toBe(false);
  });

  it('treats an empty string as undefined when asked', () => {
    expect(isUndef('', true)).toBe(true);
    expect(isUndef('a', true)).toBe(false);
  });
});

describe('isString', () => {
  it('only accepts string primitives', () => {
    expect(isString('a')).toBe(true);
    expect(isString(1)).toBe(false);
    expect(isString(null)).toBe(false);
  });
});

// Pinned to the legacy `!isNaN(val)` on purpose. Options read from data-*
// attributes are strings, and tooltip (`delayTime`) and carousel
// (`autoplaySpeed`) validate them with isNum without parsing them first.
describe('isNum', () => {
  it('accepts numbers', () => {
    expect(isNum(0)).toBe(true);
    expect(isNum(700)).toBe(true);
    expect(isNum(-1.5)).toBe(true);
  });

  it('accepts numeric strings, which is how data-* options arrive', () => {
    expect(isNum('500')).toBe(true);
    expect(isNum(parObj('delayTime:500').delayTime)).toBe(true);
  });

  it('rejects NaN and non-numeric values', () => {
    expect(isNum(NaN)).toBe(false);
    expect(isNum('abc')).toBe(false);
    expect(isNum(undefined)).toBe(false);
    expect(isNum({})).toBe(false);
  });

  // Quirk kept from the original, on purpose. Change it deliberately, not by accident.
  it('also accepts "", null, true and [] (the original quirk)', () => {
    expect(isNum('')).toBe(true);
    expect(isNum(null)).toBe(true);
    expect(isNum(true)).toBe(true);
    expect(isNum([])).toBe(true);
  });
});

describe('bool', () => {
  it('converts "true" and "false"', () => {
    expect(bool('true')).toBe(true);
    expect(bool('false')).toBe(false);
  });

  it('returns every other value unchanged', () => {
    expect(bool('none')).toBe('none');
    expect(bool('TRUE')).toBe('TRUE');
    expect(bool('')).toBe('');
    expect(bool(1)).toBe(1);
    expect(bool(null)).toBe(null);
    expect(bool(true)).toBe(true);
    expect(bool(undefined)).toBe(undefined);
  });

  it('keeps the input type, so callers need no cast', () => {
    const cors: string | boolean = bool('true' as string | boolean);
    expect(cors).toBe(true);
  });
});

describe('isBool', () => {
  it('accepts booleans and the strings "true" and "false"', () => {
    expect(isBool(true)).toBe(true);
    expect(isBool(false)).toBe(true);
    expect(isBool('true')).toBe(true);
    expect(isBool('false')).toBe(true);
  });

  it('rejects everything else', () => {
    expect(isBool('yes')).toBe(false);
    expect(isBool(1)).toBe(false);
    expect(isBool(0)).toBe(false);
    expect(isBool(null)).toBe(false);
    expect(isBool(undefined)).toBe(false);
  });
});

describe('nodeArr', () => {
  it('turns a NodeList into an array', () => {
    document.body.innerHTML = '<i class="x"></i><i class="x"></i>';
    const list = nodeArr(document.querySelectorAll('.x'));

    expect(Array.isArray(list)).toBe(true);
    expect(list).toHaveLength(2);
  });
});

describe('parObj', () => {
  it('parses key:value pairs', () => {
    expect(parObj('width:700')).toEqual({ width: '700' });
    expect(parObj('align:left:width:200')).toEqual({ align: 'left', width: '200' });
  });

  it('returns {} for an empty string', () => {
    expect(parObj('')).toEqual({});
  });

  it('maps a dangling key to undefined', () => {
    expect(parObj('a:1:b')).toEqual({ a: '1', b: undefined });
  });

  it('supports a custom separator', () => {
    expect(parObj('width=700=align=left', undefined, '=')).toEqual({ width: '700', align: 'left' });
  });

  it('strips a base prefix before parsing', () => {
    expect(parObj('prefix-width:700', 'prefix-')).toEqual({ width: '700' });
  });
});

describe('extend', () => {
  it('merges, and options win over defaults', () => {
    expect(extend({ width: 700, align: 'center' }, { width: 400 })).toEqual({ width: 400, align: 'center' });
  });

  it('returns a new object and changes neither argument', () => {
    const defaults = { a: 1 };
    const options = { b: 2 };
    const merged = extend(defaults, options);

    expect(merged).not.toBe(defaults);
    expect(merged).not.toBe(options);
    expect(defaults).toEqual({ a: 1 });
    expect(options).toEqual({ b: 2 });
  });

  it('copies own properties only', () => {
    const inherited = Object.create({ fromProto: true }) as { own?: number };
    inherited.own = 1;

    expect(extend({}, inherited)).toEqual({ own: 1 });
  });

  it('keeps the types of both sides, and accepts interfaces', () => {
    interface ModalOptions {
      width: number;
      align: string;
    }
    const defaults: ModalOptions = { width: 700, align: 'center' };
    const merged = extend(defaults, { width: 400 } as Partial<ModalOptions>);

    expect(merged.width.toFixed(0)).toBe('400');
    expect(merged.align.toUpperCase()).toBe('CENTER');
  });

  it('throws when an argument is not an object', () => {
    expect(() => extend('a' as unknown as object, {})).toThrow('Parameters must be objects.');
    expect(() => extend({}, undefined as unknown as object)).toThrow('Parameters must be objects.');
  });
});

describe('urlParams', () => {
  it('returns a string as it is', () => {
    expect(urlParams('animal=cat&fruit=apple')).toBe('animal=cat&fruit=apple');
  });

  it('turns an object into a query string', () => {
    expect(urlParams({ animal: 'cat', fruit: 'apple' })).toBe('animal=cat&fruit=apple');
    expect(urlParams({ page: 2, all: true })).toBe('page=2&all=true');
  });

  it('encodes keys and values', () => {
    expect(urlParams({ 'a b': 'c&d=e' })).toBe('a%20b=c%26d%3De');
  });

  it('returns "" for an empty object', () => {
    expect(urlParams({})).toBe('');
  });

  it('accepts an interface, not only a plain record', () => {
    interface Query {
      q: string;
    }
    const query: Query = { q: 'x' };

    expect(urlParams(query)).toBe('q=x');
  });

  // Changed from the original, which sent `a=undefined` and `a=null`.
  it('leaves out null and undefined values', () => {
    expect(urlParams({ a: undefined, b: null, c: 1 })).toBe('c=1');
  });

  it('keeps 0 and empty strings', () => {
    expect(urlParams({ a: 0, b: '' })).toBe('a=0&b=');
  });
});

describe('toInt', () => {
  it('reads a whole number from a number or a string', () => {
    expect(toInt(300, 150)).toBe(300);
    expect(toInt('300', 150)).toBe(300);
    expect(toInt('300px', 150)).toBe(300);
    expect(toInt(12.9, 0)).toBe(12);
    expect(toInt(-5, 0)).toBe(-5);
  });

  it('gives the fallback for anything that is not a number', () => {
    ['', 'wide', null, undefined, NaN, {}, [], true].forEach((value) => {
      expect(toInt(value, 150)).toBe(150);
    });
  });
});

describe('toBool', () => {
  it('reads a boolean, and the strings "true" and "false"', () => {
    expect(toBool(true, false)).toBe(true);
    expect(toBool(false, true)).toBe(false);
    expect(toBool('true', false)).toBe(true);
    expect(toBool('false', true)).toBe(false);
  });

  it('gives the fallback for anything else', () => {
    ['maybe', '', 0, 1, null, undefined, {}].forEach((value) => {
      expect(toBool(value, true)).toBe(true);
      expect(toBool(value, false)).toBe(false);
    });
  });
});

describe('clamp', () => {
  it('keeps a number between the minimum and the maximum', () => {
    expect(clamp(12, 0, 5)).toBe(5);
    expect(clamp(-3, 0, 5)).toBe(0);
    expect(clamp(3, 0, 5)).toBe(3);
    expect(clamp(0, 0, 5)).toBe(0);
    expect(clamp(5, 0, 5)).toBe(5);
  });
});
