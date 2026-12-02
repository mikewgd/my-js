import {
  $q,
  $qAll,
  addClass,
  clicked,
  create,
  customEventTrigger,
  data,
  evt,
  hasClass,
  parObj,
  removeClass,
  removeEvt
} from '../../core';

/** `node`, or the nearest element above it, that has the class. `null` if none has. */
function withClass(node: Element | null, className: string): Element | null {
  while (node && node.nodeType === 1) {
    if (hasClass(node, className)) {
      return node;
    }

    node = node.parentNode as Element | null;
  }

  return null;
}

/** Options accepted by {@link Modal.show}. Only `width` is used. */
export interface ModalShowOptions {
  /** Maximum width of the modal in pixels. */
  width?: number | string;
}

/** Value of `event.detail` for the `modal.*` custom events. */
export interface ModalEventDetail {
  /** The modal element, or `null` if none was open. */
  modal: HTMLElement | null;
}

/**
 * Dialogs for lightboxes, user notifications and custom content.
 *
 * - Nested modals are not supported. Avoid nesting modals in `position: fixed`
 *   elements, and place modal HTML at the top level of the page when possible.
 * - Each modal needs a unique `id`.
 * - While a modal is open the class `js-modal-opened` is set on `<html>`.
 * - Open modals with `data-modal` links or with {@link Modal.show}.
 *
 * | Event | Fired when | `event.detail` |
 * | --- | --- | --- |
 * | `modal.opened` | a modal is opened | {@link ModalEventDetail} |
 * | `modal.closed` | a modal is closed | {@link ModalEventDetail} |
 * | `modal.destroyed` | {@link Modal.destroy} runs | {@link ModalEventDetail} |
 *
 * @example Markup for a modal
 * ```html
 * <div class="modal" id="unique-id3">
 *   <div class="modal-header">
 *     <h2 class="modal-header-title">Modal header</h2>
 *     <a href="#" class="modal-close">Close me</a>
 *   </div>
 *   <div class="modal-content">
 *     <p>Modal content.</p>
 *   </div>
 * </div>
 * ```
 *
 * @example Open from a link (the rel attribute must equal the modal id)
 * ```html
 * <a href="#" rel="unique-id3" data-modal="width:700">open modal</a>
 * ```
 * ```ts
 * const modals = new Modal();
 * modals.init();
 * ```
 *
 * @example Open from JavaScript
 * ```ts
 * modals.show('unique-id3', { width: 750 });
 * ```
 *
 * @example Listen for events
 * ```ts
 * document.addEventListener('modal.opened', (event) => {
 *   console.log('opened modal', (event as CustomEvent<ModalEventDetail>).detail.modal);
 * });
 * ```
 */
export class Modal {
  private triggers: HTMLElement[] = [];
  private modals: HTMLElement[] = [];
  private overlay: HTMLElement | null = null;
  private openedModal: HTMLElement | null = null;

  /**
   * Finds the `[data-modal]` links and `.modal` elements on the page, adds the
   * overlay and binds events. Calling it again re-scans the page.
   *
   * @throws If there are no `.modal` elements on the page.
   */
  init(): void {
    this.destroy();

    this.triggers = $qAll('[data-modal]');
    this.modals = $qAll('.modal');

    if (this.modals.length < 1) {
      throw new Error('There are no modals on the page.');
    }

    this.overlay = create('div', { class: 'modal-overlay hidden' });
    document.body.appendChild(this.overlay);
    this.bindEvents();
  }

  /**
   * Shows a modal and hides any other. Use this to open a modal without
   * `data-modal`.
   *
   * @param id - The `id` of the modal to display.
   * @param options - Overrides the defaults. Only `width` is used.
   * @throws If {@link Modal.init} has not been called, or no element has that id.
   */
  show(id: string, options?: ModalShowOptions): void {
    if (this.overlay === null) {
      throw new Error('Modal.init() must be called before Modal.show().');
    }

    const modal = $q(`#${id}`);

    this.hide();

    addClass(modal, 'active');
    removeClass(this.overlay, 'hidden');
    addClass(document.documentElement, 'js-modal-opened');

    this.openedModal = modal;
    customEventTrigger<ModalEventDetail>('modal.opened', { modal: modal });

    if (options && options.width !== undefined) {
      modal.style.maxWidth = options.width + 'px';
    }
  }

  /** Hides every modal. */
  hide(): void {
    if (this.openedModal) {
      removeClass(this.openedModal, 'active');
      customEventTrigger<ModalEventDetail>('modal.closed', { modal: this.openedModal });
    }

    if (this.overlay) {
      addClass(this.overlay, 'hidden');
    }

    removeClass(document.documentElement, 'js-modal-opened');
    this.openedModal = null;
  }

  /** Removes the event listeners and the overlay, and resets the modals. */
  destroy(): void {
    this.triggers.forEach((element) => {
      removeEvt(element, 'click', this.handleToggleClick);
    });

    removeEvt(document, 'click', this.handleCloseClick);

    if (this.overlay && this.overlay.parentNode) {
      this.overlay.parentNode.removeChild(this.overlay);
    }

    this.modals.forEach((element) => {
      element.removeAttribute('style');
      removeClass(element, 'active');
    });

    customEventTrigger<ModalEventDetail>('modal.destroyed', { modal: this.openedModal });

    this.overlay = null;
    this.openedModal = null;
    this.modals = [];
    this.triggers = [];
  }

  /** Listens to the links that open a modal, and to every click, which can close one. */
  private bindEvents(): void {
    this.triggers.forEach((element) => {
      evt(element, 'click', this.handleToggleClick);
    });

    evt(document, 'click', this.handleCloseClick);
  }

  // Handlers are arrow-function properties so each one is a single stable
  // function reference. removeEvt() needs the exact function passed to evt().

  /** A click on the overlay, or on a `.modal-close` element or anything inside one, closes the modal. */
  private handleCloseClick = (e: Event): void => {
    const target = clicked(e);

    if (hasClass(target, 'modal-overlay') || withClass(target, 'modal-close')) {
      e.preventDefault();
      this.hide();
    }
  };

  /** A link with `data-modal` was clicked: shows the modal its `rel` names. */
  private handleToggleClick = (e: Event): void => {
    // The link the listener is on, not the element that was clicked, which can be an icon inside it.
    const link = e.currentTarget as HTMLElement;
    e.preventDefault();

    const options = parObj(data(link, 'modal') || '');
    this.show(link.getAttribute('rel') || '', { width: options.width });
  };
}
