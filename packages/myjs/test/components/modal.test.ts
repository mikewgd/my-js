import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Events, Modal } from '../../src';

const MARKUP = `
  <a href="#" id="open-a" rel="m1" data-modal="">default</a>
  <a href="#" id="open-b" rel="m2" data-modal="width:700">wide</a>

  <div class="modal" id="m1">
    <div class="modal-header"><a href="#" class="modal-close">x</a></div>
    <div class="modal-content">one</div>
  </div>
  <div class="modal" id="m2">
    <div class="modal-header"><a href="#" class="modal-close">x</a></div>
    <div class="modal-content">two</div>
  </div>
`;

const $ = (selector: string) => document.querySelector(selector) as HTMLElement;
const overlay = () => $('.modal-overlay');

let modals: Modal;

beforeEach(() => {
  document.body.innerHTML = MARKUP;
  modals = new Modal();
});

afterEach(() => {
  modals.destroy();
  document.body.innerHTML = '';
  document.documentElement.className = '';
  Events.length = 0;
});

describe('init', () => {
  it('adds a hidden overlay to the body', () => {
    modals.init();

    expect(overlay()).not.toBeNull();
    expect(overlay().classList.contains('hidden')).toBe(true);
  });

  it('throws when the page has no modals', () => {
    document.body.innerHTML = '<p>nothing</p>';

    expect(() => modals.init()).toThrow('There are no modals on the page.');
  });

  it('can be called twice without duplicating the overlay or listeners', () => {
    modals.init();
    modals.init();

    expect(document.querySelectorAll('.modal-overlay')).toHaveLength(1);

    const opened = vi.fn();
    document.addEventListener('modal.opened', opened);
    $('#open-a').click();
    expect(opened).toHaveBeenCalledTimes(1);
    document.removeEventListener('modal.opened', opened);
  });
});

describe('show / hide', () => {
  it('shows a modal, reveals the overlay and flags <html>', () => {
    modals.init();
    modals.show('m1');

    expect($('#m1').classList.contains('active')).toBe(true);
    expect(overlay().classList.contains('hidden')).toBe(false);
    expect(document.documentElement.classList.contains('js-modal-opened')).toBe(true);
  });

  it('only shows one modal at a time', () => {
    modals.init();
    modals.show('m1');
    modals.show('m2');

    expect($('#m1').classList.contains('active')).toBe(false);
    expect($('#m2').classList.contains('active')).toBe(true);
  });

  it('applies the width option as max-width in px', () => {
    modals.init();
    modals.show('m1', { width: 750 });

    expect($('#m1').style.maxWidth).toBe('750px');
  });

  it('leaves max-width alone when no width is given', () => {
    modals.init();
    modals.show('m1', {});

    expect($('#m1').style.maxWidth).toBe('');
  });

  it('hide closes everything', () => {
    modals.init();
    modals.show('m1');
    modals.hide();

    expect($('#m1').classList.contains('active')).toBe(false);
    expect(overlay().classList.contains('hidden')).toBe(true);
    expect(document.documentElement.classList.contains('js-modal-opened')).toBe(false);
  });

  it('show throws a clear error before init()', () => {
    expect(() => modals.show('m1')).toThrow('Modal.init() must be called before Modal.show().');
  });

  it('show throws for an unknown id', () => {
    modals.init();

    expect(() => modals.show('nope')).toThrow("Element can't be found.");
  });

  it('hide is a no-op before init()', () => {
    expect(() => modals.hide()).not.toThrow();
  });
});

describe('events', () => {
  it('fires modal.opened and modal.closed with the modal in detail', () => {
    const opened = vi.fn();
    const closed = vi.fn();
    document.addEventListener('modal.opened', opened);
    document.addEventListener('modal.closed', closed);

    modals.init();
    modals.show('m1');
    modals.hide();

    expect((opened.mock.calls[0][0] as CustomEvent).detail.modal).toBe($('#m1'));
    expect((closed.mock.calls[0][0] as CustomEvent).detail.modal).toBe($('#m1'));

    document.removeEventListener('modal.opened', opened);
    document.removeEventListener('modal.closed', closed);
  });
});

describe('data-modal links', () => {
  it('opens the modal named by rel and prevents the default navigation', () => {
    modals.init();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    $('#open-a').dispatchEvent(click);

    expect($('#m1').classList.contains('active')).toBe(true);
    expect(click.defaultPrevented).toBe(true);
  });

  it('reads the width from data-modal', () => {
    modals.init();
    $('#open-b').click();

    expect($('#m2').style.maxWidth).toBe('700px');
  });
});

// The `rel` and `data-modal` are read from the link, not from the element that was clicked, which can be an
// icon inside it. Clicking the icon used to throw "Invalid selector": the icon has no `rel`.
describe('a click on something inside the link', () => {
  const ICON = '<a href="#" id="open-icon" rel="m1" data-modal="width:333"><span id="icon">&#9733;</span> Open</a>';

  beforeEach(() => {
    document.body.insertAdjacentHTML('afterbegin', ICON);
  });

  it('opens the modal of the link, with the width of the link', () => {
    modals.init();
    $('#icon').click();

    expect($('#m1').classList.contains('active')).toBe(true);
    expect($('#m1').style.maxWidth).toBe('333px');
  });

  it('does not follow the link', () => {
    modals.init();

    const e = new MouseEvent('click', { bubbles: true, cancelable: true });
    $('#icon').dispatchEvent(e);

    expect(e.defaultPrevented).toBe(true);
  });

  it('still opens it when the link itself is clicked', () => {
    modals.init();
    $('#open-icon').click();

    expect($('#m1').classList.contains('active')).toBe(true);
  });
});

describe('closing', () => {
  it('closes when something inside the close link is clicked', () => {
    $('#m1 .modal-close').innerHTML = '<span id="x">&times;</span> Close';
    modals.init();
    modals.show('m1');
    $('#x').click();

    expect($('#m1').classList.contains('active')).toBe(false);
  });

  it('does not close for a click on an element that only sits next to the close link', () => {
    modals.init();
    modals.show('m1');
    $('#m1 .modal-header').click();

    expect($('#m1').classList.contains('active')).toBe(true);
  });

  it('closes when the close link is clicked', () => {
    modals.init();
    modals.show('m1');
    $('#m1 .modal-close').click();

    expect($('#m1').classList.contains('active')).toBe(false);
  });

  it('closes when the overlay is clicked', () => {
    modals.init();
    modals.show('m1');
    overlay().click();

    expect($('#m1').classList.contains('active')).toBe(false);
  });

  it('stays open when the modal content is clicked', () => {
    modals.init();
    modals.show('m1');
    $('#m1 .modal-content').click();

    expect($('#m1').classList.contains('active')).toBe(true);
  });
});

describe('destroy', () => {
  it('removes the overlay and the listeners, and fires modal.destroyed', () => {
    modals.init();

    const destroyed = vi.fn();
    document.addEventListener('modal.destroyed', destroyed);

    modals.show('m1');
    modals.destroy();

    expect(overlay()).toBeNull();
    expect($('#m1').classList.contains('active')).toBe(false);
    expect(destroyed).toHaveBeenCalledTimes(1);

    // Listeners are gone: clicking a toggle no longer does anything.
    expect(() => $('#open-a').click()).not.toThrow();
    expect($('#m1').classList.contains('active')).toBe(false);
    expect(Events).toHaveLength(0);

    document.removeEventListener('modal.destroyed', destroyed);
  });

  // Legacy quirk, kept on purpose during the 1:1 port: init() starts by calling
  // destroy(), so `modal.destroyed` also fires on every init(). Listed in the
  // quirks backlog in MIGRATION.md. Change it deliberately, not by accident.
  it('init() fires modal.destroyed first (legacy behavior)', () => {
    const destroyed = vi.fn();
    document.addEventListener('modal.destroyed', destroyed);

    modals.init();

    expect(destroyed).toHaveBeenCalledTimes(1);
    document.removeEventListener('modal.destroyed', destroyed);
  });
});
