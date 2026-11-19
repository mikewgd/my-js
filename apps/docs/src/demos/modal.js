var modals = new ML.Modal();
modals.init();

// Open from JavaScript instead of (or as well as) data-modal.
document.getElementById('demo-modal-js').addEventListener('click', function () {
  modals.show('demo-modal-default', { width: 420 });
});
