// Shows a response on the page, so the demo does not need the browser console.
function show(id, value) {
  document.getElementById(id).textContent =
    typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

// JSONP: the response is a script that calls a global function by name, so this
// function has to be global. Its name is passed to Ajax as `jsonpCallback`.
function demoJsonpCallback(response) {
  show('ajax-jsonp-output', response);
}

// GET. `new ML.Ajax(...)` sends the request straight away.
document.getElementById('ajax-get').addEventListener('click', function () {
  new ML.Ajax({
    url: '/demo/user.json',
    responseType: 'json',
    success: function (xhr) {
      show('ajax-get-output', xhr.response.data);
    },
    error: function (xhr) {
      show('ajax-get-output', 'Request failed, status ' + xhr.status);
    }
  });
});

// POST. `data` is URL-encoded and sent as the body. This goes to a public test
// service, so the demo shows an error here if that service is down.
document.getElementById('ajax-post').addEventListener('click', function () {
  new ML.Ajax({
    url: 'https://jsonplaceholder.typicode.com/posts',
    method: 'POST',
    responseType: 'json',
    data: {
      name: 'john smith',
      age: 22
    },
    success: function (xhr) {
      show('ajax-post-output', xhr.response);
    },
    error: function (xhr) {
      show('ajax-post-output', 'Request failed, status ' + xhr.status);
    }
  });
});

// JSONP. `data` goes in the URL, with `callback=demoJsonpCallback` added.
// There are no success or error callbacks: a <script> reports no status.
document.getElementById('ajax-jsonp').addEventListener('click', function () {
  show('ajax-jsonp-output', 'Waiting...');

  new ML.Ajax({
    url: '/demo/jsonp.js',
    method: 'JSONP',
    data: {
      name: 'john smith',
      age: 22
    },
    jsonpCallback: 'demoJsonpCallback'
  });
});
