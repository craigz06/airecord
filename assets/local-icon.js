// A ring around the tab icon, so tabs are easy to tell apart. No second
// image file is needed: the ring is drawn over favicon.ico in the browser.
//   red ring   the local Storyhold (served from this computer)
//   gold ring  Craig's own site, craig.storyhold.net, whose tab is also
//              named "Craig's Storyhold"
// storyhold.net (the public web app) runs neither.
//
// Loaded by assets/toolbar.js, and by index.html and lifeline.html, which
// don't use the toolbar.
(function () {
  'use strict';
  var host = location.hostname;
  var local = location.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1' || host === '[::1]');
  // craig.storyhold.net, or its Netlify address craig-storyhold.netlify.app.
  var personal = /^craig[.-]/.test(host);
  if (!local && !personal) return;
  if (window.__STORYHOLD_LOCAL_ICON__) return;
  window.__STORYHOLD_LOCAL_ICON__ = true;

  // Craig's site: "Craig's Storyhold" on the tab ("Storyhold — Objectives"
  // becomes "Craig's Storyhold — Objectives"). lifeline.html, which sets
  // its title later, names itself the same way.
  if (personal) {
    var named = function () {
      var t = document.title || '';
      if (/^Craig's Storyhold/.test(t)) return;
      document.title = /^(Public-)?Storyhold/.test(t) ? t.replace(/^(Public-)?Storyhold/, "Craig's Storyhold") : (t ? "Craig's Storyhold — " + t : "Craig's Storyhold");
    };
    named();
    document.addEventListener('DOMContentLoaded', named, { once: true });
  }

  // This Mac's copy: a tilted "LOCAL COPY" stamp on the top bar (Dec 16,
  // 2026), so it can't be mistaken for craig.storyhold.net or storyhold.net.
  if (local) {
    var stamp = function () {
      if (document.getElementById('sh-local-stamp')) return true;
      // Pressed over the lower right corner of the Storyhold logo, so it
      // never covers the menu links.
      var logo = document.querySelector('.topbar .brand-logo, #sh-toolbar img');
      if (!logo || !logo.offsetWidth) return false;
      var box = logo.closest('a') || logo;
      var host = box.parentNode;
      var css = document.createElement('style');
      css.textContent =
        '#sh-local-stamp{position:absolute;z-index:5;transform:rotate(-8deg);transform-origin:left center;' +
        'border:2px solid #E5484D;border-radius:5px;padding:1px 8px 2px;color:#E5484D;background:rgba(255,255,255,.92);' +
        'font:700 0.72rem/1.2 "Courier New",Courier,monospace;letter-spacing:.16em;white-space:nowrap;' +
        'box-shadow:0 1px 4px rgba(0,0,0,.25);pointer-events:none;user-select:none;text-transform:uppercase}' +
        '@media print{#sh-local-stamp{display:none}}';
      document.head.appendChild(css);
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      var el = document.createElement('div');
      el.id = 'sh-local-stamp';
      el.setAttribute('aria-label', 'Local copy on this Mac');
      el.textContent = 'Local copy';
      host.appendChild(el);
      var place = function () {
        el.style.left = (box.offsetLeft + box.offsetWidth * 0.45) + 'px';
        el.style.top = (box.offsetTop + box.offsetHeight - 10) + 'px';
      };
      place();
      window.addEventListener('resize', place);
      return true;
    };
    // The top bar may be drawn after this runs (lifeline.html is a Vue page).
    var tries = 0;
    var again = function () { if (!stamp() && ++tries < 40) setTimeout(again, 250); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', again, { once: true }); else again();
  }

  var src = (document.currentScript && document.currentScript.src) || location.href;
  var icon = new URL('../favicon.ico', src).href;

  var img = new Image();
  img.onload = function () {
    var size = 64, c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0, size, size);
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
    g.lineWidth = personal ? 7 : 6;
    g.strokeStyle = personal ? '#D4AF37' : '#D0021B';
    g.stroke();
    var url;
    try { url = c.toDataURL('image/png'); } catch (e) { return; }
    document.querySelectorAll('link[rel~="icon"]').forEach(function (l) { l.parentNode.removeChild(l); });
    var link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/png';
    link.href = url;
    document.head.appendChild(link);
  };
  img.src = icon;
})();
