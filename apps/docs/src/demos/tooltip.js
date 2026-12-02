// The markup of a tooltip is placed with coordinates on the page, so it belongs directly in <body>. Inside this
// site's content it would be drawn under the header and the side navigation. In your own page, put it there.
document.body.appendChild(document.getElementById('demo-tooltip'));

// Settings given here are the defaults for every tooltip. Each link can override them with
// data-tooltip, as the links above do.
var tooltips = new ML.Tooltip();

tooltips.init();
