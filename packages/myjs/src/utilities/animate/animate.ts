import { assertElement, clamp, extend, getStyle, isNum, isUndef } from '../../core';

/** The names of the built-in easing functions. */
export type EasingName = 'linear' | 'elastic' | 'quad' | 'quint' | 'circ' | 'back' | 'bounce';

/**
 * An easing function. It gets the progress of the animation, from 0 (just started) to 1
 * (finished), and returns how far along the value should be, also from 0 to 1.
 * It should return 0 for 0 and 1 for 1, so the animation ends exactly on its target.
 */
export type EasingFunction = (progress: number) => number;

/** Settings for {@link Animate}. */
export interface AnimateOptions {
  /**
   * The length of the animation, in ms.
   *
   * @defaultValue `200`
   */
  duration?: number;

  /**
   * How the value moves from the start to the target: the name of a built-in easing, or
   * your own {@link EasingFunction}. An unknown name is ignored.
   *
   * @defaultValue `'linear'`
   */
  easing?: EasingName | EasingFunction;
}

/**
 * The CSS properties to animate, and where to take them. The keys are CSS property names, with hyphens
 * (`'margin-left'`) or in camelCase (`marginLeft`): both mean the same.
 *
 * - A number (or a numeric string, with or without `px`) is the target. It is in pixels,
 *   except for `opacity`, which is a plain number.
 * - A string that starts with `+` or `-`, such as `'+25'`, is relative: it is added to the
 *   value the property has when the animation starts. A negative number counts as relative
 *   too, so `-10` and `'-10'` both mean "10 less than now", never "to -10".
 */
export type AnimateProps = Record<string, number | string>;

/** Called when an animation has finished. */
export type AnimateCallback = () => void;

interface ResolvedOptions {
  duration: number;
  easing: EasingFunction;
}

const EASING: Record<EasingName, EasingFunction> = {
  linear: (progress) => progress,

  elastic: (progress) => Math.pow(2, 10 * (progress - 1)) * Math.cos(((20 * Math.PI * 1.5) / 3) * progress),

  quad: (progress) => Math.pow(progress, 2),

  quint: (progress) => Math.pow(progress, 5),

  circ: (progress) => 1 - Math.sin(Math.acos(progress)),

  back: (progress) => Math.pow(progress, 2) * ((1 + 1.5) * progress - 1.5),

  bounce: (progress) => {
    for (let a = 0, b = 1; ; a += b, b /= 2) {
      if (progress >= (7 - 4 * a) / 11) {
        return -Math.pow((11 - 6 * a - 11 * progress) / 4, 2) + Math.pow(b, 2);
      }
    }
  }
};

const DEFAULTS: ResolvedOptions = {
  duration: 200,
  easing: EASING.linear
};

/** Whether `value` is the name of a built-in easing. */
function isEasingName(value: unknown): value is EasingName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EASING, value);
}

/**
 * Settings with `base` underneath: whatever `settings` does not give, or gives wrongly,
 * comes from `base`.
 */
function resolveOptions(base: ResolvedOptions, settings?: AnimateOptions): ResolvedOptions {
  const merged = extend<AnimateOptions, AnimateOptions>(
    base,
    isUndef(settings, true) ? {} : (settings as AnimateOptions)
  );
  let easing = base.easing;

  if (typeof merged.easing === 'function') {
    easing = merged.easing;
  } else if (isEasingName(merged.easing)) {
    easing = EASING[merged.easing];
  }

  return {
    duration: isNum(merged.duration) ? Number(merged.duration) : base.duration,
    easing: easing
  };
}

/** `marginLeft` as `margin-left`: the CSS name, which reading and setting a style by name need. */
function hyphenate(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
}

/** The current value of a CSS property in px, or `NaN` if it is not a number (`auto`, ...). */
function readPx(element: HTMLElement, property: string): number {
  return parseFloat(getStyle(element, property));
}

/** Whether a target is relative (`'+25'`, `'-10'`), not a place to go to. */
function isRelative(target: number | string): boolean {
  const first = String(target).charAt(0);

  return first === '+' || first === '-';
}

/**
 * Easily animate CSS values. [Credit](https://javascript.info/js-animation)
 *
 * - The built-in easings are `linear`, `elastic`, `quad`, `quint`, `circ`, `back` and `bounce`.
 *   You can also pass your own {@link EasingFunction}.
 * - Animate a relative value with a string: `'+25'` or `'-25'` adds to or takes from the value the
 *   property has when the animation starts.
 * - {@link Animate.to} animates CSS values, and can override the settings for that one animation.
 * - {@link Animate.delay} holds back the animations that come after it. Both return the
 *   instance, so calls chain.
 * - One `Animate` is for one element. Only px values, and `opacity`, can be animated.
 * - With CSS transitions most of this is obsolete: use them when you can.
 *
 * @example Global configuration
 * ```ts
 * const settings = { duration: 500, easing: 'bounce' } as const;
 * const animation = new Animate(document.getElementById('el') as HTMLElement, settings);
 *
 * animation.to({ width: 100 }, {}, () => {
 *   console.log('animation complete');
 * });
 * ```
 *
 * @example Chaining, with delays
 * ```ts
 * animation
 *   .to({ width: '+25', left: '+10' })
 *   .delay(1000)
 *   .to({ opacity: 0 })
 *   .delay(2000)
 *   .to({ opacity: 1, height: '+50' });
 * ```
 */
export class Animate {
  private element: HTMLElement;
  private options: ResolvedOptions;
  private delayed: Array<() => void> = [];
  private delayExecution = false;

  /**
   * @param element - The element to animate.
   * @param settings - Settings for every animation of this element. {@link Animate.to} can override them.
   * @throws If `element` is not an element.
   */
  constructor(element: HTMLElement, settings?: AnimateOptions) {
    assertElement(element, 'You can only animate a valid element on the page.');

    this.element = element;
    this.options = resolveOptions(DEFAULTS, settings);
  }

  /**
   * Animates CSS values. Several `to()` calls can run at the same time, each with its own
   * callback. After a {@link Animate.delay}, the call waits for it.
   *
   * @param props - The properties to animate, and their targets.
   * @param settings - Overrides the settings of the constructor, for this animation only.
   * @param callback - Called when this animation has finished.
   * @returns The instance, so calls can be chained.
   *
   * @example
   * ```ts
   * animation.to({ width: 100, opacity: 0.5 }, { duration: 1000, easing: 'quad' });
   * ```
   */
  to(props: AnimateProps, settings?: AnimateOptions, callback?: AnimateCallback): this {
    const options = resolveOptions(this.options, settings);

    if (this.delayExecution) {
      this.delayed.push(() => {
        this.run(props, options, callback);
      });
    } else {
      this.run(props, options, callback);
    }

    return this;
  }

  /**
   * Holds back the animations that are started after this call, until the time is up.
   *
   * Every delay is counted from the moment you call it, not from the end of the one before. For
   * a second delay of one second after a first of one second, pass `2000`.
   *
   * @param time - How long to wait, in ms.
   * @returns The instance, so calls can be chained.
   */
  delay(time: number): this {
    this.delayExecution = true;

    setTimeout(() => {
      this.delayExecution = false;

      const next = this.delayed.shift();

      if (next) {
        next();
      }

      if (this.delayed.length > 0) {
        this.delayExecution = true;
      }
    }, time);

    return this;
  }

  /**
   * One animation. All of its state is local, so animations do not affect each other.
   */
  private run(props: AnimateProps, options: ResolvedOptions, callback?: AnimateCallback): void {
    const element = this.element;
    const duration = options.duration > 0 ? options.duration : 1;
    const start = Date.now();
    const names: string[] = [];
    const targets: AnimateProps = {};
    const initial: Record<string, number> = {};

    for (const key in props) {
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        const name = hyphenate(key);

        names.push(name);
        targets[name] = props[key];
        initial[name] = readPx(element, name);
      }
    }

    const step = (): void => {
      const progress = clamp((Date.now() - start) / duration, 0, 1);
      const eased = options.easing(progress);

      // The current values are read again on every frame. For an
      // absolute target that means the easing is applied to the distance that is left,
      // not to the whole move.
      const current: Record<string, number> = {};

      for (let i = 0; i < names.length; i++) {
        current[names[i]] = readPx(element, names[i]);
      }

      for (let i = 0; i < names.length; i++) {
        const name = names[i];
        const target = targets[name];
        const value = isRelative(target)
          ? initial[name] + parseFloat(String(target)) * eased
          : current[name] + (parseFloat(String(target)) - current[name]) * eased;

        // Not a number: the property is not px (`auto`), or the target is not a number.
        // The browser would ignore `NaNpx`, so there is nothing to write.
        if (isNaN(value)) {
          continue;
        }

        if (name === 'opacity') {
          element.style.opacity = String(value);
        } else {
          element.style.setProperty(name, Math.round(value) + 'px');
        }
      }

      if (progress === 1) {
        if (typeof callback === 'function') {
          callback();
        }

        return;
      }

      requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  }
}
