import {
  addClass,
  assertElement,
  clamp,
  clicked,
  create,
  cssTransform,
  cssTransition,
  customEventTrigger,
  evt,
  extend,
  getStyle,
  hasClass,
  isUndef,
  nodeArr,
  removeClass,
  removeEvt,
  toBool,
  toInt
} from '../../core';

/** Settings for {@link Carousel}. */
export interface CarouselOptions {
  /**
   * The slide to start on, counting from 0. A number past the last slide starts on the last one.
   *
   * @defaultValue `0`
   */
  current?: number;

  /**
   * Move to the next slide by itself, every `autoplaySpeed`. Any use of the carousel (a button, a dot, a key,
   * a swipe, `next()`, `prev()` or `goTo()`) stops it.
   *
   * @defaultValue `false`
   */
  autoplay?: boolean;

  /**
   * How long autoplay waits between slides, in ms.
   *
   * @defaultValue `2000`
   */
  autoplaySpeed?: number;

  /**
   * Show a dot for each slide.
   *
   * @defaultValue `false`
   */
  dots?: boolean;

  /**
   * Show the Next and Previous links.
   *
   * @defaultValue `true`
   */
  nav?: boolean;

  /**
   * The left and right arrow keys change the slide. The carousel, or something inside it, has to have the focus.
   *
   * @defaultValue `false`
   */
  arrowKeys?: boolean;

  /**
   * Swipe to change the slide, on a touch screen.
   *
   * @defaultValue `false`
   */
  touch?: boolean;

  /**
   * Go from the last slide to the first, and from the first to the last, as if the slides were in a loop.
   *
   * @defaultValue `false`
   */
  infinite?: boolean;
}

/** {@link CarouselOptions} after the defaults are applied and every value is checked. */
export interface ResolvedCarouselOptions {
  current: number;
  autoplay: boolean;
  autoplaySpeed: number;
  dots: boolean;
  nav: boolean;
  arrowKeys: boolean;
  touch: boolean;
  infinite: boolean;
}

/** The options in the `detail` of the `carousel.*` events: the settings, and the slide the carousel is on. */
export interface CarouselEventOptions extends ResolvedCarouselOptions {
  /** The index of the current slide, counting from 0. */
  currentSlideIndex: number;
}

/** Called after each slide has moved. */
export type CarouselCallback = (index: number, el: HTMLElement) => void;

/** Value of `event.detail` for the `carousel.*` custom events. */
export interface CarouselEventDetail {
  /** The carousel element. */
  carousel: HTMLElement;
  /** The settings of the carousel, and the index of the slide it is on. */
  options: CarouselEventOptions;
}

/** The parts the carousel builds, or looks up, when it starts. */
interface CarouselElements {
  ul: HTMLElement;
  nextButton: HTMLAnchorElement | null;
  prevButton: HTMLAnchorElement | null;
  dots: HTMLDivElement | null;
}

const DEFAULTS: ResolvedCarouselOptions = {
  current: 0,
  autoplay: false,
  autoplaySpeed: 2000,
  dots: false,
  nav: true,
  arrowKeys: false,
  touch: false,
  infinite: false
};

const SWIPE_TRANSITION_VALUE = 'transform 100ms linear';
const SLIDE_TRANSITION_VALUE = 'transform 400ms 13ms linear';

// How long each transition takes, in ms (the 13 is the delay), and how long to wait after that for the
// `transitionend` event before giving up on it. A busy page can start a transition a few frames late, and a
// slide that is finished too soon is cut short, so the wait is long. It only matters when the event never comes.
const SWIPE_MS = 100;
const SLIDE_MS = 413;
const GRACE_MS = 500;

/** How far, in px, a swipe has to go to change the slide. A shorter one snaps back. */
const SWIPE_DISTANCE = 100;

/** The carousels that are running, so that {@link Carousel.get} can find the one on an element. */
const running: Carousel[] = [];

/**
 * Settings with the defaults underneath: whatever `settings` does not give, or gives wrongly, comes from the
 * defaults. The values of `settings` can be strings, as they are when they come from `data-carousel`.
 */
function resolveOptions(settings?: object): ResolvedCarouselOptions {
  const merged = extend<object, object>(DEFAULTS, isUndef(settings, true) ? {} : (settings as object)) as Record<
    string,
    unknown
  >;
  const current = toInt(merged.current, DEFAULTS.current);
  const speed = toInt(merged.autoplaySpeed, DEFAULTS.autoplaySpeed);

  return {
    current: current < 0 ? DEFAULTS.current : current,
    autoplay: toBool(merged.autoplay, DEFAULTS.autoplay),
    autoplaySpeed: speed < 1 ? DEFAULTS.autoplaySpeed : speed,
    dots: toBool(merged.dots, DEFAULTS.dots),
    nav: toBool(merged.nav, DEFAULTS.nav),
    arrowKeys: toBool(merged.arrowKeys, DEFAULTS.arrowKeys),
    touch: toBool(merged.touch, DEFAULTS.touch),
    infinite: toBool(merged.infinite, DEFAULTS.infinite)
  };
}

/**
 * Cycles through images, text and other elements, like a carousel.
 *
 * - The markup is a list, `<ul>`, and each slide is an `<li class="carousel-slide">`. There is no markup to
 *   write for the navigation: the Next and Previous links and the dots are made for you.
 * - The page's CSS sizes the slides. Each slide has to be as wide as the carousel, with a `margin-right` that is
 *   the gap between two slides. The widths are measured once, when the carousel starts.
 * - Nested carousels are not supported, and the carousel does not meet accessibility standards.
 * - Start one with JavaScript, or with a `data-carousel` attribute. The `<script>` build starts every
 *   `data-carousel` element on the page when the DOM is ready.
 * - A carousel that is running gets the class `js-carousel-initialized` and a `tabindex` of `0`. To reach one that
 *   `data-carousel` started, for example to call `next()`, use {@link Carousel.get}.
 * - `arrowKeys` needs the focus to be on the carousel or on an element inside it.
 * - The carousel makes its own markup from the slides: the slides are made again, so a listener bound to
 *   something inside a slide is lost. {@link Carousel.destroy} puts the original markup back.
 *
 * | Event                | Fired when                                          |
 * | -------------------- | --------------------------------------------------- |
 * | `carousel.init`      | the carousel has started                            |
 * | `carousel.next`      | {@link Carousel.next} moves to the next slide       |
 * | `carousel.prev`      | {@link Carousel.prev} moves to the previous slide   |
 * | `carousel.slide`     | a slide starts to move                              |
 * | `carousel.slide.end` | a slide has finished moving                         |
 *
 * The events are fired on `document`. `event.detail` is `{ carousel, options }`: the element, and the settings
 * with `currentSlideIndex`. A swipe and the arrow keys fire `carousel.next` or `carousel.prev`, and autoplay
 * and the dots only fire `carousel.slide` and `carousel.slide.end`.
 *
 * @example Markup, started with data-carousel and the default settings
 * ```html
 * <div class="carousel" data-carousel>
 *   <ul>
 *     <li class="carousel-slide"><img alt="" src="giraffe.jpg"></li>
 *     <li class="carousel-slide"><img alt="" src="eagle.jpg"></li>
 *     <li class="carousel-slide"><img alt="" src="lion.jpg"></li>
 *   </ul>
 * </div>
 * ```
 *
 * @example Settings in data-carousel are name and value pairs, separated by colons
 * ```html
 * <div class="carousel" data-carousel="autoplay:true:dots:true:infinite:true">...</div>
 * ```
 *
 * @example Starting a carousel with JavaScript
 * ```ts
 * const carousel = new Carousel(
 *   document.getElementById('animals') as HTMLElement,
 *   { dots: true, arrowKeys: true, infinite: true },
 *   (index, el) => {
 *     // After each slide. `index` is the slide it is on.
 *     console.log(index, el);
 *   }
 * );
 *
 * carousel.init();
 * ```
 *
 * @example Using a carousel that data-carousel started
 * ```ts
 * const carousel = Carousel.get(document.getElementById('animals') as HTMLElement);
 *
 * carousel?.complete((index) => console.log('now on slide', index));
 * carousel?.next();
 * ```
 *
 * @example Listening for events
 * ```ts
 * document.addEventListener('carousel.slide.end', (event) => {
 *   const { carousel, options } = (event as CustomEvent<CarouselEventDetail>).detail;
 *   console.log(carousel, options.currentSlideIndex);
 * });
 * ```
 */
export class Carousel {
  private options: ResolvedCarouselOptions;
  private carousel: HTMLElement;
  private cb: CarouselCallback | undefined;
  private completeCb: CarouselCallback | undefined;
  private elements: CarouselElements | null = null;
  private positions = { x1: 0, x2: 0, start: 0 };
  private current = 0;
  private total = 0;

  /** The carousel's width and the gap between two slides: how far one slide is from the next. */
  private slideWidth = 0;
  private direction: 'next' | 'prev' = 'next';
  private initialized = false;
  private animating = false;
  private dragging = false;
  private originalHTML = '';
  private originalTabindex: string | null = null;
  private autoplayTimer: ReturnType<typeof setTimeout> | null = null;
  private slideTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * @param element - The carousel element.
   * @param settings - The options. A value that is not valid is replaced by the default.
   * @param callback - Called after every slide, with the index of the slide and the carousel element.
   * @throws If `element` is not an element, or `settings` is not an object.
   */
  constructor(element: HTMLElement, settings?: CarouselOptions, callback?: CarouselCallback) {
    assertElement(element, 'The carousel element must be an HTMLElement.');

    this.carousel = element;
    this.options = resolveOptions(settings);
    this.cb = typeof callback === 'function' ? callback : undefined;
  }

  /** The index of the slide the carousel is on, counting from 0. It is `0` when the carousel is not running. */
  get currentSlideIndex(): number {
    return this.current;
  }

  /**
   * The carousel that is running on an element, or `null` if there is none. This is how to reach a carousel
   * that a `data-carousel` attribute started.
   *
   * @param element - The carousel element.
   *
   * @example
   * ```ts
   * Carousel.get(document.getElementById('animals') as HTMLElement)?.next();
   * ```
   */
  static get(element: HTMLElement): Carousel | null {
    for (let i = 0; i < running.length; i++) {
      if (running[i].carousel === element) {
        return running[i];
      }
    }

    return null;
  }

  /**
   * Builds the carousel and starts it. The width of the carousel is measured here. Calling it again starts
   * from scratch, and so does calling it for an element that another `Carousel` is running on.
   *
   * @throws If the element has no `<li class="carousel-slide">`.
   */
  init(): void {
    const carousel = this.carousel;
    const previous = Carousel.get(carousel);

    // Another carousel on this element has to be taken apart first, or this one would be built over it.
    if (previous && previous !== this) {
      previous.destroy();
    }

    this.destroy();

    const slides = nodeArr(carousel.querySelectorAll<HTMLLIElement>('li.carousel-slide'));

    if (slides.length === 0) {
      throw new Error('The carousel needs at least one slide: <li class="carousel-slide">.');
    }

    const gutter = parseInt(getStyle(slides[0], 'margin-right'), 10);

    this.originalHTML = carousel.innerHTML;
    this.total = slides.length;
    this.current = clamp(this.options.current, 0, this.total - 1);
    this.direction = 'next';
    this.slideWidth = carousel.offsetWidth + (isNaN(gutter) ? 0 : gutter);

    if (this.options.infinite) {
      // A copy of the last slide before the first, and of the first after the last, so that moving past
      // either end still has a slide to move to. They are swapped for the real ones when the move is over.
      const first = slides[0];
      const last = slides[this.total - 1];

      (first.parentNode as Node).insertBefore(last.cloneNode(true), first);
      (last.parentNode as Node).insertBefore(first.cloneNode(true), last.nextSibling);
    }

    carousel.innerHTML = '<div class="carousel-viewer" style="overflow: hidden;">' + carousel.innerHTML + '</div>';

    const ul = (carousel.querySelector('li.carousel-slide') as HTMLElement).parentNode as HTMLElement;
    const offset = this.options.infinite ? this.current + 1 : this.current;

    cssTransform(ul, `translateX(${-(this.slideWidth * offset)}px)`);
    cssTransition(ul, `-webkit-${SLIDE_TRANSITION_VALUE}, ${SLIDE_TRANSITION_VALUE}`);
    ul.style.width = `calc(100% * ${this.total})`;

    const nav = this.options.nav ? this.createNav() : null;

    this.elements = {
      ul: ul,
      nextButton: nav ? nav.next : null,
      prevButton: nav ? nav.prev : null,
      dots: this.options.dots ? this.createDots() : null
    };

    this.originalTabindex = carousel.getAttribute('tabindex');
    carousel.setAttribute('tabindex', '0');
    addClass(carousel, 'js-carousel-initialized');

    running.push(this);
    this.initialized = true;

    this.bindEvents();
    this.updateControls();

    if (this.options.autoplay) {
      this.autoplay(true);
    }

    this.trigger('carousel.init');
  }

  /** Shows the next slide. With `infinite` the last slide is followed by the first. */
  next(): void {
    this.move('next');
  }

  /** Shows the previous slide. With `infinite` the first slide is followed by the last. */
  prev(): void {
    this.move('prev');
  }

  /**
   * Shows a slide. Nothing happens for an index that is not a slide, for the slide that is showing, or while
   * a slide is moving. It does not fire `carousel.next` or `carousel.prev`.
   *
   * @param index - The index of the slide, counting from 0.
   */
  goTo(index: number): void {
    const target = toInt(index, -1);

    if (!this.initialized || this.animating || target < 0 || target >= this.total || target === this.current) {
      return;
    }

    this.autoplay(false);
    this.direction = this.current < target ? 'next' : 'prev';
    this.current = target;

    this.slide(-(this.slideWidth * (this.options.infinite ? target + 1 : target)));
  }

  /**
   * Starts or stops autoplay. Starting it again starts the wait again. After the last slide it goes back to
   * the first (all the way back, unless `infinite` is on).
   *
   * @param start - `true` to start autoplay, `false` to stop it.
   */
  autoplay(start: boolean = false): void {
    if (this.autoplayTimer !== null) {
      clearTimeout(this.autoplayTimer);
      this.autoplayTimer = null;
    }

    if (start && this.initialized && this.total > 1) {
      this.autoplayTimer = setTimeout(this.cycle, this.options.autoplaySpeed);
    }
  }

  /**
   * Sets the function that is called after every slide, with the index of the slide and the carousel element.
   * It replaces the one set before, and runs before the callback of the constructor.
   *
   * @param callback - The function to call.
   *
   * @example
   * ```ts
   * carousel.complete((index, el) => console.log(index, el));
   * ```
   */
  complete(callback: CarouselCallback): void {
    this.completeCb = typeof callback === 'function' ? callback : undefined;
  }

  /**
   * Stops the carousel, removes its listeners and puts the original markup back. Calling it for a carousel
   * that is not running does nothing. {@link Carousel.init} starts it again.
   */
  destroy(): void {
    const elements = this.elements;

    if (!this.initialized || !elements) {
      return;
    }

    const carousel = this.carousel;

    this.initialized = false;
    this.animating = false;
    this.dragging = false;
    this.autoplay(false);
    this.clearSlideTimer();
    this.unbindEvents(elements);

    const position = running.indexOf(this);

    if (position > -1) {
      running.splice(position, 1);
    }

    carousel.innerHTML = this.originalHTML;
    removeClass(carousel, 'js-carousel-initialized');

    if (this.originalTabindex === null) {
      carousel.removeAttribute('tabindex');
    } else {
      carousel.setAttribute('tabindex', this.originalTabindex);
    }

    this.elements = null;
    this.current = 0;
    this.total = 0;
    this.slideWidth = 0;
    this.originalHTML = '';
    this.originalTabindex = null;
  }

  /** Makes the Next and Previous links, Next first. */
  private createNav(): { next: HTMLAnchorElement; prev: HTMLAnchorElement } {
    const next = create('a', { href: '#', class: 'carousel-nav next' });
    const prev = create('a', { href: '#', class: 'carousel-nav prev' });

    next.innerHTML = '<span>Next</span> <i>&rarr;</i>';
    prev.innerHTML = '<i>&larr;</i> <span>Previous</span>';

    this.carousel.appendChild(next);
    this.carousel.appendChild(prev);

    return { next: next, prev: prev };
  }

  /** Makes a dot for each slide. The `rel` of its link is the index of the slide. */
  private createDots(): HTMLDivElement {
    const dots = create('div', { class: 'carousel-dots' });
    let items = '';

    for (let i = 0; i < this.total; i++) {
      items += '<li><a href="#" rel="' + i + '">' + (i + 1) + '</a></li>';
    }

    dots.innerHTML = '<ul>' + items + '</ul>';
    this.carousel.appendChild(dots);

    return dots;
  }

  /** The buttons that cannot be used (no slide before the first, or after the last) and the dot of the current slide. */
  private updateControls(): void {
    const elements = this.elements;

    if (!elements) {
      return;
    }

    const { nextButton, prevButton, dots } = elements;

    if (nextButton) {
      removeClass(nextButton, 'inactive');
    }

    if (prevButton) {
      removeClass(prevButton, 'inactive');
    }

    if (!this.options.infinite) {
      if (prevButton && this.current === 0) {
        addClass(prevButton, 'inactive');
      }

      if (nextButton && this.current === this.total - 1) {
        addClass(nextButton, 'inactive');
      }
    }

    if (dots) {
      nodeArr(dots.querySelectorAll('li')).forEach((li, i) => {
        removeClass(li, 'active');

        if (i === this.current) {
          addClass(li, 'active');
        }
      });
    }
  }

  /** Listens to the links, the dots, the end of a slide, a swipe and the keys, as the settings ask. */
  private bindEvents(): void {
    const elements = this.elements;

    if (!elements) {
      return;
    }

    if (elements.dots) {
      nodeArr(elements.dots.querySelectorAll('a')).forEach((link) => evt(link, 'click', this.handleDotClick));
    }

    if (elements.nextButton) {
      evt(elements.nextButton, 'click', this.handlePaginationClick);
    }

    if (elements.prevButton) {
      evt(elements.prevButton, 'click', this.handlePaginationClick);
    }

    evt(elements.ul, 'transitionend', this.handleTransitionEnd);

    if (this.options.touch) {
      evt(elements.ul, 'touchstart', this.handleDragStart);
      evt(elements.ul, 'touchend', this.handleDragEnd);
      evt(elements.ul, 'touchmove', this.handleDragAction);
    }

    if (this.options.arrowKeys) {
      evt(document, 'keydown', this.handleKeyDown);
    }
  }

  /** Removes every listener that `bindEvents()` added. */
  private unbindEvents(elements: CarouselElements): void {
    if (elements.dots) {
      nodeArr(elements.dots.querySelectorAll('a')).forEach((link) => removeEvt(link, 'click', this.handleDotClick));
    }

    if (elements.nextButton) {
      removeEvt(elements.nextButton, 'click', this.handlePaginationClick);
    }

    if (elements.prevButton) {
      removeEvt(elements.prevButton, 'click', this.handlePaginationClick);
    }

    removeEvt(elements.ul, 'transitionend', this.handleTransitionEnd);
    removeEvt(elements.ul, 'touchstart', this.handleDragStart);
    removeEvt(elements.ul, 'touchend', this.handleDragEnd);
    removeEvt(elements.ul, 'touchmove', this.handleDragAction);
    removeEvt(document, 'keydown', this.handleKeyDown);
  }

  /** Fires a `carousel.*` event on `document`. */
  private trigger(name: string): void {
    customEventTrigger<CarouselEventDetail>(name, {
      carousel: this.carousel,
      options: extend<ResolvedCarouselOptions, { currentSlideIndex: number }>(this.options, {
        currentSlideIndex: this.current
      })
    });
  }

  /**
   * Moves one slide in a direction: what `next()`, `prev()` and a swipe do. Returns `false` if it did not
   * move: the carousel is not running, a slide is moving, or it is at the end and is not `infinite`.
   */
  private move(direction: 'next' | 'prev', fromSwipe: boolean = false): boolean {
    if (!this.initialized || this.animating) {
      return false;
    }

    const forward = direction === 'next';
    const atEnd = forward ? this.current === this.total - 1 : this.current === 0;

    if (atEnd && !this.options.infinite) {
      return false;
    }

    this.autoplay(false);
    this.direction = direction;

    if (atEnd) {
      this.current = forward ? 0 : this.total - 1;
    } else {
      this.current += forward ? 1 : -1;
    }

    this.trigger('carousel.' + direction);

    // With `infinite` a slide moves one step from where the list is, so that going past the end moves on to
    // the copy of the first (or last) slide. Without it, to the place of the slide.
    const from = fromSwipe ? this.positions.start : this.getTransform();

    this.slide(
      this.options.infinite ? from + (forward ? -this.slideWidth : this.slideWidth) : -(this.slideWidth * this.current),
      fromSwipe
    );

    return true;
  }

  /**
   * Moves the list to `target` (px), and finishes when it is there. That is when the browser says the
   * transition has ended. If it never will (there is nothing to move, or the page turned the transition off), the
   * slide would never finish and the carousel would stay locked, so it finishes at once. And if the event
   * does not come when it should, for some other reason, a timer finishes the slide.
   */
  private slide(target: number, fromSwipe: boolean = false): void {
    const elements = this.elements;

    if (!elements) {
      return;
    }

    const moves = Math.abs(this.getTransform() - target) >= 1;
    const transition = fromSwipe ? SWIPE_TRANSITION_VALUE : SLIDE_TRANSITION_VALUE;

    this.animating = true;

    cssTransition(elements.ul, `-webkit-${transition}, ${transition}`);
    cssTransform(elements.ul, `translateX(${target}px)`);
    this.trigger('carousel.slide');

    if (moves && !this.transitionsOff(elements.ul)) {
      this.slideTimer = setTimeout(this.finishSlide, (fromSwipe ? SWIPE_MS : SLIDE_MS) + GRACE_MS);
    } else {
      this.finishSlide();
    }
  }

  /**
   * `true` if the page has turned the transition of the list off (`transition: none`, or a duration of 0, as
   * `prefers-reduced-motion` styles do): the list then jumps, and the browser never says it has arrived.
   */
  private transitionsOff(ul: HTMLElement): boolean {
    const durations = window.getComputedStyle(ul).transitionDuration;

    return !!durations && durations.split(',').every((duration) => parseFloat(duration) === 0);
  }

  /** Cancels the timer that finishes a slide when the browser never says its transition has ended. */
  private clearSlideTimer(): void {
    if (this.slideTimer !== null) {
      clearTimeout(this.slideTimer);
      this.slideTimer = null;
    }
  }

  /**
   * The slide has stopped moving. The carousel is brought up to date first (and an infinite one is moved from
   * the copy of a slide to the real one), so a callback that throws cannot leave it half-way.
   */
  private finishSlide = (): void => {
    const elements = this.elements;

    if (!this.animating || !elements) {
      return;
    }

    this.animating = false;
    this.clearSlideTimer();
    this.updateControls();

    if (this.options.infinite) {
      if (this.current === 0 && this.direction === 'next') {
        cssTransition(elements.ul, 'none');
        cssTransform(elements.ul, `translateX(${-this.slideWidth}px)`);
      } else if (this.current === this.total - 1 && this.direction === 'prev') {
        cssTransition(elements.ul, 'none');
        cssTransform(elements.ul, `translateX(${-(this.slideWidth * this.total)}px)`);
      }
    }

    if (this.completeCb) {
      this.completeCb(this.current, this.carousel);
    }

    if (this.cb) {
      this.cb(this.current, this.carousel);
    }

    this.trigger('carousel.slide.end');
  };

  /** Autoplay: one slide on, and the wait for the next. After the last slide, the first. */
  private cycle = (): void => {
    this.autoplayTimer = setTimeout(this.cycle, this.options.autoplaySpeed);

    // Not while a slide is moving, or a finger is on the carousel.
    if (this.animating || this.dragging) {
      return;
    }

    this.direction = 'next';
    this.current = this.current + 1 === this.total ? 0 : this.current + 1;

    this.slide(this.options.infinite ? this.getTransform() - this.slideWidth : -(this.slideWidth * this.current));
  };

  /**
   * Where the list is, in px: the `translateX` of its computed `transform`. The browser gives it as
   * `matrix(a, b, c, d, x, y)`, or `matrix3d(...)`, and as `none` when there is none.
   */
  private getTransform(): number {
    const elements = this.elements;

    if (!elements) {
      return 0;
    }

    const computed = window.getComputedStyle(elements.ul);
    const match = /^matrix(3d)?\(([^)]*)\)$/.exec(computed.transform || computed.webkitTransform || '');

    if (!match) {
      return 0;
    }

    const x = parseFloat(match[2].split(',')[match[1] ? 12 : 4]);

    return isNaN(x) ? 0 : x;
  }

  /** Puts the list back where it was, after a swipe that was too short, or at the end. */
  private snapBack(): void {
    const elements = this.elements;

    if (!elements) {
      return;
    }

    cssTransition(elements.ul, `-webkit-${SWIPE_TRANSITION_VALUE}, ${SWIPE_TRANSITION_VALUE}`);
    cssTransform(elements.ul, `translateX(${this.positions.start}px)`);
  }

  // Handlers are arrow-function properties so each one is a single stable
  // function reference. removeEvt() needs the exact function passed to evt().

  /**
   * The list has stopped moving. Only the end of the list's own `transform` counts: a transition on something
   * inside a slide also fires this event on the list, because it bubbles.
   */
  private handleTransitionEnd = (e: Event): void => {
    const elements = this.elements;
    const property = (e as TransitionEvent).propertyName;

    if (!elements || e.target !== elements.ul || (property && property.indexOf('transform') === -1)) {
      return;
    }

    this.finishSlide();
  };

  /** A dot was clicked: goes to its slide. */
  private handleDotClick = (e: Event): void => {
    const target = clicked(e) as HTMLAnchorElement;

    e.preventDefault();

    this.goTo(parseInt(target.rel, 10));
  };

  /** Next or Previous was clicked. */
  private handlePaginationClick = (e: Event): void => {
    e.preventDefault();

    if (hasClass(e.currentTarget as HTMLElement, 'prev')) {
      this.prev();
    } else {
      this.next();
    }
  };

  /** Each carousel listens for itself, and only answers when the focus is on it or inside it. */
  private handleKeyDown = (e: Event): void => {
    const key = (e as KeyboardEvent).keyCode;
    const active = document.activeElement;

    if ((key !== 37 && key !== 39) || !active || !this.carousel.contains(active)) {
      return;
    }

    if (key === 39) {
      this.next();
    } else {
      this.prev();
    }
  };

  /** A finger touched the list: starts a swipe, unless a slide is moving. */
  private handleDragStart = (e: Event): void => {
    // A slide that is moving cannot be grabbed.
    if (this.animating) {
      return;
    }

    e.preventDefault();

    this.positions.start = this.getTransform();
    this.positions.x1 = (e as TouchEvent).touches[0].clientX;
    this.dragging = true;
  };

  /** The finger moved: the list follows it, with no transition. */
  private handleDragAction = (e: Event): void => {
    const elements = this.elements;

    if (!this.dragging || !elements) {
      return;
    }

    const x = (e as TouchEvent).touches[0].clientX;

    this.positions.x2 = this.positions.x1 - x;
    this.positions.x1 = x;

    cssTransition(elements.ul, 'none');
    cssTransform(elements.ul, `translateX(${this.getTransform() - this.positions.x2}px)`);
  };

  /** The finger was lifted: a swipe of more than 100px changes the slide, a shorter one snaps back. */
  private handleDragEnd = (): void => {
    if (!this.dragging) {
      return;
    }

    const distance = this.getTransform() - this.positions.start;
    let moved = false;

    this.dragging = false;

    if (distance < -SWIPE_DISTANCE) {
      moved = this.move('next', true);
    } else if (distance > SWIPE_DISTANCE) {
      moved = this.move('prev', true);
    }

    if (!moved) {
      this.snapBack();
    }
  };
}
