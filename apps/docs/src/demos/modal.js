// Modals must not sit inside an element that creates its own stacking context:
// the overlay is added to <body>, so it would paint on top of them. This site's
// page content is such an element (Starlight sets `isolation: isolate` on it),
// so move the modals to <body> first. In your own page, just put the markup there.
var modalEls = document.querySelectorAll('.modal');
for (var i = 0; i < modalEls.length; i++) {
  document.body.appendChild(modalEls[i]);
}

var modals = new ML.Modal();
modals.init();

// Open from JavaScript instead of (or as well as) data-modal.
document.getElementById('demo-modal-js').addEventListener('click', function () {
  modals.show('demo-modal-default', { width: 420 });
});
