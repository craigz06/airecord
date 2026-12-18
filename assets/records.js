// Storyhold's one way of writing a record to disk, shared by every page that
// saves and by the Node tools.
//
//   Stable output: the same key order and 2-space indentation every time, so
//   a small edit makes a small diff.
//   Provenance: people (friends are people), stories, photos and places get
//   "edited_by" and "edited_at" whenever a page changes them, and
//   "created_by" when a logged-in operator creates them. A record that has
//   never been saved this way is left without them. With operators
//   (assets/operators.js) these hold the operator's id: attribution, not
//   security.
//   New IDs: a slug plus a short random suffix (grandmas-farm-x7k2), so two
//   people adding records on separate copies don't pick the same one.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.StoryholdRecords = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var TYPES = { people: 'person', stories: 'story', photos: 'photo', places: 'place' };
  // Other folders of records: written in the same style, keeping the key
  // order already in the file.
  var OTHER_FOLDERS = ['eras', 'jobs', 'events', 'books', 'quirks', 'signals', 'art', 'cars',
    'inventions', 'architecture', 'patents', 'observations', 'cooperation'];

  var ORDER = {
    person: ['id', 'name', 'nickname', 'relationship', 'birth', 'death', 'parents', 'stepParents',
      'siblings', 'stepSiblings', 'spouses', 'children', 'placesLived', 'residences', 'place_card_photos',
      'occupation', 'education', 'military', 'biography', 'portrait', 'hero_video',
      'hero_youtube_url', 'photos', 'youthPhotos', 'adultPhotos', 'artPhotos', 'career_photos',
      'places_photos', 'place_videos', 'videos', 'stories', 'eras', 'public', 'created', 'updated'],
    story: ['id', 'type', 'title', 'place', 'era_id', 'people', 'passed_to', 'description',
      'confidence', 'source', 'event_date', 'original_file', 'tags', 'hero_video', 'youtube_url',
      'hero_ai', 'photos', 'attachments', 'sort_order', 'music_video_order', 'updated', 'created'],
    // era_id/era_by/not_me/no_people: Photos by era in lifeline.html's rail
    // (era_by "claude" is a guess for the owner to correct, "craig" theirs).
    photo: ['id', 'file', 'notes', 'people', 'title', 'date', 'place', 'description', 'confidence',
      'original_file', 'sort_order', 'era_id', 'era_by', 'not_me', 'no_people'],
    place: ['id', 'name', 'address', 'lat', 'lng', 'residents', 'description', 'photos', 'hero_video',
      'videos', 'created', 'updated']
  };
  var STAMPS = ['created_by', 'edited_by', 'edited_at'];

  function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function typeOfFolder(folder) { return TYPES[folder] || ''; }
  function isRecordFolder(folder) { return !!TYPES[folder] || OTHER_FOLDERS.indexOf(folder) >= 0; }

  // Keys in the order they had in `prev`; new ones after, as given.
  function keepOrder(value, prev) {
    if (Array.isArray(value)) {
      return value.map(function (v, i) { return keepOrder(v, Array.isArray(prev) ? prev[i] : undefined); });
    }
    if (!isObject(value)) return value;
    var keys = Object.keys(value), before = isObject(prev) ? Object.keys(prev) : [];
    var ordered = before.filter(function (k) { return has(value, k); })
      .concat(keys.filter(function (k) { return before.indexOf(k) < 0; }));
    var out = {};
    ordered.forEach(function (k) { out[k] = keepOrder(value[k], isObject(prev) ? prev[k] : undefined); });
    return out;
  }

  // A record's top-level keys follow its type's list; any key not on it
  // comes next alphabetically, and the edit stamps are always last.
  function ordered(record, type, prev) {
    var nested = keepOrder(record, prev);
    var list = ORDER[type];
    if (!list || !isObject(record)) return nested;
    var rest = Object.keys(record).filter(function (k) {
      return list.indexOf(k) < 0 && STAMPS.indexOf(k) < 0;
    }).sort();
    var out = {};
    list.concat(rest, STAMPS).forEach(function (k) { if (has(record, k)) out[k] = nested[k]; });
    return out;
  }

  // The text of a record file. JSON.stringify first drops undefined values.
  function serialize(record, type, prev) {
    return JSON.stringify(ordered(JSON.parse(JSON.stringify(record)), type, prev), null, 2) + '\n';
  }

  // Same content, whatever the key order, ignoring the edit stamps.
  function fingerprint(record) {
    function sorted(v) {
      if (Array.isArray(v)) return v.map(sorted);
      if (!isObject(v)) return v;
      var out = {};
      Object.keys(v).sort().forEach(function (k) { out[k] = sorted(v[k]); });
      return out;
    }
    var copy = JSON.parse(JSON.stringify(record));
    if (isObject(copy)) STAMPS.forEach(function (k) { delete copy[k]; });
    return JSON.stringify(sorted(copy));
  }

  function parse(text) { try { return JSON.parse(text); } catch (e) { return undefined; } }

  // The text to write. options.editor is a name, or a function returning one
  // that is only called when a stamp is needed. options.stamp === false (the
  // command-line tools) leaves the stamps as they are on disk.
  function prepareText(folder, previousText, text, options) {
    var opts = options || {};
    var record = parse(text);
    if (!isObject(record)) return text;
    var previous = previousText ? parse(previousText) : undefined;
    var type = typeOfFolder(folder);
    if (type && opts.stamp !== false) {
      // Who created a record never changes once the file says so. An
      // accepted family change brings its creator with it.
      var creator = isObject(previous) ? previous.created_by : opts.createdBy;
      // A page may be holding an older copy of the stamps; the file's count.
      STAMPS.forEach(function (k) { delete record[k]; });
      if (creator) record.created_by = creator;
      if (isObject(previous) && fingerprint(previous) === fingerprint(record)) {
        STAMPS.forEach(function (k) { if (has(previous, k)) record[k] = previous[k]; });
      } else {
        var who = typeof opts.editor === 'function' ? opts.editor() : opts.editor;
        // With no name given, don't credit the last editor with this change.
        if (who) record.edited_by = who;
        record.edited_at = (opts.now || new Date()).toISOString();
      }
    }
    return serialize(record, type, previous);
  }

  // ---- Who is editing: asked once, remembered by this browser ----
  var NAME_KEY = 'storyhold-editor-name';
  var declined = false;
  function editorName() {
    try { return (root.localStorage.getItem(NAME_KEY) || '').trim(); } catch (e) { return ''; }
  }
  function setEditorName(name) {
    try { root.localStorage.setItem(NAME_KEY, String(name || '').trim()); } catch (e) { /* not kept */ }
  }
  function askEditorName(current) {
    if (typeof root.prompt !== 'function') return null;
    return root.prompt('Your name, so Storyhold can note who made each change:', current || '');
  }
  function editorForSave() {
    var name = editorName();
    if (name || declined) return name;
    var answer = String(askEditorName('') || '').trim();
    if (answer) setEditorName(answer);
    else declined = true; // ask again after the page is reloaded
    return answer;
  }
  function changeEditorName() {
    var answer = askEditorName(editorName());
    if (answer !== null) { setEditorName(answer); declined = false; }
  }

  // Call before creating or opening the file for writing. Anything that
  // isn't a record file (media, text) comes back untouched.
  //   attribution  {author, createdBy}: credit someone else, when the admin
  //                accepts a family member's change as sent
  async function prepare(dirHandle, filename, data, attribution) {
    var folder = dirHandle && dirHandle.name;
    if (typeof data !== 'string' || !/\.json$/i.test(filename) || !isRecordFolder(folder)) return data;
    var ops = root.StoryholdOperators;
    if (ops) await ops.ready;
    var roles = ops && ops.enabled();
    var operator = roles ? ops.current() : null;
    if (filename === 'index.json' && !roles) return data;
    var previousText = '';
    try {
      var handle = await dirHandle.getFileHandle(filename, { create: false });
      previousText = await (await handle.getFile()).text();
    } catch (e) {
      // Only a missing file means "new record"; anything else stops the save.
      if (!e || e.name !== 'NotFoundError') throw e;
    }
    if (filename === 'index.json') {
      await refuse(ops, ops.indexProblem(operator, previousText, data));
      return data;
    }
    var give = attribution || {};
    var text = prepareText(folder, previousText, data, roles ? {
      editor: give.author || (operator && operator.id),
      createdBy: previousText ? '' : (give.createdBy || (operator && operator.id))
    } : { editor: editorForSave });
    if (roles) {
      await refuse(ops, ops.recordProblem(operator, folder, filename, previousText, text));
      if (folder !== 'photos') ops.noteSaved(text);
    }
    return text;
  }
  // A refused save takes any file just uploaded for it back out.
  async function refuse(ops, problem) {
    if (!problem) return;
    await ops.discardUploads();
    throw new Error(problem + ' Nothing was saved.');
  }

  // ---- New IDs ----
  var ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
  function suffix() {
    var bytes = new Uint8Array(4);
    var source = root.crypto && root.crypto.getRandomValues ? root.crypto : null;
    if (source) source.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(bytes, function (b) { return ALPHABET[b % ALPHABET.length]; }).join('');
  }
  function stem(base) { return String(base || '').replace(/-+$/, '') || 'record'; }
  function newId(base, isTaken) {
    var id;
    do { id = stem(base) + '-' + suffix(); } while (isTaken && isTaken(id));
    return id;
  }
  async function newIdAsync(base, isTaken) {
    var id;
    do { id = stem(base) + '-' + suffix(); } while (await isTaken(id));
    return id;
  }
  // A new file's name in dirHandle: base plus a random tag (hero-x7k2.mp4),
  // never one already there. Media was named base, base-2, base-3 by
  // looking only in this folder, so two copies of a Storyhold could each make
  // a different base-2.jpg; a random tag keeps copies from clashing when
  // they are combined (MERGE-AUDIT.md).
  async function newFileName(dirHandle, base, ext) {
    var dot = String(ext || '').replace(/^\./, '');
    var id = await newIdAsync(base, async function (c) {
      try { await dirHandle.getFileHandle(dot ? c + '.' + dot : c, { create: false }); return true; }
      catch (e) { if (e && e.name === 'NotFoundError') return false; throw e; }
    });
    return dot ? id + '.' + dot : id;
  }

  // ---- Is this the folder the page is showing? ----
  // Pages read records from the local server and write through a folder the
  // user picks. Picking another folder (an old copy, the lab preview, an
  // empty folder) used to save there without a word (Craig, Dec 11, 2026).
  // checkFolder() runs when a folder is connected, before anything is
  // saved: if the folder isn't a Storyhold folder, or isn't the one being
  // served, it asks first. Returns the folder to use (the same one, or
  // another one picked instead); throws an AbortError if none was chosen.
  // The shared folder check (assets/folder-check.js), loaded the first time
  // it is needed, from next to this script.
  var CHECK_URL = (function () {
    try { var s = root.document && root.document.currentScript; return s && s.src ? new URL('folder-check.js', s.src).href : ''; }
    catch (e) { return ''; }
  })();
  function folderCheck() {
    if (root.StoryholdFolderCheck) return Promise.resolve(root.StoryholdFolderCheck);
    if (!CHECK_URL || !root.document) return Promise.reject(new Error('The folder check could not be loaded.'));
    return new Promise(function (ok, fail) {
      var el = root.document.createElement('script');
      el.src = CHECK_URL;
      el.onload = function () { root.StoryholdFolderCheck ? ok(root.StoryholdFolderCheck) : fail(new Error('The folder check did not load.')); };
      el.onerror = function () { fail(new Error('The folder check could not be loaded.')); };
      root.document.head.appendChild(el);
    });
  }
  var SERVED_ROOT = (function () {
    try {
      var s = root.document && root.document.currentScript;
      return s && s.src && /^https?:/.test(s.src) ? new URL('../', s.src).href : '';
    } catch (e) { return ''; }
  })();
  var approvedFolders = [];   // folders already checked or accepted on this page

  async function readFolderText(dir, path) {
    var parts = path.split('/');
    for (var i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i], { create: false });
    var fh = await dir.getFileHandle(parts[parts.length - 1], { create: false });
    return (await fh.getFile()).text();
  }
  async function servedText(path) {
    if (!SERVED_ROOT || !root.fetch) return null;
    try {
      var res = await root.fetch(SERVED_ROOT + path, { cache: 'no-store' });
      return res.ok ? await res.text() : null;
    } catch (e) { return null; }
  }
  function fileList(text) {
    try { return JSON.stringify(((JSON.parse(text) || {}).files || []).slice().sort()); }
    catch (e) { return null; }
  }

  // '' when the folder is the one being served, else what is wrong.
  async function folderProblem(handle) {
    var name = '"' + ((handle && handle.name) || 'that folder') + '"';
    // First the shared check: is it a Storyhold folder at all, and is it
    // still there? (people/index.json is not required: rebuilt below.)
    // On this Mac (tools/local-server.js) the records come from one named
    // folder, !Craig; saving into any other folder (like the program folder
    // "storyhold") would put stories and photos where the page never looks
    // (Dec 16, 2026).
    var dataFolder = null;
    try { dataFolder = JSON.parse(await servedText('storyhold-data-folder.json') || 'null'); } catch (e) { dataFolder = null; }
    if (dataFolder && dataFolder.name && handle && handle.name && handle.name !== dataFolder.name) {
      return 'You picked ' + name + ', but this page shows the records in "' + dataFolder.name + '". Choose "' + dataFolder.name + '" so what you save shows here.';
    }
    var FC = await folderCheck();
    var seen = await FC.inspect(handle);
    // A program copy (like ~/Projects/storyhold) is the right folder when
    // the page is served from it, as on localhost: the people lists below
    // decide. Only the folder chooser turns program copies away.
    if (seen.kind === 'program' && seen.people) seen.kind = 'storyhold';
    var bad = FC.problem(seen, handle && handle.name, 'open');
    if (bad) return bad;
    if (seen.kind === 'storyhold' && seen.people && !seen.hasIndex) {
      try { await FC.rebuildIndex(handle); } catch (e) { console.warn('Could not rebuild people/index.json', e); }
    }
    var picked = null;
    try { picked = await readFolderText(handle, 'people/index.json'); } catch (e) { picked = null; }
    var served = await servedText('people/index.json');
    if (picked != null && served != null && fileList(served) !== fileList(picked)) {
      return 'You picked ' + name + '. Its list of people is different from the one this page is showing, so it is another copy of Storyhold.';
    }
    var servedOps = await servedText('operators.json');
    var servedId = null;
    try { servedId = servedOps ? JSON.parse(servedOps).copy_id : null; } catch (e) { servedId = null; }
    if (servedId) {
      // A folder with no operators.json of its own (like !Craig, the one
      // master folder, whose logins stay with the program on localhost) is
      // judged by its people list above. Only a folder that names another
      // copy is turned away (Dec 16, 2026).
      var pickedId = null;
      try { pickedId = JSON.parse(await readFolderText(handle, 'operators.json')).copy_id; } catch (e) { pickedId = null; }
      if (pickedId && pickedId !== servedId) {
        return 'You picked ' + name + '. It is a different copy of Storyhold from the one this page is showing.';
      }
    }
    return '';
  }

  async function isApproved(handle) {
    for (var i = 0; i < approvedFolders.length; i++) {
      try { if (approvedFolders[i] === handle || await approvedFolders[i].isSameEntry(handle)) return true; }
      catch (e) { /* not comparable */ }
    }
    return false;
  }

  // The remembered folder (same store and key as the pages use).
  function rememberedStore(mode, act) {
    return new Promise(function (resolve, reject) {
      if (!root.indexedDB) { resolve(null); return; }
      var open = root.indexedDB.open('forebears-fs', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('handles'); };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        try {
          var tx = open.result.transaction('handles', mode);
          var req = act(tx.objectStore('handles'));
          tx.oncomplete = function () { resolve(req && req.result); };
          tx.onerror = tx.onabort = function () { reject(tx.error); };
        } catch (e) { reject(e); }
      };
    });
  }
  async function forgetIfRemembered(handle) {
    try {
      var saved = await rememberedStore('readonly', function (s) { return s.get('root'); });
      if (saved && await saved.isSameEntry(handle)) await rememberedStore('readwrite', function (s) { return s.delete('root'); });
    } catch (e) { /* nothing remembered */ }
  }

  // Asks what to do. Resolves {use: true}, {picked: handle} or {cancel: true}.
  function askAboutFolder(problem) {
    return new Promise(function (resolve) {
      var doc = root.document;
      var shade = doc.createElement('div');
      shade.id = 'storyhold-folder-check';
      shade.setAttribute('role', 'alertdialog');
      shade.setAttribute('aria-modal', 'true');
      shade.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font:15px/1.45 -apple-system,system-ui,sans-serif';
      var box = doc.createElement('div');
      box.style.cssText = 'background:#fff;color:#222;max-width:460px;margin:16px;padding:22px 24px;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.3)';
      var h = doc.createElement('h2');
      h.textContent = 'This doesn’t look like the Storyhold folder this page is showing.';
      h.style.cssText = 'margin:0 0 10px;font-size:18px;line-height:1.3';
      var p = doc.createElement('p');
      p.textContent = problem;
      p.style.margin = '0 0 8px';
      var p2 = doc.createElement('p');
      p2.textContent = 'Nothing has been saved.';
      p2.style.cssText = 'margin:0 0 18px;color:#555';
      var row = doc.createElement('div');
      row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end';
      var other = doc.createElement('button');
      other.type = 'button';
      other.id = 'storyhold-folder-other';
      other.textContent = 'Choose another folder';
      other.style.cssText = 'padding:8px 14px;border-radius:6px;border:0;background:#1A7F37;color:#fff;font:inherit;cursor:pointer';
      var anyway = doc.createElement('button');
      anyway.type = 'button';
      anyway.id = 'storyhold-folder-anyway';
      anyway.textContent = 'Use it anyway';
      anyway.style.cssText = 'padding:8px 14px;border-radius:6px;border:1px solid #bbb;background:#fff;color:#222;font:inherit;cursor:pointer';
      function done(result) {
        doc.removeEventListener('keydown', onKey, true);
        shade.remove();
        resolve(result);
      }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); done({ cancel: true }); } }
      other.onclick = function () {
        // Called straight from the click, so the browser allows the picker.
        if (!root.showDirectoryPicker) { done({ cancel: true }); return; }
        var picking = root.showDirectoryPicker({ mode: 'readwrite' });
        shade.remove();
        doc.removeEventListener('keydown', onKey, true);
        picking.then(function (hd) { resolve({ picked: hd }); }, function () { resolve({ cancel: true }); });
      };
      anyway.onclick = function () { done({ use: true }); };
      doc.addEventListener('keydown', onKey, true);
      row.appendChild(other);
      row.appendChild(anyway);
      box.appendChild(h);
      box.appendChild(p);
      box.appendChild(p2);
      box.appendChild(row);
      shade.appendChild(box);
      doc.body.appendChild(shade);
      other.focus();
    });
  }

  async function checkFolder(handle) {
    var first = handle;
    while (true) {
      if (!handle || await isApproved(handle)) return handle;
      var problem = await folderProblem(handle);
      if (!problem) { approvedFolders.push(handle); break; }
      var answer = await askAboutFolder(problem);
      if (answer.use) { approvedFolders.push(handle); break; }
      if (answer.cancel) {
        await forgetIfRemembered(first);
        var err = new Error('No folder was connected. Click "Connect to Storyhold folder" and choose your Storyhold folder.');
        err.name = 'AbortError';
        throw err;
      }
      handle = answer.picked;
    }
    if (handle !== first) {
      try { await rememberedStore('readwrite', function (s) { return s.put(handle, 'root'); }); }
      catch (e) { /* remembered next time it is picked */ }
    }
    return handle;
  }

  return {
    serialize: serialize, prepareText: prepareText, prepare: prepare, typeOfFolder: typeOfFolder,
    isRecordFolder: isRecordFolder, newId: newId, newIdAsync: newIdAsync, newFileName: newFileName,
    editorName: editorName, setEditorName: setEditorName, changeEditorName: changeEditorName,
    checkFolder: checkFolder, folderProblem: folderProblem
  };
});
