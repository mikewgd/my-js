import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Events, Tooltip } from '../../src';
import type { TooltipEventDetail, TooltipOptions } from '../../src';

const STATIC = `
  <a id="a" href="#" rel="t1" data-tooltip="">A</a>
  <div class="tooltip" id="t1"><div class="tooltip-content"><p>One</p></div></div>
`;

const instances: Tooltip[] = [];
const saved: Array<[string, PropertyDescriptor | undefined]> = [];

const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector(selector) as T;
/** The mouse comes over an element, from another one (or from outside the window). */
const over = (el: Element, from: Element | null = null) =>
  el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: from }));
/** The mouse leaves an element, for another one (or for outside the window). */
const out = (el: Element, to: Element | null = null) =>
  el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: to }));
/** The class names of an element, sorted: their order does not matter. */
const classes = (el: HTMLElement): string[] => Array.from(el.classList).sort();

/** Puts the markup in the page and creates the tooltip, without starting it. */
function create(html: string, settings?: TooltipOptions): Tooltip {
  document.body.innerHTML = html;

  const tooltip = new Tooltip(settings);
  instances.push(tooltip);

  return tooltip;
}

function start(html: string, settings?: TooltipOptions): Tooltip {
  const tooltip = create(html, settings);

  tooltip.init();

  return tooltip;
}

/** jsdom has no layout, so every `offset*` is 0. Gives an element a box that does not change. */
function box(el: HTMLElement, left: number, top: number, width: number, height: number): void {
  Object.defineProperty(el, 'offsetLeft', { configurable: true, get: () => left });
  Object.defineProperty(el, 'offsetTop', { configurable: true, get: () => top });
  Object.defineProperty(el, 'offsetWidth', { configurable: true, get: () => width });
  Object.defineProperty(el, 'offsetHeight', { configurable: true, get: () => height });
  Object.defineProperty(el, 'offsetParent', { configurable: true, get: () => null });
}

/** A tooltip sits where its style says, is as wide as its style says (150 by default) and is 52px high. */
function tooltipBox(el: HTMLElement): void {
  Object.defineProperty(el, 'offsetLeft', { configurable: true, get: () => parseFloat(el.style.left) || 0 });
  Object.defineProperty(el, 'offsetTop', { configurable: true, get: () => parseFloat(el.style.top) || 0 });
  Object.defineProperty(el, 'offsetWidth', { configurable: true, get: () => parseFloat(el.style.width) || 150 });
  Object.defineProperty(el, 'offsetHeight', { configurable: true, get: () => 52 });
  Object.defineProperty(el, 'offsetParent', { configurable: true, get: () => null });
}

/** The window, and how far the page is scrolled. */
function windowBox(width: number, height: number, scrollX = 0, scrollY = 0): void {
  const values: Record<string, number> = {
    innerWidth: width,
    innerHeight: height,
    pageXOffset: scrollX,
    pageYOffset: scrollY
  };

  Object.keys(values).forEach((name) => {
    if (!saved.some((entry) => entry[0] === name)) {
      saved.push([name, Object.getOwnPropertyDescriptor(window, name)]);
    }

    Object.defineProperty(window, name, { configurable: true, writable: true, value: values[name] });
  });
}

/** The standard page: a link of 39 x 16 at (450, 300), and a 150 x 52 tooltip, in a 1000 x 700 window. */
function layout(left = 450, top = 300, width = 39): void {
  windowBox(1000, 700);
  box($('#a'), left, top, width, 16);
  tooltipBox($('#t1'));
}

/** Records the `detail` of every event of this name fired on `document`. */
function record(name: string): TooltipEventDetail[] {
  const details: TooltipEventDetail[] = [];
  const listener = (e: Event) => details.push((e as CustomEvent<TooltipEventDetail>).detail);

  document.addEventListener(name, listener);
  listeners.push([name, listener]);

  return details;
}

const listeners: Array<[string, EventListener]> = [];

beforeEach(() => {
  const original = window.getComputedStyle.bind(window);

  // jsdom cannot compute a pseudo-element. The arrow is 7px wide.
  vi.spyOn(window, 'getComputedStyle').mockImplementation(((element: Element, pseudo?: string | null) =>
    pseudo
      ? ({ getPropertyValue: () => '7px' } as unknown as CSSStyleDeclaration)
      : original(element)) as typeof window.getComputedStyle);
});

afterEach(() => {
  instances.splice(0).forEach((tooltip) => tooltip.destroy());
  listeners.splice(0).forEach(([name, listener]) => document.removeEventListener(name, listener));
  saved.splice(0).forEach(([name, descriptor]) => {
    if (descriptor) {
      Object.defineProperty(window, name, descriptor);
    } else {
      delete (window as unknown as Record<string, unknown>)[name];
    }
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  Events.length = 0;
});

describe('init', () => {
  it('shows the tooltip when the mouse is over the element, and hides it when it leaves', () => {
    start(STATIC);

    over($('#a'));
    expect($('#t1').classList.contains('active')).toBe(true);

    out($('#a'));
    expect($('#t1').classList.contains('active')).toBe(false);
  });

  // The original found the elements in init(), so calling it again finds the ones added since.
  it('finds the elements when init() is called, not when the tooltip is created', () => {
    const tooltip = create('');

    document.body.innerHTML = STATIC;
    tooltip.init();
    over($('#a'));

    expect($('#t1').classList.contains('active')).toBe(true);
  });

  it('can be called again, and does not bind twice', () => {
    const tooltip = start(STATIC);
    const bound = Events.length;

    tooltip.init();
    tooltip.init();

    expect(Events).toHaveLength(bound);
    expect(bound).toBe(2);
  });

  it('throws when there are no tooltips on the page', () => {
    expect(() => start('<a href="#" rel="x" data-tooltip="">A</a>')).toThrow('There are no tooltips on the page.');
  });

  it('throws for an element with neither a rel nor a title, and gives back the titles of the ones made before it', () => {
    const tooltip = create(
      '<a id="a" href="#" data-tooltip="" title="Kept">A</a><a id="b" href="#" data-tooltip="">B</a>'
    );

    expect(() => tooltip.init()).toThrow('Element to show the tooltip must have a valid rel attribute.');
    expect($('#a').getAttribute('title')).toBe('Kept');
    expect($('#a').hasAttribute('rel')).toBe(false);
    expect($$('.tooltip')).toHaveLength(0);
  });
});

const $$ = (selector: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(selector));

describe('options', () => {
  it('reads the options of an element from data-tooltip, as numbers and booleans', () => {
    start(
      '<a id="a" href="#" rel="t1" data-tooltip="width:300:align:BOTTOM:smart:true:delay:true:delayTime:500">A</a><div class="tooltip" id="t1"></div>'
    );
    tooltipBox($('#t1'));
    windowBox(1000, 700);
    box($('#a'), 450, 300, 39, 16);
    const opened = record('tooltip.opened');

    over($('#a'));

    expect(opened[0].options).toEqual({ width: 300, align: 'bottom', smart: true, delay: true, delayTime: 500 });
  });

  it('uses the defaults for a value that is not valid', () => {
    start(
      '<a id="a" href="#" rel="t1" data-tooltip="width:wide:align:diagonal:smart:maybe:delay:2:delayTime:soon">A</a><div class="tooltip" id="t1"></div>'
    );
    layout();
    const opened = record('tooltip.opened');

    over($('#a'));

    expect(opened[0].options).toEqual({ width: 150, align: 'right', smart: false, delay: false, delayTime: 3000 });
  });

  // The original kept the string "false", which is truthy, so `smart:false` turned smart mode ON.
  it('reads smart:false and delay:false as false', () => {
    start(
      '<a id="a" href="#" rel="t1" data-tooltip="smart:false:delay:false">A</a><div class="tooltip" id="t1"></div>'
    );
    windowBox(1000, 700);
    box($('#a'), 930, 300, 31, 16);
    tooltipBox($('#t1'));
    const opened = record('tooltip.opened');

    over($('#a'));

    // It overflows on the right, and is left there: smart would have moved it.
    expect($('#t1').classList.contains('tooltip-right-align')).toBe(true);
    expect(opened[0].options.smart).toBe(false);
  });

  // The original ignored the settings of the constructor.
  it('uses the settings of the constructor as the defaults, and lets data-tooltip override them', () => {
    start(STATIC, { width: 300, align: 'left' });
    layout();

    over($('#a'));
    expect($('#t1').style.width).toBe('300px');
    expect($('#t1').classList.contains('tooltip-left-align')).toBe(true);

    $('#a').setAttribute('data-tooltip', 'align:top');
    over($('#a'));
    expect($('#t1').style.width).toBe('300px');
    expect($('#t1').classList.contains('tooltip-top-align')).toBe(true);
  });

  it('keeps the settings of the constructor after destroy() and init()', () => {
    const tooltip = start(STATIC, { width: 300 });
    layout();

    tooltip.destroy();
    tooltip.init();
    tooltipBox($('#t1'));
    over($('#a'));

    expect($('#t1').style.width).toBe('300px');
  });

  it('throws when the settings are not an object', () => {
    expect(() => new Tooltip('fast' as unknown as TooltipOptions)).toThrow('Parameters must be objects.');
  });

  it('gives the options in the tooltip.opened event, and puts nothing on the tooltip element', () => {
    start(STATIC, { width: 220 });
    layout();
    const opened = record('tooltip.opened');

    over($('#a'));

    expect(opened[0].options).toEqual({ width: 220, align: 'right', smart: false, delay: false, delayTime: 3000 });
    expect('MLTooltip' in $('#t1')).toBe(false);
  });

  it('closes a tooltip with the options it was opened with, also when the link changes its data-tooltip', () => {
    start(STATIC);
    layout();
    const closed = record('tooltip.closed');

    $('#a').setAttribute('data-tooltip', 'width:222');
    over($('#a'));
    $('#a').setAttribute('data-tooltip', 'width:333');
    out($('#a'));

    expect(closed).toHaveLength(1);
    expect(closed[0].options.width).toBe(222);
  });
});

// The numbers are the ones the original gave in real Chrome for this layout: a link of 39 x 16 at
// (450, 300), a tooltip of 150 x 52, and an arrow of 7px.
describe('position', () => {
  it.each([
    ['right', '283px', '496px'],
    ['left', '283px', '293px'],
    ['top', '241px', '394.5px'],
    ['bottom', '323px', '394.5px']
  ])('puts a %s tooltip at top %s and left %s', (align, top, left) => {
    start(STATIC);
    layout();
    $('#a').setAttribute('data-tooltip', 'align:' + align);

    over($('#a'));

    expect($('#t1').style.top).toBe(top);
    expect($('#t1').style.left).toBe(left);
    expect(classes($('#t1'))).toEqual(['active', 'tooltip', `tooltip-${align}-align`]);
  });

  it('sets the width, and moves to the new alignment class when it changes', () => {
    start(STATIC);
    layout();

    $('#a').setAttribute('data-tooltip', 'width:300:align:top');
    over($('#a'));
    $('#a').setAttribute('data-tooltip', 'align:bottom');
    over($('#a'));

    expect($('#t1').style.width).toBe('150px');
    expect(classes($('#t1'))).toEqual(['active', 'tooltip', 'tooltip-bottom-align']);
  });

  it('can be shown with JavaScript, next to the element', () => {
    const tooltip = start(STATIC);
    layout();

    tooltip.show($('#a') as HTMLAnchorElement, { width: 50, align: 'top' });

    expect($('#t1').style.width).toBe('50px');
    expect($('#t1').classList.contains('tooltip-top-align')).toBe(true);
  });

  it('can be shown without options', () => {
    const tooltip = start(STATIC);
    layout();

    expect(() => tooltip.show($('#a') as HTMLAnchorElement)).not.toThrow();
    expect($('#t1').classList.contains('active')).toBe(true);
  });

  it('throws when no element has the id in rel', () => {
    const tooltip = start(STATIC);

    $('#a').setAttribute('rel', 'missing');

    expect(() => tooltip.show($('#a') as HTMLAnchorElement)).toThrow("Element can't be found.");
  });
});

describe('smart', () => {
  it('leaves a tooltip that fits where it is', () => {
    start(STATIC);
    layout();
    $('#a').setAttribute('data-tooltip', 'smart:true');

    over($('#a'));

    expect($('#t1').classList.contains('tooltip-right-align')).toBe(true);
  });

  it('moves a tooltip that overflows the window to an alignment that fits', () => {
    start(STATIC);
    layout(930, 300, 31);
    $('#a').setAttribute('data-tooltip', 'smart:true');

    over($('#a'));

    expect($('#t1').classList.contains('tooltip-left-align')).toBe(true);
    expect($('#t1').style.left).toBe('773px');
    expect($('#t1').style.width).toBe('150px');
  });

  it('tries the alignments in the order left, right, top, bottom', () => {
    start(STATIC);
    windowBox(400, 300);
    box($('#a'), 120, 100, 30, 16);
    tooltipBox($('#t1'));
    $('#a').setAttribute('data-tooltip', 'smart:true:align:left');

    over($('#a'));

    // Left overflows. Right comes next in the order, and fits, so it wins over top and bottom, which fit too.
    expect($('#t1').classList.contains('tooltip-right-align')).toBe(true);
  });

  it('reaches bottom when it is the only one that fits', () => {
    start(STATIC);
    windowBox(300, 200);
    box($('#a'), 120, 10, 30, 16);
    tooltipBox($('#t1'));
    $('#a').setAttribute('data-tooltip', 'smart:true');

    over($('#a'));

    expect($('#t1').classList.contains('tooltip-bottom-align')).toBe(true);
  });

  it('goes back to the default width when no alignment fits at the width that was asked for', () => {
    start(STATIC);
    windowBox(300, 400);
    box($('#a'), 100, 150, 30, 16);
    tooltipBox($('#t1'));
    $('#a').setAttribute('data-tooltip', 'smart:true:width:400');

    over($('#a'));

    expect($('#t1').style.width).toBe('150px');
    expect($('#t1').classList.contains('tooltip-right-align')).toBe(true);
  });

  // The original looped forever here, and froze the page.
  it('stops, and keeps what was asked for, when nothing fits', () => {
    start(STATIC);
    windowBox(300, 200);
    box($('#a'), 10, 10, 30, 16);
    tooltipBox($('#t1'));
    $('#a').setAttribute('data-tooltip', 'smart:true:width:200:align:top');

    over($('#a'));

    expect($('#t1').style.width).toBe('200px');
    expect($('#t1').classList.contains('tooltip-top-align')).toBe(true);
    expect($('#t1').classList.contains('active')).toBe(true);
  });

  // The original compared the position on the page with the window, so once the page was scrolled
  // it saw a collision on every side and looped forever.
  it('works when the page is scrolled', () => {
    start(STATIC);
    windowBox(1000, 700, 0, 600);
    box($('#a'), 450, 900, 39, 16);
    tooltipBox($('#t1'));
    $('#a').setAttribute('data-tooltip', 'smart:true');

    over($('#a'));

    expect($('#t1').classList.contains('tooltip-right-align')).toBe(true);
    expect($('#t1').style.top).toBe('883px');
  });

  it('moves a tooltip that is above the top of the window when the page is scrolled', () => {
    start(STATIC);
    windowBox(1000, 700, 0, 900);
    box($('#a'), 450, 910, 39, 16);
    tooltipBox($('#t1'));
    $('#a').setAttribute('data-tooltip', 'smart:true:align:top');

    over($('#a'));

    // The link is 10px from the top of the window, so there is no room above it.
    expect($('#t1').classList.contains('tooltip-top-align')).toBe(false);
  });
});

describe('events', () => {
  it('fires tooltip.opened once, with the tooltip and its options', () => {
    start(STATIC);
    layout();
    const opened = record('tooltip.opened');

    over($('#a'));

    expect(opened).toHaveLength(1);
    expect(opened[0].tooltip).toBe($('#t1'));
    expect(opened[0].options).toEqual({ width: 150, align: 'right', smart: false, delay: false, delayTime: 3000 });
  });

  // The original fired it once for every alignment that was tried.
  it('fires tooltip.opened once when smart mode moves the tooltip', () => {
    start(STATIC);
    layout(930, 300, 31);
    const opened = record('tooltip.opened');
    $('#a').setAttribute('data-tooltip', 'smart:true');

    over($('#a'));

    expect($('#t1').classList.contains('tooltip-left-align')).toBe(true);
    expect(opened).toHaveLength(1);
  });

  it('fires tooltip.closed when an open tooltip is hidden, and not for one that is not open', () => {
    const tooltip = start(STATIC);
    layout();
    const closed = record('tooltip.closed');

    tooltip.hide();
    expect(closed).toHaveLength(0);

    over($('#a'));
    out($('#a'));

    expect(closed).toHaveLength(1);
    expect(closed[0].tooltip).toBe($('#t1'));
    expect(closed[0].options.width).toBe(150);
  });
});

describe('delay', () => {
  it('keeps the tooltip open for delayTime after the mouse leaves', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    start(STATIC);
    layout();
    $('#a').setAttribute('data-tooltip', 'delay:true:delayTime:250');

    over($('#a'));
    out($('#a'));
    vi.advanceTimersByTime(249);
    expect($('#t1').classList.contains('active')).toBe(true);

    vi.advanceTimersByTime(1);
    expect($('#t1').classList.contains('active')).toBe(false);
  });

  // The original ignored delay in the settings of the constructor.
  it('takes delay from the settings of the constructor', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    start(STATIC, { delay: true, delayTime: 250 });
    layout();

    over($('#a'));
    out($('#a'));
    vi.advanceTimersByTime(100);

    expect($('#t1').classList.contains('active')).toBe(true);
  });

  // Original behavior: moving to another link cancels the hide that was waiting, so both tooltips stay
  // open until the mouse leaves the second one, which closes every tooltip.
  it('leaves the first tooltip open when the mouse goes to another link before its hide (original behavior)', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    start(
      '<a id="a" href="#" rel="t1" data-tooltip="delay:true:delayTime:300">A</a><a id="b" href="#" rel="t2" data-tooltip="">B</a>' +
        '<div class="tooltip" id="t1"></div><div class="tooltip" id="t2"></div>'
    );

    over($('#a'));
    out($('#a'));
    over($('#b'));
    vi.advanceTimersByTime(500);

    expect($$('.tooltip.active').map((el) => el.id)).toEqual(['t1', 't2']);

    out($('#b'));

    expect($$('.tooltip.active')).toHaveLength(0);
  });

  it('cancels the hide when the mouse comes back', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    start(STATIC, { delay: true, delayTime: 250 });
    layout();

    over($('#a'));
    out($('#a'));
    vi.advanceTimersByTime(100);
    over($('#a'));
    vi.advanceTimersByTime(1000);

    expect($('#t1').classList.contains('active')).toBe(true);
  });
});

describe('a tooltip made from the title', () => {
  const DYNAMIC = '<a id="a" href="#" data-tooltip="" title="Hello there">A</a>';

  it('makes a tooltip with the documented markup, and moves the title to data-title', () => {
    start(DYNAMIC);

    expect($('.tooltip').outerHTML).toBe(
      `<div id="${$('#a').getAttribute('rel')}" class="tooltip"><div class="tooltip-content"><p>Hello there</p></div></div>`
    );
    expect($('#a').hasAttribute('title')).toBe(false);
    expect($('#a').getAttribute('data-title')).toBe('Hello there');
    expect($('.tooltip').parentNode).toBe(document.body);
  });

  it('shows the tooltip when the mouse is over the element', () => {
    start(DYNAMIC);

    over($('#a'));

    expect($('.tooltip').classList.contains('active')).toBe(true);
  });

  // The original used the time in ms, so elements made in the same ms shared an id: 30 got 2 in Chrome.
  it('gives every tooltip its own id', () => {
    start(Array.from({ length: 30 }, (_, i) => `<a href="#" data-tooltip="" title="Tip ${i}">T</a>`).join(''));

    const ids = $$('.tooltip').map((el) => el.id);

    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
    expect(ids.every((id) => /^MLTooltip-\d+$/.test(id))).toBe(true);
  });

  it('shows the text of each tooltip for its own element', () => {
    start('<a id="a" href="#" data-tooltip="" title="One">A</a><a id="b" href="#" data-tooltip="" title="Two">B</a>');

    over($('#b'));

    expect($$('.tooltip.active p').map((p) => p.textContent)).toEqual(['Two']);
  });

  // The original put the title in as HTML, so a title with a tag in it made an element.
  it('shows a title with a tag in it as text', () => {
    start('<a id="a" href="#" data-tooltip="" title="Hi &lt;b&gt;bold&lt;/b&gt; there">A</a>');

    expect($('.tooltip p').textContent).toBe('Hi <b>bold</b> there');
    expect($('.tooltip b')).toBeNull();
  });
});

describe('destroy', () => {
  it('gives back the title, and removes the tooltip that was made from it', () => {
    const tooltip = start('<a id="a" href="#" data-tooltip="" title="Hello">A</a>');

    tooltip.destroy();

    expect($('#a').getAttribute('title')).toBe('Hello');
    expect($('#a').hasAttribute('data-title')).toBe(false);
    expect($('#a').hasAttribute('rel')).toBe(false);
    expect($$('.tooltip')).toHaveLength(0);
  });

  it('resets a tooltip that was in the page, and leaves it there', () => {
    const tooltip = start(STATIC);
    layout();
    over($('#a'));

    tooltip.destroy();

    expect($('#t1')).not.toBeNull();
    expect($('#t1').className).toBe('tooltip');
    expect($('#t1').hasAttribute('style')).toBe(false);
    expect($('#a').getAttribute('rel')).toBe('t1');
  });

  it('removes every listener', () => {
    const tooltip = start(STATIC);

    tooltip.destroy();

    expect(Events).toHaveLength(0);

    over($('#a'));
    expect($('#t1').classList.contains('active')).toBe(false);
  });

  it('cancels a hide that is waiting', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const tooltip = start(STATIC, { delay: true, delayTime: 250 });
    layout();
    const closed = record('tooltip.closed');

    over($('#a'));
    out($('#a'));
    tooltip.destroy();
    vi.advanceTimersByTime(1000);

    expect(closed).toHaveLength(0);
  });

  // Without this, the timer of the old hide would close the tooltip that is open after the next init().
  it('does not let a hide that was waiting close a tooltip that is opened after init() again', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const tooltip = start(STATIC, { delay: true, delayTime: 250 });
    layout();

    over($('#a'));
    out($('#a'));
    tooltip.destroy();
    tooltip.init();
    tooltipBox($('#t1'));
    tooltip.show($('#a') as HTMLAnchorElement);
    vi.advanceTimersByTime(1000);

    expect($('#t1').classList.contains('active')).toBe(true);
  });

  it('is safe before init()', () => {
    expect(() => new Tooltip().destroy()).not.toThrow();
  });
});

// The `rel` and `data-tooltip` are read from the trigger, not from the element under the mouse, which can be
// an icon inside it. The icon used to throw, because it has neither.
describe('the element under the mouse', () => {
  const ICON =
    '<a id="a" href="#" rel="t1" data-tooltip="width:222:align:top">text <span id="s">icon</span></a>' +
    '<p id="away">away</p><div class="tooltip" id="t1"></div>';

  it('opens the tooltip of the link when the mouse is over something inside it, with the options of the link', () => {
    start(ICON);
    layout();
    const opened = record('tooltip.opened');

    over($('#s'), $('#away'));

    expect($('#t1').classList.contains('active')).toBe(true);
    expect(opened).toHaveLength(1);
    expect(opened[0].options).toMatchObject({ width: 222, align: 'top' });
  });

  it('closes it when the mouse leaves that element for somewhere else', () => {
    start(ICON);
    layout();

    over($('#s'), $('#away'));
    out($('#s'), $('#away'));

    expect($('#t1').classList.contains('active')).toBe(false);
  });

  it('keeps it open, and does not open it again, when the mouse moves between parts of the link', () => {
    start(ICON);
    layout();
    const opened = record('tooltip.opened');
    const closed = record('tooltip.closed');

    over($('#a'), $('#away'));
    out($('#a'), $('#s'));
    over($('#s'), $('#a'));
    out($('#s'), $('#a'));
    over($('#a'), $('#s'));

    expect($('#t1').classList.contains('active')).toBe(true);
    expect(opened).toHaveLength(1);
    expect(closed).toHaveLength(0);

    out($('#a'), $('#away'));
    expect(closed).toHaveLength(1);
    expect($('#t1').classList.contains('active')).toBe(false);
  });

  it('closes it when the mouse leaves the window', () => {
    start(ICON);
    layout();

    over($('#s'));
    out($('#s'));

    expect($('#t1').classList.contains('active')).toBe(false);
  });

  it('waits for the delay when the mouse leaves from inside the link, and not when it only moves inside it', () => {
    vi.useFakeTimers();
    start(ICON.replace('width:222', 'delay:true:delayTime:500:width:222'));
    layout();

    over($('#s'), $('#away'));
    out($('#s'), $('#a'));
    vi.advanceTimersByTime(1000);
    expect($('#t1').classList.contains('active')).toBe(true);

    out($('#s'), $('#away'));
    vi.advanceTimersByTime(499);
    expect($('#t1').classList.contains('active')).toBe(true);

    vi.advanceTimersByTime(1);
    expect($('#t1').classList.contains('active')).toBe(false);
  });
});
