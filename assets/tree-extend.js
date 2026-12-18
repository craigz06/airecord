// tree-extend.js -- adds "a spouse's OTHER partners, and the children they share" to a tree that
// family-chart 0.9.0 has already laid out.
//
// family-chart only draws the rooted person's own spouses and children. So on the root person's tree, their
// spouse appears, but the spouse's former partner and their shared child (who aren't the root's
// relatives) never do. This module fills that in, using family-chart's supported
// `chart.setBeforeUpdate()` hook (runs after it computes positions, before it draws), by
// appending extra nodes in the SAME shape the library builds itself:
//
//     ExPartner -- Spouse -- Root -- ...        (each spouse's extra partners sit beyond THAT spouse,
//                 |                              so a spouse is always between the root and her partner)
//              SharedChild                      (children shared by the spouse and the extra partner,
//                                                centred under the pair)
//
// Scope, deliberately small: only the ROOT person's spouses are extended, one step out (a partner's
// own other partners are not chased), and only children shared by the spouse and that partner.
// If nobody qualifies the tree is returned untouched, so every other tree looks exactly as before.
//
// It mutates `tree` (the object returned by store.getTree(): { data: nodes[], data_stash, dim, main_id })
// and returns it. Vertical orientation only (the only one Storyline uses).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StorylineTreeExtend = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  function idList(a) { return (Array.isArray(a) ? a : []).filter(function (x) { return typeof x === 'string' && x; }); }

  // opts: { node_separation, level_separation, progeny_depth }
  function extendTreeWithSpousePartners(tree, opts) {
    opts = opts || {};
    if (!tree || !Array.isArray(tree.data) || tree.__spousePartnersAdded) return tree;
    tree.__spousePartnersAdded = true;
    if (tree.is_horizontal) return tree;

    var nodes = tree.data;
    var stash = tree.data_stash || [];
    var sep = opts.node_separation || 250;
    var lsep = opts.level_separation || 150;
    var progenyDepth = opts.progeny_depth;   // undefined = unlimited
    var datumById = function (id) { for (var i = 0; i < stash.length; i++) if (stash[i].id === id) return stash[i]; return null; };

    var M = null;
    for (var i = 0; i < nodes.length; i++) if (nodes[i].data.main && !nodes[i].spouse && !nodes[i].is_ancestry) { M = nodes[i]; break; }
    if (!M) return tree;

    // The root's spouse cards, nearest first. `dir` is which side library put them on (-1 = left).
    var spouses = nodes.filter(function (n) { return n.added && n.spouse === M && !n.is_ancestry; })
      .sort(function (a, b) { return Math.abs(a.x - M.x) - Math.abs(b.x - M.x); });
    if (!spouses.length) return tree;
    var dir = Math.sign(spouses[0].x - M.x) || -1;

    // Who would be added: each spouse's other partners that aren't on the tree already.
    var present = new Set(nodes.map(function (n) { return n.data.id; }));
    var claimed = new Set();
    var plan = spouses.map(function (S) {
      var exts = idList(S.data.rels.spouses).filter(function (id) {
        return id !== M.data.id && datumById(id) && !present.has(id) && !claimed.has(id);
      });
      exts.forEach(function (id) { claimed.add(id); });
      return { S: S, exts: exts, extNodes: [] };
    });
    if (!plan.some(function (p) { return p.exts.length; })) return tree;

    // ---- descendants of the root's children, so they can be moved as blocks -------------------
    var kidsOf = function (parent) { return nodes.filter(function (n) { return n.parent === parent && !n.added && !n.sibling && !n.is_ancestry; }); };
    function blockOf(child) {      // child + everything beneath it (incl. their spouse cards)
      var out = [child], queue = [child];
      while (queue.length) {
        var cur = queue.pop();
        kidsOf(cur).forEach(function (k) { out.push(k); queue.push(k); });
      }
      nodes.forEach(function (n) { if (n.added && n.spouse && out.indexOf(n.spouse) !== -1 && out.indexOf(n) === -1) out.push(n); });
      return out;
    }
    var rootKids = kidsOf(M);
    var otherParentOf = function (c) {
      for (var j = 0; j < spouses.length; j++) if (c.data.rels.parents.indexOf(spouses[j].data.id) !== -1) return spouses[j];
      return null;
    };

    // ---- 1. re-slot the spouse row outward: S0, its extras, S1, its extras, ... -----------------
    var slot = 0;
    plan.forEach(function (pl) {
      var S = pl.S;
      S.x = M.x + dir * sep * (slot + 1);
      S.sx = slot === 0 ? (M.x + S.x) / 2 : S.x;
      S.sy = S.y;
      slot++;
      pl.exts.forEach(function (id, k) {
        var K = { data: datumById(id), x: M.x + dir * sep * (slot + 1), y: S.y, depth: S.depth, added: true, spouse: S, tid: id, ext: true };
        K.sx = k === 0 ? (S.x + K.x) / 2 : K.x;     // children hang from the pair's midpoint (first partner) or the card
        K.sy = K.y;
        S.spouses = (S.spouses || []).concat(K);
        nodes.push(K);
        pl.extNodes.push(K);
        slot++;
      });
    });

    // ---- 2. children units: each set of children is centred under the link they hang from ------
    var units = [];
    var byParent = new Map();
    rootKids.forEach(function (c) {
      var p2 = otherParentOf(c);
      var key = p2 || M;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(c);
    });
    byParent.forEach(function (kids, p2) {
      var block = [];
      kids.forEach(function (c) { blockOf(c).forEach(function (n) { if (block.indexOf(n) === -1) block.push(n); }); });
      units.push({ direct: kids, block: block, source: p2 === M ? M.x : p2.sx, fixedPsx: p2 === M ? M.x : p2.sx, isNew: false });
    });

    if (progenyDepth === undefined || progenyDepth >= 1) {
      plan.forEach(function (pl) {
        pl.extNodes.forEach(function (K) {
          var shared = idList(pl.S.data.rels.children).filter(function (id) {
            return idList(K.data.rels.children).indexOf(id) !== -1 && !present.has(id) && datumById(id);
          });
          if (!shared.length) return;
          var y = pl.S.y + lsep;
          if (rootKids.length) y = rootKids[0].y;
          var made = shared.map(function (id, j) {
            present.add(id);
            return { data: datumById(id), x: K.sx + (j - (shared.length - 1) / 2) * sep, y: y, depth: pl.S.depth + 1, tid: id, ext: true,
                     psx: K.sx, psy: pl.S.y };
          });
          pl.S.children = (pl.S.children || []).concat(made);
          made.forEach(function (n) { nodes.push(n); });
          units.push({ direct: made, block: made, source: K.sx, fixedPsx: K.sx, isNew: true });
        });
      });
    }

    function extent(list) {
      var lo = Infinity, hi = -Infinity;
      list.forEach(function (n) { if (n.x < lo) lo = n.x; if (n.x > hi) hi = n.x; });
      return { lo: lo, hi: hi };
    }
    function shift(block, dx) {
      block.forEach(function (n) {
        n.x += dx;
        if (typeof n.sx === 'number') n.sx += dx;
        if (typeof n.psx === 'number') n.psx += dx;
      });
    }
    // centre each unit's direct children on its source...
    units.forEach(function (u) {
      if (u.isNew) return;
      var e = extent(u.direct);
      shift(u.block, u.source - (e.lo + e.hi) / 2);
    });
    // ...then sweep left to right so no two units overlap (measured over the whole block, all depths)
    units.sort(function (a, b) { return a.source - b.source; });
    var cursor = -Infinity;
    units.forEach(function (u) {
      var e = extent(u.block);
      if (e.lo < cursor + sep) shift(u.block, cursor + sep - e.lo);
      cursor = extent(u.block).hi;
    });
    // direct children always hang from their parents' (fixed) link position
    units.forEach(function (u) { u.direct.forEach(function (c) { c.psx = u.fixedPsx; c.psy = M.y; }); });

    // ---- 3. bookkeeping the library normally does ------------------------------------------------
    nodes.forEach(function (n) {
      var r = n.data.rels || {};
      var rels = [].concat(idList(r.parents), idList(r.spouses), idList(r.children));
      n.all_rels_displayed = rels.every(function (id) { return nodes.some(function (m) { return m.data.id === id; }); });
    });
    var xs = nodes.map(function (n) { return n.x; }), ys = nodes.map(function (n) { return n.y; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    tree.dim = { width: maxX - minX + sep, height: maxY - minY + lsep, x_off: -minX + sep / 2, y_off: -minY + lsep / 2 };
    return tree;
  }

  return { extendTreeWithSpousePartners: extendTreeWithSpousePartners };
});
