// Shared places and residences.
//
//   places/<id>.json  one record per place, shared by everyone who lived
//                     there: name, address, lat, lng, residents, photos.
//   person.residences links to those places: [{place_id, from, to, note}].
//   person.placesLived is the same list as plain names. It is rewritten here
//   on every change, for the pages, primer and site build that read names.
//
// A place's residents list and its people's residences are kept in step, as
// photo tagging does. Needs assets/records.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root, require('./records.js'));
  else root.StoryholdPlaces = factory(root, root.StoryholdRecords);
})(typeof self !== 'undefined' ? self : this, function (root, Records) {
  'use strict';

  var NEAR_METRES = 50;

  // ---- Matching: only ever used to offer an existing place ----
  var SHORT = { street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct',
    boulevard: 'blvd', place: 'pl', mountain: 'mtn', georgia: 'ga', tennessee: 'tn', wisconsin: 'wi' };
  var STREET = ['st', 'ave', 'rd', 'dr', 'ln', 'ct', 'blvd', 'pl', 'loop', 'terrace', 'way', 'circle', 'hwy'];

  function words(text) {
    return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/\(rental\)/g, ' ').replace(/north carolina/g, 'nc')
      .replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
      .filter(function (w) { return w && w !== 'canada' && w !== 'usa'; })
      .map(function (w) { return SHORT[w] || w; });
  }
  function key(text) { return words(text).join(' '); }
  function sameWording(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
  function hasStreet(list) { return list.some(function (w) { return STREET.indexOf(w) >= 0 || /^\d+$/.test(w); }); }
  function houseNumber(list) { return /^\d+$/.test(list[0] || '') ? list[0] : ''; }

  // One letter changed, added or dropped, in words long enough to be sure.
  function nearWord(a, b) {
    if (a === b) return true;
    if (/\d/.test(a + b) || Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    var i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    var skipA = a.length >= b.length ? 1 : 0, skipB = b.length >= a.length ? 1 : 0;
    return a.slice(i + skipA) === b.slice(i + skipB);
  }
  function missing(from, other) {
    var pool = other.slice();
    return from.filter(function (w) {
      for (var i = 0; i < pool.length; i++) if (nearWord(w, pool[i])) { pool.splice(i, 1); return false; }
      return true;
    });
  }
  // Towns that differ only by a state code or "City": "New York City" and
  // "New York, NY". Two different codes are two different towns.
  function sameTown(x, y) {
    function code(list) { return list.length > 1 && list[list.length - 1].length === 2 ? list[list.length - 1] : ''; }
    function core(list) {
      return list.filter(function (w, i) { return w !== 'city' && !(i === list.length - 1 && code(list)); }).join(' ');
    }
    if (code(x) && code(y) && code(x) !== code(y)) return false;
    return core(x) === core(y);
  }
  function similarName(a, b) {
    var x = words(a), y = words(b);
    if (!x.length || !y.length) return false;
    if (x.join(' ') === y.join(' ')) return true;
    var nx = houseNumber(x), ny = houseNumber(y);
    if (nx && ny && nx !== ny) return false;
    var small = x.length <= y.length ? x : y, large = small === x ? y : x;
    var extra = missing(large, small);
    if (!missing(small, large).length) {
      if (!extra.length) return true;
      // "Paces Ferry Rd" and "3946 Paces Ferry Rd": only the number differs.
      if (hasStreet(small) && extra.every(function (w) { return /^\d+$/.test(w); })) return true;
      // A town is never the same place as a spot or address inside it.
      if (!hasStreet(small)) return !hasStreet(large) && sameTown(x, y);
    }
    if (!hasStreet(x) && !hasStreet(y) && sameTown(x, y)) return true;
    if (hasStreet(x) !== hasStreet(y)) return false;
    var shared = x.length - missing(x, y).length;
    return (2 * shared) / (x.length + y.length) >= 0.8;
  }

  function coordinate(v) {
    if (v === '' || v === null || v === undefined) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function metresApart(a, b) {
    var la = coordinate(a.lat), ga = coordinate(a.lng), lb = coordinate(b.lat), gb = coordinate(b.lng);
    if (la === null || ga === null || lb === null || gb === null) return Infinity;
    var rad = Math.PI / 180, dLat = (lb - la) * rad, dLng = (gb - ga) * rad;
    var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(la * rad) * Math.cos(lb * rad) * Math.pow(Math.sin(dLng / 2), 2);
    return 12742000 * Math.asin(Math.sqrt(h));
  }

  // Existing places that may be the one being created, best first.
  function matches(candidate, places) {
    var found = [];
    places.forEach(function (p) {
      var why = '', rank = 9;
      var address = key(candidate.address);
      if (address && address === key(p.address)) { why = 'same address'; rank = 1; }
      else if (address && address === key(p.name)) { why = 'its name is this address'; rank = 1; }
      else if (p.address && key(candidate.name) === key(p.address)) { why = 'its address is this name'; rank = 1; }
      else if (key(candidate.name) && key(candidate.name) === key(p.name)) { why = 'same name'; rank = 0; }
      else if (metresApart(candidate, p) <= NEAR_METRES) { why = 'within ' + NEAR_METRES + ' m'; rank = 2; }
      else if (similarName(candidate.name, p.name)) { why = 'similar name'; rank = 3; }
      if (why) found.push({ place: p, why: why, rank: rank });
    });
    return found.sort(function (a, b) { return a.rank - b.rank; });
  }

  // ---- "Use existing place?" ----
  // Resolves to a place record, 'new', or null (cancel).
  function chooseDialog(name, found) {
    return new Promise(function (resolve) {
      var doc = root.document;
      var shade = doc.createElement('div');
      shade.className = 'sh-place-match';
      shade.setAttribute('role', 'dialog');
      shade.setAttribute('aria-modal', 'true');
      shade.style.cssText = 'position:fixed;inset:0;z-index:3000;background:rgba(20,16,10,.55);display:flex;align-items:center;justify-content:center;padding:16px';
      var box = doc.createElement('div');
      box.style.cssText = 'background:#fff;color:#1F2328;border-radius:12px;padding:20px;max-width:460px;width:100%;max-height:85vh;overflow:auto;font:15px/1.5 Georgia,serif;text-align:left';
      var lead = doc.createElement('p');
      lead.style.margin = '0 0 12px';
      lead.textContent = 'Is “' + name + '” a place already in Storyhold?';
      box.appendChild(lead);
      function button(label, value, strong) {
        var b = doc.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.style.cssText = 'display:block;width:100%;text-align:left;margin:0 0 8px;padding:10px 12px;border-radius:8px;cursor:pointer;font:inherit;border:1px solid ' + (strong ? '#8a6d2f;background:#fbf5e6' : '#d0d7de;background:#fff');
        b.addEventListener('click', function () { shade.remove(); resolve(value); });
        box.appendChild(b);
      }
      found.slice(0, 5).forEach(function (m) {
        var n = (m.place.residents || []).length;
        button('Use existing: ' + m.place.name + ' (' + m.why + (n ? ', ' + n + ' lived there' : '') + ')', m.place, true);
      });
      button('No, create a new place', 'new');
      button('Cancel', null);
      shade.appendChild(box);
      doc.body.appendChild(shade);
    });
  }

  // ---- Disk ----
  async function readJson(dir, name) {
    return JSON.parse(await (await (await dir.getFileHandle(name, { create: false })).getFile()).text());
  }
  async function writeText(dir, name, text) {
    var out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await out.write(text);
    await out.close();
  }
  async function readAll(placesDir) {
    var found = [];
    for await (var entry of placesDir.entries()) {
      if (entry[1].kind === 'file' && /\.json$/.test(entry[0]) && entry[0] !== 'index.json') {
        found.push(await readJson(placesDir, entry[0]));
      }
    }
    return found;
  }
  async function save(placesDir, place) {
    var name = place.id + '.json';
    await writeText(placesDir, name, await Records.prepare(placesDir, name, JSON.stringify(place)));
  }
  async function reindex(placesDir) {
    var files = [];
    for await (var entry of placesDir.entries()) {
      if (entry[1].kind === 'file' && /\.json$/.test(entry[0]) && entry[0] !== 'index.json') files.push(entry[0]);
    }
    files.sort();
    await writeText(placesDir, 'index.json', JSON.stringify({ files: files }, null, 2));
  }

  // For pages that only display: read over HTTP.
  async function fetchAll(base) {
    try {
      var index = await (await root.fetch(base + 'places/index.json', { cache: 'no-store' })).json();
      var all = await Promise.all((index.files || []).map(async function (f) {
        try {
          var res = await root.fetch(base + 'places/' + encodeURIComponent(f), { cache: 'no-store' });
          return res.ok ? await res.json() : null;
        } catch (e) { return null; }
      }));
      return all.filter(Boolean);
    } catch (e) { return []; }
  }

  function today() { return new Date().toISOString().slice(0, 10); }
  function newPlace(fields, taken) {
    var slug = key(fields.name).replace(/ /g, '-').slice(0, 60) || 'place';
    var place = { id: Records.newId(slug, function (id) { return taken.has(id); }), name: fields.name, residents: [], photos: [], created: today(), updated: today() };
    setDetails(place, fields);
    return place;
  }
  // Optional address and coordinates; a blank one is removed.
  function setDetails(place, fields) {
    if ('address' in fields) {
      var address = String(fields.address || '').trim();
      if (address) place.address = address; else delete place.address;
    }
    ['lat', 'lng'].forEach(function (k) {
      if (!(k in fields)) return;
      var n = coordinate(fields[k]);
      if (n === null) delete place[k]; else place[k] = n;
    });
  }

  // The one way a person's places change. record.placesLived holds the names
  // wanted; this links each to a place (offering existing ones before making
  // a new one), sets record.residences, and updates the places' residents.
  // The caller then saves the person. Nothing is written if the person
  // cancels, in which case this returns null.
  //   options.details  {name: {address, lat, lng}} for places being added
  //   options.choose   replaces the dialog (tests)
  async function applyResidences(placesDir, record, options) {
    var opts = options || {};
    var choose = opts.choose || chooseDialog;
    var places = await readAll(placesDir);
    var byId = new Map(places.map(function (p) { return [p.id, p]; }));
    var before = (record.residences || []).slice();
    var next = [], created = [], seen = new Set();

    for (var raw of record.placesLived || []) {
      var name = String(raw || '').trim();
      if (!name) continue;
      // Already one of this person's places?
      var link = before.find(function (r) { var p = byId.get(r.place_id); return p && sameWording(p.name, name); });
      var place = link ? byId.get(link.place_id) : places.find(function (p) { return sameWording(p.name, name); });
      if (!place) {
        var fields = Object.assign({ name: name }, (opts.details || {})[name]);
        var found = matches(fields, places);
        var answer = found.length ? await choose(name, found) : 'new';
        if (answer === null) {
          // Cancelled: a picture uploaded for this save isn't used by anything.
          if (root && root.StoryholdOperators) await root.StoryholdOperators.discardUploads();
          return null;
        }
        if (answer === 'new') {
          place = newPlace(fields, byId);
          places.push(place);
          byId.set(place.id, place);
          created.push(place.id);
        } else place = byId.get(answer.id);
      }
      if (seen.has(place.id)) continue;
      seen.add(place.id);
      next.push(link && link.place_id === place.id ? link
        : before.find(function (r) { return r.place_id === place.id; }) || { place_id: place.id, from: '', to: '', note: '' });
    }
    // A link whose place file is missing is left alone rather than dropped.
    before.forEach(function (r) { if (!byId.has(r.place_id)) next.push(r); });

    record.residences = next;
    record.placesLived = next.map(function (r) { return byId.has(r.place_id) ? byId.get(r.place_id).name : ''; }).filter(Boolean);

    var touched = false;
    for (var p of places) {
      var residents = (p.residents || []).slice(), at = residents.indexOf(record.id);
      if (seen.has(p.id) && at < 0) residents.push(record.id);
      else if (!seen.has(p.id) && at >= 0) residents.splice(at, 1);
      else if (created.indexOf(p.id) < 0) continue;
      p.residents = residents;
      p.updated = today();
      await save(placesDir, p);
      touched = true;
    }
    if (touched) await reindex(placesDir);
    return record;
  }

  // Moves the place called movedName to where targetName is, in this
  // person's placesLived, and keeps residences in the same order. No place
  // record changes. false when either name is no longer listed.
  function reorderResidences(record, movedName, targetName, places) {
    var names = (record.placesLived || []).slice();
    var from = names.indexOf(movedName), to = names.indexOf(targetName);
    if (from < 0 || to < 0) return false;
    names.splice(to, 0, names.splice(from, 1)[0]);
    record.placesLived = names;
    if (record.residences) {
      var nameOf = new Map((places || []).map(function (p) { return [p.id, p.name]; }));
      var rank = function (link) {
        var at = names.findIndex(function (n) { return sameWording(n, nameOf.get(link.place_id)); });
        return at < 0 ? names.length : at;
      };
      record.residences = record.residences.slice().sort(function (a, b) { return rank(a) - rank(b); });
    }
    return true;
  }

  // Changes the shared record of one place. A new name is copied into the
  // placesLived list of everyone who lived there.
  //   changes: {name, address, lat, lng, photo, removePhoto}
  async function updatePlace(placesDir, peopleDir, placeId, changes) {
    var place = await readJson(placesDir, placeId + '.json');
    var oldName = place.name;
    var name = 'name' in changes ? String(changes.name || '').trim() : oldName;
    if (!name) throw new Error('A place needs a name.');
    if (name !== oldName) {
      var clash = (await readAll(placesDir)).some(function (p) { return p.id !== placeId && sameWording(p.name, name); });
      if (clash) throw new Error('Another place is already called “' + name + '”.');
    }
    var was = JSON.stringify(place);
    place.name = name;
    setDetails(place, changes);
    var photos = (place.photos || []).slice();
    // The first photo is the card picture. Taking it off keeps the file.
    if (changes.removePhoto) photos.shift();
    if (changes.photo) photos = [changes.photo].concat(photos.filter(function (f) { return f !== changes.photo; }));
    place.photos = photos;
    if (JSON.stringify(place) !== was) {
      place.updated = today();
      await save(placesDir, place);
    }
    if (name !== oldName) {
      for (var pid of place.residents || []) {
        var person = await readJson(peopleDir, pid + '.json');
        var names = new Map((await readAll(placesDir)).map(function (p) { return [p.id, p.name]; }));
        person.placesLived = (person.residences || []).map(function (r) { return names.get(r.place_id); }).filter(Boolean);
        person.updated = today();
        var file = pid + '.json';
        await writeText(peopleDir, file, await Records.prepare(peopleDir, file, JSON.stringify(person)));
      }
    }
    return place;
  }

  return {
    matches: matches, similarName: similarName, metresApart: metresApart, chooseDialog: chooseDialog,
    readAll: readAll, fetchAll: fetchAll, applyResidences: applyResidences, reorderResidences: reorderResidences, updatePlace: updatePlace
  };
});
