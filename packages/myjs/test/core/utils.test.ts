import { describe, expect, it } from 'vitest';
import { isString, isUndef, nodeArr, parObj } from '../../src/core';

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
