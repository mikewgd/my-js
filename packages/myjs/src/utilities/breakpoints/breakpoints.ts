import { customEventTrigger, evt, ready, removeEvt } from '../../core';

/** A breakpoint: the value of `event.detail` for the `switch` event. */
export interface Breakpoint {
  /** `bp-` followed by the width, e.g. `bp-768`. */
  name: string;
  /** The `min-width` in pixels. `0` for `bp-0`, which covers everything below the smallest breakpoint. */
  size: number;
}

/** Turns widths into breakpoints: no duplicates, smallest first. */
function toBreakpoints(sizes: number[]): Breakpoint[] {
  const unique = sizes.filter((size, index) => sizes.indexOf(size) === index);

  unique.sort((a, b) => a - b);

  return unique.map((size) => ({ name: `bp-${size}`, size: size }));
}

/**
 * Reads every `min-width: <number>` from the media queries in the page's stylesheets.
 * Only the top-level `@media` rules of each sheet are looked at, and the unit is ignored.
 */
function readMinWidths(): number[] {
  const sizes: number[] = [];
  const sheets = document.styleSheets;

  for (let i = 0; i < sheets.length; i++) {
    let rules: CSSRuleList | null = null;

    // A stylesheet from another origin throws when its rules are read.
    try {
      rules = sheets[i].cssRules;
    } catch {
      continue;
    }

    if (!rules) {
      continue;
    }

    for (let j = 0; j < rules.length; j++) {
      const rule = rules[j];

      if (rule instanceof CSSMediaRule) {
        const pattern = /min-width:\s*(\d+)/g;
        const text = rule.media.mediaText;
        let match = pattern.exec(text);

        while (match !== null) {
          sizes.push(Number(match[1]));
          match = pattern.exec(text);
        }
      }
    }
  }

  return sizes;
}

/**
 * A custom resize event based on the "breakpoints", or media queries, in the CSS of the page.
 *
 * It reads the `min-width` media queries from the page's stylesheets and fires a `switch`
 * event on `window` when the width of the window moves from one breakpoint to another.
 * The event gives the name and the width in pixels of the new breakpoint, as a {@link Breakpoint}.
 *
 * - Only `min-width` media queries are read, and the number in them is taken as pixels.
 * - Each breakpoint is named `bp-{width}`. `bp-0` always exists: it is the width below the smallest query.
 * - `switch` fires once when it starts, so you learn the current breakpoint without resizing.
 * - The CSS is read once the DOM is ready, so styles in the `<head>` and in the `<body>` are both seen.
 * - The `<script>` build starts one for you when it loads, so there is nothing to call. Start a
 *   second one and every event fires twice. With modules, create one and call {@link Breakpoints.init}.
 *
 * | Event | Fired on | Fired when | `event.detail` |
 * | --- | --- | --- | --- |
 * | `switch` | `window` | the page starts, and each time the breakpoint changes | {@link Breakpoint} |
 * | `debounce.resize` | `window` | the window was resized, at most once per frame | `{}` |
 *
 * @example Using the custom event
 * ```ts
 * window.addEventListener('switch', (event) => {
 *   const breakpoint = (event as CustomEvent<Breakpoint>).detail;
 *
 *   console.log(breakpoint.name); // name of the breakpoint
 *   console.log(breakpoint.size); // width in px of the breakpoint
 * });
 * ```
 *
 * @example Starting it with modules
 * ```ts
 * const breakpoints = new Breakpoints();
 * breakpoints.init();
 * ```
 */
export class Breakpoints {
  private state: Breakpoint | null = null;
  private breakpoints: Breakpoint[] = toBreakpoints([0]);
  private initialized = false;
  private frame: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cancelWait: (() => void) | null = null;

  /**
   * Starts watching the window. Calling it again does nothing.
   *
   * If the page is still loading, it waits until the DOM is ready, so the stylesheets and the
   * listeners added by the page's own scripts are in place. Then it reads the CSS and fires
   * the first `switch`.
   */
  init(): void {
    if (this.initialized) {
      return;
    }

    this.initialized = true;

    let done = false;
    const cancel = ready(() => {
      done = true;
      this.cancelWait = null;
      this.start();
    });

    // `ready()` has run the function already if the DOM was ready.
    if (!done) {
      this.cancelWait = cancel;
    }
  }

  /**
   * Stops watching: removes the listeners and cancels anything that is waiting.
   * Calling {@link Breakpoints.init} afterwards starts again and reads the CSS again.
   */
  destroy(): void {
    if (this.cancelWait !== null) {
      this.cancelWait();
      this.cancelWait = null;
    }

    removeEvt(window, 'resize', this.handleResize);
    removeEvt(window, 'debounce.resize', this.handleDebouncedResize);

    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
    }

    if (this.timer !== null) {
      clearTimeout(this.timer);
    }

    this.frame = null;
    this.timer = null;
    this.state = null;
    this.breakpoints = toBreakpoints([0]);
    this.initialized = false;
  }

  /** Reads the CSS, finds the current breakpoint, and starts listening for resizes. */
  private start(): void {
    this.breakpoints = toBreakpoints([0].concat(readMinWidths()));
    this.update();

    evt(window, 'resize', this.handleResize);
    evt(window, 'debounce.resize', this.handleDebouncedResize);

    // Not at once, so code that runs right after this has time to add its listeners.
    this.timer = setTimeout(this.handleInitial, 1);
  }

  /** Finds the current breakpoint: the largest one that fits the width. Returns `true` if it changed. */
  private update(): boolean {
    const width = window.innerWidth;
    let match = this.breakpoints[0];

    for (let i = 1; i < this.breakpoints.length; i++) {
      if (width >= this.breakpoints[i].size) {
        match = this.breakpoints[i];
      }
    }

    const changed = this.state === null || this.state.name !== match.name;

    this.state = { name: match.name, size: match.size };

    return changed;
  }

  /** Fires `switch` with a copy, so a listener cannot change the state it is compared with. */
  private emit(): void {
    if (this.state !== null) {
      customEventTrigger<Breakpoint>('switch', { name: this.state.name, size: this.state.size }, window);
    }
  }

  // Handlers are arrow-function properties so each one is a single stable
  // function reference. removeEvt() needs the exact function passed to evt().

  /** Fires the first `switch`, just after `init()`, so code that runs right after it has added its listeners. */
  private handleInitial = (): void => {
    this.timer = null;
    this.emit();
  };

  /** The window was resized: asks for a debounced resize at the next frame, once for any number of resizes. */
  private handleResize = (): void => {
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
    }

    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      customEventTrigger('debounce.resize', {}, window);
    });
  };

  /** The resizing has settled: fires `switch` if the breakpoint changed. */
  private handleDebouncedResize = (): void => {
    if (this.update()) {
      this.emit();
    }
  };
}
