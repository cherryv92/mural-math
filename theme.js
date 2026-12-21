/* Sets the color theme before the page paints, so there is no flash.
   Uses the saved choice if there is one, otherwise the device setting. */
(function () {
  'use strict';
  var theme = 'light';
  try {
    var saved = window.localStorage.getItem('mural-math-theme');
    if (saved === 'dark' || saved === 'light') {
      theme = saved;
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  } catch (e) {
    /* storage can be blocked; fall back to light */
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
