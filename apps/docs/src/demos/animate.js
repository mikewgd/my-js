var box = document.getElementById('animate-box');
var easing = document.getElementById('animate-easing');
var animation = new ML.Animate(box);

// The easing is read when you click and passed as a setting of that one animation. Settings
// given to the constructor, as in `new ML.Animate(box, { duration: 500 })`, are the defaults
// for every animation, and the settings of to() override them.
function settings() {
  return { easing: easing.value };
}

function on(id, handler) {
  document.getElementById(id).addEventListener('click', handler);
}

on('animate-width', function () {
  animation.to({ width: 100 }, settings());
});

on('animate-height', function () {
  animation.to({ height: 100 }, settings());
});

on('animate-fade-out', function () {
  animation.to({ opacity: 0 }, settings());
});

on('animate-fade-in', function () {
  animation.to({ opacity: 1 }, settings());
});

// A string that starts with + or - is relative: it is added to the current value.
on('animate-plus25', function () {
  animation.to({ width: '+25' }, settings());
});

// to() and delay() return the animation, so they chain. Each delay is counted from the moment
// you call it, not from the end of the one before: 2000 here is one second after the 1000.
on('animate-sequence', function () {
  animation
    .to({ width: '+25', left: '+10' }, settings())
    .delay(1000)
    .to({ opacity: 0 }, settings())
    .delay(2000)
    .to({ opacity: 1, height: '+50' }, settings());
});
