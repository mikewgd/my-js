import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  $q,
  $qAll,
  addClass,
  clicked,
  create,
  customEventTrigger,
  data,
  Events,
  evt,
  hasClass,
  removeClass,
  removeEvt
} from '../../src/core';

afterEach(() => {
  document.body.innerHTML = '';
  Events.length = 0;
  vi.unstubAllGlobals();
});

describe('query', () => {
  it('$q returns the first match and throws when there is none', () => {
    document.body.innerHTML = '<p id="a"></p>';

    expect($q('#a').id).toBe('a');
    expect(() => $q('#nope')).toThrow('Element can\'t be found.');
  });

  it('$qAll returns an array and never throws', () => {
    document.body.innerHTML = '<i class="x"></i><i class="x"></i>';

    expect($qAll('.x')).toHaveLength(2);
    expect($qAll('.nope')).toEqual([]);
  });
});

describe('classes', () => {
  it('adds, checks and removes class names', () => {
    const el = document.createElement('div');

    addClass(el, 'a');
    expect(hasClass(el, 'a')).toBe(true);

    removeClass(el, 'a');
    expect(hasClass(el, 'a')).toBe(false);
  });

  it('removes several class names one by one', () => {
    const el = document.createElement('div');
    el.className = 'a b c';

    removeClass(el, 'a c', true);
    expect(el.className).toBe('b');
  });

  it('hasClass is false for nodes without classList', () => {
    expect(hasClass({} as Element, 'a')).toBe(false);
  });
});

describe('create / data', () => {
  it('creates an element with attributes, using `class` for the class name', () => {
    const el = create('div', { id: 'x', class: 'one two', 'data-n': 5 });

    expect(el.tagName).toBe('DIV');
    expect(el.id).toBe('x');
    expect(el.className).toBe('one two');
    expect(el.getAttribute('data-n')).toBe('5');
  });

  it('reads data attributes without dataset', () => {
    const el = create('a', { 'data-modal': 'width:700' });

    expect(data(el, 'modal')).toBe('width:700');
    expect(data(el, 'missing')).toBeNull();
  });
});

describe('events', () => {
  it('evt adds a listener and records it; removeEvt removes both', () => {
    const el = document.createElement('button');
    const cb = vi.fn();

    evt(el, 'click', cb);
    expect(Events).toHaveLength(1);

    el.click();
    expect(cb).toHaveBeenCalledTimes(1);

    removeEvt(el, 'click', cb);
    expect(Events).toHaveLength(0);

    el.click();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('removeEvt only drops the matching registry entry', () => {
    const el = document.createElement('button');
    const a = vi.fn();
    const b = vi.fn();

    evt(el, 'click', a);
    evt(el, 'click', b);
    removeEvt(el, 'click', a);

    expect(Events.map((e) => e[2])).toEqual([b]);
  });

  it('customEventTrigger dispatches on document by default, with detail', () => {
    const cb = vi.fn();
    document.addEventListener('thing', cb);

    customEventTrigger('thing', { n: 1 });

    expect((cb.mock.calls[0][0] as CustomEvent).detail).toEqual({ n: 1 });
    document.removeEventListener('thing', cb);
  });

  it('customEventTrigger can dispatch on a given element', () => {
    const el = document.createElement('div');
    const cb = vi.fn();
    el.addEventListener('thing', cb);

    customEventTrigger('thing', 'x', el);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  // IE10/11 expose `CustomEvent` as an object, not a constructor. We can't run
  // IE here, but we can make jsdom look like it and exercise the fallback.
  it('customEventTrigger still works when CustomEvent is not constructable (IE path)', () => {
    vi.stubGlobal('CustomEvent', {});
    const cb = vi.fn();
    document.addEventListener('legacy', cb);

    customEventTrigger('legacy', { ok: true });

    expect(cb).toHaveBeenCalledTimes(1);
    expect((cb.mock.calls[0][0] as CustomEvent).detail).toEqual({ ok: true });
    document.removeEventListener('legacy', cb);
  });

  it('clicked returns the target, resolving text nodes to their parent', () => {
    const el = document.createElement('span');
    el.textContent = 'hello';

    expect(clicked({ target: el } as unknown as Event)).toBe(el);
    expect(clicked({ target: el.firstChild } as unknown as Event)).toBe(el);
  });
});
