// "Send my changes": what a family copy has added or edited since the master
// snapshot it was made from, as one zip, and the admin's side of reading one
// into the holding area. Nothing here uploads anything.
//
// A family copy (tools/make-family-copy.js) holds
//   snapshot/snapshot.json   {id, created, operator, media: [paths]}
//   snapshot/base/<folder>/<record>.json   each record as it was sent
//
// The zip:
//   manifest.json   {format: 1, package_id, operator: {id, name, role},
//                    snapshot: {id, created}, exported_at, warnings: [],
//                    items: [{item_id, kind: "new"|"edited", type, folder,
//                      record_id, edited_by, edited_at, sent_hash,
//                      before: {changed fields} | null,
//                      after: {changed fields, or the whole new record},
//                      files: [{path, sha256}]}]}
//   records/<folder>/<id>.json    the whole record as it is now
//   records/photos/<picture>      pictures new since the snapshot
//
// On the admin's side load() puts that in
// contributions/inbox/records/<package_id>/ for assets/contrib-records.js to
// review. What was already decided (contributions/merge-log.jsonl) is not
// loaded again, so sending the same changes twice does no harm.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.StoryholdChanges = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var FOLDERS = ['places', 'people', 'stories', 'photos'];
  var TYPE = { places: 'place', people: 'person', stories: 'story', photos: 'photo' };
  // Bookkeeping, not something a person changed.
  var IGNORED = ['created_by', 'edited_by', 'edited_at', 'updated'];
  // Rebuilt from other records when a change is accepted.
  var DERIVED = { places: ['residents'] };
  var LOG = 'merge-log.jsonl';
  var LONG_EDGE = 2000, QUALITY = 0.85;   // as the Contribute page compresses

  function safeName(n) { return typeof n === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}._ ()-]*$/u.test(n) && n.indexOf('..') < 0; }
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  async function sha256(data) {
    var bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    var subtle = (root.crypto && root.crypto.subtle) || require('crypto').webcrypto.subtle;
    var digest = await subtle.digest('SHA-256', bytes);
    return Array.prototype.map.call(new Uint8Array(digest), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  // ---- Disk ----
  async function maybe(promise) {
    try { return await promise; } catch (e) {
      if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return null;
      throw e;
    }
  }
  async function dirAt(base, parts, create) {
    var d = base;
    for (var part of parts) {
      d = create ? await d.getDirectoryHandle(part, { create: true }) : await maybe(d.getDirectoryHandle(part));
      if (!d) return null;
    }
    return d;
  }
  async function fileIn(dir, name) {
    if (!dir) return null;
    var h = await maybe(dir.getFileHandle(name));
    return h ? h.getFile() : null;
  }
  async function textIn(dir, name) { var f = await fileIn(dir, name); return f ? f.text() : null; }
  async function records(dir) {
    var out = new Map(), names = [];
    if (dir) for await (var entry of dir.entries()) {
      if (entry[1].kind === 'file' && /\.json$/.test(entry[0]) && entry[0] !== 'index.json' && entry[0][0] !== '.') names.push(entry[0]);
    }
    for (var name of names.sort()) {
      var record = JSON.parse(await textIn(dir, name));
      out.set(name.replace(/\.json$/, ''), record);
    }
    return out;
  }
  async function write(dir, name, data) {
    var out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await out.write(data);
    await out.close();
  }

  // ---- Comparing ----
  function changedFields(folder, before, after) {
    var keys = Array.from(new Set(Object.keys(before || {}).concat(Object.keys(after || {}))));
    return keys.filter(function (k) {
      return IGNORED.indexOf(k) < 0 && (DERIVED[folder] || []).indexOf(k) < 0 && stable((before || {})[k]) !== stable((after || {})[k]);
    }).sort();
  }
  function pick(record, keys) {
    var out = {};
    keys.forEach(function (k) { out[k] = record[k] === undefined ? null : record[k]; });
    return out;
  }
  function content(record) {
    var copy = Object.assign({}, record);
    IGNORED.forEach(function (k) { delete copy[k]; });
    return copy;
  }
  // The fingerprint of what was sent: decides whether it was seen before.
  function sentHash(item) {
    return sha256(stable({ folder: item.folder, id: item.record_id, after: item.kind === 'new' ? content(item.after) : item.after }));
  }

  // The pictures and videos a record (or a set of changed fields) names.
  function mediaOf(folder, record) {
    var out = [];
    function add(dir, name) { if (typeof name === 'string' && name) out.push(dir + '/' + name); }
    function each(dir, v) { (Array.isArray(v) ? v : []).forEach(function (n) { add(dir, n); }); }
    if (folder === 'photos') add('photos', record.file);
    if (folder === 'places' || folder === 'stories') each('photos', record.photos);
    if (folder === 'people') {
      ['photos', 'youthPhotos', 'adultPhotos', 'artPhotos', 'career_photos', 'places_photos'].forEach(function (k) { each('photos', record[k]); });
      add('photos', record.portrait);
    }
    add('videos', record.hero_video);
    each('videos', record.videos);
    return Array.from(new Set(out));
  }

  // In the browser: shrink a large JPEG, keeping its name and type. Other
  // kinds go as they are, so no record has to change its file name.
  async function compressPicture(file, name) {
    if (!/\.jpe?g$/i.test(name) || !root.createImageBitmap || !root.document) return file;
    try {
      var bitmap = await root.createImageBitmap(file, { imageOrientation: 'from-image' });
      var edge = Math.max(bitmap.width, bitmap.height);
      if (edge <= LONG_EDGE) { bitmap.close(); return file; }
      var canvas = root.document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * LONG_EDGE / edge);
      canvas.height = Math.round(bitmap.height * LONG_EDGE / edge);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      var blob = await new Promise(function (ok) { canvas.toBlob(ok, 'image/jpeg', QUALITY); });
      return blob && blob.size < file.size ? blob : file;
    } catch (e) { return file; }
  }

  function stampName(date) { return date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15); }

  // ---- The family member's side ----
  // Reads only. Returns {manifest, files: [[zip path, data]]}.
  async function collect(folderHandle, operator, options) {
    var opts = options || {};
    var snapshotDir = await dirAt(folderHandle, ['snapshot']);
    var snapshotText = await textIn(snapshotDir, 'snapshot.json');
    if (!snapshotText) throw new Error('This isn’t a family copy: snapshot/snapshot.json is missing.');
    var snapshot = JSON.parse(snapshotText);
    var sentMedia = new Set(snapshot.media || []);
    var now = opts.now || new Date();
    var items = [], files = new Map(), warnings = [], newStoryIds = new Set();

    var all = {};
    for (var folder of FOLDERS) {
      all[folder] = {
        base: await records(await dirAt(snapshotDir, ['base', folder])),
        current: await records(await dirAt(folderHandle, [folder]))
      };
    }
    all.stories.current.forEach(function (r, id) { if (!all.stories.base.has(id)) newStoryIds.add(id); });

    for (var f of FOLDERS) {
      var base = all[f].base, current = all[f].current;
      for (var pair of current) {
        var id = pair[0], record = pair[1], was = base.get(id) || null;
        var keys = was ? changedFields(f, was, record) : [];
        if (was && !keys.length) continue;
        // A new story links itself onto its people when it is accepted.
        if (was && f === 'people' && keys.length === 1 && keys[0] === 'stories') {
          var added = (record.stories || []).filter(function (s) { return (was.stories || []).indexOf(s) < 0; });
          var removed = (was.stories || []).filter(function (s) { return (record.stories || []).indexOf(s) < 0; });
          if (!removed.length && added.every(function (s) { return newStoryIds.has(s); })) continue;
        }
        var item = {
          item_id: operator.id + '/' + f + '/' + id, kind: was ? 'edited' : 'new', type: TYPE[f], folder: f, record_id: id,
          title: record.name || record.title || id,
          edited_by: record.edited_by || operator.id, edited_at: record.edited_at || '',
          before: was ? pick(was, keys) : null, after: was ? pick(record, keys) : record, files: []
        };
        item.sent_hash = await sentHash(item);

        for (var path of mediaOf(f, was ? item.after : record)) {
          if (sentMedia.has(path)) continue;
          var parts = path.split('/'), dirName = parts[0], name = parts.slice(1).join('/');
          if (dirName === 'videos') { warnings.push('Video not included: ' + name + ' (' + item.title + '). Send it separately.'); continue; }
          if (!safeName(name)) { warnings.push('A file with an unusual name was left out: ' + name); continue; }
          var zipPath = 'records/' + path;
          if (!files.has(zipPath)) {
            var file = await fileIn(await dirAt(folderHandle, [dirName]), name);
            // A picture of theirs that the copy never had is not a problem:
            // the master has it, or the review says it is missing.
            if (!file) continue;
            var data = opts.compress ? await opts.compress(file, name) : file;
            var bytes = new Uint8Array(await data.arrayBuffer());
            files.set(zipPath, { bytes: bytes, sha256: await sha256(bytes) });
          }
          item.files.push({ path: path, sha256: files.get(zipPath).sha256 });
        }
        items.push(item);
        files.set('records/' + f + '/' + id + '.json', { bytes: new TextEncoder().encode(JSON.stringify(record, null, 2) + '\n') });
      }
      base.forEach(function (r, id) {
        if (!current.has(id)) warnings.push('A ' + TYPE[f] + ' was removed from this copy (' + id + '). Removals are never sent.');
      });
    }

    var manifest = {
      format: 1,
      package_id: 'family-' + operator.id + '-' + stampName(now),
      operator: { id: operator.id, name: operator.name, role: operator.role },
      snapshot: { id: snapshot.id, created: snapshot.created },
      exported_at: now.toISOString(),
      warnings: warnings,
      items: items
    };
    return { manifest: manifest, files: files };
  }

  async function build(folderHandle, operator, JSZip, options) {
    var made = await collect(folderHandle, operator, options);
    var zip = new JSZip();
    zip.file('manifest.json', JSON.stringify(made.manifest, null, 2) + '\n');
    made.files.forEach(function (f, path) { zip.file(path, f.bytes); });
    return { manifest: made.manifest, zip: zip, name: 'storyhold-changes-' + made.manifest.package_id.replace(/^family-/, '') + '.zip' };
  }

  // ---- The admin's side ----
  async function readLog(master) {
    var text = await textIn(await dirAt(master, ['contributions']), LOG);
    return (text || '').split('\n').filter(Boolean).map(function (line) { return JSON.parse(line); });
  }
  // Only ever adds to the end of the file.
  async function appendLog(master, entry) {
    var dir = await dirAt(master, ['contributions'], true);
    var before = (await textIn(dir, LOG)) || '';
    if (before && !/\n$/.test(before)) before += '\n';
    await write(dir, LOG, before + JSON.stringify(entry) + '\n');
  }

  // Puts a zip into the holding area. The master records aren't touched.
  async function load(master, zipData, JSZip) {
    var zip = await JSZip.loadAsync(zipData);
    var entry = zip.file('manifest.json');
    if (!entry) throw new Error('This zip has no manifest.json, so it isn’t a family change package.');
    var manifest = JSON.parse(await entry.async('string'));
    if (manifest.format !== 1 || !manifest.operator || !Array.isArray(manifest.items) || !safeName(manifest.package_id)) {
      throw new Error('This isn’t a family change package Storyhold understands.');
    }
    var log = await readLog(master);
    var wanted = [], skipped = [];
    for (var item of manifest.items) {
      if (FOLDERS.indexOf(item.folder) < 0 || !safeName(item.record_id)) throw new Error('The package has an item Storyhold won’t accept: ' + item.item_id);
      var text = zip.file('records/' + item.folder + '/' + item.record_id + '.json');
      if (!text) throw new Error('The package is missing the record for ' + item.item_id + '.');
      // Worked out here, not taken from the package.
      item.sent_hash = await sentHash(item);
      var mine = log.filter(function (l) { return l.item_id === item.item_id; });
      if (mine.some(function (l) { return l.sent_hash === item.sent_hash; })) { skipped.push(item); continue; }
      // Accepted before and edited again: only what has changed since then.
      var last = mine.filter(function (l) { return l.decision !== 'rejected' && l.sent; }).pop();
      if (last && item.kind === 'new') {
        var keys = changedFields(item.folder, last.sent.after, item.after);
        if (!keys.length) { skipped.push(item); continue; }
        item = Object.assign({}, item, { kind: 'edited', before: pick(last.sent.after, keys), after: pick(item.after, keys), resent: item.after });
      } else if (last && last.sent.kind === 'edited') {
        var base = Object.assign({}, item.before, last.sent.after);
        var left = Object.keys(item.after).filter(function (k) { return stable(base[k]) !== stable(item.after[k]); });
        if (!left.length) { skipped.push(item); continue; }
        item = Object.assign({}, item, { before: pick(base, left), after: pick(item.after, left) });
      }
      wanted.push({ item: item, json: await text.async('string') });
    }

    if (!wanted.length) return { manifest: manifest, loaded: 0, skipped: skipped.length };
    var folder = await dirAt(master, ['contributions', 'inbox', 'records', manifest.package_id], true);
    if (await fileIn(folder, 'manifest.json')) throw new Error('This package is already waiting in the holding area.');
    var kept = [];
    for (var w of wanted) {
      await write(await folder.getDirectoryHandle(w.item.folder, { create: true }), w.item.record_id + '.json', w.json);
      for (var file of w.item.files || []) {
        var parts = String(file.path).split('/');
        if (parts.length !== 2 || parts[0] !== 'photos' || !safeName(parts[1])) throw new Error('Unsafe file in the package: ' + file.path);
        var packed = zip.file('records/' + file.path);
        if (!packed) throw new Error('The package is missing ' + file.path + '.');
        var bytes = await packed.async('uint8array');
        if ((await sha256(bytes)) !== file.sha256) throw new Error(file.path + ' is damaged: ask for the package again.');
        await write(await folder.getDirectoryHandle('photos', { create: true }), parts[1], bytes);
      }
      kept.push(w.item);
    }
    await write(folder, 'manifest.json', JSON.stringify(Object.assign({}, manifest, { items: kept }), null, 2) + '\n');
    return { manifest: manifest, loaded: kept.length, skipped: skipped.length };
  }

  return {
    FOLDERS: FOLDERS, collect: collect, build: build, load: load, readLog: readLog, appendLog: appendLog,
    compressPicture: compressPicture, mediaOf: mediaOf, changedFields: changedFields, sentHash: sentHash
  };
});
