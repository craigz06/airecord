/* Storyhold: the "Beta Testing" stamp (Dec 10, 2026). A small rubber-stamp
 * badge in the bottom-left corner (the right is taken by
 * Netlify's "Powered by Netlify" badge) of every page, saying Storyhold is in
 * beta and free while it's tested. Loaded by assets/toolbar.js (every page
 * with the shared top bar) and by lifeline.html. Remove both loads, or
 * this file, when Storyhold leaves beta. Hidden when printing. */
(function () {
  'use strict';
  if (window.__storyholdBetaStamp) return;
  window.__storyholdBetaStamp = true;

  function put() {
    if (document.getElementById('sh-beta')) return;
    var css = document.createElement('style');
    css.textContent =
      '#sh-beta{position:fixed;left:14px;bottom:14px;z-index:900;transform:rotate(-6deg);' +
      'border:2px solid #B42318;border-radius:6px;padding:3px 10px 4px;background:rgba(255,255,255,.9);' +
      'color:#B42318;font:700 0.78rem/1.15 "Courier New",Courier,monospace;letter-spacing:.12em;text-align:center;' +
      'box-shadow:0 2px 8px rgba(0,0,0,.12);cursor:default;user-select:none}' +
      '#sh-beta small{display:block;font-weight:400;letter-spacing:.04em;font-size:0.66rem;margin-top:1px}' +
      '@media print{#sh-beta{display:none}}';
    document.head.appendChild(css);
    var stamp = document.createElement('div');
    stamp.id = 'sh-beta';
    stamp.setAttribute('role', 'note');
    stamp.title = 'Storyhold is in beta testing. It is free while we test it, and things may change.';
    stamp.innerHTML = 'BETA TESTING<small>Free while we test</small>';
    document.body.appendChild(stamp);
  }
  if (document.body) put();
  else document.addEventListener('DOMContentLoaded', put, { once: true });
})();
