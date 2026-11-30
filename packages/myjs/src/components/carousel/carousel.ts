import { 
  addClass,
  bool, 
  clicked, 
  create, 
  cssTransform, 
  cssTransition, 
  customEventTrigger, 
  evt, 
  extend, 
  findParent, 
  getStyle, 
  hasClass, 
  isBool, 
  isBound, 
  isNum, 
  isUndef, 
  nodeArr, 
  removeClass
} from "../../core";

export interface CarouselOptions {
  current?: number;
  autoplay?: boolean;
  autoplaySpeed?: number;
  dots?: boolean;
  nav?: boolean;
  arrowKeys?: boolean;
  touch?: boolean;
  infinite?: boolean;
}

interface ResolvedOptions {
  current: number;
  autoplay: boolean;
  autoplaySpeed: number;
  dots: boolean;
  nav: boolean;
  arrowKeys: boolean;
  touch: boolean;
  infinite: boolean;
}

interface CarouselElements {
  nextButton: HTMLAnchorElement | null;
  prevButton: HTMLAnchorElement | null;
  dots: HTMLDivElement | null;
  carousel: CarouselElement | null;
  ul: HTMLUListElement | null;
  slides: HTMLLIElement[] | null;
  firstSlide: HTMLLIElement | null;
  lastSlide: HTMLLIElement | null;
}

export interface CarouselElement extends HTMLDivElement {
  MLCarousel?: ResolvedOptions & {
    init: boolean;
    currentSlideIndex: number;
    complete: () => void;
  };
}

const DEFAULTS = {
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

// TODO: Change markup instead of using <UL></UL> 
// and slides are <LI>

export class Carousel {
  private options: CarouselOptions;
  private initialized: boolean = false;
  private animating: boolean = false;
  private current: number = 0;
  private total: number = 0;
  private carouselWidth: number = 0;
  private autoplayTimer: ReturnType<typeof setTimeout> | null = null;
  private carouselHTML;
  private slideDirection: string = 'next';
  private elements: CarouselElements = {
    nextButton: null,
    prevButton: null,
    dots: null,
    carousel: null,
    ul: null,
    slides: [],
    firstSlide: null,
    lastSlide: null,
  };
  private positions = {
    x1: 0,
    x2: 0,
    start: 0,
    final: 0.
  }
  private methods = {
    complete: (() => {}),
  }
  private cb = () => {};

  constructor(element: HTMLDivElement, params: CarouselOptions, callback): void {
    this.elements.carousel = element;
    this.carouselWidth = element.offsetWidth;
    this.carouselHTML = element.innerHTML;
    this.options = this.resolveOptions(params);
    this.cb = callback;

    this.elements.slides = this.getSlides();
    this.total = this.elements.slides.length;
  }

  init(): void {
    if (!this.elements.carousel) {
      throw new Error('The carousel element must be an HTMLElement.');
    }

    const firstSlide = this.elements.slides?.[0];
    const lastSlide = this.elements.slides?.[this.total - 1];
    

    if (firstSlide) {
      const gutter = parseInt(getStyle(firstSlide, 'margin-right').replace('px', ''))
      this.carouselWidth = this.carouselWidth + gutter;
    }
    
    if (!this.options.infinite) {
      this.elements.carousel.innerHTML = `<div class="carousel-viewer" style="overflow: hidden;">${this.carouselHTML}</div>`;
      this.elements.ul = this.elements.carousel?.querySelector('ul:first-child');
      cssTransform(this.elements.ul, `translateX(${-(this.carouselWidth * this.current)}px)`);
    } else {
      this.elements.firstSlide = firstSlide;
      this.elements.lastSlide = lastSlide;

      this.elements.firstSlide?.parentNode?.insertBefore(lastSlide.cloneNode(true), firstSlide);
      this.elements.lastSlide?.parentNode?.insertBefore(firstSlide.cloneNode(true), lastSlide.nextSibling);

      this.elements.carousel.innerHTML = '<div class="carousel-viewer" style="overflow: hidden;">' + el.innerHTML + '</div>';
      this.elements.ul = this.elements.carousel.querySelector('ul:first-child');
      cssTransform(this.elements.ul, `translateX(${-(this.carouselWidth * (this.current + 1))}px)`);
    }

    cssTransition(this.elements.ul, `-webkit-${SLIDE_TRANSITION_VALUE}, ${SLIDE_TRANSITION_VALUE}`);

    if (this.options.nav) {
      this.createNav();
    }

    if (this.options.dots) {
      this.createDots();
    }

    this.initialized = true;
    this.elements.carousel.MLCarousel = this.resolveOptions(this.options);
    this.elements.carousel.MLCarousel.init = true;
    this.elements.carousel.MLCarousel.complete = function(cb2) {
      this.methods.complete = cb2;
    };
    this.elements.carousel.MLCarousel.currentSlideIndex = this.current;
    addClass(this.elements.carousel, 'js-carousel-initialized');
    this.elements.carousel.setAttribute('tabindex', 0);
    this.elements.ul.style.width = `calc(100% * ${this.total})`;

    this.bindEvents();
    this.callback(true);

    if (this.options.autoplay) {
      this.autoplay(true);
    }
    customEventTrigger('carousel.init', {
      carousel: this.elements.carousel, 
      options: this.options
    });
  }

  private createNav(): void {
    const nextButton = create('a', {'href': '#', 'class': 'carousel-nav next'});
    const prevButton = create('a', {'href': '#', 'class': 'carousel-nav prev'});
    
    nextButton.innerHTML = '<span>Next</span> <i>&rarr;</i>';
    prevButton.innerHTML = '<i>&larr;</i> <span>Previous</span>';

    this.elements.carousel?.appendChild(nextButton);
    this.elements.carousel?.appendChild(prevButton);

    this.elements.nextButton = this.elements.carousel?.querySelector('.carousel-nav.next:not(.inactive)');
    this.elements.prevButton = this.elements.carousel?.querySelector('.carousel-nav.prev:not(.inactive)');
  }

  private createDots(): void {
    this.elements.dots = create('div', {'class': 'carousel-dots'});
    let dotsHTML = '';

    for (let i = 0, len = this.elements.slides.length; i < len; i++) {
      dotsHTML += `<li><a href="#" rel="${i}">${i + 1}</a></li>`;
    }

    this.elements.dots.innerHTML = '<ul>' + dotsHTML + '</ul>';
    this.elements.carousel?.appendChild(this.elements.dots);
  }

  private resolveOptions(params: CarouselOptions): ResolvedOptions {
    const merged = extend(DEFAULTS, isUndef(params, true) ? {} : params);

    return {
      current: isNum(merged.current) ? Number(merged.current) : DEFAULTS.current,
      autoplay: isBool(merged.autoplay) ? bool(merged.autoplay) : DEFAULTS.autoplay,
      autoplaySpeed: isNum(merged.autoplaySpeed) ? Number(merged.autoplaySpeed) : DEFAULTS.autoplaySpeed,
      dots: isBool(merged.dots) ? bool(merged.dots) : DEFAULTS.dots,
      nav: isBool(merged.nav) ? bool(merged.nav) : DEFAULTS.nav,
      arrowKeys: isBool(merged.arrowKeys) ? bool(merged.arrowKeys) : DEFAULTS.arrowKeys,
      touch: isBool(merged.touch) ? bool(merged.touch) : DEFAULTS.touch,
      infinite: isBool(merged.infinite) ? bool(merged.infinite) : DEFAULTS.infinite,
    }
  }

  private callback(init: boolean): void {
    if (!init) {
      this.methods.complete(this.current, this.elements.carousel);

      if (typeof cb === 'function') {
        this.cb(this.current, this.elements.carousel);
      }
    }

    removeClass(this.elements.nextButton, 'inactive');
    removeClass(this.elements.prevButton, 'inactive');

    if (!this.options.infinite) {
      if (this.current === 0) {
        addClass(this.elements.prevButton, 'inactive');
      } else if (this.current + 1 === this.total) {
        addClass(this.elements.nextButton, 'inactive');
      }
    }
    
    if (this.options.dots) {
      nodeArr(this.elements.dots.querySelectorAll('li')).forEach(function(li, i) {
        removeClass(li, 'active');
        if (i === this.current) {
          addClass(li, 'active');
        }
      });
    }
  }

  private getSlides(): HTMLLIElement[] {
    const ul = this.elements.carousel?.querySelector<HTMLUListElement>('ul');
    if (!ul) {
      return [];
    }
    return nodeArr(ul.querySelectorAll<HTMLLIElement>('li'));
  }
  
  private bindEvents(): void {
    if (this.options.dots) {
      const dotLinks = nodeArr(this.elements.carousel.querySelectorAll('.carousel-dots a'));

      dotLinks.forEach((item) => {
        evt(item, 'click', this.handleDotClick);
      });
    }

    evt(this.elements.nextButton, 'click', this.handlePaginationClick);

    evt(this.elements.prevButton, 'click', this.handlePaginationClick);

    if (this.options.touch) {
      evt(this.elements.ul, 'touchstart', this.handleDragStart);
      evt(this.elements.ul, 'touchend', this.handleDragEnd);
      evt(this.elements.ul, 'touchmove', this.handleDragAction);
    }

    if (this.options.arrowKeys) {
      // To prevent being bound more than once.
      if (!isBound(document, 'keydown', 'paginationKeydown')) {
        evt(document, 'keydown', this.handleKeyDown);
      }
    }
  }

  private handleDotClick = (e: Event): void => {
    const target = clicked(e) as HTMLAnchorElement;

    e.preventDefault();

    if (this.animating) {
      return;
    }

    this.goTo(parseInt(target.rel));
  }

  private handlePaginationClick = (e: Event): void => {
    const target = clicked(e);

    e.preventDefault();

    if (this.animating) {
      return;
    }

    if (hasClass(target, 'prev')) {
      this.prev();
    } else {
      this.next();
    }
  }

  private handleKeyDown = (e: Event): void => {
    const target = document.activeElement as HTMLElement;
    const targetParent = findParent(target, 'DIV', 'js-carousel-initialized');
    let carouselEl = null;

    if (!isUndef(target.MLCarousel)) {
      carouselEl = target.MLCarousel;
    } else if (targetParent !== false) {
      carouselEl = targetParent.MLCarousel;
    } else {
      return;
    }

    if (carouselEl.arrowKeys) {
      if (e.keyCode === 39) {
        carouselEl.next();
      } else if (e.keyCode === 37) {
        carouselEl.prev();
      }
    }
  }

  private handleDragStart = (e: Event): void => {
    e.preventDefault();
    this.positions.start = this.getTransform();

    if (e.type === 'touchstart') {
      this.positions.x1 = e.touches[0].clientX;
    } else {
      this.positions.x1 = e.clientX;
      evt(document, 'mouseup', this.handleDragEnd);
      evt(document, 'mousemove', this.handleDragAction);
    }
  }

  prev(): void {
    if (!this.initialized || this.animating) {
      return;
    }

    if (this.current === 0) {
      if (this.options.infinite) {
        this.current = this.total;
      } else {
        return;
      }
    }

    this.autoplay(false);
    this.slideDirection = 'prev';

    this.current--;
    this.elements.carousel.MLCarousel.currentSlideIndex = this.current;
    customEventTrigger('carousel.prev', {
      carousel: this.elements.carousel, 
      options: this.elements.carousel.MLCarousel
    });
    this.slide();
  }

  next(): void {
    if (!this.initialized || this.animating) {
      return;
    }

    if ((this.current + 1) === this.total) {
      if (this.options.infinite) {
        this.current = -1;
      } else {
        return;
      }
    }

    this.autoplay(false);
    this.slideDirection = 'next';

    this.current++;
    this.elements.carousel.MLCarousel.currentSlideIndex = this.current;
    customEventTrigger('carousel.next', {
      carousel: this.elements.carousel, 
      options: this.elements.carousel.MLCarousel
    });
    this.slide();
  }

  private slide(touch: boolean = false): void {
    let desired = -(this.carouselWidth * this.current);
    const ulTransform = touch ? this.positions.start : this.getTransform();
    const transitionValue = touch ? SWIPE_TRANSITION_VALUE : SLIDE_TRANSITION_VALUE;
    
    this.animating = true;

    if (this.options.infinite) {
      const delta = (this.slideDirection === 'prev') ? -1 : 1;
      desired = ulTransform + (-this.carouselWidth * delta);
    }

    cssTransition(this.elements.ul, `-webkit-${transitionValue}, ${transitionValue}`);

    cssTransform(this.elements.ul, `translateX(${desired}px)`);
    customEventTrigger('carousel.slide', {
      carousel: this.elements.carousel, 
      options: this.elements.carousel.MLCarousel
    });

    this.elements.ul.addEventListener('transitionend', () => {
      this.animating = false;
      this.callback(false);

      if (this.options.infinite) {
        if (this.current === 0 && this.slideDirection === 'next') {
          cssTransition(this.elements.ul, 'none');
          cssTransform(this.elements.ul, `translateX(${-this.carouselWidth}px)`);
        } else if (this.current === (this.total - 1) && this.slideDirection === 'prev') {
          cssTransition(this.elements.ul, 'none');
          cssTransform(this.elements.ul, `translateX(${-(this.carouselWidth * this.total)}px)`);
        }
      }
      customEventTrigger('carousel.slide.end', {
        carousel: this.elements.carousel, 
        options: this.elements.carousel.MLCarousel
      });
    });
  }

  private handleDragEnd = (): void => {
    this.positions.final = this.getTransform();
      
    if (this.positions.final -  this.positions.start < -100) {
      this.next();
      this.slide(true);
    } else if (this.positions.final - this.positions.start > 100) {
      this.prev();
      this.slide(true);
    } else {
      cssTransition(this.elements.ul, `-webkit-${SWIPE_TRANSITION_VALUE}, ${SWIPE_TRANSITION_VALUE}`);
      cssTransform(this.elements.ul, `translateX(${this.positions.start}px`);
    }
    document.removeEventListener('onmouseup', this.handleDragEnd, false);
    document.removeEventListener('onmouseove', this.handleDragAction, false);
  }
  
  private handleDragAction = (e: Event): void => {
  if (e.type === 'touchmove') {
      this.positions.x2 = this.positions.x1 - e.touches[0].clientX;
      this.positions.x1 = e.touches[0].clientX;
    } else {
      this.positions.x2 = this.positions.x1 - e.clientX;
      this.positions.x1 = e.clientX;
    }
    cssTransition(this.elements.ul, 'none');
    cssTransform(this.elements.ul, `translateX(${this.getTransform() - this.positions.x2}px)`);
  }

  private getTransform = (): number => {
    const ulTransform = window.getComputedStyle(this.elements.ul).transform;
    const currTransform = typeof WebKitCSSMatrix === 'undefined' ? new MSCSSMatrix(ulTransform) :
      new WebKitCSSMatrix(ulTransform);

    return currTransform.e;
  }

  autoplay(start: boolean = false): void {
    let timer;

    if (start) {
      timer = setTimeout(() => {
        this.cycle();
        clearTimeout(timer);
      }, this.options.autoplaySpeed)
    } else {
      if (this.autoplayTimer !== null) {
        clearTimeout(this.autoplayTimer);
        this.autoplayTimer = null;
      }
    }
  }

  private cycle(): void {
    if (this.current < this.total) {
      this.current++;
    } else {
      this.current--;
    }

    if (this.current === this.total) {
      this.current = 0;
    }

    this.elements.carousel.MLCarousel.currentSlideIndex = this.current;

    this.autoplayTimer = setTimeout(function() {
      this.cycle();
    }, this.options.autoplaySpeed);

    this.slide();
  }

  goTo(index: number): void {
    if (this.initialized) {
      this.autoplay(false);
      this.slideDirection = (this.current < index) ? 'next' : 'prev';

      this.current = index;
      this.elements.carousel.MLCarousel.currentSlideIndex = this.current;

      if (this.options.infinite) {
       this.goToSlideInfinite();
      } else {
        this.slide();
      }
    }
  }

  private goToSlideInfinite(): void {
    const desired = -(this.carouselWidth * (this.current + 1));
    this.animating = false;

    cssTransform(this.elements.ul, `translateX(${desired}px)`);

    this.elements.ul.addEventListener('transitionend', () => {
      this.animating = false;
      this.callback(false);
    });
  }

  destroy(): void {
    this.initialized = false;
    this.autoplay(false);

    if (this.options.dots) {
      const dotLinks = nodeArr(this.elements.dots.querySelectorAll('a'));

      dotLinks.map((item) => {
        item.removeEventListener('click', this.handleDotClick, false);
      });

      this.elements.dots.parentNode.removeChild(this.elements.dots);
    }

    if (this.options.nav) {
      this.elements.nextButton.removeEventListener('click', this.handlePaginationClick, false);
      this.elements.prevButton.removeEventListener('click', this.handlePaginationClick, false);

      this.elements.nextButton.parentNode.removeChild(this.elements.nextButton);
      this.elements.prevButton.parentNode.removeChild(this.elements.prevButton);
    }

    if (this.options.arrowKeys) {
      document.removeEventListener('keydown', this.handleKeyDown, false);
      this.elements.carousel.removeAttribute('tabindex');
    }     
    
    if (this.options.touch) {
      this.elements.ul.removeEventListener('touchstart', this.handleDragStart, false);
      this.elements.ul.removeEventListener('touchend', this.handleDragEnd, false);
      this.elements.ul.removeEventListener('touchmove', this.handleDragAction, false);
      document.removeEventListener('onmouseup', this.handleDragEnd, false);
      document.removeEventListener('onmouseove', this.handleDragAction, false);
    }

    delete this.elements.carousel.MLCarousel;
    this.elements.carousel.innerHTML = this.carouselHTML;

    removeClass(this.elements.carousel, 'js-carousel-initialized');

    this.current = 0;
    this.elements = {};

    this.animating = false;
    this.autoplayTimer = null;
    this.total = 0;
    this.carouselWidth = 0;
    this.carouselHTML = '';
  }
}