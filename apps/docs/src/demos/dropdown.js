var month = document.getElementById('dropdown-month');
var output = document.getElementById('dropdown-output');
var container = document.getElementById('dropdown-container');
var added = 0;

// A handler bound to a <select> with ML.El.evt BEFORE it is converted is called for the custom
// select too. It is called with no arguments, so read the value from the <select>.
ML.El.evt(month, 'change', function () {
  output.textContent = 'month ' + month.value;
});

// The script build converts the page when the DOM is ready. For <select>s that are added later,
// call ML.Dropdown(): it converts the ones that are not converted yet and leaves the rest alone.
document.getElementById('dropdown-convert').addEventListener('click', function () {
  added++;

  var select = document.createElement('select');
  select.name = 'dropdown-added-' + added;
  select.innerHTML = '<option>Created with JavaScript #' + added + '</option><option>Another option</option>';
  container.appendChild(select);

  ML.Dropdown();
});
