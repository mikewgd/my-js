import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Animate } from '../../src';
import type { AnimateOptions, EasingName } from '../../src';

const EASINGS: EasingName[] = ['linear', 'elastic', 'quad', 'quint', 'circ', 'back', 'bounce'];

function box(style = 'width:10px;height:10px;opacity:1;margin-left:0px'): HTMLElement {
  document.body.innerHTML = `<div id="box" style="${style}"></div>`;

  return document.getElementById('box') as HTMLElement;
}

const px = (value: string): number => parseFloat(value);

/** Runs the clock in frames of 16ms, which is when `requestAnimationFrame` fires. */
function tick(ms: number): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    vi.advanceTimersByTime(16);
  }
}

/** A callback that records when, in ms from now, it was called. */
function stamp(): { call: () => void; times: number[] } {
  const start = Date.now();
  const times: number[] = [];

  return { call: () => times.push(Date.now() - start), times };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('constructor', () => {
  it('throws for anything that is not an element', () => {
    const message = 'You can only animate a valid element on the page.';

    expect(() => new Animate(null as unknown as HTMLElement)).toThrow(message);
    expect(() => new Animate(undefined as unknown as HTMLElement)).toThrow(message);
    expect(() => new Animate({} as unknown as HTMLElement)).toThrow(message);
    expect(() => new Animate('#box' as unknown as HTMLElement)).toThrow(message);
  });

  it('accepts any element with a tagName, SVG included (the original check)', () => {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');

    expect(() => new Animate(rect as unknown as HTMLElement)).not.toThrow();
  });

  it('throws when the settings are not an object', () => {
    expect(() => new Animate(box(), 'fast' as unknown as AnimateOptions)).toThrow('Parameters must be objects.');
  });
});

describe('chaining', () => {
  it('to() and delay() return the instance', () => {
    const animation = new Animate(box());

    expect(animation.to({ width: 100 })).toBe(animation);
    expect(animation.delay(10)).toBe(animation);
  });

  it('lets calls be chained, as the demo does', () => {
    const el = box();
    const animation = new Animate(el);

    expect(() =>
      animation.to({ width: '+25' }).delay(100).to({ opacity: 0 }).delay(200).to({ height: '+50' })
    ).not.toThrow();

    tick(500);

    expect(px(el.style.width)).toBe(35);
    expect(el.style.opacity).toBe('0');
    expect(px(el.style.height)).toBe(60);
  });
});

describe('animating', () => {
  it('ends exactly on the target, and calls back once, at the first frame after the duration', () => {
    const el = box();
    const done = stamp();

    new Animate(el).to({ width: 100 }, undefined, done.call);
    tick(1000);

    expect(el.style.width).toBe('100px');
    expect(done.times).toHaveLength(1);
    expect(done.times[0]).toBeGreaterThanOrEqual(200);
    expect(done.times[0]).toBeLessThan(216);
  });

  it.each(EASINGS)('%s ends exactly on the target', (easing) => {
    const el = box();

    new Animate(el, { easing }).to({ width: 100, opacity: 0 });
    tick(400);

    expect(el.style.width).toBe('100px');
    expect(el.style.opacity).toBe('0');
  });

  it('writes whole pixels', () => {
    const el = box();

    new Animate(el).to({ width: 100 });

    for (let frame = 0; frame < 14; frame++) {
      tick(16);
      expect(el.style.width).toMatch(/^\d+px$/);
    }
  });

  it('writes opacity as a plain number, not rounded and without px', () => {
    const el = box();

    new Animate(el).to({ opacity: 0 }, { duration: 100 });
    tick(48);

    const opacity = parseFloat(el.style.opacity);

    expect(el.style.opacity).not.toContain('px');
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
    expect(opacity).not.toBe(Math.round(opacity));
  });

  it('animates several properties at once', () => {
    const el = box();

    new Animate(el).to({ width: 100, height: 50, opacity: 0.5 });
    tick(400);

    expect([el.style.width, el.style.height, el.style.opacity]).toEqual(['100px', '50px', '0.5']);
  });

  it('adds to the value the property had when it started, for a string with + or -', () => {
    const el = box();
    const animation = new Animate(el);

    animation.to({ width: '+25' });
    tick(300);
    expect(el.style.width).toBe('35px');

    animation.to({ width: '-5' });
    tick(300);
    expect(el.style.width).toBe('30px');
  });

  // Original behavior: the check is on the first character, so a negative number is relative.
  it('treats a negative number as relative, never as "to -5" (original behavior)', () => {
    const el = box();

    new Animate(el).to({ width: -5 });
    tick(300);

    expect(el.style.width).toBe('5px');
  });

  it('accepts a numeric string, with or without px, as the target', () => {
    const el = box();
    const animation = new Animate(el);

    animation.to({ width: '100' });
    animation.to({ height: '80px' });
    tick(300);

    expect([el.style.width, el.style.height]).toEqual(['100px', '80px']);
  });

  it('takes CSS property names with hyphens', () => {
    const el = box();

    new Animate(el).to({ 'margin-left': 40 });
    tick(300);

    expect(el.style.marginLeft).toBe('40px');
  });

  // The current value is read with getPropertyValue, which only knows the hyphenated name, so a camelCase
  // property read as NaN and nothing happened.
  it('takes camelCase property names too, and they mean the same', () => {
    const hyphens = box();
    const camel = hyphens.cloneNode() as HTMLElement;

    const setProperty = vi.spyOn(camel.style, 'setProperty');

    document.body.appendChild(camel);
    new Animate(hyphens).to({ 'margin-left': 40 });
    new Animate(camel).to({ marginLeft: 40 });
    tick(300);

    expect(camel.style.marginLeft).toBe('40px');
    expect(camel.style.marginLeft).toBe(hyphens.style.marginLeft);
    // The name is written as the CSS name, in lower case with a hyphen, not as it was given.
    expect(setProperty.mock.calls.every((call) => call[0] === 'margin-left')).toBe(true);
    expect(setProperty).toHaveBeenCalled();
  });

  it('takes camelCase names for relative targets, and several properties at once', () => {
    const el = box('width:10px;margin-left:20px;padding-top:5px;opacity:1');

    new Animate(el).to({ marginLeft: '+10', paddingTop: 15, opacity: 0.5, width: 30 });
    tick(300);

    expect([el.style.marginLeft, el.style.paddingTop, el.style.opacity, el.style.width]).toEqual([
      '30px',
      '15px',
      '0.5',
      '30px'
    ]);
  });

  it('treats the two spellings of one property as one, the last one winning', () => {
    const el = box();

    new Animate(el).to({ 'margin-left': 10, marginLeft: 40 });
    tick(300);

    expect(el.style.marginLeft).toBe('40px');
  });

  // Original behavior: it wrote `NaNpx`, which the browser ignores. Now nothing is written, which
  // looks the same, so these also check that no write was attempted.
  it('leaves a property alone when its current value is not a number', () => {
    const el = box('height:10px');
    const setProperty = vi.spyOn(el.style, 'setProperty');

    new Animate(el).to({ width: 100, height: 50 });
    tick(300);

    expect(el.style.width).toBe('');
    expect(el.style.height).toBe('50px');
    expect(setProperty).not.toHaveBeenCalledWith('width', expect.anything());
  });

  it('leaves a property alone when the target is not a number', () => {
    const el = box();
    const setProperty = vi.spyOn(el.style, 'setProperty');

    new Animate(el).to({ width: 'wide', height: 50 });
    tick(300);

    expect(el.style.width).toBe('10px');
    expect(el.style.height).toBe('50px');
    expect(setProperty).not.toHaveBeenCalledWith('width', expect.anything());
  });

  it('finishes on the first frame when the duration is 0', () => {
    const el = box();
    const done = stamp();

    new Animate(el, { duration: 0 }).to({ width: 100 }, undefined, done.call);
    tick(48);

    expect(el.style.width).toBe('100px');
    expect(done.times).toHaveLength(1);
  });

  // Original behavior, both: the absolute formula reads the current value on every frame, so the
  // easing is applied to the distance that is left. "linear" is far from linear. A relative
  // target uses the value from the start, so it follows the curve exactly.
  it('moves an absolute target much faster than the curve at first (original behavior)', () => {
    const el = box('width:0px');

    new Animate(el).to({ width: 100 }, { duration: 400 });
    tick(192);

    expect(px(el.style.width)).toBeGreaterThan(90);
  });

  it('follows the curve exactly for a relative target', () => {
    const el = box('width:0px');

    new Animate(el).to({ width: '+100' }, { duration: 400 });
    tick(192);

    expect(px(el.style.width)).toBe(48);
  });
});

describe('settings', () => {
  it('uses 200ms and linear by default', () => {
    const done = stamp();

    new Animate(box()).to({ width: 100 }, undefined, done.call);
    tick(1000);

    expect(done.times[0]).toBeLessThan(216);
  });

  // The original ignored the constructor's settings in to(). Both the docs and the types say
  // they are the defaults, so now they are.
  it('uses the settings of the constructor for to()', () => {
    const done = stamp();

    new Animate(box(), { duration: 700 }).to({ width: 100 }, undefined, done.call);
    tick(1000);

    expect(done.times[0]).toBeGreaterThanOrEqual(700);
    expect(done.times[0]).toBeLessThan(720);
  });

  it('lets to() override them for that call only', () => {
    const el = box();
    const animation = new Animate(el, { duration: 300 });
    const first = stamp();

    animation.to({ width: 100 }, { duration: 100 }, first.call);
    tick(1000);
    expect(first.times[0]).toBeGreaterThanOrEqual(100);
    expect(first.times[0]).toBeLessThan(120);

    const second = stamp();

    animation.to({ width: 20 }, undefined, second.call);
    tick(1000);
    expect(second.times[0]).toBeGreaterThanOrEqual(300);
    expect(second.times[0]).toBeLessThan(320);
  });

  it('keeps the rest of the constructor settings when to() overrides only one', () => {
    const easing = vi.fn((progress: number) => progress);

    new Animate(box(), { duration: 300, easing }).to({ width: 100 }, { duration: 100 });
    tick(300);

    expect(easing).toHaveBeenCalled();
  });

  it('accepts a numeric string as the duration', () => {
    const done = stamp();

    new Animate(box(), { duration: '500' as unknown as number }).to({ width: 100 }, undefined, done.call);
    tick(1000);

    expect(done.times[0]).toBeGreaterThanOrEqual(500);
    expect(done.times[0]).toBeLessThan(520);
  });

  it('falls back when the duration is not a number', () => {
    const fallback = stamp();
    new Animate(box(), { duration: 'abc' as unknown as number }).to({ width: 100 }, undefined, fallback.call);
    tick(1000);
    expect(fallback.times[0]).toBeLessThan(216);

    const fromConstructor = stamp();
    new Animate(box(), { duration: 300 }).to(
      { width: 100 },
      { duration: 'abc' as unknown as number },
      fromConstructor.call
    );
    tick(1000);
    expect(fromConstructor.times[0]).toBeGreaterThanOrEqual(300);
    expect(fromConstructor.times[0]).toBeLessThan(320);
  });

  it('takes your own easing function, and gives it the progress from 0 to 1', () => {
    const easing = vi.fn((progress: number) => progress);

    new Animate(box(), { easing }).to({ width: 100 });
    tick(400);

    const seen = easing.mock.calls.map((call) => call[0]);

    expect(seen.length).toBeGreaterThan(3);
    expect(Math.min.apply(null, seen)).toBeGreaterThanOrEqual(0);
    expect(seen[seen.length - 1]).toBe(1);
  });

  it('ignores an unknown easing name, and the names Object has', () => {
    const run = (easing: unknown): string => {
      const el = box('width:0px');

      new Animate(el, { easing: easing as EasingName }).to({ width: 100 }, { duration: 400 });
      tick(96);

      return el.style.width;
    };
    const linear = run('linear');

    expect(run('nonsense')).toBe(linear);
    expect(run('constructor')).toBe(linear);
    expect(run('toString')).toBe(linear);
    expect(run('quint')).not.toBe(linear);
  });

  it('keeps the constructor easing when to() gives an unknown one', () => {
    const easing = vi.fn((progress: number) => progress);

    new Animate(box(), { easing }).to({ width: 100 }, { easing: 'nonsense' as EasingName });
    tick(300);

    expect(easing).toHaveBeenCalled();
  });

  // The original accepted a `delay` setting and never used it.
  it('ignores a delay setting', () => {
    const done = stamp();

    new Animate(box(), { delay: 500 } as AnimateOptions).to({ width: 100 }, undefined, done.call);
    tick(1000);

    expect(done.times[0]).toBeLessThan(216);
  });
});

describe('overlapping animations', () => {
  it('runs independently: both finish and each calls back once', () => {
    const el = box();
    const animation = new Animate(el);
    const done: string[] = [];

    animation.to({ width: 100 }, { duration: 200 }, () => done.push('width'));
    tick(64);
    animation.to({ height: 100 }, { duration: 200 }, () => done.push('height'));
    tick(600);

    expect([el.style.width, el.style.height]).toEqual(['100px', '100px']);
    expect(done).toEqual(['width', 'height']);
  });

  it('gives each call the settings of its own call', () => {
    const animation = new Animate(box());
    const short = stamp();
    const long = stamp();

    animation.to({ width: 100 }, { duration: 100 }, short.call);
    animation.to({ height: 100 }, { duration: 500 }, long.call);
    tick(1000);

    expect(short.times[0]).toBeLessThan(120);
    expect(long.times[0]).toBeGreaterThanOrEqual(500);
  });

  it('does not take the callback of a call that is already running', () => {
    const animation = new Animate(box());
    const done: string[] = [];

    animation.to({ width: 100 }, { duration: 200 }, () => done.push('A'));
    animation.delay(100);
    animation.to({ height: 100 }, { duration: 200 }, () => done.push('B'));
    tick(800);

    expect(done).toEqual(['A', 'B']);
  });
});

describe('delay', () => {
  it('holds back the call after it until the time is up', () => {
    const el = box();

    new Animate(el).delay(300).to({ height: 100 });
    tick(288);
    expect(el.style.height).toBe('10px');

    tick(48);
    expect(el.style.height).not.toBe('10px');
  });

  // Documented: every delay is counted from the moment it is called.
  it('counts each delay from its own call, so delays add up', () => {
    const animation = new Animate(box());
    const b = stamp();
    const c = stamp();

    animation.delay(300).to({ height: 50 }, undefined, b.call).delay(600).to({ opacity: 0 }, undefined, c.call);
    tick(1500);

    expect(b.times[0]).toBeGreaterThanOrEqual(500);
    expect(b.times[0]).toBeLessThan(520);
    expect(c.times[0]).toBeGreaterThanOrEqual(800);
    expect(c.times[0]).toBeLessThan(820);
  });

  it('lets a later call run at once when nothing was waiting for the delay', () => {
    const el = box();
    const animation = new Animate(el);

    animation.delay(100);
    tick(200);
    animation.to({ width: 100 });
    tick(32);

    expect(el.style.width).not.toBe('10px');
  });

  // Original behavior: one delay releases exactly one waiting call, and then holds the rest back
  // again. In a chain each delay is followed by one call, so it works. Two calls after one delay
  // leave the second waiting until another delay() comes.
  it('releases one waiting call per delay (original behavior)', () => {
    const el = box();

    new Animate(el).delay(100).to({ width: 100 }).to({ height: 100 });
    tick(600);

    expect(el.style.width).toBe('100px');
    expect(el.style.height).toBe('10px');
  });
});
