// Entry for the classic <script> build (dist/global/carousel.js): exposes ML.Carousel.
//
// Like the original, this starts every `[data-carousel]` element by itself. It waits for the DOM, because a
// carousel measures the page when it starts, and the script can be in <head>. (Load-time work belongs here,
// never in carousel.ts, so importing the module stays free of side effects.)
import { $qAll, data, parObj } from '../../core';
import { installGlobals } from '../../global/install';
import { Carousel } from './carousel';
import type { CarouselOptions } from './carousel';

installGlobals({ Carousel: Carousel });

function start(): void {
  $qAll('[data-carousel]').forEach((element) => {
    // The values are strings, as they are in any attribute. The carousel checks them.
    new Carousel(element, parObj(data(element, 'carousel') || '') as unknown as CarouselOptions).init();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
