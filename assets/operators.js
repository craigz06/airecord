// Operators: who is working in this copy of Storyhold, and what their role
// lets them do. The list is operators.json in the Storyhold folder.
//
// THIS IS ATTRIBUTION, NOT SECURITY. Everything here runs in the browser,
// and the records are plain files. Anyone with the folder can edit them
// directly, or edit operators.json. The login records who is at the
// keyboard and keeps honest mistakes from happening. What protects the
// master is the admin reviewing every change before accepting it.
//
// operators.json:
//   { "version": 1, "copy_id": "…", "operators": [
//       { "id": "…", "name": "…", "role": "admin" | "moderator",
//         "salt": "…", "hash": "…" } ] }
// hash = SHA-256 of salt + ":" + passcode, in hex. Empty until the operator
// chooses a passcode. Passcodes are never stored.
//
// With no operators.json (the published site, the blank Storyhold,
// customers' copies) all of this is off and pages behave as before.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.StoryholdOperators = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var SESSION_KEY = 'storyhold-session';
  var SESSION_HOURS = 12;
  // Records a moderator may add to. Everything else is the admin's.
  var MODERATOR_FOLDERS = ['people', 'stories', 'places', 'photos'];
  // Shared records: a moderator's edit is a proposal. It changes only their
  // copy, and reaches the master when the admin accepts it.
  var SHARED = ['people', 'places'];

  var config = null;   // operators.json, or null when the feature is off
  var forced = null;   // tests and tools: the operator, without a browser

  // ---- Passcodes ----
  function subtle() {
    if (root.crypto && root.crypto.subtle) return root.crypto.subtle;
    return require('crypto').webcrypto.subtle;
  }
  function randomHex(bytes) {
    var a = new Uint8Array(bytes);
    (root.crypto || require('crypto').webcrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  async function sha256(text) {
    var digest = await subtle().digest('SHA-256', new TextEncoder().encode(text));
    return Array.prototype.map.call(new Uint8Array(digest), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  async function hashPasscode(passcode, salt) { return sha256(salt + ':' + passcode); }
  async function checkPasscode(operator, passcode) {
    return !!(operator && operator.hash) && (await hashPasscode(passcode, operator.salt)) === operator.hash;
  }
  function find(cfg, id) {
    return ((cfg && cfg.operators) || []).filter(function (o) { return o.id === id; })[0] || null;
  }

  // ---- What a role may do ----
  function parse(text) { try { return JSON.parse(text); } catch (e) { return undefined; } }

  // Why this operator may not write this record, or ''.
  //   previousText  the file as it is now ('' for a new record)
  //   nextText      what would be written
  function recordProblem(operator, folder, filename, previousText, nextText) {
    if (!operator) return 'Log in to make changes.';
    if (operator.role === 'admin') return '';
    if (operator.role !== 'moderator') return 'This operator has no role.';
    if (MODERATOR_FOLDERS.indexOf(folder) < 0) return 'Only the admin can change ' + folder + '.';
    var before = previousText ? parse(previousText) : null, after = parse(nextText);
    if (previousText && !before) return 'This record can’t be read, so only the admin can change it.';
    if (!before) return ''; // a new person starts as private or public, as the page sets it
    if (folder === 'people' && after && after.public !== before.public && !(before.public === undefined && after.public === true)) {
      return 'Only the admin can change who is public.';
    }
    if (before.created_by === operator.id) return '';
    if (SHARED.indexOf(folder) >= 0) return '';
    return 'You can edit only the ' + (folder === 'photos' ? 'photo notes' : folder) + ' you added.';
  }

  // index.json lists a folder's records: a moderator may add, never remove.
  function indexProblem(operator, previousText, nextText) {
    if (!operator) return 'Log in to make changes.';
    if (operator.role === 'admin') return '';
    var before = ((parse(previousText || '') || {}).files) || [], after = ((parse(nextText) || {}).files) || [];
    // Some pages also list other files there; only records count.
    return before.some(function (f) { return /\.json$/i.test(f) && after.indexOf(f) < 0; }) ? 'Only the admin can delete records.' : '';
  }

  // ---- The session: who is logged in, in this browser ----
  function readSession() {
    try { return JSON.parse(root.localStorage.getItem(SESSION_KEY)) || null; } catch (e) { return null; }
  }
  function current() {
    if (forced) return forced;
    if (!config) return null;
    var s = readSession();
    if (!s || s.copy !== config.copy_id || !(s.expires > Date.now())) return null;
    return find(config, s.id);
  }
  function startSession(id) {
    root.localStorage.setItem(SESSION_KEY, JSON.stringify({ id: id, copy: config.copy_id, expires: Date.now() + SESSION_HOURS * 3600000 }));
  }
  function logOut() {
    try { root.localStorage.removeItem(SESSION_KEY); root.sessionStorage.removeItem('storyhold-view-only'); } catch (e) { /* nothing kept */ }
    // Back to the opening page, where the Log in box opens.
    root.location.href = ROOT;
  }
  function enabled() { return !!(config || forced); }
  function isAdmin() { var o = current(); return !enabled() || !!(o && o.role === 'admin'); }

  // For tests and command-line tools.
  function useOperator(operator) { forced = operator; }

  // ---- Unused uploads ----
  // A page writes a picture before the record that names it. If that record
  // is then refused, or the person cancels, the new file is left over. Each
  // new file is remembered until a saved record names it.
  var uploads = [];   // {dir, folder, name, remove}
  var saved = [];     // text of every record saved on this page
  function trackUpload(dir, name, remove) {
    var sidecar = dir.name === 'photos' && /\.json$/i.test(name) && name !== 'index.json';
    var media = !/\.json$/i.test(name) && ['photos', 'videos', 'stories'].indexOf(dir.name) >= 0;
    if (sidecar || media) uploads.push({ dir: dir, name: name, sidecar: sidecar, remove: remove });
  }
  // A person, story, place or other record was saved (not a photo's notes).
  function noteSaved(text) { saved.push(String(text)); }
  function named(name) {
    // A video's still picture goes where its video goes.
    var poster = /^(.*)\.poster\.jpg$/i.exec(name);
    var want = poster ? '"' + poster[1] + '.' : '"' + name + '"';
    return saved.some(function (t) { return t.indexOf(want) >= 0; });
  }
  async function discardUploads() {
    var pending = uploads.splice(0), gone = [];
    var unused = pending.filter(function (u) { return !u.sidecar && !named(u.name); });
    // A new note file goes only with the new picture it describes.
    var stems = unused.map(function (u) { return u.name.replace(/\.[^.]+$/, ''); });
    var notes = pending.filter(function (u) { return u.sidecar && stems.indexOf(u.name.replace(/\.json$/i, '')) >= 0; });
    for (var u of unused.concat(notes)) {
      try { await u.remove.call(u.dir, u.name); gone.push(u.name); } catch (e) { console.warn('Could not remove the unused file ' + u.name, e); }
    }
    return gone;
  }

  var api = {
    trackUpload: trackUpload, noteSaved: noteSaved, discardUploads: discardUploads,
    hashPasscode: hashPasscode, checkPasscode: checkPasscode, sha256: sha256, randomHex: randomHex, find: find,
    recordProblem: recordProblem, indexProblem: indexProblem,
    enabled: enabled, current: current, isAdmin: isAdmin, logOut: logOut, useOperator: useOperator,
    SESSION_HOURS: SESSION_HOURS, ready: Promise.resolve()
  };
  if (typeof document === 'undefined' || root.__ARCHIVE_DATA__) return api;

  // ================ Browser only from here ================
  var me = document.currentScript;
  var ROOT = new URL('../', me.src).href;

  api.ready = fetch(ROOT + 'operators.json', { cache: 'no-store' }).then(function (res) {
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }).then(function (cfg) {
    if (cfg && cfg.operators) config = cfg;
  }, function (e) {
    // A list that is there but can't be read keeps editing off.
    console.error('Could not read operators.json', e);
    config = { copy_id: 'unreadable', operators: [] };
  }).then(whenBody).then(function () { if (config) show(); });

  function whenBody() {
    if (document.readyState !== 'loading') return;
    return new Promise(function (ok) { document.addEventListener('DOMContentLoaded', ok, { once: true }); });
  }

  // Every file write and delete on every page passes through these two.
  var writingPasscode = false;
  if (root.FileSystemFileHandle && root.FileSystemFileHandle.prototype.createWritable) {
    var createWritable = root.FileSystemFileHandle.prototype.createWritable;
    root.FileSystemFileHandle.prototype.createWritable = async function (options) {
      await api.ready;
      if (config && !writingPasscode) {
        var op = current();
        if (!op) { await discardUploads(); openDialog(); throw new Error('Log in to make changes. Nothing was saved.'); }
        if (op.role !== 'admin') {
          if (this.name === 'operators.json') throw new Error('Only the admin can change operators.');
          // Pictures, videos and attachments: add new ones, replace none.
          if (!/\.json$/i.test(this.name) && (await this.getFile()).size > 0) throw new Error('Only the admin can replace a file. Give the new one a different name.');
        }
      }
      return createWritable.call(this, options);
    };
    var removeEntry = root.FileSystemDirectoryHandle.prototype.removeEntry;
    var getFileHandle = root.FileSystemDirectoryHandle.prototype.getFileHandle;
    root.FileSystemDirectoryHandle.prototype.getFileHandle = async function (name, options) {
      if (!options || !options.create) return getFileHandle.call(this, name, options);
      await api.ready;
      if (!config) return getFileHandle.call(this, name, options);
      var isNew = false;
      try { await getFileHandle.call(this, name); } catch (e) { if (e && e.name === 'NotFoundError') isNew = true; else throw e; }
      var handle = await getFileHandle.call(this, name, options);
      if (isNew) trackUpload(this, name, removeEntry);
      return handle;
    };
    root.FileSystemDirectoryHandle.prototype.removeEntry = async function (name, options) {
      await api.ready;
      if (config) {
        var op = current();
        if (!op) { openDialog(); throw new Error('Log in to make changes. Nothing was deleted.'); }
        if (op.role !== 'admin') { notice('Only the admin can delete.'); throw new Error('Only the admin can delete.'); }
      }
      return removeEntry.call(this, name, options);
    };
  }

  // Editing controls, hidden until someone logs in; then, for a moderator,
  // the ones only the admin may use.
  var LOCKED = '.btn-add-story, .btn-add-photos, .hero-change-btn, .hero-youtube-actions, .hero-video-remove, .hero-photo-empty, ' +
    '.note-toggle, .note-box, .note-delete, .add-person-box, .photo-delete, .photo-drag-handle, .story-delete, .story-edit-link, ' +
    '.story-delete-btn, .btn-delete-story, .story-drag-handle, .story-attach-btn, .story-attachment-delete, .story-photo-delete, ' +
    '.add-era-link, .family-pill.add-placeholder, .family-mark-unknown, .edit-details-btn, .person-rail-add, .place-add-tile, ' +
    '.place-edit-btn, .place-remove-btn, .place-drag-handle, .resident-remove, .resident-edit, .rail-add, .era-rename, ' +
    '.connect-bar, .btn-connect, .story-edit-btn, .aom-add-btn, .pets-add-btn, .politics-add-btn, .card-tools, ' +
    'a[href*="person-editor.html"], a[href*="story-new.html"]';
  var ADMIN_ONLY = '.hero-video-remove, .photo-delete, .story-delete, .story-delete-btn, .btn-delete-story, .story-attachment-delete, ' +
    '.story-photo-delete, .note-delete, .resident-remove, ' +
    // Reordering rewrites every record in the list; renaming groups is the admin's.
    '.story-drag-handle, .photo-drag-handle, .era-rename';
  function scoped(prefix, list) { return list.split(',').map(function (s) { return prefix + ' ' + s.trim(); }).join(','); }

  function el(tag, props, children) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'onclick') node.addEventListener('click', props[k]);
      else if (k === 'text') node.textContent = props[k];
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }
  function notice(text) {
    var n = document.getElementById('op-notice');
    if (!n) return;
    n.textContent = text;
    clearTimeout(notice.timer);
    notice.timer = setTimeout(function () { n.textContent = ''; }, 6000);
  }

  function show() {
    var op = current();
    var style = el('style', { text:
      '#op-status{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px 10px;margin-left:auto;font:0.8rem/1.5 system-ui,sans-serif;color:#1F3A5F}' +
      '#op-status button{font:0.8rem/1.5 system-ui,sans-serif!important;color:#1F3A5F!important;background:#fff;border:1px solid #1F3A5F;border-radius:12px;padding:2px 12px;cursor:pointer;white-space:nowrap}' +
      '#op-who{font-weight:600;white-space:nowrap}' +
      '#op-notice{color:#7A4E00}#op-notice:empty{display:none}' +
      // Light green on the navy bar, where dark text can't be read.
      ':root:is(.sh-personal,.sh-public) #op-status:not(.op-floating) #op-who{color:#A8E6B8}' +
      ':root:is(.sh-personal,.sh-public) #op-status:not(.op-floating) #op-notice{color:#FFE9A8}' +
      '#op-status.op-floating{position:fixed;top:8px;right:12px;z-index:1002;background:#fff;border:1px solid #DCE0D9;border-radius:14px;padding:4px 10px}' +
      '#op-dialog{position:fixed;inset:0;z-index:3000;background:rgba(15,25,40,.6);display:flex;align-items:center;justify-content:center;padding:16px;font:0.92rem/1.55 system-ui,sans-serif}' +
      '#op-dialog form{background:#fff;color:#1F2328;border-radius:12px;padding:22px 24px;width:100%;max-width:380px;box-shadow:0 20px 60px -20px #000}' +
      '#op-dialog h2{margin:0 0 6px;font-size:1.15rem}#op-dialog label{display:block;margin:12px 0 4px;font-weight:600}' +
      '#op-dialog select,#op-dialog input{width:100%;box-sizing:border-box;font:inherit;padding:8px;border:1px solid #8C959F;border-radius:6px}' +
      '#op-dialog .op-row{display:flex;gap:10px;margin-top:16px;flex-wrap:wrap}' +
      '#op-dialog button{font:inherit;padding:8px 16px;border-radius:8px;border:1px solid #1F3A5F;background:#fff;color:#1F3A5F;cursor:pointer}' +
      '#op-dialog [hidden]{display:none}' +
      '#op-dialog button.op-forgot{border:0;padding:0;margin:10px 0 0;background:none;color:#1F3A5F;text-decoration:underline;font-size:0.85rem;cursor:pointer}' +
      '#op-dialog label.op-show{display:flex;align-items:center;gap:6px;margin:8px 0 0;font-weight:400;cursor:pointer}#op-dialog .op-show input{width:auto;margin:0}' +
      '#op-dialog .op-terms{margin:14px 0 0;font-size:0.86rem}#op-dialog .op-terms p{margin:0 0 6px;color:#57606A}#op-dialog .op-terms a{color:#1F3A5F}#op-dialog .op-agreed{color:#1A7F37}' +
      '#op-dialog label.op-agree{display:flex;align-items:flex-start;gap:6px;margin:0;font-weight:400;cursor:pointer}#op-dialog .op-agree input{width:auto;margin:3px 0 0}#op-dialog label.op-agree[hidden]{display:none}' +
      '#op-dialog .op-terms.need label{color:#A40E26}' +
      '#op-dialog button[type=submit]{background:#1F3A5F;color:#fff}#op-dialog .op-error{color:#A40E26;margin:10px 0 0}#op-dialog small{display:block;margin-top:12px;color:#57606A}' +
      '@media print{#op-status{display:none}}' +
      (op ? '' : scoped('html.op-locked', LOCKED) + '{display:none !important}') +
      scoped('html.op-moderator', ADMIN_ONLY) + '{display:none !important}' +
      // Controls tagged with who created their record show only to that
      // moderator. (Saving is still refused if one is reached another way.)
      (op && op.role === 'moderator' ? 'html.op-moderator [data-owner]:not([data-owner="' + op.id.replace(/["\\]/g, '') + '"]){display:none !important}' : '') });
    document.head.appendChild(style);
    document.documentElement.classList.add(!op ? 'op-locked' : op.role === 'admin' ? 'op-admin' : 'op-moderator');

    var bar = el('div', { id: 'op-status', role: 'status' });
    bar.appendChild(el('span', { id: 'op-notice' }));
    if (op) {
      bar.appendChild(el('span', { id: 'op-who', text: 'Logged in: ' + op.name, title: op.role === 'admin' ? 'Admin' : 'Moderator' }));
      if (op.role === 'moderator') bar.appendChild(el('button', { type: 'button', id: 'op-send', text: 'Send my changes', onclick: sendChanges }));
      bar.appendChild(el('button', { type: 'button', id: 'op-logout', text: 'Log out', onclick: logOut }));
    } else {
      bar.appendChild(el('span', { id: 'op-who', text: 'Viewing only' }));
      bar.appendChild(el('button', { type: 'button', id: 'op-login', text: 'Log in to edit', onclick: openDialog }));
    }
    // It sits at the right of the page's header: the home page's, or the
    // shared toolbar's. That toolbar may be drawn a moment later.
    function place() {
      var header = document.querySelector('.topbar .topbar-right') || document.getElementById('sh-toolbar');
      bar.classList.toggle('op-floating', !header);
      if (header) { if (bar.parentNode !== header) header.appendChild(bar); }
      else if (!bar.parentNode) document.body.appendChild(bar);
    }
    place();
    document.addEventListener('DOMContentLoaded', place);
    root.addEventListener('load', place);
    setTimeout(place, 800);

    var viewOnly = false;
    try { viewOnly = root.sessionStorage.getItem('storyhold-view-only') === '1'; } catch (e) { /* ask */ }
    // The Terms of Use page opens without asking: the Log in box links to it.
    var readingTerms = /\/terms\.html$/.test(root.location.pathname);
    if (!op && !viewOnly && !readingTerms) openDialog();
  }

  // The Storyhold folder, as other pages remember it.
  function rememberedFolder() {
    return new Promise(function (ok) {
      var open = root.indexedDB.open('forebears-fs', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('handles'); };
      open.onerror = function () { ok(null); };
      open.onsuccess = function () {
        try {
          var get = open.result.transaction('handles', 'readonly').objectStore('handles').get('root');
          get.onsuccess = function () { ok(get.result || null); };
          get.onerror = function () { ok(null); };
        } catch (e) { ok(null); }
      };
    });
  }
  function rememberFolder(handle) {
    var open = root.indexedDB.open('forebears-fs', 1);
    open.onupgradeneeded = function () { open.result.createObjectStore('handles'); };
    open.onsuccess = function () { open.result.transaction('handles', 'readwrite').objectStore('handles').put(handle, 'root'); };
  }
  // The folder being served, with permission to write. Must be called from
  // a click: the browser only asks for permission then.
  async function folder() {
    var handle = await rememberedFolder();
    if (handle && (await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') handle = null;
    if (handle && !(await sameCopy(handle))) handle = null;
    if (!handle) {
      handle = await root.showDirectoryPicker({ mode: 'readwrite' });
      if (!(await sameCopy(handle))) throw new Error('That isn’t this Storyhold folder. Choose the folder you started Storyhold from.');
      rememberFolder(handle);
    }
    return handle;
  }
  async function sameCopy(handle) {
    try {
      var text = await (await (await handle.getFileHandle('operators.json')).getFile()).text();
      return JSON.parse(text).copy_id === config.copy_id;
    } catch (e) { return false; }
  }

  async function savePasscode(id, passcode) {
    var dir = await folder();
    var fh = await dir.getFileHandle('operators.json');
    var onDisk = JSON.parse(await (await fh.getFile()).text());
    var operator = find(onDisk, id);
    if (!operator) throw new Error('That operator isn’t in operators.json.');
    if (operator.hash) throw new Error('A passcode was already chosen. Reload the page.');
    operator.salt = randomHex(16);
    operator.hash = await hashPasscode(passcode, operator.salt);
    writingPasscode = true;
    try {
      var out = await fh.createWritable();
      await out.write(JSON.stringify(onDisk, null, 2) + '\n');
      await out.close();
    } finally { writingPasscode = false; }
    config = onDisk;
  }

  // Forgot passcode: whoever can pick this Storyhold folder may clear a
  // passcode and choose a new one. The folder is the real key (the passcode
  // isn't a lock), so it is always picked again here, never taken from memory.
  async function clearPasscode(id) {
    var dir = await root.showDirectoryPicker({ mode: 'readwrite' });
    if (!(await sameCopy(dir))) throw new Error('That isn’t this Storyhold folder. Choose the folder you started Storyhold from. Nothing was changed.');
    rememberFolder(dir);
    var fh = await dir.getFileHandle('operators.json');
    var onDisk = JSON.parse(await (await fh.getFile()).text());
    var operator = find(onDisk, id);
    if (!operator) throw new Error('That operator isn’t in operators.json.');
    operator.salt = '';
    operator.hash = '';
    writingPasscode = true;
    try {
      var out = await fh.createWritable();
      await out.write(JSON.stringify(onDisk, null, 2) + '\n');
      await out.close();
    } finally { writingPasscode = false; }
    config = onDisk;
  }

  var TERMS_VERSION = '2026-12-11', TERMS_KEY = 'storyhold-terms-agreed';
  function termsAgreed(id) {
    try { return (JSON.parse(root.localStorage.getItem(TERMS_KEY)) || {})[id] === TERMS_VERSION; } catch (e) { return false; }
  }
  function rememberTerms(id) {
    try {
      var all = JSON.parse(root.localStorage.getItem(TERMS_KEY)) || {};
      all[id] = TERMS_VERSION;
      root.localStorage.setItem(TERMS_KEY, JSON.stringify(all));
    } catch (e) { /* asked again next time */ }
  }

  function openDialog() {
    if (!config || document.getElementById('op-dialog')) return;
    var select = el('select', { id: 'op-select' }, config.operators.map(function (o) {
      return el('option', { value: o.id, text: o.name + ' (' + o.role + ')' });
    }));
    var pass = el('input', { id: 'op-pass', type: 'password', autocomplete: 'current-password' });
    var again = el('input', { id: 'op-again', type: 'password', autocomplete: 'new-password' });
    var againLabel = el('label', { for: 'op-again', text: 'Type it once more' });
    // Show passcode: shows what's typed in both boxes, to check it.
    var show = el('input', { type: 'checkbox', id: 'op-show' });
    show.addEventListener('change', function () { pass.type = again.type = show.checked ? 'text' : 'password'; });
    var showLabel = el('label', { class: 'op-show', for: 'op-show' }, [show, document.createTextNode('Show passcode')]);
    var forgot = el('button', { type: 'button', class: 'op-forgot', text: 'Forgot passcode?' });
    var hint = el('p', { id: 'op-hint' });
    // Terms of Use (terms.html, Dec 11, 2026): each person ticks "I agree"
    // once on this computer; it's remembered per person and terms version.
    var agree = el('input', { type: 'checkbox', id: 'op-agree' });
    var termsLink = el('a', { href: ROOT + 'terms.html', target: '_blank', rel: 'noopener', text: 'Terms of Use' });
    var agreeLabel = el('label', { class: 'op-agree', for: 'op-agree' }, [agree, document.createTextNode('I have read and agree to the Storyhold Terms of Use.')]);
    var agreedNote = el('span', { class: 'op-agreed', text: ' ✓ You’ve agreed' });
    var terms = el('div', { class: 'op-terms' }, [el('p', {}, [termsLink, agreedNote]), agreeLabel]);
    agree.addEventListener('change', function () { if (agree.checked) terms.classList.remove('need'); });
    var error = el('p', { class: 'op-error', role: 'alert' });
    function fresh() { var o = find(config, select.value); return !!o && !o.hash; }
    function sync() {
      var first = fresh();
      againLabel.hidden = again.hidden = !first;
      forgot.hidden = first;
      // The Terms link always shows; the box only until this person agrees.
      var done = termsAgreed(select.value);
      agreeLabel.hidden = done;
      agreedNote.hidden = !done;
      terms.classList.remove('need');
      hint.textContent = first ? 'First time: choose a passcode (6 characters or more). You may be asked to pick your Storyhold folder.' : '';
      error.textContent = '';
    }
    select.addEventListener('change', sync);
    forgot.addEventListener('click', async function () {
      error.textContent = '';
      if (!root.showDirectoryPicker) { error.textContent = 'This browser can’t open your Storyhold folder. Use Chrome or Edge on a computer.'; return; }
      try {
        await clearPasscode(select.value);
        pass.value = again.value = '';
        sync();
        hint.textContent = 'Your passcode was cleared. Choose a new one (6 characters or more), type it twice, then Log in.';
        pass.focus();
      } catch (err) {
        error.textContent = err && err.name === 'AbortError' ? 'No folder was chosen. Nothing was changed.' : (err && err.message) || String(err);
      }
    });
    var form = el('form', {}, [
      el('h2', { text: 'Log in' }),
      el('label', { for: 'op-select', text: 'Your name' }), select,
      el('label', { for: 'op-pass', text: 'Passcode' }), pass,
      againLabel, again, showLabel, forgot, hint, terms, error,
      el('div', { class: 'op-row' }, [
        el('button', { type: 'submit', text: 'Log in' }),
        el('button', { type: 'button', text: 'See an example', onclick: function () {
          try { root.sessionStorage.setItem('storyhold-view-only', '1'); } catch (e) { /* ask again */ }
          dialog.remove();
        } })
      ])
    ]);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      error.textContent = '';
      try {
        if (!agreeLabel.hidden && !agree.checked) {
          terms.classList.add('need');
          throw new Error('Please tick the box to agree to the Terms of Use.');
        }
        if (fresh()) {
          if (pass.value.length < 6) throw new Error('Use at least 6 characters.');
          if (pass.value !== again.value) throw new Error('The two don’t match.');
          await savePasscode(select.value, pass.value);
        } else if (!(await checkPasscode(find(config, select.value), pass.value))) {
          throw new Error('That passcode isn’t right.');
        }
        if (!agreeLabel.hidden) rememberTerms(select.value);
        startSession(select.value);
        // Logged in from the Terms of Use page: go to the main page instead.
        if (/\/terms\.html$/.test(root.location.pathname)) root.location.href = ROOT;
        else root.location.reload();
      } catch (err) {
        error.textContent = err && err.name === 'AbortError' ? 'No folder was chosen.' : (err && err.message) || String(err);
      }
    });
    var dialog = el('div', { id: 'op-dialog', role: 'dialog', 'aria-modal': 'true' }, [form]);
    document.body.appendChild(dialog);
    sync();
    pass.focus();
  }

  function loadScript(src) {
    if (document.querySelector('script[data-op-src="' + src + '"]')) return Promise.resolve();
    return new Promise(function (ok, fail) {
      var s = el('script', { src: ROOT + src, 'data-op-src': src });
      s.onload = ok; s.onerror = function () { fail(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function sendChanges() {
    var button = document.getElementById('op-send');
    button.disabled = true;
    try {
      var dir = await folder();
      if (!root.StoryholdRecords) await loadScript('assets/records.js');
      if (!root.JSZip) await loadScript('assets/vendor/jszip.min.js');
      await loadScript('assets/change-package.js');
      var result = await root.StoryholdChanges.build(dir, current(), root.JSZip, { compress: root.StoryholdChanges.compressPicture });
      if (!result.manifest.items.length) { notice('There is nothing new to send.'); return; }
      var link = el('a', { href: URL.createObjectURL(await result.zip.generateAsync({ type: 'blob' })), download: result.name });
      document.body.appendChild(link); link.click(); link.remove();
      var message = 'Saved ' + result.name + ' to your Downloads: ' + result.manifest.items.length + ' change(s). Email or share that file with ' + (config.send_to || 'the admin') + '.';
      if (result.manifest.warnings.length) message += '\n\nNot included:\n• ' + result.manifest.warnings.join('\n• ');
      root.alert(message);
      notice('Saved ' + result.name);
    } catch (e) {
      console.error(e);
      notice(e && e.name === 'AbortError' ? 'No folder was chosen.' : 'Could not prepare your changes: ' + ((e && e.message) || e));
    } finally { button.disabled = false; }
  }

  api.folder = folder;
  api.openDialog = openDialog;
  return api;
});
