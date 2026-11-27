import {
  $qAll,
  Events,
  addClass,
  clean,
  clicked,
  create,
  data,
  evt,
  getAttr,
  hasClass,
  nodeArr,
  removeClass,
  removeEvt,
  toggleClass
} from '../../core';

/** The events of the `<select>` that are passed on to the custom select. */
type BridgedType = 'click' | 'focus' | 'blur' | 'change';

/** A handler found in `Events`. It is called with no arguments, as the original did. */
type BridgedHandler = () => void;

/** A `<select>` and the custom select that stands in for it. */
interface DropdownItem {
  select: HTMLSelectElement;
  custom: HTMLDivElement;
}

/** The option that was chosen. */
interface OptionState {
  index: number;
  value: string;
  text: string;
}

// NOTE (GLOBAL): Are we not doing comments for private functions? I dont
// see comments for each function

function isBridged(type: string): type is BridgedType {
  return type === 'click' || type === 'focus' || type === 'blur' || type === 'change';
}

/**
 * Converts select menus into menus made of `div`s, so that they can be styled.
 *
 * - Every `<select>` on the page is converted, except those with the class `system`.
 * - The `<select>` stays in the page, hidden off screen and marked with the class `js-styled`, so
 *   forms still submit it. The custom select is added right after it.
 * - Events bound to the `<select>` with `ML.El.evt` / {@link evt} **before** it is converted are called
 *   for the custom select too: `focus`, `blur`, `change` and `click`. They are called with no
 *   arguments, and only the last one for each type is called.
 * - `optgroup` and multiple selection are not supported.
 * - Not accessible: there is no keyboard support.
 * - The script build converts the page for you when it loads, and `ML.Dropdown()` converts the
 *   `<select>`s that were added later. With modules, create one `Dropdown` and call {@link Dropdown.init}.
 *
 * @example Markup
 * ```html
 * <select id="fruits" name="fruits">
 *   <option value="apple">Apple</option>
 *   <option value="orange">Orange</option>
 *   <option value="strawberry">Strawberry</option>
 * </select>
 * ```
 *
 * @example Converting selects that were added later
 * ```ts
 * dropdown.init();
 * ```
 *
 * @example The markup it creates
 * ```html
 * <div class="dropdown" data-value="apple" style="width: 114px;">
 *   <a href="#" class="dropdown-link" tabindex="-1" data-index="0">Apple</a>
 *   <ul class="dropdown-menu">
 *     <li data-value="apple" data-index="0"><a href="#" tabindex="-1">Apple</a></li>
 *     <li data-value="orange" data-index="1"><a href="#" tabindex="-1">Orange</a></li>
 *     <li data-value="strawberry" data-index="2"><a href="#" tabindex="-1">Strawberry</a></li>
 *   </ul>
 * </div>
 * ```
 */

// TODO: Any enhancements you suggest?

export class Dropdown {
  private items: DropdownItem[] = [];
  private bridged: Record<BridgedType, Array<[HTMLSelectElement, BridgedHandler]>> = {
    click: [],
    focus: [],
    blur: [],
    change: []
  };
  private globalsBound = false;
  private waiting = false;

  /**
   * Converts the `<select>`s that are not converted yet. Call it again after adding `<select>`s
   * to the page: the ones that are already converted are left alone.
   *
   * If the page is still loading, it waits until the DOM is ready.
   */
  init(): void {
    if (document.readyState === 'loading') {
      if (!this.waiting) {
        this.waiting = true;
        evt(document, 'DOMContentLoaded', this.handleReady);
      }

      return;
    }

    this.scan();
  }

  /**
   * Removes the custom selects and every listener, and gives the `<select>`s back. The `<select>`s
   * can be converted again with {@link Dropdown.init}.
   */
  destroy(): void {
    removeEvt(document, 'DOMContentLoaded', this.handleReady);
    this.waiting = false;

    if (this.globalsBound) {
      removeEvt(document, 'click', this.handleDocumentClick);
      removeEvt(window, 'blur', this.handleWindowBlur);
      this.globalsBound = false;
    }

    this.items.forEach((item) => {
      nodeArr(item.custom.querySelectorAll('li:not(.disabled) a')).forEach((link) => {
        removeEvt(link, 'click', this.handleOptionClick);
        removeEvt(link, 'mouseover', this.handleOptionMouseOver);
      });

      removeEvt(item.select, 'focus', this.handleSelectFocus, true);
      removeEvt(item.select, 'blur', this.handleSelectBlur);
      removeEvt(item.select, 'change', this.handleSelectChange);

      if (item.custom.parentNode) {
        item.custom.parentNode.removeChild(item.custom);
      }

      removeClass(item.select, 'js-styled');
    });

    this.items = [];
    this.bridged = { click: [], focus: [], blur: [], change: [] };
  }

  /** Converts the `<select>`s that are not converted yet. */
  private scan(): void {
    // TODO: We can remove 'styled' I like using 'js-styled' instead.
    // `styled` is what the original marked converted selects with, and is still left alone.
    const selects = $qAll<HTMLSelectElement>('select:not(.system):not(.styled):not(.js-styled)');
    const created: DropdownItem[] = [];

    selects.forEach((select) => {
      created.push(this.createCustom(select));
      this.pushEvents(select);
    });

    this.items = this.items.concat(created);
    this.bindEvents(created);
  }

  private createCustom(select: HTMLSelectElement): DropdownItem {
    const div = create('div', { class: 'dropdown' });
    const link = create('a', { href: '#', class: 'dropdown-link', tabindex: -1 });
    const ul = create('ul', { class: 'dropdown-menu' });

    div.appendChild(link);
    div.appendChild(ul);
    addClass(select, 'js-styled');

    const parent = select.parentNode;

    if (parent) {
      clean(parent);

      // Adds the custom select after the <select>
      parent.insertBefore(div, select.nextSibling);
    }

    if (select.disabled) {
      addClass(div, 'disabled');
    }

    this.createLis(div, link, ul, nodeArr(select.options));

    // Sets the width of the new select div to the width of the <ul>
    div.style.width = ul.offsetWidth + 1 + 'px';

    return { select: select, custom: div };
  }

  /** Creates the `<li>` of each option. They are built with the DOM, so any value is safe in the markup. */
  private createLis(
    div: HTMLDivElement, 
    link: HTMLAnchorElement, 
    ul: HTMLUListElement, 
    options: HTMLOptionElement[]
  ): void {
    options.forEach((option, index) => {
      const attrs: Record<string, string | number> = { 'data-value': option.value, 'data-index': index };
      const li = option.disabled ? create('li', { class: 'disabled', ...attrs }) : create('li', attrs);
      const anchor = create('a', { href: '#', tabindex: -1 });

      anchor.innerHTML = option.innerHTML;
      li.appendChild(anchor);
      ul.appendChild(li);

      // If there is a selected option, put it in the dropdown link
      if (option.selected) {
        link.innerHTML = option.innerHTML;
        link.setAttribute('data-index', String(index));
        div.setAttribute('data-value', option.value);
      }
    });
  }

  /** Remembers the handlers bound to the `<select>`, to call them later for the custom select. */
  private pushEvents(select: HTMLSelectElement): void {
    for (let i = 0, len = Events.length; i < len; i++) {
      const bound = Events[i];

      // Only handlers of the events that are passed on. The original threw for any other type.
      if (bound[0] === select && isBridged(bound[1])) {
        this.bridged[bound[1]].push([select, bound[2] as unknown as BridgedHandler]);
      }
    }
  }

  /** Calls the handler that was bound to the `<select>` for this event, if any. */
  private attachOldEvt(select: HTMLSelectElement, type: BridgedType): void {
    const handlers = this.bridged[type];
    let found: BridgedHandler | null = null;

    for (let i = 0, len = handlers.length; i < len; i++) {
      if (handlers[i][0] === select) {
        found = handlers[i][1];
      }
    }

    if (found) {
      found.call(undefined);
    }
  }

  private itemOf(node: Node | null): DropdownItem | undefined {
    for (let i = 0, len = this.items.length; i < len; i++) {
      if (this.items[i].select === node || this.items[i].custom === node) {
        return this.items[i];
      }
    }

    return undefined;
  }

  private closeAll(except?: HTMLElement): void {
    this.items.forEach((item) => {
      if (item.custom !== except) {
        removeClass(item.custom, 'active focus', true);
      }
    });
  }

  private bindEvents(created: DropdownItem[]): void {
    created.forEach((item) => {
      nodeArr(item.custom.querySelectorAll('li:not(.disabled) a')).forEach((link) => {
        evt(link, 'click', this.handleOptionClick);
        evt(link, 'mouseover', this.handleOptionMouseOver);
      });

      evt(item.select, 'focus', this.handleSelectFocus, true);
      evt(item.select, 'blur', this.handleSelectBlur);
      evt(item.select, 'change', this.handleSelectChange);
    });

    if (!this.globalsBound) {
      evt(document, 'click', this.handleDocumentClick);
      evt(window, 'blur', this.handleWindowBlur);
      this.globalsBound = true;
    }
  }

  /** Changes the chosen option, in the custom select and in the `<select>`. */
  private selectOption(item: DropdownItem, state: OptionState): void {
    const link = item.custom.querySelector('.dropdown-link');

    if (link) {
      link.innerHTML = state.text;
      link.setAttribute('data-index', String(state.index));
    }

    item.custom.setAttribute('data-value', state.value);
    item.select.selectedIndex = state.index;
  }

  /** Opens and closes a custom select, with only one open at a time. */
  private toggleMenu(target: HTMLElement, parent: HTMLElement | null): void {
    if (parent && hasClass(parent, 'dropdown')) {
      if (target.className === 'dropdown-link') {
        const div = parent;
        const item = this.itemOf(div);
        const link = div.querySelector('.dropdown-link') as HTMLElement;
        const menu = div.querySelector('.dropdown-menu') as HTMLElement;

        toggleClass(div, 'focus');

        // Handles the toggling of the select menu and allowing only one to be open at a time.
        this.closeAll(div);

        toggleClass(div, 'active');
        // The room below the link, in the window. (The original used `div.offsetTop`, a position on the page,
        // so the menu was only the right height when the page was scrolled to the top.)
        menu.style.maxHeight = window.innerHeight - div.getBoundingClientRect().top - link.offsetHeight - 20 + 'px';

        // Adds selected to the currently selected item. A select with no options has none.
        const index = data(target, 'index');
        const current = index === null ? undefined : div.querySelectorAll('li')[Number(index)];

        if (current) {
          current.className = 'selected';
        }

        if (item) {
          this.attachOldEvt(item.select, 'click');
        }
      }
    } else {
      this.closeAll();
    }
  }

  // Handlers are arrow-function properties so each one is a single stable
  // function reference. removeEvt() needs the exact function passed to evt().

  private handleReady = (): void => {
    removeEvt(document, 'DOMContentLoaded', this.handleReady);
    this.waiting = false;
    this.scan();
  };

  private handleOptionClick = (e: Event): void => {
    const link = clicked(e);
    const li = link.parentNode as HTMLElement;
    const custom = (li.parentNode as Node).parentNode as HTMLDivElement;
    const item = this.itemOf(custom);
    const state: OptionState = {
      index: Number(data(li, 'index')),
      value: data(li, 'value') || '',
      text: link.innerHTML
    };

    if (item && state.value !== getAttr(custom, 'data-value')) {
      this.selectOption(item, state);
      this.attachOldEvt(item.select, 'change');
    }

    e.preventDefault();
  };

  private handleOptionMouseOver = (e: Event): void => {
    const ul = (clicked(e).parentNode as Node).parentNode as HTMLUListElement;

    nodeArr(ul.querySelectorAll('li')).forEach((li) => {
      removeClass(li, 'selected');
    });
  };

  /** Closes the custom selects when the page is clicked anywhere else. */
  private handleDocumentClick = (e: Event): void => {
    const target = clicked(e);
    const parent = target.parentNode as HTMLElement | null;

    if (hasClass(target, 'disabled') || (parent && hasClass(parent, 'disabled'))) {
      return;
    }

    if (parent && hasClass(parent, 'dropdown')) {
      e.preventDefault();
    }

    this.toggleMenu(target, parent);
  };

  private handleWindowBlur = (): void => {
    this.closeAll();
  };

  private handleSelectFocus = (e: Event): void => {
    const select = clicked(e) as HTMLSelectElement;
    const item = this.itemOf(select);

    if (item) {
      addClass(item.custom, 'focus');
      this.attachOldEvt(select, 'focus');
    }
  };

  private handleSelectBlur = (e: Event): void => {
    const select = clicked(e) as HTMLSelectElement;
    const item = this.itemOf(select);

    if (item) {
      removeClass(item.custom, 'active');
      removeClass(item.custom, 'focus');
      this.attachOldEvt(select, 'blur');
    }
  };

  private handleSelectChange = (e: Event): void => {
    const select = clicked(e) as HTMLSelectElement;
    const item = this.itemOf(select);
    const option = select.options[select.selectedIndex];

    if (item && option) {
      this.selectOption(item, { index: select.selectedIndex, value: option.value, text: option.innerHTML });
    }
  };
}
