// Runs before first paint so the saved theme and highlighter never flash.
(function () {
  try {
    var d = document.documentElement;
    var t = localStorage.getItem('ov:theme');
    if (t === '"light"' || t === '"dark"') d.setAttribute('data-theme', JSON.parse(t));
    var a = localStorage.getItem('ov:accent');
    if (a === '"sky"' || a === '"pink"' || a === '"tangerine"') d.setAttribute('data-accent', JSON.parse(a));
  } catch (e) {}
})();
