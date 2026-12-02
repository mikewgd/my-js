import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  $q,
  $qAll,
  addClass,
  assertElement,
  clean,
  clicked,
  collides,
  create,
  cssTransform,
  cssTransition,
  customEventTrigger,
  data,
  dimens,
  Events,
  evt,
  findParent,
  getAttr,
  getStyle,
  hasClass,
  isBound,
  position,
  ready,
  removeClass,
  removeEvt,
  setStyles,
  toggleClass,
  triggerEvent,
  windowDimen
} from '../../src/core';

afterEach(() => {
  document.body.innerHTML = '';
  Events.length = 0;
  vi.unstubAllGlobals();
});

/** jsdom has no layout, so every `offset*` is 0. Stub the ones a test needs. */
function layout(
  el: HTMLElement,
  box: { left?: number; top?: number; width?: number; height?: number; parent?: HTMLElement | null }
): HTMLElement {
  Object.defineProperty(el, 'offsetLeft', { value: box.left ?? 0, configurable: true });
  Object.defineProperty(el, 'offsetTop', { value: box.top ?? 0, configurable: true });
  Object.defineProperty(el, 'offsetWidth', { value: box.width ?? 0, configurable: true });
  Object.defineProperty(el, 'offsetHeight', { value: box.height ?? 0, configurable: true });
  Object.defineProperty(el, 'offsetParent', { value: box.parent ?? null, configurable: true });
  return el;
}

describe('query', () => {
  it('$q returns the first match and throws when there is none', () => {
    document.body.innerHTML = '<p id="a"></p>';

    expect($q('#a').id).toBe('a');
    expect(() => $q('#nope')).toThrow("Element can't be found.");
  });

  it('$qAll returns an array and never throws', () => {
    document.body.innerHTML = '<i class="x"></i><i class="x"></i>';

    expect($qAll('.x')).toHaveLength(2);
    expect($qAll('.nope')).toEqual([]);
  });
});

describe('findParent', () => {
  const html =
    '<div id="outer" class="box wrap"><div id="inner" class="box"><p><span id="child"></span></p></div></div>';

  it('returns the closest ancestor with the tag and class', () => {
    document.body.innerHTML = html;
    const child = $q('#child');

    expect(findParent(child, 'DIV', 'box')).toBe($q('#inner'));
    expect(findParent(child, 'DIV', 'wrap')).toBe($q('#outer'));
  });

  it('does not return the element itself', () => {
    document.body.innerHTML = html;

    expect(findParent($q('#inner'), 'DIV', 'box')).toBe($q('#outer'));
  });

  it('returns false when nothing matches', () => {
    document.body.innerHTML = html;
    const child = $q('#child');

    expect(findParent(child, 'DIV', 'nope')).toBe(false);
    expect(findParent(child, 'SECTION', 'box')).toBe(false);
    expect(findParent($q('#outer'), 'DIV', 'box')).toBe(false);
  });

  // Behavior kept from the original. Both are in the quirks backlog.
  it('needs an upper case tag name and a single class name (original behavior)', () => {
    document.body.innerHTML = html;
    const child = $q('#child');

    expect(findParent(child, 'div', 'box')).toBe(false);
    expect(findParent(child, 'DIV', 'box wrap')).toBe(false);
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

  it('toggleClass adds a missing class and removes a present one', () => {
    const el = document.createElement('div');

    expect(toggleClass(el, 'open')).toBe(true);
    expect(el.className).toBe('open');

    expect(toggleClass(el, 'open')).toBe(false);
    expect(el.className).toBe('');
  });

  it('toggleClass with force adds or removes whatever the current state', () => {
    const el = document.createElement('div');

    toggleClass(el, 'open', true);
    toggleClass(el, 'open', true);
    expect(el.className).toBe('open');

    toggleClass(el, 'open', false);
    toggleClass(el, 'open', false);
    expect(el.className).toBe('');
  });

  // IE10/11 ignore the second argument of classList.toggle, so it must not be used.
  it('toggleClass does not call classList.toggle', () => {
    const el = document.createElement('div');
    const toggle = vi.spyOn(el.classList, 'toggle');

    toggleClass(el, 'open');
    toggleClass(el, 'open', false);

    expect(toggle).not.toHaveBeenCalled();
  });
});

describe('create / data / getAttr', () => {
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

  it('getAttr returns one attribute, or null', () => {
    const el = create('a', { href: '/docs', class: 'link' });

    expect(getAttr(el, 'href')).toBe('/docs');
    expect(getAttr(el, 'class')).toBe('link');
    expect(getAttr(el, 'rel')).toBeNull();
  });

  it('getAttr returns the style attribute as a string, not the style object', () => {
    const el = create('div', { style: 'color: red;' });

    expect(typeof getAttr(el, 'style')).toBe('string');
  });

  it('getAttr with an array returns the attributes that are set', () => {
    const el = create('a', { href: '/docs', rel: 'next' });

    expect(getAttr(el, ['href', 'rel', 'title'])).toEqual({ href: '/docs', rel: 'next' });
    expect(getAttr(el, [])).toEqual({});
  });
});

describe('clean', () => {
  it('removes whitespace-only text nodes at every depth and returns the node', () => {
    const ul = create('ul');
    ul.innerHTML = ' <li> <b>a</b> </li>\n <li>b</li> ';

    const result = clean(ul);

    expect(result).toBe(ul);
    expect(ul.innerHTML).toBe('<li><b>a</b></li><li>b</li>');
  });

  it('keeps text that has content, including its own spaces', () => {
    const p = create('p');
    p.innerHTML = ' <span>a b</span> text ';

    clean(p);

    expect(p.innerHTML).toBe('<span>a b</span> text ');
  });

  it('works on any node, such as a parentNode', () => {
    document.body.innerHTML = '<div id="wrap"> <select id="s"> <option>1</option> </select> </div>';
    const select = $q('#s');

    clean(select.parentNode as Node);

    expect($q('#wrap').innerHTML).toBe('<select id="s"><option>1</option></select>');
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

  it('isBound is true for a listener added with evt, and false after removeEvt', () => {
    const cb = vi.fn();

    expect(isBound(document, 'keydown', cb)).toBe(false);

    evt(document, 'keydown', cb);
    expect(isBound(document, 'keydown', cb)).toBe(true);

    removeEvt(document, 'keydown', cb);
    expect(isBound(document, 'keydown', cb)).toBe(false);
  });

  it('isBound tells elements, types and functions apart', () => {
    const a = document.createElement('div');
    const b = document.createElement('div');
    const cb = vi.fn();
    const other = vi.fn();

    evt(a, 'click', cb);

    expect(isBound(a, 'click', cb)).toBe(true);
    expect(isBound(b, 'click', cb)).toBe(false);
    expect(isBound(a, 'focus', cb)).toBe(false);
    expect(isBound(a, 'click', other)).toBe(false);
  });

  // The original took a function *name*. Still accepted, but it needs
  // Function.name, which IE10 does not have, so pass the function instead.
  it('isBound still accepts a function name', () => {
    function paginationKeydown() {}

    evt(document, 'keydown', paginationKeydown);

    expect(isBound(document, 'keydown', 'paginationKeydown')).toBe(true);
    expect(isBound(document, 'keydown', 'somethingElse')).toBe(false);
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

describe('geometry', () => {
  it('windowDimen returns the inner size of the window', () => {
    vi.stubGlobal('innerWidth', 1024);
    vi.stubGlobal('innerHeight', 768);

    expect(windowDimen()).toEqual({ w: 1024, h: 768 });
  });

  it('position adds up the offsets along the offsetParent chain', () => {
    const page = layout(document.createElement('div'), { left: 10, top: 20 });
    const box = layout(document.createElement('div'), { left: 5, top: 7, parent: page });
    const item = layout(document.createElement('div'), { left: 1, top: 2, parent: box });

    expect(position(item)).toEqual({ x: 16, y: 29 });
    expect(position(page)).toEqual({ x: 10, y: 20 });
  });

  it('dimens returns the size and the position', () => {
    const page = layout(document.createElement('div'), { left: 10, top: 20 });
    const box = layout(document.createElement('div'), { left: 5, top: 7, width: 100, height: 50, parent: page });

    expect(dimens(box)).toEqual({ width: 100, height: 50, x: 15, y: 27 });
  });

  describe('collides', () => {
    const base = { width: 100, height: 100, x: 100, y: 100 };

    it('is true for overlapping rectangles', () => {
      expect(collides(base, { width: 50, height: 50, x: 150, y: 150 })).toBe(true);
      expect(collides(base, { width: 10, height: 10, x: 120, y: 120 })).toBe(true);
    });

    it('is true when the edges touch', () => {
      expect(collides(base, { width: 50, height: 50, x: 200, y: 100 })).toBe(true);
    });

    it('is false for rectangles that are apart, on either axis', () => {
      expect(collides(base, { width: 50, height: 50, x: 201, y: 100 })).toBe(false);
      expect(collides(base, { width: 50, height: 50, x: 0, y: 100 })).toBe(false);
      expect(collides(base, { width: 50, height: 50, x: 100, y: 201 })).toBe(false);
      expect(collides(base, { width: 50, height: 50, x: 100, y: 0 })).toBe(false);
    });

    it('is the same either way round', () => {
      const other = { width: 50, height: 50, x: 150, y: 150 };

      expect(collides(base, other)).toBe(collides(other, base));
    });

    it('measures elements, and accepts an element with a rectangle', () => {
      const box = layout(document.createElement('div'), { left: 100, top: 100, width: 100, height: 100 });
      const near = layout(document.createElement('div'), { left: 150, top: 150, width: 10, height: 10 });
      const far = layout(document.createElement('div'), { left: 500, top: 500, width: 10, height: 10 });

      expect(collides(box, near)).toBe(true);
      expect(collides(box, far)).toBe(false);
      expect(collides(base, near)).toBe(true);
      expect(collides(far, base)).toBe(false);
    });
  });
});

describe('styles', () => {
  it('cssTransition and cssTransform set the prefixed and the plain property', () => {
    const el = document.createElement('div');

    cssTransition(el, 'opacity 1s');
    cssTransform(el, 'translateX(10px)');

    expect(el.style.transition).toBe('opacity 1s');
    expect(el.style.transform).toBe('translateX(10px)');
    // jsdom drops the vendor prefixed properties, so only the plain ones can be read back.
  });

  it('getStyle returns a computed value as a string, with CSS property names', () => {
    const el = document.createElement('div');
    el.style.marginRight = '10px';
    document.body.appendChild(el);

    expect(getStyle(el, 'margin-right')).toBe('10px');
    expect(parseFloat(getStyle(el, 'margin-right').replace('px', ''))).toBe(10);
    expect(getStyle(el, 'not-a-property')).toBe('');
  });

  it('getStyle with an array returns each property', () => {
    const el = document.createElement('div');
    el.style.marginRight = '10px';
    el.style.marginLeft = '4px';
    document.body.appendChild(el);

    expect(getStyle(el, ['margin-right', 'margin-left'])).toEqual({ 'margin-right': '10px', 'margin-left': '4px' });
  });

  it('setStyles sets several properties', () => {
    const el = document.createElement('div');

    setStyles(el, { top: '10px', left: '20px' });

    expect(el.style.top).toBe('10px');
    expect(el.style.left).toBe('20px');
  });

  // The original assigned `element.style[prop]`, so camelCase names worked.
  // `style.setProperty('marginLeft', ...)` silently does nothing, in Chrome too.
  it('setStyles takes camelCase property names', () => {
    const el = document.createElement('div');

    setStyles(el, { marginLeft: '5px', backgroundColor: 'red' });

    expect(el.style.marginLeft).toBe('5px');
    expect(el.style.backgroundColor).toBe('red');
  });

  it('setStyles converts numbers, and clears a property for null and undefined', () => {
    const el = document.createElement('div');

    setStyles(el, { opacity: 0.5, top: '10px', left: '10px' });
    expect(el.style.opacity).toBe('0.5');

    setStyles(el, { top: null, left: undefined });
    expect(el.style.top).toBe('');
    expect(el.style.left).toBe('');
    expect(el.style.opacity).toBe('0.5');
  });
});

describe('triggerEvent', () => {
  it('dispatches a plain event that bubbles, with the type given', () => {
    document.body.innerHTML = '<form id="f"><select id="s"></select></form>';
    const seen: Event[] = [];

    document.getElementById('f')?.addEventListener('change', (e) => seen.push(e));
    triggerEvent(document.getElementById('s') as HTMLElement, 'change');

    expect(seen).toHaveLength(1);
    expect(seen[0].type).toBe('change');
    expect(seen[0].bubbles).toBe(true);
    expect((seen[0].target as HTMLElement).id).toBe('s');
    expect(seen[0].cancelable).toBe(false);
  });

  it('does not bubble when it is told not to', () => {
    document.body.innerHTML = '<form id="f"><input id="i"></form>';
    const form = vi.fn();
    const input = vi.fn();

    document.getElementById('f')?.addEventListener('focus', form);
    document.getElementById('i')?.addEventListener('focus', input);
    triggerEvent(document.getElementById('i') as HTMLElement, 'focus', false);

    expect(input).toHaveBeenCalledTimes(1);
    expect(form).not.toHaveBeenCalled();
  });

  it('works on document and window', () => {
    const onDocument = vi.fn();
    const onWindow = vi.fn();

    document.addEventListener('ping', onDocument);
    window.addEventListener('ping', onWindow);
    triggerEvent(document, 'ping', false); // an event on document that bubbles reaches window too
    triggerEvent(window, 'ping');
    document.removeEventListener('ping', onDocument);
    window.removeEventListener('ping', onWindow);

    expect(onDocument).toHaveBeenCalledTimes(1);
    expect(onWindow).toHaveBeenCalledTimes(1);
  });
});

describe('ready', () => {
  it('calls the callback at once when the DOM is ready', () => {
    const callback = vi.fn();

    ready(callback);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(Events).toHaveLength(0);
  });

  it('waits for DOMContentLoaded while the page is loading, and calls the callback once', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const callback = vi.fn();

    ready(callback);
    expect(callback).not.toHaveBeenCalled();
    expect(Events).toHaveLength(1);

    document.dispatchEvent(new Event('DOMContentLoaded'));
    document.dispatchEvent(new Event('DOMContentLoaded'));

    expect(callback).toHaveBeenCalledTimes(1);
    expect(Events).toHaveLength(0);
  });

  it('returns a function that cancels the wait', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const callback = vi.fn();
    const cancel = ready(callback);

    cancel();
    document.dispatchEvent(new Event('DOMContentLoaded'));

    expect(callback).not.toHaveBeenCalled();
    expect(Events).toHaveLength(0);
    expect(() => cancel()).not.toThrow();
  });

  it('gives back a function that does nothing when the DOM was already ready', () => {
    expect(() => ready(() => {})()).not.toThrow();
  });
});

describe('assertElement', () => {
  it('accepts an element', () => {
    expect(() => assertElement(document.createElement('div'))).not.toThrow();
    expect(() => assertElement(document.body)).not.toThrow();
  });

  it('throws for anything else, with the message given', () => {
    [null, undefined, 0, '', 'div', {}, [], document, document.createTextNode('x')].forEach((value) => {
      expect(() => assertElement(value, 'It must be an element.')).toThrow('It must be an element.');
    });
  });

  it('has a default message', () => {
    expect(() => assertElement(null)).toThrow('Expected an element.');
  });
});
