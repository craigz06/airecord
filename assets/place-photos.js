// place-photos.js: which photos belong to which place lived (Dec 16, 2026).
// Craig's places use short photo prefixes ("lanier-", "pba-", ...) that a
// place's name can't produce. They used to be written only into the page
// code (PLACE_PHOTO_PREFIXES), which the blank / storyhold.net build empties,
// so online every place showed an empty picture. Now the Storyhold folder can
// hold them too, in place-photos.json:
//   { "places": [ { "match": "lanier", "prefix": "lanier-" }, ... ] }
// load(table) adds the folder's entries to a page's (empty) table.
(function (root) {
  'use strict';
  var me = root.document && root.document.currentScript;
  var URL_ = me && me.src ? new URL('../place-photos.json', me.src).href : 'place-photos.json';
  var cached = null;
  function load(table) {
    // A table already filled in the code (Craig's own copy, craig.storyhold.net)
    // is used as it is: nothing to fetch.
    if (!Array.isArray(table) || table.length) return Promise.resolve(0);
    if (!cached) {
      cached = fetch(URL_, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { return (d && Array.isArray(d.places)) ? d.places.filter(function (p) { return p && p.match && p.prefix; }) : []; })
        .catch(function () { return []; });
    }
    return cached.then(function (list) {
      list.forEach(function (p) { table.push({ match: String(p.match).toLowerCase(), prefix: String(p.prefix) }); });
      return list.length;
    });
  }
  root.StoryholdPlacePhotos = { load: load };
})(typeof self !== 'undefined' ? self : this);
