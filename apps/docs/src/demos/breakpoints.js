// `switch` is fired on window once when the page loads, and again each time the window
// crosses a breakpoint. event.detail is { name, size }.
// The script build starts Breakpoints for you, so there is nothing else to set up.
var currentBp = document.querySelector('.current-bp');

window.addEventListener('switch', function (e) {
  currentBp.textContent = JSON.stringify(e.detail);
});
