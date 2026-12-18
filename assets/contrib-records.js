// The holding area for contributed records, reviewed in
// editor/import-review.html. A submission is a folder laid out like
// Storyhold itself:
//
//   contributions/inbox/records/<submission>/
//     people/<id>.json   places/<id>.json   stories/<id>.json
//     photos/<id>.json and the picture files      videos/<file>
//
// scan() only reads. The master folders change in approve() alone, one
// record at a time, and nothing is ever removed from them:
//   - a field is applied only if it was ticked;
//   - lists (a person's stories and photos, a place's photos) only gain items;
//   - places lived only gains places, and fills blank dates and notes;
//   - a picture or video never overwrites a file with different contents.
// A decided record moves to contributions/approved/ or contributions/rejected/.
//
// A family change package (assets/change-package.js) also brings a
// manifest.json saying who sent each record and, for an edit, what it looked
// like in their copy before. That is the base of a three-way comparison:
// only what they changed is offered, and a field the master has changed too
// is a conflict, left unticked. Each decision on a family item is added to
// contributions/merge-log.jsonl.
// Needs assets/records.js, assets/places.js and, for family packages,
// assets/change-package.js.
(function (root, factory) {
  root.StoryholdContrib = factory(root, root.StoryholdRecords, root.StoryholdPlaces);
})(typeof self !== 'undefined' ? self : this, function (root, Records, Places) {
  'use strict';

  var INBOX = ['contributions', 'inbox', 'records'];
  // Reviewed in this order, since later ones refer to earlier ones.
  var FOLDERS = ['places', 'people', 'stories', 'photos'];
  var LABEL = { places: 'Place', people: 'Person', stories: 'Story', photos: 'Photo' };
  // Never applied from a contribution as a field of its own.
  var IGNORED = ['id', 'edited_by', 'edited_at', 'created', 'updated'];
  var DERIVED = { people: ['residences', 'placesLived', 'place_card_photos'], places: ['residents'] };
  var ADD_ONLY = {
    people: ['stories', 'photos', 'videos', 'youthPhotos', 'adultPhotos', 'artPhotos', 'career_photos', 'places_photos'],
    places: ['photos'], stories: ['attachments'], photos: ['notes']
  };
  var SAFE_ID = /^[\p{L}\p{N}][\p{L}\p{N}._ ()-]*$/u;

  function safeFile(name) { return typeof name === 'string' && SAFE_ID.test(name) && name.indexOf('..') < 0; }
  function isEmpty(v) {
    return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ||
      (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(function (k) { return isEmpty(v[k]); }));
  }
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function same(a, b) { return stable(a) === stable(b) || (isEmpty(a) && isEmpty(b)); }
  function lower(s) { return String(s || '').trim().toLowerCase(); }

  // ---- Disk ----
  async function dirAt(base, parts, create) {
    var d = base;
    for (var part of parts) d = await d.getDirectoryHandle(part, { create: !!create });
    return d;
  }
  async function maybe(promise) {
    try { return await promise; } catch (e) {
      if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return null;
      throw e;
    }
  }
  async function list(dir) {
    var out = [];
    if (dir) for await (var entry of dir.entries()) if (entry[0][0] !== '.') out.push({ name: entry[0], handle: entry[1] });
    return out.sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  async function fileIn(dir, name) {
    if (!dir) return null;
    var handle = await maybe(dir.getFileHandle(name, { create: false }));
    return handle ? handle.getFile() : null;
  }
  async function jsonIn(dir, name) {
    var file = await fileIn(dir, name);
    return file ? JSON.parse(await file.text()) : null;
  }
  async function writeFile(dir, name, data) {
    var out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await out.write(data);
    await out.close();
  }
  async function writeRecord(dir, name, record, attribution) {
    await writeFile(dir, name, await Records.prepare(dir, name, JSON.stringify(record), attribution));
  }
  async function reindex(dir) {
    var files = (await list(dir)).filter(function (e) { return e.handle.kind === 'file' && /\.json$/.test(e.name) && e.name !== 'index.json'; })
      .map(function (e) { return e.name; });
    await writeFile(dir, 'index.json', JSON.stringify({ files: files }, null, 2));
  }
  async function sameBytes(a, b) {
    if (a.size !== b.size) return false;
    var x = new Uint8Array(await a.arrayBuffer()), y = new Uint8Array(await b.arrayBuffer());
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }

  // ---- Media a record points at ----
  function mediaOf(folder, record) {
    var out = [];
    function add(dir, name) { if (typeof name === 'string' && name) out.push({ dir: dir, name: name }); }
    function each(dir, value) { (Array.isArray(value) ? value : []).forEach(function (n) { add(dir, n); }); }
    if (folder === 'photos') add('photos', record.file);
    if (folder === 'places' || folder === 'stories') each('photos', record.photos);
    if (folder === 'people') {
      ['photos', 'youthPhotos', 'adultPhotos', 'artPhotos', 'career_photos', 'places_photos'].forEach(function (k) { each('photos', record[k]); });
      add('photos', record.portrait);
    }
    add('videos', record.hero_video);
    if (folder === 'places' || folder === 'people') each('videos', (record.videos || []).filter(function (v) { return typeof v === 'string'; }));
    return out;
  }
  async function checkMedia(master, source, wanted) {
    var out = [], seen = new Set();
    for (var m of wanted) {
      if (seen.has(m.dir + '/' + m.name)) continue;
      seen.add(m.dir + '/' + m.name);
      if (!safeFile(m.name)) { out.push({ dir: m.dir, name: m.name, state: 'unsafe' }); continue; }
      var theirs = await fileIn(await maybe(source.getDirectoryHandle(m.dir)), m.name);
      var ours = await fileIn(await maybe(master.getDirectoryHandle(m.dir)), m.name);
      var state = theirs ? (ours ? ((await sameBytes(theirs, ours)) ? 'have' : 'conflict') : 'new') : (ours ? 'have' : 'missing');
      out.push({ dir: m.dir, name: m.name, state: state });
    }
    return out;
  }

  // ---- What a contribution would change ----
  function fieldChanges(folder, theirs, ours) {
    var changes = [];
    Object.keys(theirs).forEach(function (name) {
      if (IGNORED.indexOf(name) >= 0 || (DERIVED[folder] || []).indexOf(name) >= 0) return;
      var before = ours[name], after = theirs[name], note = '', safe;
      if ((ADD_ONLY[folder] || []).indexOf(name) >= 0 && Array.isArray(after)) {
        var have = (before || []).map(stable);
        var extra = after.filter(function (v) { return have.indexOf(stable(v)) < 0; });
        var gone = (before || []).filter(function (v) { return after.map(stable).indexOf(stable(v)) < 0; });
        if (!extra.length) return;
        after = (before || []).concat(extra);
        if (gone.length) note = 'Items missing from their copy are kept.';
        safe = true;
      } else {
        if (same(before, after) || (isEmpty(after) && before === undefined)) return;
        // Only filling a blank is ticked to start with.
        safe = isEmpty(before);
        if (!safe) note = isEmpty(after) ? 'This would erase what you have.' : 'This replaces what you have.';
      }
      changes.push({ name: name, before: before, after: after, note: note, safe: safe });
    });
    return changes;
  }

  // The places a contributed person lists, as names Storyhold knows.
  async function theirPlaces(ctx, theirs) {
    var wanted = [], waiting = [];
    var links = Array.isArray(theirs.residences) ? theirs.residences : null;
    if (!links) {
      (theirs.placesLived || []).forEach(function (n) { wanted.push({ name: String(n).trim(), from: '', to: '', note: '' }); });
      return { wanted: wanted, waiting: waiting };
    }
    for (var link of links) {
      var mapped = ctx.decisions.places[link.place_id];
      if (mapped === null) continue; // that place was rejected
      var id = mapped || link.place_id;
      var place = ctx.places.find(function (p) { return p.id === id; });
      var proposed = null;
      if (safeFile(id)) proposed = await jsonIn(await maybe(ctx.source.getDirectoryHandle('places')), id + '.json');
      if (proposed && !mapped) { waiting.push('Decide on the place “' + proposed.name + '” first.'); continue; }
      if (!place) { waiting.push('A residence points at a place that is neither here nor in this submission (' + link.place_id + ').'); continue; }
      wanted.push({ name: place.name, placeId: place.id, from: link.from || '', to: link.to || '', note: link.note || '' });
    }
    return { wanted: wanted, waiting: waiting };
  }

  function describeStay(r) {
    var when = r.from || r.to ? ' (' + (r.from || '?') + '–' + (r.to || '?') + ')' : '';
    return r.name + when + (r.note ? ' — ' + r.note : '');
  }
  function placeChange(ctx, ours, wanted) {
    var nameOf = function (id) { var p = ctx.places.find(function (x) { return x.id === id; }); return p ? p.name : ''; };
    var now = (ours.residences || []).map(function (r) { return Object.assign({ name: nameOf(r.place_id), placeId: r.place_id }, r); });
    if (!now.length) now = (ours.placesLived || []).map(function (n) { return { name: n, from: '', to: '', note: '' }; });
    var after = now.map(function (r) { return Object.assign({}, r); }), changed = false;
    wanted.forEach(function (w) {
      var match = after.find(function (r) { return (w.placeId && r.placeId === w.placeId) || lower(r.name) === lower(w.name); });
      if (!match) { after.push(Object.assign({}, w)); changed = true; return; }
      ['from', 'to', 'note'].forEach(function (k) { if (!match[k] && w[k]) { match[k] = w[k]; changed = true; } });
    });
    if (!changed) return null;
    return {
      name: 'placesLived', before: now.map(describeStay), after: after.map(describeStay), safe: true,
      note: 'Places are only added, and blank dates and notes filled.', stays: after
    };
  }

  // ---- Family packages: only what they changed, against what they started from ----
  function familyChanges(folder, entry, ours) {
    var changes = [];
    Object.keys(entry.after || {}).forEach(function (name) {
      if (IGNORED.indexOf(name) >= 0 || (DERIVED[folder] || []).indexOf(name) >= 0) return;
      var base = (entry.before || {})[name], theirs = entry.after[name], mine = ours[name];
      if (same(mine, theirs)) return;
      var addOnly = (ADD_ONLY[folder] || []).indexOf(name) >= 0 && Array.isArray(theirs);
      if (addOnly) {
        var known = (base || []).concat(mine || []).map(stable);
        var extra = theirs.filter(function (v) { return known.indexOf(stable(v)) < 0; });
        if (!extra.length) return;
        changes.push({ name: name, base: base, theirs: theirs, before: mine, after: (mine || []).concat(extra), conflict: false, safe: true,
          note: 'Items are only added.' });
        return;
      }
      var conflict = !same(mine, base);
      changes.push({
        name: name, base: base, theirs: theirs, before: mine, after: theirs === null ? undefined : theirs, conflict: conflict, safe: !conflict,
        note: conflict ? 'CONFLICT: you changed this after their copy was made. Left unticked, yours stays.'
          : isEmpty(theirs) ? 'This would erase what you have.' : ''
      });
    });
    return changes;
  }
  function plainName(n) { return lower(n).normalize('NFD').replace(/[^a-z0-9 ]+/g, '').split(/\s+/).filter(Boolean); }
  // People who may be the same: same first and last name.
  async function samePeople(master, person) {
    var dir = await maybe(master.getDirectoryHandle('people')), found = [];
    var want = plainName(person.name);
    if (!want.length) return found;
    for (var f of await list(dir)) {
      if (f.name === 'index.json' || !/\.json$/.test(f.name)) continue;
      var other = await jsonIn(dir, f.name);
      if (!other || other.id === person.id) continue;
      var have = plainName(other.name);
      if (have.length && have[0] === want[0] && have[have.length - 1] === want[want.length - 1]) {
        found.push({ id: other.id, name: other.name, why: other.birth && person.birth && other.birth === person.birth ? 'same name and birth date' : 'same first and last name' });
      }
    }
    return found;
  }

  // Everything known about one contributed record, read fresh from disk.
  async function examine(master, source, submission, folder, filename, shared) {
    var item = {
      key: submission + '/' + folder + '/' + filename, submission: submission, folder: folder, type: LABEL[folder],
      file: filename, id: filename.replace(/\.json$/, ''), title: filename, kind: 'invalid',
      fields: [], media: [], matches: [], blockers: [], warnings: [], from: ''
    };
    var theirs, ours;
    try { theirs = await jsonIn(await source.getDirectoryHandle(folder), filename); }
    catch (e) { item.blockers.push('This file isn’t valid JSON.'); return item; }
    if (!theirs || typeof theirs !== 'object' || Array.isArray(theirs) || theirs.id !== item.id || !safeFile(item.id)) {
      item.blockers.push('The record’s id must be a plain name matching its file name.');
      return item;
    }
    item.record = theirs;
    item.title = theirs.name || theirs.title || item.id;
    item.from = theirs.edited_by || '';
    var target = await maybe(master.getDirectoryHandle(folder));
    ours = await jsonIn(target, filename);
    item.current = ours;
    item.kind = ours ? 'changed' : 'new';
    var entry = shared.manifest && (shared.manifest.items || []).filter(function (m) { return m.folder === folder && m.record_id === item.id; })[0];
    if (entry) {
      item.family = {
        item_id: entry.item_id, sent_hash: entry.sent_hash, kind: entry.kind, operator: shared.manifest.operator,
        edited_by: entry.edited_by, edited_at: entry.edited_at, snapshot: shared.manifest.snapshot, package_id: shared.manifest.package_id,
        edited: !!(shared.decisions.edited || {})[folder + '/' + filename], entry: entry
      };
      item.from = shared.manifest.operator.name;
      if (entry.kind === 'new' && ours) item.blockers.push('You already have a different record with this id. Reject it, or ask for it again under a new name.');
      if (entry.kind === 'edited' && !ours) item.blockers.push('This record is no longer in your master.');
    }
    var ctx = { source: source, places: shared.places, decisions: shared.decisions };

    if (folder === 'places' && !String(theirs.name || '').trim()) item.blockers.push('A place needs a name.');
    if (folder === 'people' && !ours && !String(theirs.name || '').trim()) item.blockers.push('A person needs a name.');

    if (ours && entry && entry.kind === 'edited') {
      item.fields = familyChanges(folder, entry, ours);
      if (item.fields.some(function (f) { return f.conflict; })) item.warnings.push('Conflict: this record changed in your master after their copy was made.');
    } else if (ours) {
      item.fields = fieldChanges(folder, theirs, ours);
      if (ours.edited_at && (!theirs.edited_at || ours.edited_at > theirs.edited_at)) {
        item.warnings.push('Your copy was edited' + (ours.edited_by ? ' by ' + ours.edited_by : '') + ' after theirs. Check replacements carefully.');
      }
    } else if (folder === 'places') {
      item.matches = Places.matches(theirs, shared.places).map(function (m) { return { id: m.place.id, name: m.place.name, why: m.why }; });
    }

    if (entry && folder === 'people' && !ours) {
      item.duplicates = await samePeople(master, theirs);
      if (item.duplicates.length) item.warnings.push('Possible duplicate person: ' + item.duplicates.map(function (d) { return d.name + ' (' + d.why + ')'; }).join('; '));
    }
    if (entry && folder === 'places') {
      var proposed = Object.assign({}, ours || {}, theirs);
      var twins = Places.matches(proposed, shared.places.filter(function (p) { return p.id !== item.id; }));
      var touched = !ours || ['name', 'address', 'lat', 'lng'].some(function (k) { return entry.after && k in entry.after; });
      if (twins.length && touched) item.warnings.push('Matches a place you already have: ' + twins.map(function (m) { return m.place.name + ' (' + m.why + ')'; }).join('; '));
    }

    // An edit that didn't touch places lived leaves yours alone.
    var placesTouched = !entry || entry.kind !== 'edited' || ['placesLived', 'residences'].some(function (k) { return k in (entry.after || {}); });
    if (folder === 'people' && placesTouched) {
      var found = await theirPlaces(ctx, theirs);
      item.blockers.push.apply(item.blockers, found.waiting);
      var change = placeChange(ctx, ours || {}, found.wanted);
      if (change) { item.stays = change.stays; if (ours) item.fields.push(change); else item.newStays = change.after; }
    }

    // A story is linked onto the people it names, so they must be here.
    if (folder === 'stories') {
      var named = [].concat(theirs.people || [], theirs.passed_to || []);
      var people = await maybe(master.getDirectoryHandle('people'));
      var incoming = await maybe(source.getDirectoryHandle('people'));
      for (var pid of new Set(named)) {
        if (safeFile(pid) && await fileIn(people, pid + '.json')) continue;
        var proposed = safeFile(pid) ? await jsonIn(incoming, pid + '.json') : null;
        item.blockers.push(proposed ? 'Decide on the person “' + (proposed.name || pid) + '” first.'
          : 'It names someone who isn’t in Storyhold (' + pid + ').');
      }
    }

    var carried = ours ? item.fields.reduce(function (all, f) { var one = { }; one[f.name] = f.after; return all.concat(mediaOf(folder, one)); }, []) : mediaOf(folder, theirs);
    item.media = await checkMedia(master, source, carried);
    item.media.forEach(function (m) {
      if (m.state === 'conflict') item.warnings.push(m.dir + '/' + m.name + ' differs from your file of the same name. It won’t be overwritten.');
      if (m.state === 'missing') item.warnings.push(m.dir + '/' + m.name + ' isn’t in the submission or in Storyhold.');
      if (m.state === 'unsafe') item.blockers.push('Unsafe file name: ' + m.name);
    });
    if (ours && !item.fields.length) item.kind = 'same';
    // What was on screen; approve() refuses if either side has moved since.
    item.seen = stable(theirs) + '|' + stable(ours) + (entry ? '|' + stable(entry.after) : '');
    return item;
  }

  async function sharedState(master, source) {
    var placesDir = await maybe(master.getDirectoryHandle('places'));
    var decisions = (await jsonIn(source, 'decisions.json')) || {};
    decisions.places = decisions.places || {};
    return { places: placesDir ? await Places.readAll(placesDir) : [], decisions: decisions, manifest: await jsonIn(source, 'manifest.json') };
  }

  // Reads the holding area. Writes nothing.
  async function scan(master) {
    var inbox = await maybe(dirAt(master, INBOX, false));
    var submissions = [];
    for (var entry of await list(inbox)) {
      if (entry.handle.kind !== 'directory') continue;
      var source = entry.handle, shared = await sharedState(master, source), items = [];
      for (var folder of FOLDERS) {
        var dir = await maybe(source.getDirectoryHandle(folder));
        for (var f of await list(dir)) {
          if (f.handle.kind !== 'file' || !/\.json$/i.test(f.name) || f.name === 'index.json') continue;
          items.push(await examine(master, source, entry.name, folder, f.name, shared));
        }
      }
      if (items.length) submissions.push({ name: entry.name, items: items });
    }
    return submissions;
  }

  // Moves the contributed file out of the inbox, keeping it.
  async function setAside(master, item, outcome) {
    var from = await dirAt(master, INBOX.concat(item.submission, item.folder), false);
    var to = await dirAt(master, ['contributions', outcome, 'records', item.submission, item.folder], true);
    var name = item.file, n = 2;
    while (await fileIn(to, name)) name = item.file.replace(/\.json$/i, '') + '-' + n++ + '.json';
    await writeFile(to, name, await (await fileIn(from, item.file)).text());
    await from.removeEntry(item.file);
  }
  async function decidePlace(source, contributedId, masterId) {
    var decisions = (await jsonIn(source, 'decisions.json')) || {};
    decisions.places = decisions.places || {};
    decisions.places[contributedId] = masterId;
    await writeFile(source, 'decisions.json', JSON.stringify(decisions, null, 2) + '\n');
  }

  async function copyMedia(master, source, media) {
    for (var m of media) {
      if (m.state !== 'new') continue;
      var file = await fileIn(await source.getDirectoryHandle(m.dir), m.name);
      var to = await master.getDirectoryHandle(m.dir, { create: true });
      if (await fileIn(to, m.name)) throw new Error(m.dir + '/' + m.name + ' appeared while saving; nothing was overwritten.');
      await writeFile(to, m.name, file);
    }
  }

  async function linkStory(master, storyId, personIds, add) {
    if (!personIds.length) return;
    var dir = await master.getDirectoryHandle('people');
    for (var pid of personIds) {
      var person = await jsonIn(dir, pid + '.json');
      if (!person) continue;
      var stories = person.stories || [];
      if (stories.indexOf(storyId) >= 0 === add) continue;
      person.stories = add ? stories.concat(storyId) : stories.filter(function (s) { return s !== storyId; });
      await writeRecord(dir, pid + '.json', person);
    }
  }
  function everyone(story) { return Array.from(new Set([].concat(story.people || [], story.passed_to || []))); }

  // Adds places and fills blank dates on a person. Returns false on Cancel.
  async function applyStays(master, person, stays, choose) {
    var placesDir = await master.getDirectoryHandle('places', { create: true });
    person.placesLived = stays.map(function (s) { return s.name; });
    if (!(await Places.applyResidences(placesDir, person, { choose: choose }))) return false;
    var all = await Places.readAll(placesDir);
    person.residences.forEach(function (r) {
      var place = all.find(function (p) { return p.id === r.place_id; });
      var stay = place && stays.find(function (s) { return s.placeId === place.id || lower(s.name) === lower(place.name); });
      if (stay) ['from', 'to', 'note'].forEach(function (k) { if (!r[k] && stay[k]) r[k] = stay[k]; });
    });
    return true;
  }

  // "Edit then accept": the admin's wording replaces theirs in the holding
  // area only. The zip they sent, and the log's copy of it, stay as sent.
  //   values  for an edit: {field: value}; for a new record: the whole record
  async function saveEdit(master, seenItem, values) {
    var source = await dirAt(master, INBOX.concat(seenItem.submission), false);
    var manifest = await jsonIn(source, 'manifest.json');
    var entry = manifest && manifest.items.filter(function (m) { return m.folder === seenItem.folder && m.record_id === seenItem.id; })[0];
    if (!entry) throw new Error('Only family changes can be edited here.');
    var dir = await source.getDirectoryHandle(seenItem.folder);
    var record = await jsonIn(dir, seenItem.file);
    // A separate copy: rewording must not change the record of what was sent.
    if (!entry.sent) entry.sent = JSON.parse(JSON.stringify({ kind: entry.kind, before: entry.before, after: entry.after }));
    if (entry.kind === 'edited') {
      Object.keys(values).forEach(function (k) {
        if (!(k in entry.after)) throw new Error('“' + k + '” isn’t one of their changes.');
        entry.after[k] = values[k];
        record[k] = values[k];
      });
    } else {
      if (!values || values.id !== seenItem.id) throw new Error('The id must stay “' + seenItem.id + '”.');
      record = values;
      entry.after = values;
    }
    await writeFile(dir, seenItem.file, JSON.stringify(record, null, 2) + '\n');
    await writeFile(source, 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
    var decisions = (await jsonIn(source, 'decisions.json')) || {};
    decisions.edited = decisions.edited || {};
    decisions.edited[seenItem.folder + '/' + seenItem.file] = true;
    await writeFile(source, 'decisions.json', JSON.stringify(decisions, null, 2) + '\n');
  }

  async function logDecision(master, item, decision, extra) {
    if (!item.family) return;
    var sent = item.family.entry.sent || { kind: item.family.entry.kind, before: item.family.entry.before, after: item.family.entry.after };
    var who = root.StoryholdOperators && root.StoryholdOperators.current();
    await root.StoryholdChanges.appendLog(master, Object.assign({
      at: new Date().toISOString(), by: who ? who.id : '', decision: decision,
      package_id: item.family.package_id, snapshot: item.family.snapshot.id,
      operator: item.family.operator.id, operator_edited_at: item.family.edited_at,
      item_id: item.family.item_id, folder: item.folder, record_id: item.id, sent_hash: item.family.sent_hash, sent: sent
    }, extra || {}));
  }
  function adminOnly() {
    var ops = root.StoryholdOperators;
    if (ops && !ops.isAdmin()) throw new Error('Only the admin can accept or reject. Log in as the admin.');
  }

  // The only thing that changes the master folders.
  //   options.fields       names of the ticked changes (changed records)
  //   options.useExisting  id of your place to use instead of a new one
  //   options.choose       replaces the "use existing place?" dialog
  // Returns {done} or {done:false} if a question was cancelled.
  async function approve(master, seenItem, options) {
    var opts = options || {};
    if (root.StoryholdOperators) await root.StoryholdOperators.ready;
    adminOnly();
    var source = await dirAt(master, INBOX.concat(seenItem.submission), false);
    var shared = await sharedState(master, source);
    var item = await examine(master, source, seenItem.submission, seenItem.folder, seenItem.file, shared);
    if (item.seen !== seenItem.seen) throw new Error('This record changed since the page showed it. Reload the list and look again.');
    if (item.blockers.length) throw new Error(item.blockers.join(' '));
    var folder = item.folder, theirs = item.record, filename = item.file;

    if (folder === 'places' && item.kind === 'new' && opts.useExisting) {
      if (!shared.places.some(function (p) { return p.id === opts.useExisting; })) throw new Error('That place is no longer here.');
      await decidePlace(source, item.id, opts.useExisting);
      await logDecision(master, item, 'accepted-existing-place', { used_place: opts.useExisting, written: null });
      await setAside(master, item, 'approved');
      return { done: true, message: 'Using your existing place. Nothing about it changed.' };
    }

    var ticked = item.fields.filter(function (f) { return (opts.fields || []).indexOf(f.name) >= 0; });
    if (item.kind === 'changed' && !ticked.length) throw new Error('Tick at least one change, or reject it.');
    if (item.kind === 'same') throw new Error('There is nothing to change. Reject it to clear it away.');

    var target = await master.getDirectoryHandle(folder, { create: true });
    var record, changedKeys = {};
    if (item.kind === 'new') {
      record = Object.assign({}, theirs);
      delete record.edited_by; delete record.edited_at;
    } else {
      record = Object.assign({}, item.current);
      ticked.forEach(function (f) { if (f.name !== 'placesLived') { record[f.name] = f.after; changedKeys[f.name] = f.after; } });
    }

    // Only the files the applied fields point at are copied.
    var applied = item.kind === 'new' ? mediaOf(folder, record) : mediaOf(folder, changedKeys);
    var media = await checkMedia(master, source, applied);
    var clash = media.filter(function (m) { return m.state === 'conflict' || m.state === 'unsafe'; })[0];
    if (clash) throw new Error(clash.dir + '/' + clash.name + ' differs from your file of the same name. Ask them to rename it, or reject this record.');
    if (folder === 'photos' && media.some(function (m) { return m.state === 'missing'; })) throw new Error('The picture file is missing.');

    if (folder === 'people') {
      var wantsPlaces = item.kind === 'new' ? true : ticked.some(function (f) { return f.name === 'placesLived'; });
      if (item.kind === 'new') {
        delete record.residences; delete record.place_card_photos; record.placesLived = [];
        var stories = await maybe(master.getDirectoryHandle('stories'));
        var mine = [];
        for (var sid of record.stories || []) if (safeFile(sid) && await fileIn(stories, sid + '.json')) mine.push(sid);
        record.stories = mine; // their other stories link themselves when approved
      }
      if (wantsPlaces && item.stays && !(await applyStays(master, record, item.stays, opts.choose))) return { done: false };
    }
    if (folder === 'places') {
      if (item.kind === 'new') record.residents = []; // filled as people are approved
      else if (['name', 'address', 'lat', 'lng'].some(function (k) { return k in changedKeys; })) {
        var detail = {};
        ['name', 'address', 'lat', 'lng'].forEach(function (k) { if (k in changedKeys) detail[k] = changedKeys[k]; });
        // Renaming also updates the list of names on everyone who lived there.
        var updated = await Places.updatePlace(target, await master.getDirectoryHandle('people'), item.id, detail);
        record = Object.assign({}, updated);
        Object.keys(changedKeys).forEach(function (k) { if (!(k in detail)) record[k] = changedKeys[k]; });
      }
    }

    await copyMedia(master, source, media);
    // Sent and accepted unchanged, a family record stays credited to its
    // author; reworded by the admin, the edit is the admin's.
    var attribution = item.family ? {
      createdBy: item.kind === 'new' ? item.family.operator.id : '',
      author: item.family.edited ? '' : item.family.operator.id
    } : undefined;
    await writeRecord(target, filename, record, attribution);
    await reindex(target);

    if (folder === 'places' && item.kind === 'new') await decidePlace(source, item.id, item.id);
    if (folder === 'stories') {
      var now = everyone(record), before = item.current ? everyone(item.current) : [];
      await linkStory(master, item.id, now.filter(function (p) { return before.indexOf(p) < 0; }), true);
      await linkStory(master, item.id, before.filter(function (p) { return now.indexOf(p) < 0; }), false);
    }
    await logDecision(master, item, item.family && item.family.edited ? 'accepted-with-edits' : 'accepted', {
      written: item.kind === 'new' ? record : ticked.reduce(function (o, f) { o[f.name] = f.after === undefined ? null : f.after; return o; }, {}),
      left_as_yours: item.fields.filter(function (f) { return ticked.indexOf(f) < 0; }).map(function (f) { return f.name; }),
      conflicts: item.fields.filter(function (f) { return f.conflict; }).map(function (f) { return { field: f.name, took: ticked.indexOf(f) >= 0 ? 'theirs' : 'yours' }; })
    });
    await setAside(master, item, 'approved');
    return { done: true, message: 'Saved to ' + folder + '/' + filename + '.' };
  }

  // Leaves the master folders alone.
  async function reject(master, item) {
    if (root.StoryholdOperators) await root.StoryholdOperators.ready;
    adminOnly();
    var source = await dirAt(master, INBOX.concat(item.submission), false);
    if (item.folder === 'places' && item.kind === 'new') await decidePlace(source, item.id, null);
    await logDecision(master, item, 'rejected', { written: null });
    await setAside(master, item, 'rejected');
    return { done: true, message: 'Rejected. The file is kept in contributions/rejected/.' };
  }

  return { scan: scan, approve: approve, reject: reject, saveEdit: saveEdit, fieldChanges: fieldChanges };
});
