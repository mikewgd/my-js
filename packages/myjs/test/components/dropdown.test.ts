import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dropdown, Events, evt } from '../../src';

const FRUITS = `
  <form>
    <select id="fruits" name="fruits">
      <option value="apple">Apple</option>
      <option value="orange" selected>Orange</option>
      <option value="kiwi" disabled>Kiwi</option>
    </select>
  </form>
`;

const instances: Dropdown[] = [];

/** Puts the markup in the page, lets `before` bind events to it, then converts the selects. */
function start(html: string, before?: () => void): Dropdown {
  document.body.innerHTML = html;

  if (before) {
    before();
  }

  const dropdown = new Dropdown();
  instances.push(dropdown);
  dropdown.init();

  return dropdown;
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector(selector) as T;
const $$ = (selector: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(selector));
const select = (id = 'fruits'): HTMLSelectElement => document.getElementById(id) as HTMLSelectElement;
const link = (n = 0): HTMLElement => $$('.dropdown-link')[n];
const option = (value: string): HTMLElement => $(`li[data-value="${value}"] a`);

/** jsdom has no layout, so every `offsetWidth` is 0. Gives them a width while `run` creates the selects. */
function withOffsetWidth(width: number, run: () => void): void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');

  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => width });

  try {
    run();
  } finally {
    if (original) {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', original);
    }
  }
}

afterEach(() => {
  instances.splice(0).forEach((dropdown) => dropdown.destroy());
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  Events.length = 0;
});

describe('init', () => {
  // The markup is documented, and pages style it, so it must be exactly this. The width is 1px
  // because jsdom measures every element as 0 wide.
  it('adds the custom select right after the <select>, with the documented markup', () => {
    start(FRUITS);

    expect(select().nextElementSibling).toBe($('.dropdown'));
    expect($('.dropdown').outerHTML).toBe(
      '<div class="dropdown" data-value="orange" style="width: 1px;">' +
        '<a href="#" class="dropdown-link" tabindex="-1" data-index="1">Orange</a>' +
        '<ul class="dropdown-menu">' +
        '<li data-value="apple" data-index="0"><a href="#" tabindex="-1">Apple</a></li>' +
        '<li data-value="orange" data-index="1"><a href="#" tabindex="-1">Orange</a></li>' +
        '<li class="disabled" data-value="kiwi" data-index="2"><a href="#" tabindex="-1">Kiwi</a></li>' +
        '</ul></div>'
    );
  });

  it('marks the <select> as converted, keeping it in the page', () => {
    start(FRUITS);

    expect(select().classList.contains('js-styled')).toBe(true);
    expect(select().value).toBe('orange');
  });

  it('sets the width to that of the menu, plus one', () => {
    withOffsetWidth(120, () => start(FRUITS));

    expect($('.dropdown').style.width).toBe('121px');
  });

  it('marks a disabled <select>', () => {
    start('<select id="fruits" disabled><option>A</option></select>');

    expect($('.dropdown').classList.contains('disabled')).toBe(true);
  });

  it('leaves alone <select>s with the class system, or that are already converted', () => {
    start('<select class="system"><option>A</option></select><select class="js-styled"><option>C</option></select>');

    expect($$('.dropdown')).toHaveLength(0);
  });

  // `styled` was what the original marked converted selects with. It means nothing now.
  it('converts a <select> that has the class styled, which the original used as its mark', () => {
    start('<select class="styled"><option>B</option></select>');

    expect($$('.dropdown')).toHaveLength(1);
  });

  it('takes the text of an option as the markup it is, and any value as an attribute', () => {
    start('<select id="fruits"><option value=\'a"b\'>Fish &amp; Chips</option></select>');

    expect(link().innerHTML).toBe('Fish &amp; Chips');
    expect($('.dropdown-menu li').getAttribute('data-value')).toBe('a"b');
  });

  it('chooses the first option when none is marked, as the browser does', () => {
    start('<select id="fruits"><option value="x">X</option><option value="y">Y</option></select>');

    expect(link().innerHTML).toBe('X');
    expect($('.dropdown').getAttribute('data-value')).toBe('x');
  });

  // Original behavior: it cleans the whitespace out of the parent of the <select>.
  it('removes the whitespace-only text nodes from the parent of the <select> (original behavior)', () => {
    start('<div id="wrap">\n  <select id="fruits"><option>A</option></select>\n  <span>x</span>\n</div>');

    const nodes = Array.from(($('#wrap') as HTMLElement).childNodes);

    expect(nodes.every((node) => node.nodeType !== 3)).toBe(true);
  });

  it('converts an empty <select> too', () => {
    start('<select id="fruits"></select>');

    expect($$('.dropdown')).toHaveLength(1);
    expect($$('.dropdown li')).toHaveLength(0);
  });

  it('waits for DOMContentLoaded while the page is still loading', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    start(FRUITS);

    expect($$('.dropdown')).toHaveLength(0);

    document.dispatchEvent(new Event('DOMContentLoaded'));

    expect($$('.dropdown')).toHaveLength(1);
  });

  it('reads the <select>s added while the page was loading', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    start('');
    document.body.innerHTML = FRUITS;
    document.dispatchEvent(new Event('DOMContentLoaded'));

    expect($$('.dropdown')).toHaveLength(1);
  });
});

describe('init again', () => {
  // The documented way to convert <select>s that are added later: ML.Dropdown().
  it('converts only the <select>s that are not converted yet', () => {
    const dropdown = start(FRUITS);
    const added = document.createElement('select');

    added.id = 'extra';
    added.innerHTML = '<option>New</option>';
    document.body.appendChild(added);
    dropdown.init();

    expect($$('.dropdown')).toHaveLength(2);
    expect($('#extra').classList.contains('js-styled')).toBe(true);
  });

  it('does nothing when there is nothing new', () => {
    const dropdown = start(FRUITS);
    const listeners = Events.length;

    dropdown.init();
    dropdown.init();

    expect($$('.dropdown')).toHaveLength(1);
    expect(Events).toHaveLength(listeners);
  });

  it('does not make the older custom selects react twice', () => {
    const dropdown = start(FRUITS);
    const added = document.createElement('select');

    added.innerHTML = '<option>New</option>';
    document.body.appendChild(added);
    dropdown.init();

    link(0).click();

    expect($$('.dropdown')[0].className).toBe('dropdown focus active');
  });
});

describe('opening and closing', () => {
  it('opens when the link is clicked, and closes when it is clicked again', () => {
    start(FRUITS);

    link().click();
    expect($('.dropdown').className).toBe('dropdown focus active');

    link().click();
    expect($('.dropdown').className).toBe('dropdown');
  });

  it('marks the current option', () => {
    start(FRUITS);

    link().click();

    expect($$('.dropdown li')[1].className).toBe('selected');
  });

  // The original used offsetTop, a position on the page, so the menu was too short as soon as the page was scrolled.
  it('sizes the menu to the room below the link in the window, wherever the page is scrolled', () => {
    start(FRUITS);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 });
    Object.defineProperty($('.dropdown'), 'offsetTop', { configurable: true, value: 1200 });
    Object.defineProperty($('.dropdown-link'), 'offsetHeight', { configurable: true, value: 24 });
    $('.dropdown').getBoundingClientRect = () => ({ top: 300 }) as DOMRect;

    link().click();

    // 700 (the window) - 300 (the top of the dropdown in the window) - 24 (the link) - 20 (a margin)
    expect($('.dropdown-menu').style.maxHeight).toBe('356px');
  });

  it('closes when the page is clicked elsewhere', () => {
    start(FRUITS);

    link().click();
    document.body.click();

    expect($('.dropdown').className).toBe('dropdown');
  });

  it('closes when the window loses focus', () => {
    start(FRUITS);

    link().click();
    window.dispatchEvent(new Event('blur'));

    expect($('.dropdown').className).toBe('dropdown');
  });

  it('keeps one open at a time', () => {
    start('<select id="a"><option>A</option></select><select id="b"><option>B</option></select>');

    link(0).click();
    link(1).click();

    expect($$('.dropdown')[0].className).toBe('dropdown');
    expect($$('.dropdown')[1].className).toBe('dropdown focus active');
  });

  it('does not open a disabled <select>', () => {
    start('<select id="fruits" disabled><option>A</option></select>');

    link().click();

    expect($('.dropdown').className).toBe('dropdown disabled');
  });

  it('opens an empty <select> without a current option', () => {
    start('<select id="fruits"></select>');

    // An error in a click listener does not reach click(): the page sees it as an uncaught error.
    const uncaught = vi.fn((e: ErrorEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    });
    window.addEventListener('error', uncaught, true);

    link().click();
    window.removeEventListener('error', uncaught, true);

    expect(uncaught).not.toHaveBeenCalled();
    expect($('.dropdown').className).toBe('dropdown focus active');
  });

  it('clears the selected look of the options when the mouse moves over one', () => {
    start(FRUITS);

    link().click();
    expect($$('.dropdown li')[1].className).toBe('selected');

    option('apple').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

    expect($$('.dropdown li.selected')).toHaveLength(0);
  });

  it('stops the click on the link from following it', () => {
    start(FRUITS);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });

    link().dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
  });

  // Original behavior: the className is replaced, so the option loses `disabled`.
  it('replaces every class of the current option, `disabled` too (original behavior)', () => {
    start('<select id="fruits"><option value="a" disabled selected>Dis</option><option value="b">B</option></select>');

    link().click();

    expect($$('.dropdown li')[0].className).toBe('selected');
  });
});

describe('choosing an option', () => {
  it('changes the <select>, the link and the value of the custom select', () => {
    start(FRUITS);

    link().click();
    option('apple').click();

    expect(select().value).toBe('apple');
    expect(select().selectedIndex).toBe(0);
    expect(select().options[0].selected).toBe(true);
    expect(link().innerHTML).toBe('Apple');
    expect(link().getAttribute('data-index')).toBe('0');
    expect($('.dropdown').getAttribute('data-value')).toBe('apple');
  });

  it('closes the menu', () => {
    start(FRUITS);

    link().click();
    option('apple').click();

    expect($('.dropdown').className).toBe('dropdown');
  });

  it('stops the click on the option from following it', () => {
    start(FRUITS);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });

    option('apple').dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
  });

  it('keeps the text of the option exactly, with no padding', () => {
    start('<select id="fruits"><option value="a">A &amp; B</option><option value="b">B</option></select>');

    option('b').click();
    expect(link().innerHTML).toBe('B');

    option('a').click();
    expect(link().innerHTML).toBe('A &amp; B');
  });

  it('cannot choose a disabled option, and leaves the menu open', () => {
    start(FRUITS);

    link().click();
    option('kiwi').click();

    expect(select().value).toBe('orange');
    expect($('.dropdown').className).toBe('dropdown focus active');
  });

  it('follows the <select> when it changes', () => {
    start(
      '<select id="fruits">\n  <option value="a">A</option>\n  <option value="b">B</option>\n  <option value="c">C</option>\n</select>'
    );

    select().selectedIndex = 2;
    select().dispatchEvent(new Event('change'));

    expect(link().innerHTML).toBe('C');
    expect($('.dropdown').getAttribute('data-value')).toBe('c');
    expect(link().getAttribute('data-index')).toBe('2');
  });

  it('shows focus on the custom select when the <select> has it, and removes it on blur', () => {
    start(FRUITS);

    select().dispatchEvent(new Event('focus'));
    expect($('.dropdown').classList.contains('focus')).toBe(true);

    link().click();
    select().dispatchEvent(new Event('blur'));
    expect($('.dropdown').className).toBe('dropdown');
  });
});

describe('the change event', () => {
  // The custom select stands in for the <select>, so choosing an option has to look to the page like the
  // browser's own change. The original called the handlers it found in `Events`, with no event.
  it('is fired on the <select> when an option is chosen, once, after the value has changed', () => {
    const seen: Array<[string, string, boolean]> = [];
    start(FRUITS);
    select().addEventListener('change', (e) => seen.push([select().value, e.type, e.bubbles]));

    link().click();
    option('apple').click();

    expect(seen).toEqual([['apple', 'change', true]]);
  });

  it('can be heard on the form, and by a handler bound with evt()', () => {
    const onForm = vi.fn();
    const mine = vi.fn();
    start(FRUITS);
    $('form').addEventListener('change', onForm);
    evt(select(), 'change', mine);

    link().click();
    option('apple').click();

    expect(onForm).toHaveBeenCalledTimes(1);
    expect(mine).toHaveBeenCalledTimes(1);
    expect(mine.mock.calls[0][0]).toBeInstanceOf(Event);
  });

  it('can be heard by a handler bound before the <select> was converted, and by one bound after', () => {
    const before = vi.fn();
    const after = vi.fn();
    start(FRUITS, () => select().addEventListener('change', before));
    select().addEventListener('change', after);

    link().click();
    option('apple').click();

    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('is not fired when the option that is already chosen is clicked', () => {
    const handler = vi.fn();
    start(FRUITS);
    select().addEventListener('change', handler);

    link().click();
    option('orange').click();

    expect(handler).not.toHaveBeenCalled();
  });

  it('is not fired by opening the menu, and the custom select is not asked for the other events', () => {
    const handler = vi.fn();
    start(FRUITS);
    ['click', 'change', 'focus', 'blur'].forEach((type) => select().addEventListener(type, handler));

    link().click();

    expect(handler).not.toHaveBeenCalled();
  });

  // The keyboard changes the <select> itself, which is hidden but can have the focus.
  it("is the browser's own when the <select> is changed with the keyboard: heard once, and the custom select follows", () => {
    const handler = vi.fn();
    start(FRUITS);
    select().addEventListener('change', handler);

    select().value = 'apple';
    select().dispatchEvent(new Event('change', { bubbles: true }));

    expect(handler).toHaveBeenCalledTimes(1);
    expect(link().innerHTML).toBe('Apple');
  });

  it('is heard once for each choice, however many are made', () => {
    const handler = vi.fn();
    start(FRUITS);
    select().addEventListener('change', handler);

    link().click();
    option('apple').click();
    link().click();
    option('orange').click();

    expect(handler).toHaveBeenCalledTimes(2);
    expect(select().value).toBe('orange');
  });

  it('is not fired for a disabled option', () => {
    const handler = vi.fn();
    start(FRUITS);
    select().addEventListener('change', handler);

    link().click();
    option('kiwi').click();

    expect(handler).not.toHaveBeenCalled();
  });

  it('is not fired after destroy()', () => {
    const handler = vi.fn();
    const dropdown = start(FRUITS);
    const old = option('apple');

    select().addEventListener('change', handler);
    dropdown.destroy();
    old.click();

    expect(handler).not.toHaveBeenCalled();
  });

  it('keeps the focus class of the custom select with the focus of the <select>', () => {
    start(FRUITS);

    select().dispatchEvent(new Event('focus'));
    expect($('.dropdown').classList.contains('focus')).toBe(true);

    select().dispatchEvent(new Event('blur'));
    expect($('.dropdown').classList.contains('focus')).toBe(false);
  });
});

describe('destroy', () => {
  it('removes the custom selects, and gives the <select>s back', () => {
    const dropdown = start(FRUITS);

    dropdown.destroy();

    expect($$('.dropdown')).toHaveLength(0);
    expect(select().classList.contains('js-styled')).toBe(false);
  });

  it('removes every listener it added, and keeps those of the page', () => {
    const mine = vi.fn();
    const dropdown = start(FRUITS, () => evt(select(), 'change', mine));
    const before = Events.length;

    dropdown.destroy();

    expect(before).toBeGreaterThan(1);
    expect(Events).toHaveLength(1);
    expect(Events[0][2]).toBe(mine);
  });

  it('stops reacting to clicks', () => {
    const dropdown = start(FRUITS);
    const old = link();

    dropdown.destroy();
    document.body.appendChild(old);
    old.click();

    expect(document.querySelectorAll('.focus, .active')).toHaveLength(0);
  });

  it('cancels the wait for DOMContentLoaded', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const dropdown = start(FRUITS);

    expect(Events).toHaveLength(1);

    dropdown.destroy();
    expect(Events).toHaveLength(0);

    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect($$('.dropdown')).toHaveLength(0);
  });

  it('lets init() convert the <select>s again', () => {
    const dropdown = start(FRUITS);

    dropdown.destroy();
    dropdown.init();

    expect($$('.dropdown')).toHaveLength(1);

    link().click();
    option('apple').click();
    expect(select().value).toBe('apple');
  });

  it('is safe before init()', () => {
    expect(() => new Dropdown().destroy()).not.toThrow();
  });
});
