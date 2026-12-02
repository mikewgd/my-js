// Entry for the classic <script> build (dist/global/carousel.js): exposes ML.Carousel.
//
// This starts every `[data-carousel]` element by itself. It waits for the DOM, because a
// carousel measures the page when it starts, and the script can be in <head>. (Load-time work belongs here,
// never in carousel.ts, so importing the module stays free of side effects.)
import { $qAll, data, parObj, ready } from '../../core';
import { installGlobals } from '../../global/install';
import { Carousel } from './carousel';
import type { CarouselOptions } from './carousel';

installGlobals({ Carousel: Carousel });

/** Starts a carousel on every element that has `data-carousel`. */
function start(): void {
  $qAll('[data-carousel]').forEach((element) => {
    // The values are strings, as they are in any attribute. The carousel checks them.
    new Carousel(element, parObj(data(element, 'carousel') || '') as unknown as CarouselOptions).init();
  });
}

ready(start);
