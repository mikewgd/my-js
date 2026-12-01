import {
  $q,
  $qAll,
  addClass,
  create,
  customEventTrigger,
  data,
  dimens,
  evt,
  extend,
  hasClass,
  isUndef,
  parObj,
  removeClass,
  removeEvt,
  setStyles,
  toBool,
  toInt,
  windowDimen
} from '../../core';

/** Where the tooltip goes, relative to the element that opens it. */
export type TooltipAlign = 'left' | 'right' | 'top' | 'bottom';

/** Settings for {@link Tooltip}, and for {@link Tooltip.show}. */
export interface TooltipOptions {
  /**
   * The width of the tooltip, in px.
   *
   * @defaultValue `150`
   */
  width?: number;

  /**
   * Where to put the tooltip, relative to the element that opens it.
   *
   * @defaultValue `'right'`
   */
  align?: TooltipAlign;

  /**
   * Keep the tooltip inside the window: if it would overflow, try the other alignments, then
   * the default width.
   *
   * @defaultValue `false`
   */
  smart?: boolean;

  /**
   * Keep the tooltip open for `delayTime` after the mouse leaves.
   *
   * @defaultValue `false`
   */
  delay?: boolean;

  /**
   * How long, in ms, to keep the tooltip open when `delay` is `true`.
   *
   * @defaultValue `3000`
   */
  delayTime?: number;
}

/** {@link TooltipOptions} after the defaults are applied and every value is checked. */
export interface ResolvedTooltipOptions {
  width: number;
  align: TooltipAlign;
  smart: boolean;
  delay: boolean;
  delayTime: number;
}

/** Value of `event.detail` for the `tooltip.*` custom events. */
export interface TooltipEventDetail {
  /** The tooltip element. */
  tooltip: HTMLElement;
  /** The options the tooltip was shown with. */
  options: ResolvedTooltipOptions;
}

const DEFAULTS: ResolvedTooltipOptions = {
  width: 150,
  align: 'right',
  smart: false,
  delay: false,
  delayTime: 3000
};

/** The order `smart` tries the alignments in. */
const ALIGNS: TooltipAlign[] = ['left', 'right', 'top', 'bottom'];

const ALIGNMENT_CLASSES = ['tooltip-left-align', 'tooltip-right-align', 'tooltip-top-align', 'tooltip-bottom-align'];

let dynamicCount = 0;

/** Whether `node` is `parent`, or something inside it. A `null` node (the mouse left the window) is not. */
function isInside(parent: Element, node: EventTarget | null): boolean {
  return node !== null && parent.contains(node as Node);
}

/** Whether `value` is one of the four alignments. */
function isAlign(value: string): value is TooltipAlign {
  return value === 'left' || value === 'right' || value === 'top' || value === 'bottom';
}

/**
 * Settings with `base` underneath: whatever `settings` does not give, or gives wrongly, comes from
 * `base`. The values of `settings` can be strings, as they are when they come from `data-tooltip`.
 */
function resolveOptions(base: ResolvedTooltipOptions, settings?: object): ResolvedTooltipOptions {
  const merged = extend<object, object>(base, isUndef(settings, true) ? {} : (settings as object)) as Record<
    string,
    unknown
  >;
  const align = String(merged.align).toLowerCase();

  return {
    width: toInt(merged.width, base.width),
    align: isAlign(align) ? align : base.align,
    smart: toBool(merged.smart, base.smart),
    delay: toBool(merged.delay, base.delay),
    delayTime: toInt(merged.delayTime, base.delayTime)
  };
}

/**
 * A message that appears when the cursor is over an element.
 *
 * - Each tooltip should have a unique `id` that matches the `rel` attribute of the element that opens it.
 * - Nested tooltips are not supported.
 * - Show tooltips with `data-tooltip`, or with {@link Tooltip.show}.
 * - Valid alignments are `right`, `left`, `top` and `bottom`, relative to the element that opens the tooltip.
 * - With `smart: true` the tooltip only checks that it fits in the window.
 * - An element with a `title` and no `rel` gets a tooltip made from the `title`.
 * - The settings you give the constructor are the defaults for every tooltip, and `data-tooltip` overrides them.
 *
 * | Event | Fired when | `event.detail` |
 * | --- | --- | --- |
 * | `tooltip.opened` | a tooltip is opened | {@link TooltipEventDetail} |
 * | `tooltip.closed` | a tooltip is closed | {@link TooltipEventDetail} |
 *
 * @example Markup of a tooltip
 * ```html
 * <div class="tooltip" id="unique-id1">
 *   <div class="tooltip-content">
 *     <h1 class="tight">Hello! I am a tooltip</h1>
 *     <p class="tight">I'm some text about the tooltip.</p>
 *   </div>
 * </div>
 * ```
 *
 * @example Showing a tooltip from a link: its rel has to equal the id of the tooltip
 * ```html
 * <a href="#" rel="unique-id1" data-tooltip="width:200:align:bottom">open tooltip</a>
 * ```
 * ```ts
 * const tooltips = new Tooltip({ delay: true });
 * tooltips.init();
 * ```
 *
 * @example Showing a tooltip with JavaScript, next to the element that opens it
 * ```ts
 * tooltips.show(document.getElementById('open') as HTMLAnchorElement, { width: 50 });
 * ```
 *
 * @example A tooltip made from the title of a link
 * ```html
 * <a href="#" data-tooltip="smart:true:delay:true" title="I am a tooltip">tooltip link</a>
 * ```
 *
 * @example Listening for events
 * ```ts
 * document.addEventListener('tooltip.opened', (event) => {
 *   const { tooltip, options } = (event as CustomEvent<TooltipEventDetail>).detail;
 *   console.log('opened', tooltip, options);
 * });
 * ```
 */
export class Tooltip {
  private options: ResolvedTooltipOptions;
  private tooltips: HTMLElement[] = [];

  /** The elements that open a tooltip: the ones with `data-tooltip`. */
  private triggers: HTMLAnchorElement[] = [];

  /** The options each tooltip that has been shown was shown with, to close it with the same ones. */
  private shown: Array<[HTMLElement, ResolvedTooltipOptions]> = [];
  private delayTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * @param settings - The defaults for every tooltip. `data-tooltip` and {@link Tooltip.show} override them.
   * @throws If `settings` is not an object.
   */
  constructor(settings?: TooltipOptions) {
    this.options = resolveOptions(DEFAULTS, settings);
  }

  /**
   * Finds the `[data-tooltip]` elements and the `.tooltip` elements on the page, makes tooltips for
   * the elements that have a `title` and no `rel`, and binds the events. Calling it again scans the page again.
   *
   * @throws If an element has neither a `rel` nor a `title`, or there are no `.tooltip` elements on the page.
   */
  init(): void {
    this.destroy();

    // The page is read here, not in the constructor: it can change, and init() can be called again.
    this.triggers = $qAll<HTMLAnchorElement>('[data-tooltip]');

    this.triggers.forEach((trigger) => {
      if (isUndef(trigger.rel, true)) {
        if (trigger.title) {
          dynamicCount++;
          trigger.rel = `MLTooltip-${dynamicCount}`;
          this.createTooltip(trigger);
        } else {
          // Gives back the titles of the tooltips made so far.
          this.destroy();
          throw new Error('Element to show the tooltip must have a valid rel attribute.');
        }
      }
    });

    this.tooltips = $qAll('.tooltip');

    if (this.tooltips.length < 1) {
      throw new Error('There are no tooltips on the page.');
    }

    this.bindEvents();
  }

  /**
   * Shows the tooltip of an element, next to it.
   *
   * @param trigger - The element that opens the tooltip. Its `rel` is the id of the tooltip.
   * @param options - Overrides the settings of the constructor, for this tooltip.
   * @throws If no element has the id in `rel`.
   *
   * @example
   * ```ts
   * tooltips.show(link, { width: 400, align: 'top' });
   * ```
   */
  show(trigger: HTMLAnchorElement, options?: TooltipOptions): void {
    this.open(trigger, options);
  }

  /** Hides every tooltip. */
  hide(): void {
    this.tooltips.forEach((tooltip) => {
      if (hasClass(tooltip, 'active')) {
        customEventTrigger<TooltipEventDetail>('tooltip.closed', {
          tooltip: tooltip,
          options: this.optionsOf(tooltip)
        });
        removeClass(tooltip, 'active');
      }
    });
  }

  /**
   * Removes the listeners, gives back the `title`s, removes the tooltips that were made from them,
   * and resets the others. {@link Tooltip.init} starts again, with the same settings.
   */
  destroy(): void {
    this.clearDelay();

    this.triggers.forEach((trigger) => {
      removeEvt(trigger, 'mouseover', this.handleMouseOver);
      removeEvt(trigger, 'mouseout', this.handleMouseOut);

      const title = data(trigger, 'title');

      if (title) {
        const tooltip = document.getElementById(trigger.rel);

        trigger.title = title;
        trigger.removeAttribute('data-title');

        if (tooltip && tooltip.parentNode) {
          tooltip.parentNode.removeChild(tooltip);
        }

        trigger.removeAttribute('rel');
      }
    });

    this.tooltips.forEach((tooltip) => {
      tooltip.removeAttribute('style');
      removeClass(tooltip, ALIGNMENT_CLASSES.join(' '), true);
      removeClass(tooltip, 'active');
    });

    this.tooltips = [];
    this.triggers = [];
    this.shown = [];
  }

  /** Makes the tooltip of an element that has a `title`. */
  private createTooltip(link: HTMLAnchorElement): void {
    const tooltip = create('div', { id: link.rel, class: 'tooltip' });
    const content = create('div', { class: 'tooltip-content' });
    const text = create('p');

    // Text, not HTML: a title with a tag in it is shown as it is written.
    text.textContent = link.title;
    content.appendChild(text);
    tooltip.appendChild(content);

    link.setAttribute('data-title', link.title);
    link.removeAttribute('title');

    document.body.appendChild(tooltip);
  }

  /** Listens for the mouse on every trigger. */
  private bindEvents(): void {
    this.triggers.forEach((trigger) => {
      evt(trigger, 'mouseover', this.handleMouseOver);
      evt(trigger, 'mouseout', this.handleMouseOut);
    });
  }

  /** Cancels the wait before a tooltip closes. */
  private clearDelay(): void {
    if (this.delayTimer !== null) {
      clearTimeout(this.delayTimer);
      this.delayTimer = null;
    }
  }

  /** Shows a tooltip. `options` can hold strings, as they do when they come from `data-tooltip`. */
  private open(trigger: HTMLAnchorElement, options?: object): void {
    const tooltip = $q('#' + trigger.rel);
    const resolved = resolveOptions(this.options, options);

    this.remember(tooltip, resolved);
    addClass(tooltip, 'active');

    this.place(trigger, tooltip, resolved.align, resolved.width);

    if (resolved.smart && this.overflows(tooltip)) {
      this.fit(trigger, tooltip, resolved);
    }

    customEventTrigger<TooltipEventDetail>('tooltip.opened', { tooltip: tooltip, options: resolved });
  }

  /** Keeps the options a tooltip is shown with, in place of the ones it was shown with before. */
  private remember(tooltip: HTMLElement, options: ResolvedTooltipOptions): void {
    for (let i = this.shown.length - 1; i >= 0; i--) {
      if (this.shown[i][0] === tooltip) {
        this.shown.splice(i, 1);
      }
    }

    this.shown.push([tooltip, options]);
  }

  /** The options a tooltip was shown with, or the settings of the constructor if it has not been shown. */
  private optionsOf(tooltip: HTMLElement): ResolvedTooltipOptions {
    for (let i = 0; i < this.shown.length; i++) {
      if (this.shown[i][0] === tooltip) {
        return this.shown[i][1];
      }
    }

    return this.options;
  }

  /**
   * Moves a tooltip that does not fit in the window to somewhere it does.
   *
   * It tries each alignment at the current width. If none fits, it tries them again at the default width.
   * If none fits then either, it goes back to the alignment and width that were asked for.
   */
  private fit(trigger: HTMLAnchorElement, tooltip: HTMLElement, options: ResolvedTooltipOptions): void {
    for (let round = 0; round < 2; round++) {
      if (round === 1) {
        this.place(trigger, tooltip, options.align, DEFAULTS.width);

        if (!this.overflows(tooltip)) {
          return;
        }
      }

      for (let i = 0; i < ALIGNS.length; i++) {
        this.place(trigger, tooltip, ALIGNS[i], null);

        if (!this.overflows(tooltip)) {
          return;
        }
      }
    }

    this.place(trigger, tooltip, options.align, options.width);
  }

  /** Sets the width (if there is one), the alignment class and the position of a tooltip. */
  private place(trigger: HTMLAnchorElement, tooltip: HTMLElement, align: TooltipAlign, width: number | null): void {
    if (width !== null) {
      tooltip.style.width = width + 'px';
    }

    removeClass(tooltip, ALIGNMENT_CLASSES.join(' '), true);
    addClass(tooltip, `tooltip-${align}-align`);
    this.setPosition(trigger, tooltip, align);
  }

  /**
   * Returns `true` if the tooltip is not all inside the window. `dimens` gives a position on the page,
   * so the scroll is taken off to get one in the window. (A page position is not comparable with the
   * window once the page is scrolled.)
   */
  private overflows(tooltip: HTMLElement): boolean {
    const viewport = windowDimen();
    const rect = dimens(tooltip);
    const left = rect.x - window.pageXOffset;
    const top = rect.y - window.pageYOffset;

    return left < 0 || top < 0 || left + rect.width > viewport.w || top + rect.height > viewport.h;
  }

  /** Sets the position of the tooltip. */
  private setPosition(trigger: HTMLAnchorElement, tooltip: HTMLElement, align: TooltipAlign): void {
    const tipDimens = dimens(trigger);
    const tooltipDimens = dimens(tooltip);
    const arrowSize = parseInt(window.getComputedStyle(tooltip, '::after').getPropertyValue('width'), 10);

    switch (align) {
      case 'left':
        setStyles(tooltip, {
          top: Math.abs(tooltipDimens.height / 2 - tipDimens.y - tipDimens.height) - 7 + 'px',
          left: tipDimens.x - tooltip.offsetWidth - arrowSize + 'px'
        });
        break;

      case 'top':
        setStyles(tooltip, {
          top: tipDimens.y - tooltipDimens.height - arrowSize + 'px',
          left: tipDimens.x - tooltip.offsetWidth / 2 + tipDimens.width / 2 + 'px'
        });
        break;

      case 'bottom':
        setStyles(tooltip, {
          top: tipDimens.y + tipDimens.height + arrowSize + 'px',
          left: tipDimens.x - tooltip.offsetWidth / 2 + tipDimens.width / 2 + 'px'
        });
        break;

      default:
        setStyles(tooltip, {
          top: Math.abs(tooltipDimens.height / 2 - tipDimens.y - tipDimens.height) - arrowSize + 'px',
          left: tipDimens.x + tipDimens.width + arrowSize + 'px'
        });
        break;
    }
  }

  // Handlers are arrow-function properties so each one is a single stable
  // function reference. removeEvt() needs the exact function passed to evt().

  /** The mouse is over a trigger, or over something inside it: opens its tooltip. */
  private handleMouseOver = (e: Event): void => {
    // The trigger the listener is on, not the element under the mouse, which can be an icon inside it.
    const trigger = e.currentTarget as HTMLAnchorElement;
    const attr = data(trigger, 'tooltip');

    // From one part of the trigger to another is not a new visit.
    if (isInside(trigger, (e as MouseEvent).relatedTarget)) {
      return;
    }

    this.clearDelay();
    this.open(trigger, parObj(attr === null ? '' : attr));
  };

  /** The mouse left a trigger: closes the tooltips, after the delay if the tooltip has one. */
  private handleMouseOut = (e: Event): void => {
    const trigger = e.currentTarget as HTMLAnchorElement;

    // Moving to another part of the trigger is not leaving it.
    if (isInside(trigger, (e as MouseEvent).relatedTarget)) {
      return;
    }

    const options = this.optionsOf($q('#' + trigger.rel));

    if (options.delay) {
      this.delayTimer = setTimeout(() => {
        this.delayTimer = null;
        this.hide();
      }, options.delayTime);
    } else {
      this.hide();
    }
  };
}
