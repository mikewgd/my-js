// The first carousel is started here: its element, its settings, and a function that is called after every slide.
// The second one needs no script: the script build starts every element that has data-carousel.
var carousel = new ML.Carousel(
  document.getElementById('demo-carousel'),
  { dots: true, arrowKeys: true, infinite: true },
  function (index) {
    document.getElementById('carousel-index').textContent = index;
  }
);

document.getElementById('carousel-next').addEventListener('click', function () {
  carousel.next();
});

document.getElementById('carousel-prev').addEventListener('click', function () {
  carousel.prev();
});

document.getElementById('carousel-autoplay-start').addEventListener('click', function () {
  carousel.autoplay(true);
});

document.getElementById('carousel-autoplay-stop').addEventListener('click', function () {
  carousel.autoplay(false);
});

carousel.init();
