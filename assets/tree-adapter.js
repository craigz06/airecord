// tree-adapter.js -- pure transform from stored people/<id>.json records to the
// node format family-chart 0.9.0 expects. No DOM, no fetch, no Vue, so it can be
// unit-tested in plain node (see tools/test-tree-adapter.js) and reused by the
// static-bake pipeline later if the tree ever needs to ship publicly.
//
// family-chart 0.9.0 node shape (NOT the older father/mother "legacy" shape):
//   { id, data: { gender, ...display fields }, rels: { parents: [], spouses: [], children: [] } }
//
// Schema notes (schema/person-schema.md):
//  - `gender` is an OPTIONAL person field ("male" | "female" | null/absent; see
//    schema/person-schema.md "On `gender`"). The TREE deliberately does not use
//    it for colour or layout. family-chart 0.9.0 has no switch for that: its
//    spouse side (male's spouse on his right, otherwise on his left) and parent
//    order (a female first parent is moved after the other) are hard-coded on
//    the node's `data.gender` 'M'/'F', and anything else is its "genderless"
//    path (neutral card, spouse on the left, parents in stored order). So by
//    default `data.gender` is '' for everyone, and the real stored value is kept
//    on the node as `data.stored_gender` ("male" | "female" | null), a key the
//    library never reads, for any non-visual consumer. Pass
//    { genderForChart: true } to feed 'M'/'F' to the library again (colours by
//    card-male/card-female classes AND the left/right ordering above).
//  - parents[0]/parents[1] do NOT mean father/mother (see view/person.html's
//    PARENT_LABELS comment), so slot order is passed through as-is and never
//    treated as a gender signal.
//  - parents[] may hold {status:'unknown'} markers next to real ids; those are
//    omitted from the chart and reported, never thrown on.
//  - Dangling ids (pointing at a person file that doesn't exist) are dropped
//    from the edge lists with a console.warn naming the offending id and the
//    file it was found in -- family-chart itself would throw on them.
//  - Grandparents are not stored anywhere; they surface because ancestry is a
//    traversal of parents[] -> parent's parents[] (family-chart does the walk).
//  - family-chart requires reciprocal edges (A lists B as a child <=> B lists A
//    as a parent; spouses symmetric). Records are supposed to be reciprocal but
//    can drift, so missing reverse edges are filled in and counted in the report.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StorylineTree = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  var SUFFIX_RE = /^(jr|sr|ii|iii|iv|v)\.?$/i;
  var MAX_PARENTS = 2;

  function splitName(name) {
    var tokens = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return { first: '', last: '' };
    if (tokens.length === 1) return { first: tokens[0], last: '' };
    var suffix = '';
    if (tokens.length > 2 && SUFFIX_RE.test(tokens[tokens.length - 1])) suffix = ' ' + tokens.pop();
    var last = tokens.pop() + suffix;
    return { first: tokens.join(' '), last: last };
  }

  // Dates are freeform strings ("03-02-2002"); the first 4-digit run is the
  // year, same approach as view/person-data.js parseStartYear().
  function yearOf(v) {
    var d = v && typeof v === 'object' ? v.date : v;
    var m = String(d || '').match(/(\d{4})/);
    return m ? m[1] : '';
  }

  // A person's name before marriage, as "née Doe" (birth_name, from the
  // family interview or the editor; Dec 17, 2026). Empty when not given or
  // recorded as "unknown".
  function birthNameText(rec) {
    var b = rec && typeof rec.birth_name === 'string' ? rec.birth_name.trim() : '';
    return b && !/^unknown$/i.test(b) ? 'née ' + b : '';
  }

  function lifespanText(rec) {
    var b = yearOf(rec.birth), d = yearOf(rec.death);
    if (b && d) return b + '–' + d;
    if (b) return 'b. ' + b;
    if (d) return 'd. ' + d;
    return '';
  }

  // Stored value -> family-chart's 'M'/'F', or '' (neutral) for anything else.
  function normalizeGender(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase();
    if (s === 'male' || s === 'm') return 'M';
    if (s === 'female' || s === 'f') return 'F';
    return '';
  }

  // Classify one entry of a parents/spouses/children array.
  //   string id            -> { id }
  //   { id: '...' }        -> { id }
  //   {status:'unknown'} / any other id-less object -> { marker }
  //   anything else (null, '', numbers)             -> { invalid }
  function classifyRef(x) {
    if (typeof x === 'string') return x.trim() ? { id: x.trim() } : { invalid: true };
    if (x && typeof x === 'object') {
      if (typeof x.id === 'string' && x.id.trim()) return { id: x.id.trim() };
      return { marker: x.status || 'marker' };
    }
    return { invalid: true };
  }

  // records: array of parsed people/*.json objects.
  // opts.warn: warning sink (default console.warn) -- called once per dangling ref.
  // opts.genderForChart: default false; see the header note on `gender`.
  // Returns { data, report }.
  function buildFamilyChartData(records, opts) {
    opts = opts || {};
    var warn = opts.warn || function () { if (typeof console !== 'undefined') console.warn.apply(console, arguments); };
    var report = { unknownMarkers: [], dangling: [], invalid: [], repaired: [], truncated: [], noGender: [], duplicates: [] };

    var nodes = {};
    var order = [];
    (records || []).forEach(function (rec) {
      if (!rec || typeof rec !== 'object' || typeof rec.id !== 'string' || !rec.id) {
        report.invalid.push({ reason: 'record without a string id' });
        return;
      }
      if (nodes[rec.id]) { report.duplicates.push(rec.id); return; }
      var nm = splitName(rec.name || rec.id);
      var chartGender = normalizeGender(rec.gender);   // 'M' | 'F' | ''
      if (!chartGender) report.noGender.push(rec.id);
      nodes[rec.id] = {
        id: rec.id,
        data: {
          'first name': nm.first,
          'last name': nm.last,
          name: rec.name || rec.id,
          gender: opts.genderForChart ? chartGender : '',
          stored_gender: chartGender === 'M' ? 'male' : chartGender === 'F' ? 'female' : null,
          lifespan: lifespanText(rec),
          birth_name: birthNameText(rec),
          avatar: Array.isArray(rec.photos) && typeof rec.photos[0] === 'string' ? rec.photos[0] : ''
        },
        rels: { parents: [], spouses: [], children: [] },
        _src: rec
      };
      order.push(rec.id);
    });

    function add(list, id) { if (list.indexOf(id) === -1) list.push(id); }

    // Pass 1: declared edges, filtered to people that exist.
    order.forEach(function (id) {
      var node = nodes[id], src = node._src;
      [['parents', 'parents'], ['spouses', 'spouses'], ['children', 'children']].forEach(function (pair) {
        var field = pair[0];
        if (src[field] == null) return;
        if (!Array.isArray(src[field])) { report.invalid.push({ from: id, field: field, reason: 'not an array' }); return; }
        src[field].forEach(function (raw) {
          var ref = classifyRef(raw);
          if (ref.marker) { report.unknownMarkers.push({ from: id, field: field, marker: ref.marker }); return; }
          if (ref.invalid) { report.invalid.push({ from: id, field: field, reason: 'empty/invalid entry' }); return; }
          if (ref.id === id) { report.invalid.push({ from: id, field: field, reason: 'references itself' }); return; }
          if (!nodes[ref.id]) {
            report.dangling.push({ from: id, field: field, ref: ref.id });
            warn('[tree] dangling ref: people/' + id + '.json ' + field + ' -> "' + ref.id + '" (no people/' + ref.id + '.json); omitted from tree');
            return;
          }
          add(node.rels[field], ref.id);
        });
      });
    });

    // Pass 2: make edges reciprocal (family-chart needs both directions).
    function mirror(fromField, toField) {
      order.forEach(function (id) {
        nodes[id].rels[fromField].slice().forEach(function (other) {
          var list = nodes[other].rels[toField];
          if (list.indexOf(id) === -1) {
            list.push(id);
            report.repaired.push({ id: other, field: toField, added: id });
          }
        });
      });
    }
    mirror('parents', 'children');
    mirror('children', 'parents');
    mirror('spouses', 'spouses');

    // Pass 2b: a brother or sister listed only under "siblings", with no
    // parents of their own, shares their sibling's parents. The tree draws
    // siblings through their parents, so without this they were left out
    // (Dec 17, 2026: Relly, Blanky's brother). Only "siblings", never
    // stepSiblings; repeated so a chain of siblings all join.
    var changed = true, rounds = 0;
    while (changed && rounds++ < 10) {
      changed = false;
      order.forEach(function (id) {
        var src = nodes[id]._src;
        if (!Array.isArray(src.siblings)) return;
        src.siblings.forEach(function (raw) {
          var ref = classifyRef(raw);
          if (!ref.id || ref.id === id || !nodes[ref.id]) return;
          var a = nodes[id], b = nodes[ref.id];
          var from = a.rels.parents.length && !b.rels.parents.length ? a : (!a.rels.parents.length && b.rels.parents.length ? b : null);
          if (!from) return;
          var to = from === a ? b : a;
          from.rels.parents.slice(0, MAX_PARENTS).forEach(function (p) {
            add(to.rels.parents, p);
            add(nodes[p].rels.children, to.id);
            report.repaired.push({ id: to.id, field: 'parents', added: p, via: 'siblings' });
          });
          changed = true;
        });
      });
    }

    // Pass 3: family-chart lays out at most two parents per person.
    order.forEach(function (id) {
      var ps = nodes[id].rels.parents;
      if (ps.length <= MAX_PARENTS) return;
      ps.splice(MAX_PARENTS).forEach(function (extra) {
        var ch = nodes[extra].rels.children, i = ch.indexOf(id);
        if (i !== -1) ch.splice(i, 1);
        report.truncated.push({ id: id, dropped: extra });
        warn('[tree] people/' + id + '.json has more than ' + MAX_PARENTS + ' parents; "' + extra + '" omitted from tree');
      });
    });

    var data = order.map(function (id) {
      var n = nodes[id];
      return { id: n.id, data: n.data, rels: n.rels };
    });
    return { data: data, report: report };
  }

  return {
    buildFamilyChartData: buildFamilyChartData,
    splitName: splitName,
    lifespanText: lifespanText,
    birthNameText: birthNameText,
    normalizeGender: normalizeGender
  };
});
