// rail-resize.js: drag-to-resize side rails for a three-column page
// (left rail | center | right rail), written once for every page that
// wants it (Dec 15, 2026; first used by view/person.html).
//
// The widths live in two CSS custom properties on the layout container,
// --left-rail-w and --right-rail-w, which the page's grid reads. This
// script is the only thing that sets them.
//
// Usage:
//   StoryholdRails.init(layoutEl, {
//     left:  { handle: el, key: 'storyhold.leftRailWidth',  def: 250 },
//     right: { handle: el, key: 'storyhold.rightRailWidth', def: 300 },
//     fillViewport: true   // the layout fills the window below its top,
//   });                    // so each column scrolls on its own
//
// Limits: each rail at least 160px and at most half the window; the
// center never narrower than 360px. Double-click a handle to reset its
// rail; with a handle focused, Left/Right change the width by 16px.
// Widths are remembered in localStorage (every read and write guarded).
(function (root) {
  'use strict';
  var MIN = 160, CENTER_MIN = 360, STEP = 16, STACK_BELOW = 900;

  function readWidth(key) {
    try { var v = parseInt(root.localStorage.getItem(key), 10); return isFinite(v) ? v : null; }
    catch (e) { return null; }
  }
  function writeWidth(key, v) {
    try { if (v == null) root.localStorage.removeItem(key); else root.localStorage.setItem(key, String(Math.round(v))); }
    catch (e) { /* storage unavailable: the width just isn't remembered */ }
  }

  function init(layout, opts) {
    if (!layout || layout.__railsReady) return null;
    layout.__railsReady = true;
    opts = opts || {};
    var sides = {};
    ['left', 'right'].forEach(function (side) {
      var o = opts[side];
      if (!o || !o.handle) return;
      sides[side] = { side: side, handle: o.handle, key: o.key, def: o.def || 250, width: null };
    });
    var cssVar = function (side) { return '--' + side + '-rail-w'; };
    var stacked = function () { return root.innerWidth < STACK_BELOW; };

    function maxFor(side) {
      var other = sides[side === 'left' ? 'right' : 'left'];
      var otherW = other ? (other.width || other.def) : 0;
      return Math.max(MIN, Math.min(root.innerWidth * 0.5, root.innerWidth - otherW - CENTER_MIN));
    }
    function clamp(side, v) { return Math.round(Math.min(maxFor(side), Math.max(MIN, v))); }
    function apply(s, v, remember) {
      s.width = clamp(s.side, v);
      layout.style.setProperty(cssVar(s.side), s.width + 'px');
      s.handle.setAttribute('aria-valuenow', String(s.width));
      s.handle.setAttribute('aria-valuemin', String(MIN));
      s.handle.setAttribute('aria-valuemax', String(Math.round(maxFor(s.side))));
      if (remember) writeWidth(s.key, s.width);
    }
    function reset(s) { writeWidth(s.key, null); apply(s, s.def, false); }

    function fit() {
      if (opts.fillViewport) {
        if (stacked()) layout.style.removeProperty('height');
        else {
          var top = layout.getBoundingClientRect().top + root.scrollY;
          layout.style.height = Math.max(320, root.innerHeight - top) + 'px';
        }
      }
      // Keep both rails inside the limits when the window changes size.
      Object.keys(sides).forEach(function (k) { var s = sides[k]; apply(s, s.width || s.def, false); });
    }

    Object.keys(sides).forEach(function (k) {
      var s = sides[k], h = s.handle;
      h.setAttribute('role', 'separator');
      h.setAttribute('aria-orientation', 'vertical');
      h.setAttribute('tabindex', '0');
      if (!h.getAttribute('aria-label')) h.setAttribute('aria-label', 'Resize the ' + s.side + ' panel');
      h.title = h.title || 'Drag to resize. Double-click to reset.';
      var saved = readWidth(s.key);
      apply(s, saved != null ? saved : s.def, false);

      var startX = 0, startW = 0, dragging = false;
      h.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 || stacked()) return;
        dragging = true; startX = e.clientX; startW = s.width;
        try { h.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
        h.classList.add('dragging');
        document.documentElement.classList.add('rails-dragging');
        e.preventDefault();
      });
      h.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        var dx = e.clientX - startX;
        apply(s, s.side === 'left' ? startW + dx : startW - dx, false);
      });
      function end(e) {
        if (!dragging) return;
        dragging = false;
        try { h.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
        h.classList.remove('dragging');
        document.documentElement.classList.remove('rails-dragging');
        writeWidth(s.key, s.width);
      }
      h.addEventListener('pointerup', end);
      h.addEventListener('pointercancel', end);
      h.addEventListener('dblclick', function () { reset(s); });
      h.addEventListener('keydown', function (e) {
        var grow = s.side === 'left' ? 1 : -1;   // Right arrow moves the edge right
        if (e.key === 'ArrowRight') { apply(s, s.width + STEP * grow, true); e.preventDefault(); }
        else if (e.key === 'ArrowLeft') { apply(s, s.width - STEP * grow, true); e.preventDefault(); }
        else if (e.key === 'Home' || e.key === 'Enter') { reset(s); e.preventDefault(); }
      });
    });

    root.addEventListener('resize', fit);
    fit();
    // Content above the layout (fonts, banners) can settle after load.
    root.addEventListener('load', fit);
    setTimeout(fit, 400);
    return { fit: fit, reset: function (side) { if (sides[side]) reset(sides[side]); } };
  }

  root.StoryholdRails = { init: init, MIN: MIN, CENTER_MIN: CENTER_MIN };
})(typeof self !== 'undefined' ? self : this);
