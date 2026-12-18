// family-rail.js: the small family tree in the person page's right rail
// (Dec 15, 2026). Centered on one person: UP generations of ancestors,
// their own row (siblings | the person | spouses), DOWN generations of
// descendants. Plain HTML and CSS, no libraries.
//
// It reuses assets/tree-adapter.js (StorylineTree.buildFamilyChartData)
// for the family links, so parents/children/spouses are read, mirrored
// and checked in one place for both the full Tree page and this rail.
//
// The same file runs in node: generate-archive.js calls gatherSync() to
// know which people a baked person page needs for its tree, so the baked
// page never fetches anything.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tree-adapter.js'));
  else root.StoryholdFamilyRail = factory(root.StorylineTree);
})(typeof self !== 'undefined' ? self : this, function (StorylineTree) {
  'use strict';

  // How far the tree reaches. Change these to show more or fewer generations.
  var GENERATIONS_UP = 2;     // parents, grandparents
  var GENERATIONS_DOWN = 2;   // children, grandchildren

  function refs(list) {
    return (Array.isArray(list) ? list : []).map(function (x) {
      if (typeof x === 'string') return x.trim();
      return x && typeof x === 'object' && typeof x.id === 'string' ? x.id.trim() : '';
    }).filter(Boolean);
  }

  // The people the tree still needs, given what has been loaded so far.
  // have: { id: record, or null when the file is missing }.
  function needed(rootId, have) {
    var out = [], seen = {};
    function want(id, from) {
      if (!id || (id in have) || seen[id]) return;
      seen[id] = true; out.push({ id: id, from: from });
    }
    var rec = function (id) { return have[id] || null; };
    if (!(rootId in have)) { want(rootId, ''); return out; }
    var me = rec(rootId);
    if (!me) return out;
    var front = [rootId], k, next;
    for (k = 0; k < GENERATIONS_UP; k++) {
      next = [];
      front.forEach(function (id) { var r = rec(id); if (r) refs(r.parents).forEach(function (p) { want(p, id); if (rec(p)) next.push(p); }); });
      front = next;
    }
    refs(me.siblings).forEach(function (s) { want(s, rootId); });
    refs(me.spouses).forEach(function (s) { want(s, rootId); });
    refs(me.parents).forEach(function (p) { var r = rec(p); if (r) refs(r.children).forEach(function (c) { want(c, p); }); });
    front = [rootId];
    for (k = 0; k < GENERATIONS_DOWN; k++) {
      next = [];
      front.forEach(function (id) { var r = rec(id); if (r) refs(r.children).forEach(function (c) { want(c, id); if (rec(c)) next.push(c); }); });
      front = next;
    }
    return out;
  }

  // Load everything the tree needs. load(id) returns the record, or null
  // when people/<id>.json doesn't exist. Missing ids are warned about once.
  function finish(have, missing, warn) {
    (warn || function () {})(missing);
    return { have: have, missing: missing };
  }
  function warnMissing(missing) {
    missing.forEach(function (m) {
      if (typeof console !== 'undefined') console.warn('[family tree] people/' + (m.from || '?') + '.json names "' + m.id + '", but people/' + m.id + '.json does not exist; it is left out of the tree.');
    });
  }
  async function gather(rootId, load) {
    var have = {}, missing = [], round, guard = 0;
    while ((round = needed(rootId, have)).length && guard++ < 12) {
      var recs = await Promise.all(round.map(function (w) { return Promise.resolve(load(w.id)).catch(function () { return null; }); }));
      round.forEach(function (w, i) { have[w.id] = recs[i] || null; if (!recs[i] && w.from) missing.push(w); });
    }
    return finish(have, missing, warnMissing);
  }
  function gatherSync(rootId, load) {
    var have = {}, missing = [], round, guard = 0;
    while ((round = needed(rootId, have)).length && guard++ < 12) {
      round.forEach(function (w) { var r = null; try { r = load(w.id); } catch (e) { r = null; } have[w.id] = r || null; if (!r && w.from) missing.push(w); });
    }
    return { have: have, missing: missing };
  }

  // ---- the shape of the tree ----
  function yearOf(v) { var m = String((v && typeof v === 'object' ? v.date : v) || '').match(/(\d{4})/); return m ? +m[1] : null; }
  function byBirth(have) {
    return function (a, b) {
      var ya = yearOf(have[a] && have[a].birth), yb = yearOf(have[b] && have[b].birth);
      if (ya == null && yb == null) return 0; if (ya == null) return 1; if (yb == null) return -1; return ya - yb;
    };
  }
  function model(rootId, have) {
    var records = Object.keys(have).map(function (k) { return have[k]; }).filter(Boolean);
    var built = StorylineTree.buildFamilyChartData(records, { warn: function () {} });
    var nodes = {};
    built.data.forEach(function (n) { nodes[n.id] = n; });
    if (!nodes[rootId]) return null;
    var sort = byBirth(have);

    function parentSlots(id) {
      var r = have[id] || {}, slots = [], ids = [];
      (Array.isArray(r.parents) ? r.parents : []).forEach(function (x) {
        if (x && typeof x === 'object' && !x.id && x.status === 'unknown') slots.push({ unknown: true });
        else { var pid = refs([x])[0]; if (pid && nodes[pid] && ids.indexOf(pid) < 0) { ids.push(pid); slots.push({ id: pid }); } }
      });
      ((nodes[id] && nodes[id].rels.parents) || []).forEach(function (pid) { if (ids.indexOf(pid) < 0) { ids.push(pid); slots.push({ id: pid }); } });
      return slots.slice(0, 2);
    }
    function up(id, depth) {
      if (depth >= GENERATIONS_UP) return [];
      return parentSlots(id).map(function (s) { return s.unknown ? s : { id: s.id, parents: up(s.id, depth + 1) }; });
    }
    function down(id, depth) {
      if (depth >= GENERATIONS_DOWN) return [];
      return ((nodes[id] && nodes[id].rels.children) || []).slice().sort(sort).map(function (c) { return { id: c, children: down(c, depth + 1) }; });
    }
    var me = have[rootId], sibs = [];
    function addSib(s) { if (s !== rootId && nodes[s] && sibs.indexOf(s) < 0) sibs.push(s); }
    refs(me.siblings).forEach(addSib);
    parentSlots(rootId).forEach(function (s) { if (s.id) ((nodes[s.id] && nodes[s.id].rels.children) || []).forEach(addSib); });
    return {
      id: rootId,
      parents: up(rootId, 0),
      siblings: sibs.sort(sort),
      spouses: ((nodes[rootId] && nodes[rootId].rels.spouses) || []).slice(),
      children: down(rootId, 0)
    };
  }

  // ---- drawing ----
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // opts.href(id) -> link or null (private people on the published site);
  // opts.photo(record) -> image src or ''.
  function card(id, have, opts, extra) {
    var r = have[id] || {}, current = extra && extra.current;
    var name = r.name || id;
    var years = StorylineTree.lifespanText(r);
    var src = opts.photo ? opts.photo(r) : '';
    var thumb = src ? '<img class="ft-thumb" src="' + esc(src) + '" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement(\'span\'),{className:\'ft-thumb ft-initial\',textContent:' + esc(JSON.stringify(name.charAt(0))) + '}))">'
      : '<span class="ft-thumb ft-initial" aria-hidden="true">' + esc(name.charAt(0)) + '</span>';
    var role = extra && extra.role ? '<span class="ft-role">' + esc(extra.role) + '</span>' : '';
    var nee = StorylineTree.birthNameText ? StorylineTree.birthNameText(r) : '';
    var body = thumb + '<span class="ft-text"><span class="ft-name">' + esc(name) + '</span>' + (nee ? '<span class="ft-years">' + esc(nee) + '</span>' : '') + (years ? '<span class="ft-years">' + esc(years) + '</span>' : '') + role + '</span>';
    var cls = 'ft-node' + (current ? ' is-current' : '') + (extra && extra.cls ? ' ' + extra.cls : '');
    if (current) return '<span class="' + cls + '" aria-current="true" data-id="' + esc(id) + '">' + body + '</span>';
    var href = opts.href ? opts.href(id) : null;
    return href ? '<a class="' + cls + '" href="' + esc(href) + '" data-id="' + esc(id) + '">' + body + '</a>'
      : '<span class="' + cls + ' is-plain" data-id="' + esc(id) + '">' + body + '</span>';
  }
  var UNKNOWN = '<span class="ft-node is-unknown" aria-label="Unknown parent"><span class="ft-thumb ft-initial" aria-hidden="true">?</span><span class="ft-text"><span class="ft-name">Unknown</span></span></span>';

  // The ancestor block is drawn as an ordinary top-down tree, then turned
  // upside down by CSS (and each card turned back), so the same connector
  // rules draw both directions. Turning it also swaps left and right, so
  // each pair of parents is listed in reverse here.
  function upItems(list, have, opts) {
    return list.slice().reverse().map(function (s) {
      if (s.unknown) return '<li>' + UNKNOWN + '</li>';
      return '<li>' + card(s.id, have, opts) + (s.parents && s.parents.length ? '<ul>' + upItems(s.parents, have, opts) + '</ul>' : '') + '</li>';
    }).join('');
  }
  function downItems(list, have, opts) {
    return list.map(function (c) {
      return '<li>' + card(c.id, have, opts) + (c.children && c.children.length ? '<ul>' + downItems(c.children, have, opts) + '</ul>' : '') + '</li>';
    }).join('');
  }
  function html(m, have, opts) {
    if (!m) return '<p class="ft-empty">No family recorded yet.</p>';
    var out = '<div class="ft">';
    if (m.parents.length) out += '<ul class="ft-tree ft-up"><li class="ft-root"><ul>' + upItems(m.parents, have, opts) + '</ul></li></ul>';
    out += '<div class="ft-self"><div class="ft-side ft-left">'
      + m.siblings.map(function (s) { return card(s, have, opts, { cls: 'ft-sib', role: 'sibling' }); }).join('')
      + '</div>' + card(m.id, have, opts, { current: true })
      + '<div class="ft-side ft-right">'
      + m.spouses.map(function (s) { return card(s, have, opts, { cls: 'ft-spouse', role: 'spouse' }); }).join('')
      + '</div></div>';
    if (m.children.length) out += '<ul class="ft-tree ft-down"><li class="ft-root"><ul>' + downItems(m.children, have, opts) + '</ul></li></ul>';
    return out + '</div>';
  }

  // Draw into el (the scrolling panel), keep the person centered in view.
  function render(el, rootId, have, opts) {
    var m = model(rootId, have);
    el.innerHTML = html(m, have, opts || {});
    // Siblings and spouses sit either side of the person: give both sides
    // the same width so the person stays under their parents.
    var l = el.querySelector('.ft-left'), r = el.querySelector('.ft-right');
    if (l && r) { var w = Math.max(l.scrollWidth, r.scrollWidth); l.style.minWidth = r.style.minWidth = w + 'px'; }
    var cur = el.querySelector('.ft-node.is-current');
    if (cur) {
      // Centre the person in the panel without scrolling the page itself.
      var er = el.getBoundingClientRect(), cr = cur.getBoundingClientRect();
      el.scrollLeft += (cr.left + cr.width / 2) - (er.left + er.width / 2);
      el.scrollTop += (cr.top + cr.height / 2) - (er.top + er.height / 2);
    }
    return m;
  }

  return {
    GENERATIONS_UP: GENERATIONS_UP, GENERATIONS_DOWN: GENERATIONS_DOWN,
    needed: needed, gather: gather, gatherSync: gatherSync, warnMissing: warnMissing,
    model: model, html: html, render: render
  };
});
