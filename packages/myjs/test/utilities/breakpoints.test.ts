import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Breakpoints, Events } from '../../src';
import type { Breakpoint } from '../../src';

const ORIGINAL_WIDTH = window.innerWidth;
const instances: Breakpoints[] = [];
const listeners: Array<[string, EventListener]> = [];

/** Puts a `<style>` in the page with a `min-width` media query for each width. */
function addStyles(widths: number[], extra = ''): void {
  const rules = widths.map((width) => `@media (min-width: ${width}px) { a { color: red } }`).join('\n');
  const style = document.createElement('style');

  style.textContent = rules + extra;
  document.head.appendChild(style);
}

function setWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
}

/** Records the `detail` of every event of this name fired on `window`. */
function record<T = Breakpoint>(name: string): T[] {
  const details: T[] = [];
  const listener = (e: Event) => details.push((e as CustomEvent<T>).detail);

  window.addEventListener(name, listener);
  listeners.push([name, listener]);

  return details;
}

/** Creates a Breakpoints, starts it, and runs the timers so the first `switch` has fired. */
function start(width: number): Breakpoints {
  setWidth(width);

  const breakpoints = new Breakpoints();
  instances.push(breakpoints);
  breakpoints.init();
  vi.advanceTimersByTime(1);

  return breakpoints;
}

/** Resizes the window and runs one frame, which is when the resize is handled. */
function resizeTo(width: number): void {
  setWidth(width);
  window.dispatchEvent(new Event('resize'));
  vi.advanceTimersByTime(16);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});

afterEach(() => {
  instances.splice(0).forEach((breakpoints) => breakpoints.destroy());
  listeners.splice(0).forEach(([name, listener]) => window.removeEventListener(name, listener));
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.head.innerHTML = '';
  Events.length = 0;
  setWidth(ORIGINAL_WIDTH);
});

describe('reading the breakpoints', () => {
  it('uses bp-0 when the page has no min-width queries', () => {
    const switches = record('switch');

    start(1000);

    expect(switches).toEqual([{ name: 'bp-0', size: 0 }]);
  });

  it('ignores media queries that are not min-width', () => {
    addStyles([], '@media (max-width: 500px) { a { color: red } }');
    const switches = record('switch');

    start(1000);

    expect(switches).toEqual([{ name: 'bp-0', size: 0 }]);
  });

  it.each([
    [0, 'bp-0'],
    [575, 'bp-0'],
    [576, 'bp-576'],
    [767, 'bp-576'],
    [768, 'bp-768'],
    [991, 'bp-768'],
    [992, 'bp-992'],
    [1199, 'bp-992'],
    [1200, 'bp-1200'],
    // The original sorted the widths as text, so 1200 came before 576 and this gave bp-992.
    [1300, 'bp-1200'],
    [5000, 'bp-1200']
  ])('at %ipx the breakpoint is %s', (width, name) => {
    addStyles([576, 768, 992, 1200]);
    const switches = record('switch');

    start(width);

    expect(switches[switches.length - 1].name).toBe(name);
  });

  it('does not care about the order of the rules, or repeats', () => {
    addStyles([992, 576, 1200, 576, 768]);
    const switches = record('switch');

    start(800);

    expect(switches[switches.length - 1]).toEqual({ name: 'bp-768', size: 768 });
  });

  it('reads the min-width out of a longer query, and several from one rule', () => {
    addStyles([], '@media screen and (min-width: 600px) and (max-width: 900px) { a { color: red } }');
    addStyles([], '@media (min-width: 300px), (min-width: 700px) { a { color: red } }');
    const low = record('switch');
    start(350);
    expect(low[low.length - 1].name).toBe('bp-300');

    const mid = record('switch');
    start(650);
    expect(mid[mid.length - 1].name).toBe('bp-600');

    const high = record('switch');
    start(800);
    expect(high[high.length - 1].name).toBe('bp-700');
  });

  it('reads the queries of every stylesheet', () => {
    addStyles([576]);
    addStyles([768]);
    const switches = record('switch');

    start(800);

    expect(switches[switches.length - 1].name).toBe('bp-768');
  });

  it('skips a stylesheet it is not allowed to read, and keeps the others', () => {
    addStyles([576]);
    addStyles([768]);
    Object.defineProperty(document.styleSheets[0], 'cssRules', {
      get() {
        throw new DOMException('Blocked by the browser', 'SecurityError');
      }
    });
    const switches = record('switch');

    start(800);

    expect(switches[switches.length - 1].name).toBe('bp-768');
  });

  // Original behavior, all three, kept on purpose. Change them deliberately, not by accident.
  it('reads em and rem values as pixels (original behavior)', () => {
    addStyles([], '@media (min-width: 50rem) { a { color: red } }');
    const switches = record('switch');

    start(1000);

    expect(switches[switches.length - 1]).toEqual({ name: 'bp-50', size: 50 });
  });

  it('does not read the range syntax (width >= 768px) (original behavior)', () => {
    addStyles([], '@media (width >= 768px) { a { color: red } }');
    const switches = record('switch');

    start(1000);

    expect(switches[switches.length - 1].name).toBe('bp-0');
  });

  it('ignores rules that are not media rules', () => {
    addStyles([], 'a { color: red } @supports (display: grid) { a { color: blue } }');
    const switches = record('switch');

    start(1000);

    expect(switches[switches.length - 1].name).toBe('bp-0');
  });
});

describe('the switch event', () => {
  it('fires on window with the name and size, once the timers have run', () => {
    addStyles([768]);
    const switches = record('switch');

    setWidth(1000);
    const breakpoints = new Breakpoints();
    instances.push(breakpoints);
    breakpoints.init();

    expect(switches).toEqual([]);

    vi.advanceTimersByTime(1);

    expect(switches).toEqual([{ name: 'bp-768', size: 768 }]);
  });

  it('fires only when the breakpoint changes', () => {
    addStyles([576, 768]);
    const switches = record('switch');
    start(600);
    switches.length = 0;

    resizeTo(700);
    resizeTo(750);
    expect(switches).toEqual([]);

    resizeTo(800);
    expect(switches).toEqual([{ name: 'bp-768', size: 768 }]);

    resizeTo(900);
    expect(switches).toHaveLength(1);

    resizeTo(300);
    expect(switches).toHaveLength(2);
    expect(switches[1]).toEqual({ name: 'bp-0', size: 0 });
  });

  it('gives each listener its own copy, so changing it breaks nothing', () => {
    addStyles([768]);
    const switches = record('switch');
    start(500);

    switches[0].name = 'bp-768';
    resizeTo(800);

    expect(switches).toHaveLength(2);
    expect(switches[1]).toEqual({ name: 'bp-768', size: 768 });
  });

  it('fires debounce.resize once per frame, however many resizes came before it', () => {
    addStyles([768]);
    const debounced = record<unknown>('debounce.resize');
    start(500);

    setWidth(600);
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(16);

    expect(debounced).toEqual([{}]);
  });
});

describe('init', () => {
  it('does nothing the second time', () => {
    const switches = record('switch');
    const breakpoints = start(1000);

    breakpoints.init();
    vi.advanceTimersByTime(1);

    expect(switches).toHaveLength(1);
    expect(Events).toHaveLength(2);
  });

  it('binds the resize listeners once the DOM is ready', () => {
    start(1000);

    expect(Events.map((e) => e[1])).toEqual(['resize', 'debounce.resize']);
  });

  it('waits for DOMContentLoaded while the page is still loading', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    addStyles([768]);
    const switches = record('switch');
    setWidth(1000);

    const breakpoints = new Breakpoints();
    instances.push(breakpoints);
    breakpoints.init();
    vi.advanceTimersByTime(50);

    expect(switches).toEqual([]);
    expect(Events.map((e) => e[1])).toEqual(['DOMContentLoaded']);

    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(switches).toEqual([]);
    vi.advanceTimersByTime(1);

    expect(switches).toEqual([{ name: 'bp-768', size: 768 }]);
    expect(Events.map((e) => e[1])).toEqual(['resize', 'debounce.resize']);
  });

  it('reads styles added while the page was loading', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const switches = record('switch');
    setWidth(1000);

    const breakpoints = new Breakpoints();
    instances.push(breakpoints);
    breakpoints.init();
    addStyles([768]);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    vi.advanceTimersByTime(1);

    expect(switches).toEqual([{ name: 'bp-768', size: 768 }]);
  });
});

describe('destroy', () => {
  it('removes every listener', () => {
    const breakpoints = start(1000);
    expect(Events).toHaveLength(2);

    breakpoints.destroy();

    expect(Events).toHaveLength(0);
  });

  it('stops the events', () => {
    addStyles([768]);
    const switches = record('switch');
    const debounced = record<unknown>('debounce.resize');
    const breakpoints = start(500);
    switches.length = 0;

    breakpoints.destroy();
    resizeTo(900);

    expect(switches).toEqual([]);
    expect(debounced).toEqual([]);
  });

  it('cancels the first switch if it has not fired yet', () => {
    const switches = record('switch');

    setWidth(1000);
    const breakpoints = new Breakpoints();
    breakpoints.init();
    breakpoints.destroy();
    vi.advanceTimersByTime(50);

    expect(switches).toEqual([]);
  });

  it('cancels a resize that is waiting for its frame', () => {
    addStyles([768]);
    const debounced = record<unknown>('debounce.resize');
    const breakpoints = start(500);

    setWidth(900);
    window.dispatchEvent(new Event('resize'));
    breakpoints.destroy();
    vi.advanceTimersByTime(50);

    expect(debounced).toEqual([]);
  });

  it('cancels the wait for DOMContentLoaded', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const switches = record('switch');

    const breakpoints = new Breakpoints();
    breakpoints.init();
    expect(Events).toHaveLength(1);

    breakpoints.destroy();
    expect(Events).toHaveLength(0);

    document.dispatchEvent(new Event('DOMContentLoaded'));
    vi.advanceTimersByTime(50);
    expect(switches).toEqual([]);
  });

  it('lets init() start again, and read the CSS again', () => {
    addStyles([768]);
    const breakpoints = start(1000);

    breakpoints.destroy();
    addStyles([900]);
    const switches = record('switch');
    breakpoints.init();
    vi.advanceTimersByTime(1);

    expect(switches).toEqual([{ name: 'bp-900', size: 900 }]);
  });

  it('is safe before init()', () => {
    expect(() => new Breakpoints().destroy()).not.toThrow();
  });
});
