import {
  $q,
  $qAll,
  addClass,
  bool,
  clicked,
  create,
  customEventTrigger,
  data,
  dimens,
  evt,
  extend,
  hasClass,
  isBool,
  isNum,
  isUndef,
  parObj,
  removeClass,
  removeEvt,
  setStyles,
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

/** A tooltip element. `MLTooltip` holds the options it was last shown with. */
export interface TooltipElement extends HTMLDivElement {
  MLTooltip?: ResolvedTooltipOptions;
}

/** Value of `event.detail` for the `tooltip.*` custom events. */
export interface TooltipEventDetail {
  /** The tooltip element. */
  tooltip: TooltipElement;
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

function isAlign(value: string): value is TooltipAlign {
  return value === 'left' || value === 'right' || value === 'top' || value === 'bottom';
}

/**
 * Settings with `base` underneath: whatever `params` does not give, or gives wrongly, comes from
 * `base`. The values of `params` can be strings, as they are when they come from `data-tooltip`.
 */
function resolveOptions(base: ResolvedTooltipOptions, params?: object): ResolvedTooltipOptions {
  const merged = extend<object, object>(base, isUndef(params, true) ? {} : (params as object)) as Record<string, unknown>;
  const align = String(merged.align).toLowerCase();
  const width = parseInt(String(merged.width), 10);

  return {
    width: isNaN(width) ? base.width : width,
    align: isAlign(align) ? align : base.align,
    smart: isBool(merged.smart) ? bool(merged.smart) === true : base.smart,
    delay: isBool(merged.delay) ? bool(merged.delay) === true : base.delay,
    delayTime: isNum(merged.delayTime) ? Number(merged.delayTime) : base.delayTime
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
 * - Every tooltip element gets `MLTooltip` added to it, with the options it was shown with.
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

// TODO: Any other enhancements you would suggest?

export class Tooltip {
  private options: ResolvedTooltipOptions;
  private tooltips: TooltipElement[] = [];
  // TODO: change this to allow more than just <a>.
  // NOTE: Also not crazy about the name `tips` does that make sense?
  private tips: HTMLAnchorElement[] = [];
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

    // NOTE: How come not in constructor?
    this.tips = $qAll<HTMLAnchorElement>('[data-tooltip]');

    this.tips.forEach((tip) => {
      if (isUndef(tip.rel, true)) {
        if (tip.title) {
          dynamicCount++;
          tip.rel = `MLTooltip-${dynamicCount}`;
          this.createTooltip(tip);
        } else {
          // Gives back the titles of the tooltips made so far.
          this.destroy();
          throw new Error('Element to show the tooltip must have a valid rel attribute.');
        }
      }
    });

    this.tooltips = $qAll<TooltipElement>('.tooltip');

    if (this.tooltips.length < 1) {
      throw new Error('There are no tooltips on the page.');
    }

    this.bindEvents();
  }

  /**
   * Shows the tooltip of an element, next to it.
   *
   * @param tip - The element that opens the tooltip. Its `rel` is the id of the tooltip.
   * @param options - Overrides the settings of the constructor, for this tooltip.
   * @throws If no element has the id in `rel`.
   *
   * @example
   * ```ts
   * tooltips.show(link, { width: 400, align: 'top' });
   * ```
   */
  show(tip: HTMLAnchorElement, options?: TooltipOptions): void {
    this.open(tip, options);
  }

  /** Hides every tooltip. */
  hide(): void {
    this.tooltips.forEach((tooltip) => {
      if (hasClass(tooltip, 'active')) {
        customEventTrigger<TooltipEventDetail>('tooltip.closed', {
          tooltip: tooltip,
          options: tooltip.MLTooltip || this.options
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

    this.tips.forEach((tip) => {
      removeEvt(tip, 'mouseover', this.handleMouseOver);
      removeEvt(tip, 'mouseout', this.handleMouseOut);

      const title = data(tip, 'title');

      if (title) {
        const tooltip = document.getElementById(tip.rel);

        tip.title = title;
        tip.removeAttribute('data-title');

        if (tooltip && tooltip.parentNode) {
          tooltip.parentNode.removeChild(tooltip);
        }

        tip.removeAttribute('rel');
      }
    });

    this.tooltips.forEach((tooltip) => {
      tooltip.removeAttribute('style');
      removeClass(tooltip, ALIGNMENT_CLASSES.join(' '), true);
      removeClass(tooltip, 'active');
    });

    this.tooltips = [];
    this.tips = [];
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

  private bindEvents(): void {
    this.tips.forEach((tip) => {
      evt(tip, 'mouseover', this.handleMouseOver);
      evt(tip, 'mouseout', this.handleMouseOut);
    });
  }

  private clearDelay(): void {
    if (this.delayTimer !== null) {
      clearTimeout(this.delayTimer);
      this.delayTimer = null;
    }
  }

  /** Shows a tooltip. `options` can hold strings, as they do when they come from `data-tooltip`. */
  private open(tip: HTMLAnchorElement, options?: object): void {
    const tooltip = $q<TooltipElement>('#' + tip.rel);
    const resolved = resolveOptions(this.options, options);

    // TODO: Should `options` handle this? Not sure if I need to
    // attach an object to the HTML element.
    tooltip.MLTooltip = resolved;
    addClass(tooltip, 'active');

    this.place(tip, tooltip, resolved.align, resolved.width);

    if (resolved.smart && this.overflows(tooltip)) {
      this.fit(tip, tooltip, resolved);
    }

    customEventTrigger<TooltipEventDetail>('tooltip.opened', { tooltip: tooltip, options: resolved });
  }

  /**
   * Moves a tooltip that does not fit in the window to somewhere it does.
   *
   * It tries each alignment at the current width. If none fits, it tries them again at the default width.
   * If none fits then either, it goes back to the alignment and width that were asked for: the original
   * looped forever here.
   */
  private fit(tip: HTMLAnchorElement, tooltip: TooltipElement, options: ResolvedTooltipOptions): void {
    for (let round = 0; round < 2; round++) {
      if (round === 1) {
        this.place(tip, tooltip, options.align, DEFAULTS.width);

        if (!this.overflows(tooltip)) {
          return;
        }
      }

      for (let i = 0; i < ALIGNS.length; i++) {
        this.place(tip, tooltip, ALIGNS[i], null);

        if (!this.overflows(tooltip)) {
          return;
        }
      }
    }

    this.place(tip, tooltip, options.align, options.width);
  }

  /** Sets the width (if there is one), the alignment class and the position of a tooltip. */
  private place(tip: HTMLAnchorElement, tooltip: TooltipElement, align: TooltipAlign, width: number | null): void {
    if (width !== null) {
      tooltip.style.width = width + 'px';
    }

    removeClass(tooltip, ALIGNMENT_CLASSES.join(' '), true);
    addClass(tooltip, `tooltip-${align}-align`);
    this.setPosition(tip, tooltip, align);
  }

  /**
   * Returns `true` if the tooltip is not all inside the window. `dimens` gives a position on the page,
   * so the scroll is taken off to get one in the window. (The original compared the page position with
   * the window, which is wrong once the page is scrolled.)
   */
  private overflows(tooltip: TooltipElement): boolean {
    const viewport = windowDimen();
    const rect = dimens(tooltip);
    const left = rect.x - window.pageXOffset;
    const top = rect.y - window.pageYOffset;

    return left < 0 || top < 0 || left + rect.width > viewport.w || top + rect.height > viewport.h;
  }

  /** Sets the position of the tooltip. */
  private setPosition(tip: HTMLAnchorElement, tooltip: TooltipElement, align: TooltipAlign): void {
    const tipDimens = dimens(tip);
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

  private handleMouseOver = (e: Event): void => {
    const tip = clicked(e) as HTMLAnchorElement;
    const attr = data(tip, 'tooltip');

    this.clearDelay();
    this.open(tip, parObj(attr === null ? '' : attr));
  };

  private handleMouseOut = (e: Event): void => {
    const tip = clicked(e) as HTMLAnchorElement;
    const tooltip = $q<TooltipElement>('#' + tip.rel);
    const options = tooltip.MLTooltip || this.options;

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
