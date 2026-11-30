import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Carousel, Events } from '../../src';
import type { CarouselCallback, CarouselEventDetail, CarouselOptions } from '../../src';

// jsdom has no layout and no transitions, so the tests give the carousel a width, and finish its slides
// themselves by firing `transitionend`. What it does in a real browser (the slides lining up, the
// transitions, a swipe) is in test-browser/carousel.browser.mjs.

const W = 300; // the width of the carousel
const GUTTER = 10; // the margin-right of a slide
const P = W + GUTTER; // how far one slide is from the next

const instances: Carousel[] = [];
const listeners: Array<[string, EventListener]> = [];

/** What `getComputedStyle(list).transform` gives. Null: where the list was last put, as a browser says it. */
let computedTransform: ((list: HTMLElement) => string) | null = null;

/** What `getComputedStyle(list).transitionDuration` gives. jsdom has no transitions, so it gives nothing. */
let computedDuration: string | undefined;

const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector(selector) as T;
const $$ = <T extends HTMLElement = HTMLElement>(selector: string): T[] =>
  Array.from(document.querySelectorAll<T>(selector));

/** The markup of a carousel with `count` slides. The slides have the margin-right the carousel reads. */
function markup(count = 4, id = 'c', attrs = '', slideAttrs = `style="margin-right:${GUTTER}px"`): string {
  let slides = '';

  for (let i = 0; i < count; i++) {
    slides += `<li class="carousel-slide" ${slideAttrs}>${i}</li>`;
  }

  return `<div class="carousel" id="${id}" ${attrs}><ul>${slides}</ul></div>`;
}

/** jsdom has no layout, so every `offsetWidth` is 0. Gives the element a width that does not change. */
function width(el: HTMLElement, value: number): void {
  Object.defineProperty(el, 'offsetWidth', { configurable: true, get: () => value });
}

/** Puts the markup in the page and creates the carousel, without starting it. */
function create(settings?: CarouselOptions, callback?: CarouselCallback, html = markup(), size = W): Carousel {
  document.body.innerHTML = html;
  width($('#c'), size);

  const carousel = new Carousel($('#c'), settings, callback);
  instances.push(carousel);

  return carousel;
}

function make(settings?: CarouselOptions, callback?: CarouselCallback, html = markup(), size = W): Carousel {
  const carousel = create(settings, callback, html, size);

  carousel.init();

  return carousel;
}

/** Another carousel, in the page next to the first. */
function add(id: string, settings?: CarouselOptions): Carousel {
  document.body.insertAdjacentHTML('beforeend', markup(4, id));
  width($('#' + id), W);

  const carousel = new Carousel($('#' + id), settings);
  instances.push(carousel);
  carousel.init();

  return carousel;
}

const list = () => $('.carousel-viewer ul');

/** Where the list was put, in px. */
function position(): number {
  const match = /translateX\((-?[\d.]+)px/.exec(list().style.transform);

  return match ? parseFloat(match[1]) : NaN;
}

/** Fires `transitionend` on the list: the browser telling the carousel that the slide has finished. */
function ended(target: Element = list(), property?: string): void {
  const e = new Event('transitionend', { bubbles: true });

  if (property) {
    Object.defineProperty(e, 'propertyName', { value: property });
  }

  target.dispatchEvent(e);
}

const key = (code: number) => document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: code, bubbles: true }));

function touch(type: 'touchstart' | 'touchmove' | 'touchend', x = 0, target: Element = list()): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });

  Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x }] });
  target.dispatchEvent(e);

  return e;
}

/** A swipe of `distance` px (negative is to the left): finger down, two moves, finger up. */
function swipe(distance: number): void {
  touch('touchstart', 200);
  touch('touchmove', 200 + distance / 2);
  touch('touchmove', 200 + distance);
  touch('touchend', 200 + distance);
}

/** Records the `detail` of every event of this name fired on `document`. */
function record(name: string): CarouselEventDetail[] {
  const details: CarouselEventDetail[] = [];
  const listener = (e: Event) => details.push((e as CustomEvent<CarouselEventDetail>).detail);

  document.addEventListener(name, listener);
  listeners.push([name, listener]);

  return details;
}

/** Runs `fn`, and returns the messages of the errors that reached the page (listener errors do not reach `fn`). */
function uncaught(fn: () => void): string[] {
  const messages: string[] = [];
  const handler = (e: ErrorEvent) => {
    messages.push(e.message);
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  window.addEventListener('error', handler, true);
  fn();
  window.removeEventListener('error', handler, true);

  return messages;
}

const activeDots = () => $$('.carousel-dots li').map((li) => li.classList.contains('active'));
const inactive = (name: 'prev' | 'next') => $(`.carousel-nav.${name}`).classList.contains('inactive');

beforeEach(() => {
  const original = window.getComputedStyle.bind(window);

  // A browser gives the transform of the list as `matrix(a, b, c, d, x, y)`. jsdom gives what was set.
  vi.spyOn(window, 'getComputedStyle').mockImplementation(((element: Element, pseudo?: string | null) => {
    const style = original(element, pseudo);

    if (element.tagName !== 'UL') {
      return style;
    }

    const x = /translateX\((-?[\d.]+)px/.exec((element as HTMLElement).style.transform);
    const transform = computedTransform
      ? computedTransform(element as HTMLElement)
      : `matrix(1, 0, 0, 1, ${x ? x[1] : 0}, 0)`;

    return {
      transform,
      webkitTransform: transform,
      transitionDuration: computedDuration,
      getPropertyValue: (name: string) => style.getPropertyValue(name)
    } as unknown as CSSStyleDeclaration;
  }) as typeof window.getComputedStyle);
});

afterEach(() => {
  instances.splice(0).forEach((carousel) => carousel.destroy());
  listeners.splice(0).forEach(([name, listener]) => document.removeEventListener(name, listener));
  computedTransform = null;
  computedDuration = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  Events.length = 0;
});

describe('constructor', () => {
  it('throws unless it is given an element', () => {
    [null, undefined, {}, 'carousel', document.createTextNode('')].forEach((value) => {
      expect(() => new Carousel(value as unknown as HTMLElement)).toThrow(
        'The carousel element must be an HTMLElement.'
      );
    });
  });

  it('throws for settings that are not an object', () => {
    document.body.innerHTML = markup();

    expect(() => new Carousel($('#c'), 'dots' as unknown as CarouselOptions)).toThrow('Parameters must be objects.');
  });

  it('does not change the markup until init() is called', () => {
    document.body.innerHTML = markup();
    const before = $('#c').outerHTML;

    new Carousel($('#c'), { dots: true });

    expect($('#c').outerHTML).toBe(before);
  });

  it('ignores a callback that is not a function', () => {
    const carousel = make({}, 'callback' as unknown as CarouselCallback);

    carousel.next();

    expect(uncaught(() => ended())).toEqual([]);
    expect(carousel.currentSlideIndex).toBe(1);
  });
});

describe('settings', () => {
  const settings = (given?: object): CarouselEventDetail['options'] => {
    const events = record('carousel.init');

    make(given as CarouselOptions);

    return events[0].options;
  };

  it('are the defaults, and the index of the current slide', () => {
    expect(settings()).toEqual({
      current: 0,
      autoplay: false,
      autoplaySpeed: 2000,
      dots: false,
      nav: true,
      arrowKeys: false,
      touch: false,
      infinite: false,
      currentSlideIndex: 0
    });
  });

  // They come from data-carousel, where everything is a string.
  it('can be strings', () => {
    const options = settings({
      current: '2',
      autoplay: 'true',
      autoplaySpeed: '500',
      dots: 'true',
      nav: 'false',
      arrowKeys: 'true',
      touch: 'true',
      infinite: 'true'
    });

    expect(options).toMatchObject({
      current: 2,
      autoplay: true,
      autoplaySpeed: 500,
      dots: true,
      nav: false,
      arrowKeys: true,
      touch: true,
      infinite: true
    });
  });

  it('are replaced by the default when they are not valid', () => {
    expect(
      settings({ current: 'x', autoplaySpeed: 'abc', dots: 'maybe', nav: 'maybe', touch: 'maybe', infinite: 5 })
    ).toMatchObject({
      current: 0,
      autoplaySpeed: 2000,
      dots: false,
      nav: true,
      touch: false,
      infinite: false
    });
  });

  // `isNum('')` is true, which would have made autoplay run with no wait.
  it('need an autoplaySpeed of at least 1', () => {
    ['', 0, -5, null, undefined].forEach((value) => {
      expect(settings({ autoplaySpeed: value }).autoplaySpeed).toBe(2000);
    });
  });

  it('start on the last slide when current is past it, and on the first when it is negative', () => {
    expect(settings({ current: 99 }).currentSlideIndex).toBe(3);
    expect(settings({ current: -1 }).currentSlideIndex).toBe(0);
  });

  // The original never converted `touch`, so the string "false" turned swipe on.
  it('read touch: "false" as false', () => {
    make({ touch: 'false' } as unknown as CarouselOptions);
    swipe(-160);

    expect(position()).toBe(0);
    expect(inactive('prev')).toBe(true);
  });
});

describe('init', () => {
  it('builds the viewer, and marks the carousel', () => {
    const carousel = make();
    const el = $('#c');

    expect($('#c > .carousel-viewer').getAttribute('style')).toBe('overflow: hidden;');
    expect(list().parentNode).toBe($('.carousel-viewer'));
    expect(el.classList.contains('js-carousel-initialized')).toBe(true);
    expect(el.getAttribute('tabindex')).toBe('0');
    expect(Carousel.get(el)).toBe(carousel);
    expect(carousel.currentSlideIndex).toBe(0);
  });

  it('puts the list on the current slide, one slide being the width of the carousel and the gap', () => {
    make({ current: 2 });

    expect(position()).toBe(-2 * P);
  });

  it('reads the gap from the margin-right of the first slide, and uses none when it is not a number', () => {
    make({ current: 1 }, undefined, markup(4, 'c', '', 'style="margin-right:auto"'));

    expect(position()).toBe(-W);
  });

  it('puts a copy of the last slide before the first, and of the first after the last, with infinite', () => {
    make({ infinite: true });

    const slides = $$('.carousel-slide').map((slide) => slide.textContent);

    expect(slides).toEqual(['3', '0', '1', '2', '3', '0']);
    expect(position()).toBe(-P);
  });

  it('puts the list on the current slide, past the copy, with infinite', () => {
    make({ infinite: true, current: 2 });

    expect(position()).toBe(-3 * P);
  });

  it('makes Next and then Previous links, and the first slide has no Previous', () => {
    make();

    expect($$('.carousel-nav').map((link) => link.className.split(' ')[1])).toEqual(['next', 'prev']);
    expect(inactive('prev')).toBe(true);
    expect(inactive('next')).toBe(false);
  });

  // The original threw here: it bound the links it had not made.
  it('works without the links, with nav: false', () => {
    make({ nav: false, dots: true });
    $$('.carousel-dots a')[1].click();
    ended();

    expect($$('.carousel-nav')).toHaveLength(0);
    expect(activeDots()).toEqual([false, true, false, false]);
  });

  it('makes a dot for each slide, with infinite too', () => {
    make({ dots: true, infinite: true });

    expect($$('.carousel-dots a').map((a) => a.getAttribute('rel'))).toEqual(['0', '1', '2', '3']);
    expect($$('.carousel-dots a').map((a) => a.textContent)).toEqual(['1', '2', '3', '4']);
    expect(activeDots()).toEqual([true, false, false, false]);
  });

  it('makes no dots unless it is asked to', () => {
    make();

    expect($$('.carousel-dots')).toHaveLength(0);
  });

  it('counts the slides that have other classes too, and not the other <li>', () => {
    const html =
      '<div class="carousel" id="c"><ul>' +
      '<li class="carousel-slide extra">a</li><li class="carousel-slide">b</li><li>not a slide</li><li class="carousel-slide extra">c</li></ul></div>';

    make({ dots: true }, undefined, html);

    expect($$('.carousel-dots li')).toHaveLength(3);
  });

  it('throws when there is no slide, and leaves the markup as it was', () => {
    const html = '<div class="carousel" id="c"><ul><li>not a slide</li></ul></div>';
    const carousel = create({}, undefined, html);

    expect(() => carousel.init()).toThrow('The carousel needs at least one slide');
    expect($('#c').innerHTML).toBe('<ul><li>not a slide</li></ul>');
    expect(Carousel.get($('#c'))).toBeNull();
  });

  it('fires carousel.init once, with the carousel and its settings', () => {
    const events = record('carousel.init');

    make({ current: 1 });

    expect(events).toHaveLength(1);
    expect(events[0].carousel).toBe($('#c'));
    expect(events[0].options.currentSlideIndex).toBe(1);
  });

  it('starts from scratch when it is called again, and does not bind twice', () => {
    const carousel = make({ dots: true, arrowKeys: true, touch: true });
    const bound = Events.length;

    carousel.next();
    ended();
    carousel.init();

    expect($$('.carousel-viewer')).toHaveLength(1);
    expect($$('.carousel-nav')).toHaveLength(2);
    expect($$('.carousel-dots')).toHaveLength(1);
    expect(Events.length).toBe(bound);
    expect(carousel.currentSlideIndex).toBe(0);
  });

  it('takes apart another carousel that is running on the same element', () => {
    const first = make({ dots: true });
    const second = new Carousel($('#c'), { nav: false });

    instances.push(second);
    second.init();

    expect(Carousel.get($('#c'))).toBe(second);
    expect($$('.carousel-viewer')).toHaveLength(1);
    expect($$('.carousel-dots')).toHaveLength(0);
    expect($$('.carousel-nav')).toHaveLength(0);

    first.next();
    expect(second.currentSlideIndex).toBe(0);
  });

  it('measures the carousel when init() is called, not when it is created', () => {
    const carousel = create({ current: 1 });

    width($('#c'), 500);
    carousel.init();

    expect(position()).toBe(-(500 + GUTTER));
  });
});

describe('Carousel.get', () => {
  it('gives the carousel that is running on an element, and null for an element with none', () => {
    const carousel = make();
    document.body.insertAdjacentHTML('beforeend', '<div id="other"></div>');

    expect(Carousel.get($('#c'))).toBe(carousel);
    expect(Carousel.get($('#other'))).toBeNull();
  });

  it('is null before init() and after destroy()', () => {
    const carousel = create();

    expect(Carousel.get($('#c'))).toBeNull();

    carousel.init();
    expect(Carousel.get($('#c'))).toBe(carousel);

    carousel.destroy();
    expect(Carousel.get($('#c'))).toBeNull();
  });

  it('finds each of several carousels, and still finds the others when one is destroyed', () => {
    const first = make();
    const second = add('d');

    expect(Carousel.get($('#c'))).toBe(first);
    expect(Carousel.get($('#d'))).toBe(second);

    first.destroy();
    expect(Carousel.get($('#c'))).toBeNull();
    expect(Carousel.get($('#d'))).toBe(second);
  });

  it('keeps giving the same carousel when init() is called again, and the new one after another takes over', () => {
    const first = make();

    first.init();
    expect(Carousel.get($('#c'))).toBe(first);

    const second = new Carousel($('#c'));
    instances.push(second);
    second.init();

    expect(Carousel.get($('#c'))).toBe(second);
  });

  it('can reach a carousel that nobody kept a reference to, as one that data-carousel starts', () => {
    make({ dots: true });

    Carousel.get($('#c'))?.next();

    expect(position()).toBe(-P);
  });
});

describe('next and prev', () => {
  it('move the list one slide, and fire the events when the slide starts', () => {
    const next = record('carousel.next');
    const slide = record('carousel.slide');
    const end = record('carousel.slide.end');
    const carousel = make();

    carousel.next();

    expect(position()).toBe(-P);
    expect(carousel.currentSlideIndex).toBe(1);
    expect(next).toHaveLength(1);
    expect(next[0].options.currentSlideIndex).toBe(1);
    expect(slide).toHaveLength(1);
    expect(end).toHaveLength(0);
  });

  it('finish when the browser says the transition has ended', () => {
    const callback = vi.fn();
    const end = record('carousel.slide.end');
    const carousel = make({}, callback);

    carousel.next();
    expect(callback).not.toHaveBeenCalled();

    ended();
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(1, $('#c'));
    expect(end).toHaveLength(1);
    expect(end[0].options.currentSlideIndex).toBe(1);
  });

  it('go back, and fire carousel.prev', () => {
    const prev = record('carousel.prev');
    const carousel = make({ current: 2 });

    carousel.prev();

    expect(position()).toBe(-P);
    expect(carousel.currentSlideIndex).toBe(1);
    expect(prev).toHaveLength(1);
  });

  it('wait for a slide to finish before they move again', () => {
    const carousel = make();

    carousel.next();
    carousel.next();
    carousel.prev();
    expect(carousel.currentSlideIndex).toBe(1);

    ended();
    carousel.next();
    expect(carousel.currentSlideIndex).toBe(2);
  });

  it('stop at the ends, without infinite, and fire nothing', () => {
    const events = record('carousel.slide');
    const prev = record('carousel.prev');
    const next = record('carousel.next');
    const carousel = make({ current: 0 });

    carousel.prev();
    expect(carousel.currentSlideIndex).toBe(0);

    [1, 2, 3].forEach(() => {
      carousel.next();
      ended();
    });
    carousel.next();

    expect(carousel.currentSlideIndex).toBe(3);
    expect(events).toHaveLength(3);
    expect(prev).toHaveLength(0);
    expect(next).toHaveLength(3);
  });

  it('do nothing before init()', () => {
    const carousel = create();

    expect(() => {
      carousel.next();
      carousel.prev();
      carousel.goTo(2);
    }).not.toThrow();
    expect(carousel.currentSlideIndex).toBe(0);
  });

  it('mark the links that cannot be used, when the slide has finished', () => {
    const carousel = make();

    carousel.next();
    expect(inactive('prev')).toBe(true);
    ended();
    expect(inactive('prev')).toBe(false);

    [1, 2].forEach(() => {
      carousel.next();
      ended();
    });

    expect(inactive('next')).toBe(true);
    expect(inactive('prev')).toBe(false);
  });

  it('leave neither link usable when there is one slide', () => {
    make({}, undefined, markup(1));

    expect(inactive('prev')).toBe(true);
    expect(inactive('next')).toBe(true);
  });

  it('move the dot when the slide has finished', () => {
    const carousel = make({ dots: true });

    carousel.next();
    expect(activeDots()).toEqual([true, false, false, false]);

    ended();
    expect(activeDots()).toEqual([false, true, false, false]);
  });

  // The original added a transitionend listener for every slide, and none were removed: after three
  // slides the callback ran 1 + 2 + 3 = 6 times.
  it('call the callback once for each slide, however many there have been', () => {
    const callback = vi.fn();
    const end = record('carousel.slide.end');
    const carousel = make({}, callback);

    [1, 2, 3].forEach(() => {
      carousel.next();
      ended();
    });

    expect(callback.mock.calls.map((call) => call[0])).toEqual([1, 2, 3]);
    expect(end).toHaveLength(3);
  });

  describe('with infinite', () => {
    it('go from the last slide to the copy of the first, and then to the real first, without a transition', () => {
      const carousel = make({ infinite: true, current: 3 });

      expect(position()).toBe(-4 * P);

      carousel.next();
      expect(carousel.currentSlideIndex).toBe(0);
      expect(position()).toBe(-5 * P);

      ended();
      expect(position()).toBe(-P);
      expect(list().style.transition).toBe('none');
    });

    it('go from the first slide to the copy of the last, and then to the real last', () => {
      const carousel = make({ infinite: true });

      carousel.prev();
      expect(carousel.currentSlideIndex).toBe(3);
      expect(position()).toBe(0);

      ended();
      expect(position()).toBe(-4 * P);
    });

    it('go round the whole loop, both ways', () => {
      const carousel = make({ infinite: true });
      const forward: number[] = [];
      const backward: number[] = [];

      for (let i = 0; i < 6; i++) {
        carousel.next();
        ended();
        forward.push(carousel.currentSlideIndex);
      }

      for (let i = 0; i < 6; i++) {
        carousel.prev();
        ended();
        backward.push(carousel.currentSlideIndex);
      }

      expect(forward).toEqual([1, 2, 3, 0, 1, 2]);
      expect(backward).toEqual([1, 0, 3, 2, 1, 0]);
    });

    it('keep both links usable', () => {
      make({ infinite: true });

      expect(inactive('prev')).toBe(false);
      expect(inactive('next')).toBe(false);
    });

    it('go to the real slide even when a callback throws', () => {
      const carousel = make({ infinite: true, current: 3 }, () => {
        throw new Error('boom');
      });

      carousel.next();
      const errors = uncaught(() => ended());

      expect(errors.join()).toContain('boom');
      expect(position()).toBe(-P);
    });

    it('wrap one slide with one slide', () => {
      const carousel = make({ infinite: true }, undefined, markup(1));

      carousel.next();
      expect(position()).toBe(-2 * P);

      ended();
      expect(position()).toBe(-P);
      expect(carousel.currentSlideIndex).toBe(0);
    });
  });
});

describe('goTo', () => {
  it('moves to a slide, and fires carousel.slide and carousel.slide.end, but not next or prev', () => {
    const next = record('carousel.next');
    const prev = record('carousel.prev');
    const slide = record('carousel.slide');
    const end = record('carousel.slide.end');
    const callback = vi.fn();
    const carousel = make({}, callback);

    carousel.goTo(2);
    expect(position()).toBe(-2 * P);
    expect(carousel.currentSlideIndex).toBe(2);

    ended();
    expect(callback).toHaveBeenCalledWith(2, $('#c'));
    expect(slide).toHaveLength(1);
    expect(end).toHaveLength(1);
    expect(next).toHaveLength(0);
    expect(prev).toHaveLength(0);
  });

  it('accepts a number that is a string', () => {
    const carousel = make();

    carousel.goTo('2' as unknown as number);

    expect(carousel.currentSlideIndex).toBe(2);
  });

  it('ignores an index that is not a slide, and the slide it is on', () => {
    const slide = record('carousel.slide');
    const carousel = make({ current: 1 });

    [NaN, -1, 4, 99, 1, 'x', null, undefined].forEach((index) => carousel.goTo(index as number));

    expect(carousel.currentSlideIndex).toBe(1);
    expect(slide).toHaveLength(0);
  });

  it('ignores a call while a slide is moving', () => {
    const carousel = make();

    carousel.next();
    carousel.goTo(3);

    expect(carousel.currentSlideIndex).toBe(1);
  });

  // The original moved to the slide it was on: the list did not move, there was no transitionend, and the
  // carousel stayed locked for ever.
  it('does not lock the carousel when it is asked for the slide it is on', () => {
    const carousel = make();

    carousel.goTo(0);
    carousel.next();

    expect(carousel.currentSlideIndex).toBe(1);
  });

  describe('with infinite', () => {
    it('moves to the place of the slide, with a transition, and fires the events', () => {
      const slide = record('carousel.slide');
      const end = record('carousel.slide.end');
      const callback = vi.fn();
      const carousel = make({ infinite: true }, callback);

      carousel.goTo(3);
      expect(position()).toBe(-4 * P);
      expect(list().style.transition).toContain('400ms');
      expect(slide).toHaveLength(1);

      ended();
      expect(position()).toBe(-4 * P);
      expect(callback).toHaveBeenCalledWith(3, $('#c'));
      expect(end).toHaveLength(1);
    });

    it('moves back to the first slide without being moved to the copy', () => {
      const carousel = make({ infinite: true, current: 3 });

      carousel.goTo(0);
      ended();

      expect(position()).toBe(-P);
      expect(carousel.currentSlideIndex).toBe(0);
    });
  });
});

describe('finishing a slide', () => {
  it('calls complete() before the callback of the constructor, each with the index and the element', () => {
    const calls: string[] = [];
    const carousel = make({}, (index, el) => calls.push(`callback ${index} ${el.id}`));

    carousel.complete((index, el) => calls.push(`complete ${index} ${el.id}`));
    carousel.next();
    ended();

    expect(calls).toEqual(['complete 1 c', 'callback 1 c']);
  });

  it('calls only the last function given to complete(), and none after a value that is not a function', () => {
    const first = vi.fn();
    const second = vi.fn();
    const carousel = make();

    carousel.complete(first);
    carousel.complete(second);
    carousel.next();
    ended();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    expect(uncaught(() => carousel.complete('nope' as unknown as CarouselCallback))).toEqual([]);
    carousel.next();
    expect(uncaught(() => ended())).toEqual([]);
    expect(second).toHaveBeenCalledTimes(1);
  });

  // The event bubbles up from anything inside the slides that has a transition. It also ended the slide.
  it('ignores a transition that ends on something inside a slide', () => {
    const callback = vi.fn();
    const carousel = make({}, callback);

    carousel.next();
    ended($('.carousel-slide'));
    carousel.next();

    expect(callback).not.toHaveBeenCalled();
    expect(carousel.currentSlideIndex).toBe(1);
  });

  it('ignores the end of a transition of another property of the list', () => {
    const callback = vi.fn();
    const carousel = make({}, callback);

    carousel.next();
    ended(list(), 'opacity');
    expect(callback).not.toHaveBeenCalled();

    ended(list(), 'transform');
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('accepts the prefixed name of the transform', () => {
    const callback = vi.fn();
    const carousel = make({}, callback);

    carousel.next();
    ended(list(), '-webkit-transform');

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('finishes a slide once, however many times the browser says it', () => {
    const callback = vi.fn();
    const carousel = make({}, callback);

    carousel.next();
    ended();
    ended();
    ended();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  // The page can turn transitions off (`transition: none`, prefers-reduced-motion): there is then no
  // transitionend, and the carousel would stay locked.
  it('finishes the slide anyway when the browser never says the transition has ended', () => {
    vi.useFakeTimers();

    const callback = vi.fn();
    const carousel = make({}, callback);

    carousel.next();
    vi.advanceTimersByTime(912);
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);

    carousel.next();
    expect(carousel.currentSlideIndex).toBe(2);
  });

  // `transition: none` makes the duration 0. The slide is then finished at once, not after the wait.
  it('finishes the slide at once when the page has turned the transition off', () => {
    const callback = vi.fn();
    const carousel = make({}, callback);

    ['0s', '0s, 0s', '0ms'].forEach((duration, i) => {
      computedDuration = duration;
      carousel.next();

      expect(callback).toHaveBeenCalledTimes(i + 1);
    });
  });

  it('waits for the browser when only some of the transitions are off, or when there is a duration', () => {
    const callback = vi.fn();
    const carousel = make({}, callback);

    ['0.4s', '0s, 0.4s', '400ms, 400ms'].forEach((duration, i) => {
      computedDuration = duration;
      carousel.next();
      expect(callback).toHaveBeenCalledTimes(i);

      ended();
      expect(callback).toHaveBeenCalledTimes(i + 1);
    });
  });

  it('does not finish a slide twice when the transition ends and the timer would come after', () => {
    vi.useFakeTimers();

    const callback = vi.fn();
    const carousel = make({}, callback);

    carousel.next();
    ended();
    vi.advanceTimersByTime(5000);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  // The list is already where it is going (a carousel that is not shown has no width): no transition, so
  // no transitionend either.
  it('finishes a slide that does not move at once', () => {
    const callback = vi.fn();
    const carousel = make({}, callback, markup(4, 'c', '', ''), 0);

    carousel.next();

    expect(callback).toHaveBeenCalledTimes(1);

    carousel.next();
    expect(carousel.currentSlideIndex).toBe(2);
  });
});

describe('links and dots', () => {
  it('Next and Previous move the carousel, and do not follow the link', () => {
    make({ current: 1 });

    const click = (selector: string) => {
      const e = new MouseEvent('click', { bubbles: true, cancelable: true });

      $(selector).dispatchEvent(e);

      return e.defaultPrevented;
    };

    expect(click('.carousel-nav.next')).toBe(true);
    expect(position()).toBe(-2 * P);
    ended();

    expect(click('.carousel-nav.prev')).toBe(true);
    expect(position()).toBe(-P);
  });

  it('work when what is clicked is inside the link', () => {
    make();

    $('.carousel-nav.next span').click();

    expect(position()).toBe(-P);
  });

  it('are ignored while a slide is moving, but still do not follow the link', () => {
    make();
    $('.carousel-nav.next').click();

    const e = new MouseEvent('click', { bubbles: true, cancelable: true });

    $('.carousel-nav.next').dispatchEvent(e);

    expect(e.defaultPrevented).toBe(true);
    expect(position()).toBe(-P);
  });

  it('a dot goes to its slide, and does not follow the link', () => {
    make({ dots: true });

    const e = new MouseEvent('click', { bubbles: true, cancelable: true });

    $$('.carousel-dots a')[2].dispatchEvent(e);

    expect(e.defaultPrevented).toBe(true);
    expect(position()).toBe(-2 * P);
  });

  // The original had guards for this, written for properties that do not exist.
  it('the dot of the slide that is showing does nothing, and does not lock the carousel', () => {
    const carousel = make({ dots: true });

    carousel.next();
    ended();
    $$('.carousel-dots a')[1].click();
    carousel.next();

    expect(carousel.currentSlideIndex).toBe(2);
  });
});

describe('autoplay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('moves on every autoplaySpeed ms, with carousel.slide but not carousel.next', () => {
    const next = record('carousel.next');
    const slide = record('carousel.slide');
    const carousel = make({ autoplay: true, autoplaySpeed: 1000 });

    vi.advanceTimersByTime(999);
    expect(carousel.currentSlideIndex).toBe(0);

    vi.advanceTimersByTime(1);
    expect(carousel.currentSlideIndex).toBe(1);
    expect(position()).toBe(-P);
    ended();

    vi.advanceTimersByTime(1000);
    expect(carousel.currentSlideIndex).toBe(2);
    expect(slide).toHaveLength(2);
    expect(next).toHaveLength(0);
  });

  it('waits 2000 ms by default', () => {
    const carousel = make({ autoplay: true });

    vi.advanceTimersByTime(1999);
    expect(carousel.currentSlideIndex).toBe(0);

    vi.advanceTimersByTime(1);
    expect(carousel.currentSlideIndex).toBe(1);
  });

  it('starts with autoplay(true), and stops with autoplay(false)', () => {
    const carousel = make();

    vi.advanceTimersByTime(5000);
    expect(carousel.currentSlideIndex).toBe(0);

    carousel.autoplay(true);
    vi.advanceTimersByTime(2000);
    expect(carousel.currentSlideIndex).toBe(1);
    ended();

    carousel.autoplay(false);
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(1);
  });

  // The original lost the first timer: stopping autoplay in the first interval did nothing.
  it('can be stopped before the first slide', () => {
    const carousel = make({ autoplay: true });

    vi.advanceTimersByTime(500);
    carousel.autoplay(false);
    vi.advanceTimersByTime(10000);

    expect(carousel.currentSlideIndex).toBe(0);
  });

  it('is stopped by next(), prev() and goTo()', () => {
    const carousel = make({ autoplay: true, current: 1 });

    vi.advanceTimersByTime(500);
    carousel.next();
    ended();
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(2);

    carousel.autoplay(true);
    carousel.prev();
    ended();
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(1);

    carousel.autoplay(true);
    carousel.goTo(3);
    ended();
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(3);
  });

  it('is stopped by a dot, a link, a key and a swipe', () => {
    const carousel = make({ autoplay: true, dots: true, arrowKeys: true, touch: true });

    vi.advanceTimersByTime(500);
    $$('.carousel-dots a')[1].click();
    ended();
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(1);

    carousel.autoplay(true);
    $('.carousel-nav.next').click();
    ended();
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(2);

    carousel.autoplay(true);
    $('#c').focus();
    key(37);
    ended();
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(1);

    carousel.autoplay(true);
    swipe(-160);
    ended();
    vi.advanceTimersByTime(10000);
    expect(carousel.currentSlideIndex).toBe(2);
  });

  it('has one timer, however many times it is started', () => {
    const carousel = make();

    carousel.autoplay(true);
    carousel.autoplay(true);
    carousel.autoplay(true);

    expect(vi.getTimerCount()).toBe(1);
  });

  it('skips a tick while a slide is moving', () => {
    const carousel = make({ autoplay: true, autoplaySpeed: 100 });

    vi.advanceTimersByTime(100);
    expect(carousel.currentSlideIndex).toBe(1);

    vi.advanceTimersByTime(100);
    expect(carousel.currentSlideIndex).toBe(1);

    ended();
    vi.advanceTimersByTime(100);
    expect(carousel.currentSlideIndex).toBe(2);
  });

  it('goes back to the first slide after the last, all the way back', () => {
    const carousel = make({ autoplay: true, autoplaySpeed: 100, current: 3 });

    vi.advanceTimersByTime(100);

    expect(carousel.currentSlideIndex).toBe(0);
    expect(position()).toBe(0);
  });

  // The original went the way of the last move: after prev() it went backwards, but said it was on the next slide.
  it('goes forward with infinite, also after prev()', () => {
    const carousel = make({ infinite: true });

    carousel.prev();
    ended();
    expect(carousel.currentSlideIndex).toBe(3);

    carousel.autoplay(true);
    vi.advanceTimersByTime(2000);

    expect(carousel.currentSlideIndex).toBe(0);
    expect(position()).toBe(-5 * P);

    ended();
    expect(position()).toBe(-P);
  });

  it('does not start with one slide, or before init()', () => {
    make({ autoplay: true }, undefined, markup(1));
    expect(vi.getTimerCount()).toBe(0);

    const carousel = create();

    carousel.autoplay(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is cancelled by destroy(), also before the first slide', () => {
    const carousel = make({ autoplay: true });

    vi.advanceTimersByTime(500);
    carousel.destroy();

    expect(vi.getTimerCount()).toBe(0);
    expect(() => vi.advanceTimersByTime(10000)).not.toThrow();
  });
});

describe('arrow keys', () => {
  it('move the carousel when it has the focus: right for next, left for prev', () => {
    const carousel = make({ arrowKeys: true });

    $('#c').focus();
    key(39);
    expect(carousel.currentSlideIndex).toBe(1);
    ended();

    key(37);
    expect(carousel.currentSlideIndex).toBe(0);
  });

  it('also work when something inside the carousel has the focus', () => {
    const carousel = make({ arrowKeys: true });

    $('.carousel-nav.next').focus();
    key(39);

    expect(carousel.currentSlideIndex).toBe(1);
  });

  it('do nothing when the focus is somewhere else, or for other keys', () => {
    // On the second slide, so that a key that went to the previous slide would be seen.
    const carousel = make({ arrowKeys: true, current: 1 });

    document.body.insertAdjacentHTML('beforeend', '<input id="other">');
    $('#other').focus();
    key(39);
    key(37);
    expect(carousel.currentSlideIndex).toBe(1);

    $('#c').focus();
    key(38);
    key(13);
    key(40);
    expect(carousel.currentSlideIndex).toBe(1);
  });

  it('are not listened to unless arrowKeys is on', () => {
    const carousel = make();

    $('#c').focus();
    key(39);

    expect(carousel.currentSlideIndex).toBe(0);
  });

  // The original had one handler for the page, and it was found by the name of its function.
  it('move only the carousel that has the focus, and move it once, with more than one carousel', () => {
    const first = make({ arrowKeys: true });
    const second = add('d', { arrowKeys: true });

    $('#d').focus();
    key(39);
    expect(first.currentSlideIndex).toBe(0);
    expect(second.currentSlideIndex).toBe(1);

    $('#c').focus();
    key(39);
    expect(first.currentSlideIndex).toBe(1);
    expect(second.currentSlideIndex).toBe(1);
  });

  it('keep working for a carousel when another one is destroyed', () => {
    const first = make({ arrowKeys: true });
    const second = add('d', { arrowKeys: true });

    first.destroy();
    $('#d').focus();
    key(39);

    expect(second.currentSlideIndex).toBe(1);
  });

  it('keep working when the carousel is destroyed and started again', () => {
    const carousel = make({ arrowKeys: true });

    carousel.destroy();
    carousel.init();
    $('#c').focus();
    key(39);

    expect(carousel.currentSlideIndex).toBe(1);
  });
});

describe('swipe', () => {
  it('moves to the next slide after a swipe to the left, and to the previous after one to the right', () => {
    const next = record('carousel.next');
    const prev = record('carousel.prev');
    const slide = record('carousel.slide');
    const callback = vi.fn();
    const carousel = make({ touch: true, current: 1 }, callback);

    swipe(-160);
    expect(carousel.currentSlideIndex).toBe(2);
    expect(position()).toBe(-2 * P);
    expect(next).toHaveLength(1);
    expect(slide).toHaveLength(1);
    ended();
    expect(callback).toHaveBeenCalledTimes(1);

    swipe(160);
    expect(carousel.currentSlideIndex).toBe(1);
    expect(prev).toHaveLength(1);
  });

  // The original called next(), which slides, and then slid again: two events and two callbacks.
  it('slides once', () => {
    const slide = record('carousel.slide');
    const end = record('carousel.slide.end');
    const callback = vi.fn();

    make({ touch: true }, callback);
    swipe(-160);
    ended();

    expect(slide).toHaveLength(1);
    expect(end).toHaveLength(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('follows the finger, without a transition, and keeps the list there until the finger is lifted', () => {
    make({ touch: true });

    const start = touch('touchstart', 200);
    touch('touchmove', 150);

    expect(start.defaultPrevented).toBe(true);
    expect(position()).toBe(-50);
    expect(list().style.transition).toBe('none');

    touch('touchmove', 120);
    expect(position()).toBe(-80);
  });

  it('snaps back after a swipe of 100px or less, with no events, and does not lock the carousel', () => {
    const slide = record('carousel.slide');
    const carousel = make({ touch: true, current: 1 });

    swipe(-100);
    expect(position()).toBe(-P);
    expect(list().style.transition).toContain('100ms');
    expect(slide).toHaveLength(0);

    swipe(60);
    expect(position()).toBe(-P);

    carousel.next();
    expect(carousel.currentSlideIndex).toBe(2);
  });

  it('snaps back at the ends, without infinite', () => {
    const slide = record('carousel.slide');
    const carousel = make({ touch: true });

    swipe(160);
    expect(position()).toBe(0);
    expect(carousel.currentSlideIndex).toBe(0);

    carousel.goTo(3);
    ended();
    swipe(-160);
    expect(position()).toBe(-3 * P);
    expect(carousel.currentSlideIndex).toBe(3);
    expect(slide).toHaveLength(1);
  });

  it('moves one slide from where it started, with infinite', () => {
    const carousel = make({ touch: true, infinite: true });

    swipe(-160);
    expect(position()).toBe(-2 * P);

    ended();
    swipe(160);
    expect(position()).toBe(-P);
    expect(carousel.currentSlideIndex).toBe(0);
  });

  it('cannot grab a slide that is moving', () => {
    const carousel = make({ touch: true });

    carousel.next();

    const start = touch('touchstart', 200);
    touch('touchmove', 100);
    touch('touchend', 100);

    expect(start.defaultPrevented).toBe(false);
    expect(position()).toBe(-P);
    expect(carousel.currentSlideIndex).toBe(1);
  });

  it('ignores a move or an end that did not start with a touch', () => {
    make({ touch: true });

    touch('touchmove', 100);
    touch('touchend', 100);

    expect(position()).toBe(0);
  });

  it('does nothing unless touch is on, and nothing for the mouse', () => {
    make();
    swipe(-160);
    expect(position()).toBe(0);

    document.body.innerHTML = '';
    instances.splice(0);
    make({ touch: true });

    list().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 200 }));
    document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 20 }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 20 }));

    expect(position()).toBe(0);
  });

  it('reads the position of the list from a matrix, a 3d matrix, and from none', () => {
    make({ touch: true });

    [
      ['matrix(1, 0, 0, 1, -123, 0)', -123],
      ['matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -45, 0, 0, 1)', -45],
      ['none', 0],
      ['', 0]
    ].forEach(([transform, expected]) => {
      computedTransform = () => transform as string;
      touch('touchstart', 200);
      touch('touchend', 200);

      expect(position()).toBe(expected);
    });
  });
});

describe('destroy', () => {
  it('puts the original markup back, and takes away what the carousel added', () => {
    document.body.innerHTML = markup(4, 'c', 'tabindex="3"');
    const html = $('#c').innerHTML;
    const carousel = new Carousel($('#c'), { dots: true, infinite: true });

    instances.push(carousel);
    width($('#c'), W);
    carousel.init();
    carousel.destroy();

    const el = $('#c');

    expect(el.innerHTML).toBe(html);
    expect(el.classList.contains('js-carousel-initialized')).toBe(false);
    expect(Carousel.get(el)).toBeNull();
    expect(el.getAttribute('tabindex')).toBe('3');
  });

  it('takes the tabindex away when the element had none', () => {
    const carousel = make();

    carousel.destroy();

    expect($('#c').hasAttribute('tabindex')).toBe(false);
  });

  it('removes every listener', () => {
    const carousel = make({ dots: true, arrowKeys: true, touch: true });

    expect(Events.length).toBeGreaterThan(0);

    carousel.destroy();

    expect(Events).toHaveLength(0);
  });

  it('can be called again, and before init(), and does nothing', () => {
    const carousel = create();
    const html = $('#c').innerHTML;

    expect(() => carousel.destroy()).not.toThrow();
    expect($('#c').innerHTML).toBe(html);

    carousel.init();
    carousel.destroy();

    expect(() => carousel.destroy()).not.toThrow();
    expect($('#c').innerHTML).toBe(html);
  });

  it('stops the carousel: next(), goTo() and the keys do nothing, and the index is 0', () => {
    const carousel = make({ arrowKeys: true, current: 2 });

    carousel.destroy();
    $('#c').focus();
    key(39);
    carousel.next();
    carousel.goTo(1);

    expect(carousel.currentSlideIndex).toBe(0);
    expect($$('.carousel-viewer')).toHaveLength(0);
  });

  it('ends a slide that is moving, without calling anything', () => {
    const callback = vi.fn();
    const end = record('carousel.slide.end');
    const carousel = make({}, callback);

    carousel.next();
    carousel.destroy();
    ended($('#c'));

    expect(callback).not.toHaveBeenCalled();
    expect(end).toHaveLength(0);
  });

  it('cancels the timers', () => {
    vi.useFakeTimers();

    const carousel = make({ autoplay: true });

    carousel.next();
    carousel.destroy();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets init() start the carousel again, from its settings', () => {
    const carousel = make({ current: 1 });

    carousel.next();
    ended();
    carousel.destroy();
    carousel.init();

    expect(carousel.currentSlideIndex).toBe(1);
    expect(position()).toBe(-P);
    expect(Carousel.get($('#c'))).toBe(carousel);
  });
});
