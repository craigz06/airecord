// folder-chooser.js: choose which Storyhold folder storyhold.net opens
// (Dec 15, 2026). One person may keep several Storyholds (projects,
// family members), so "Open a Storyhold folder", "Switch folder" and the
// "Welcome back" screen all show the same small chooser:
//
//   Open "<last used folder>"      the main button, already selected
//   Recent folders (up to 5)       one click each, with Forget
//   Choose a different folder…     Chrome's folder picker
//   Start a new Storyhold in a new folder…
//
// The folder in use is the browser's remembered handle (IndexedDB
// 'forebears-fs' / 'handles' / 'root'): the background helper
// (web-app/sw.js) reads every Storyhold file from it, so changing it
// changes which Storyhold every page shows. The recent list is kept
// beside it under 'recent'. Forget only takes a folder off the list; it
// never touches the folder or its files.
//
// A folder counts as a Storyhold when it has storyhold-app.json (the
// marker lifeline.html writes). An empty folder starts a new Storyhold
// (lifeline.html's start screen takes over). A folder with other files
// and no marker is turned away, as lifeline.html does.
//
// Naming rule (Dec 15, 2026): a Storyhold folder the website opens is
// named "!Name" (e.g. "!Craig"); program copies, templates, tests and backups
// are lowercase "storyhold-…". The marker file is still the real test;
// the name is so a person can tell at a glance.
(function (root) {
  'use strict';
  var DB = 'forebears-fs', STORE = 'handles', ROOT_KEY = 'root', RECENT_KEY = 'recent', MAX_RECENT = 5;

  function db() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function get(key) {
    return db().then(function (d) {
      return new Promise(function (resolve) {
        try {
          var r = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
          r.onsuccess = function () { d.close(); resolve(r.result == null ? null : r.result); };
          r.onerror = function () { d.close(); resolve(null); };
        } catch (e) { d.close(); resolve(null); }
      });
    }).catch(function () { return null; });
  }
  function put(pairs) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var tx = d.transaction(STORE, 'readwrite');
        pairs.forEach(function (p) { tx.objectStore(STORE).put(p[1], p[0]); });
        tx.oncomplete = function () { d.close(); resolve(); };
        tx.onerror = function () { d.close(); reject(tx.error); };
      });
    });
  }
  async function same(a, b) {
    if (!a || !b) return false;
    try { return await a.isSameEntry(b); } catch (e) { return false; }
  }
  async function withoutHandle(list, handle) {
    var out = [];
    for (var i = 0; i < list.length; i++) if (!(await same(list[i].handle, handle))) out.push(list[i]);
    return out;
  }

  // The folder in use, and the recent list (newest first). The folder in
  // use is always on the list, even if it was remembered before the list
  // existed.
  function current() { return get(ROOT_KEY); }
  // A remembered folder that was since moved, renamed or deleted can't be
  // read any more. Only checkable while Chrome still allows reading it.
  async function isGone(handle) {
    try {
      if ((await handle.queryPermission({ mode: 'read' })) !== 'granted') return false;
      for await (var k of handle.keys()) { void k; break; }
      return false;
    } catch (e) { return !!e && (e.name === 'NotFoundError' || e.name === 'InvalidStateError'); }
  }
  async function recent() {
    var stored = (await get(RECENT_KEY)) || [];
    var list = [], dropped = false;
    for (var j = 0; j < stored.length; j++) {
      var r = stored[j];
      if (!r || !r.handle || r.handle.kind !== 'directory') { dropped = true; continue; }
      if (await isGone(r.handle)) { dropped = true; continue; }   // moved, renamed or deleted: off the list
      list.push(r);
    }
    if (dropped) { try { await put([[RECENT_KEY, list]]); } catch (e) { /* the list is a convenience */ } }
    // The folder in use always comes first: it is the main button.
    var cur = await current();
    if (cur) {
      var mine = null, others = [];
      for (var i = 0; i < list.length; i++) { if (!mine && await same(list[i].handle, cur)) mine = list[i]; else others.push(list[i]); }
      list = [mine || { handle: cur, name: cur.name, used: '' }].concat(others);
    }
    return list.slice(0, MAX_RECENT);
  }
  // Make a folder the one in use, and put it first on the list.
  async function remember(handle) {
    var list = await withoutHandle((await get(RECENT_KEY)) || [], handle);
    list.unshift({ handle: handle, name: handle.name, used: new Date().toISOString() });
    await put([[ROOT_KEY, handle], [RECENT_KEY, list.slice(0, MAX_RECENT)]]);
  }
  // Only to the list: keeps a folder chosen elsewhere (lifeline.html's
  // start screen) on it without changing anything else.
  async function addRecent(handle) {
    try {
      var list = await withoutHandle((await get(RECENT_KEY)) || [], handle);
      list.unshift({ handle: handle, name: handle.name, used: new Date().toISOString() });
      await put([[RECENT_KEY, list.slice(0, MAX_RECENT)]]);
    } catch (e) { /* the list is a convenience; never block on it */ }
  }
  async function forget(handle) {
    var list = await withoutHandle((await get(RECENT_KEY)) || [], handle);
    await put([[RECENT_KEY, list]]);
  }

  // 'storyhold' (has storyhold-app.json), 'empty', or 'other' (with up to
  // three of its file names, for the message).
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
  // What kind of folder it is: the shared check (assets/folder-check.js).
  async function kindOf(handle) {
    return (await folderCheck()).inspect(handle);
  }

  // ---- the chooser ----
  var CSS = ''
    + '.shf-back{position:fixed;inset:0;z-index:100001;background:rgba(31,35,40,0.45);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Lora,Georgia,serif;color:#1F2328}'
    + '.shf-card{background:#fff;border:1px solid #DCE0D9;border-radius:12px;box-shadow:0 1px 0 rgba(31,35,40,0.06),0 8px 24px -12px rgba(31,35,40,0.35);padding:20px 22px;width:100%;max-width:440px;max-height:90vh;overflow:auto;text-align:left}'
    + '.shf-card h2{font-family:Fraunces,serif;font-size:1.2rem;margin:0 0 6px}'
    + '.shf-card p{font-size:0.88rem;color:#57606A;line-height:1.5;margin:0 0 12px}'
    + '.shf-main{display:block;width:100%;font-family:inherit;font-size:0.95rem;padding:10px 18px;border-radius:16px;border:0;background:#1A7F37;color:#fff;cursor:pointer;text-align:left}'
    + '.shf-main:hover{background:#146C2E}.shf-main:focus-visible,.shf-btn:focus-visible,.shf-link:focus-visible{outline:2px solid #1F3557;outline-offset:2px}'
    + '.shf-main small{display:block;font-size:0.72rem;opacity:0.85;margin-top:2px}'
    + '.shf-label{font-family:"JetBrains Mono",monospace;font-size:0.66rem;letter-spacing:0.1em;text-transform:uppercase;color:#57606A;margin:16px 0 6px}'
    + '.shf-row{display:flex;align-items:center;gap:8px;margin:0 0 6px}'
    + '.shf-btn{flex:1 1 auto;min-width:0;font-family:inherit;font-size:0.85rem;padding:7px 14px;border-radius:6px;border:1px solid #BCDBFF;background:#fff;color:#1F3557;cursor:pointer;text-align:left;overflow-wrap:anywhere}'
    + '.shf-btn:hover{border-color:#A6CDFB;background:#F3F8FF}'
    + '.shf-link{background:none;border:0;padding:2px 4px;font-family:inherit;font-size:0.78rem;color:#57606A;text-decoration:underline;cursor:pointer}'
    + '.shf-link:hover{color:#1F2328}'
    + '.shf-err{color:#CF222E;font-size:0.85rem;line-height:1.5;margin:10px 0 0}'
    + '.shf-foot{display:flex;justify-content:flex-end;margin-top:14px}';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    return 'last opened ' + d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  // Resolves with { handle, kind } once a folder is open (permission given,
  // checked, remembered), or null if the person cancels.
  // opts.title: heading. opts.allowNew: show "Start a new Storyhold…"
  // (default true).
  function choose(opts) {
    opts = opts || {};
    if (!('showDirectoryPicker' in root)) return Promise.reject(new Error('Storyhold needs Chrome or Edge on a computer to open a folder.'));
    return new Promise(function (resolve) {
      if (!document.getElementById('shf-css')) { var st = el('style'); st.id = 'shf-css'; st.textContent = CSS; document.head.appendChild(st); }
      var back = el('div', 'shf-back'); back.setAttribute('role', 'dialog'); back.setAttribute('aria-modal', 'true'); back.setAttribute('aria-labelledby', 'shf-title');
      var card = el('div', 'shf-card'); back.appendChild(card);
      var err = el('p', 'shf-err'); err.setAttribute('role', 'alert');
      var before = document.activeElement;
      function close(result) {
        back.remove(); document.removeEventListener('keydown', onKey, true);
        if (before && before.focus) try { before.focus(); } catch (e) {}
        resolve(result);
      }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(null); } }
      document.addEventListener('keydown', onKey, true);
      back.addEventListener('click', function (e) { if (e.target === back) close(null); });

      // Open one folder: ask Chrome first (this click is the gesture it
      // needs), then check it, then make it the folder in use.
      async function open(handle, mustBeEmpty) {
        err.textContent = '';
        try {
          var perm = await handle.queryPermission({ mode: 'readwrite' });
          if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'readwrite' });
          if (perm !== 'granted') { err.textContent = 'Chrome didn’t allow Storyhold to open “' + handle.name + '”. Try again and choose Allow (or “Edit files”).'; return; }
          var FC = await folderCheck();
          var k = await FC.inspect(handle);
          var bad = FC.problem(k, handle.name, mustBeEmpty ? 'new' : 'open');
          if (bad) { err.textContent = bad; return; }
          // A Storyhold whose people/index.json is missing: rebuild it.
          if (k.kind === 'storyhold' && k.people && !k.hasIndex) {
            try { await FC.rebuildIndex(handle); } catch (e2) { console.warn('Could not rebuild people/index.json', e2); }
          }
          await remember(handle);
          close({ handle: handle, kind: k.kind });
        } catch (e) {
          if (e && (e.name === 'NotFoundError' || e.name === 'InvalidStateError')) {
            // It was moved, renamed or deleted: take it off the list.
            try { await forget(handle); draw(await recent()); } catch (e3) { /* keep the message */ }
            err.textContent = '“' + handle.name + '” was moved, renamed or deleted, so it was taken off the list. If you renamed it, choose it again with “Choose a different folder…”.';
            return;
          }
          err.textContent = 'That folder couldn’t be opened: ' + (e && e.message || e);
        }
      }
      async function pick(mustBeEmpty) {
        var h;
        // Storyhold folders live on the Desktop (features page, Dec 17, 2026).
        try { h = await root.showDirectoryPicker({ mode: 'readwrite', startIn: 'desktop' }); }
        catch (e) {
          if (!e || e.name !== 'AbortError') err.textContent = 'The folder picker didn’t open: ' + (e && e.message || e);
          // Cancelled, often after Chrome's "contains system files" refusal,
          // which is what happens when the Desktop itself is chosen.
          else if (opts.want && wantPick) err.textContent = 'Chrome can’t open the whole Desktop (“contains system files”). Try again: in Chrome’s window, click once on “' + opts.want + '” so it is highlighted, then click Select.';
          return;
        }
        // The account's own folder (opts.want): only a folder of that name.
        if (opts.want && wantPick && h.name !== opts.want) {
          err.textContent = 'That folder is named “' + h.name + '”, not “' + opts.want + '”. Choose “' + opts.want + '” (make it on your desktop first if it isn’t there yet).';
          return;
        }
        await open(h, mustBeEmpty);
      }
      var wantPick = false;

      function draw(list) {
        card.innerHTML = '';
        var h2 = el('h2', null, opts.title || 'Open a Storyhold'); h2.id = 'shf-title'; card.appendChild(h2);
        // The account's folder name (signin.html, Dec 17, 2026) comes first,
        // whichever folder this browser used last.
        if (opts.want) {
          var mine = null;
          list = list.filter(function (r) { if (!mine && r.name === opts.want) { mine = r; return false; } return true; });
          card.appendChild(el('p', null, 'Your folder is “' + opts.want + '”. Open it, or another Storyhold below.'));
          var wb = el('button', 'shf-main'); wb.type = 'button';
          wb.appendChild(document.createTextNode('Open “' + opts.want + '”'));
          wb.appendChild(el('small', null, mine ? 'Your folder' + (when(mine.used) ? ' · ' + when(mine.used) : '') : 'First time on this computer: in the window Chrome opens, click once on “' + opts.want + '” so it is highlighted, then click Select. (Not the Desktop itself: Chrome won’t open it.) After this, one click opens it.'));
          wb.addEventListener('click', function () {
            if (mine) { open(mine.handle); return; }
            wantPick = true; pick(false).then(function () { wantPick = false; });
          });
          card.appendChild(wb);
          list = [null].concat(list);
        } else {
          card.appendChild(el('p', null, 'Your Storyholds are folders on this computer whose names start with “!”, like “!Craig”. Open the one you used last, or another one.'));
        }
        var first = list[0];
        if (first) {
          var main = el('button', 'shf-main'); main.type = 'button';
          main.appendChild(document.createTextNode('Open “' + first.name + '”'));
          main.appendChild(el('small', null, 'Last used' + (when(first.used) ? ' · ' + when(first.used) : '')));
          main.addEventListener('click', function () { open(first.handle); });
          card.appendChild(main);
        }
        var rest = list.slice(1).filter(Boolean);
        if (rest.length || first) {
          if (rest.length) card.appendChild(el('div', 'shf-label', 'Recent folders'));
          rest.forEach(function (r) {
            var row = el('div', 'shf-row');
            var b = el('button', 'shf-btn', r.name); b.type = 'button'; b.title = when(r.used) || r.name;
            b.addEventListener('click', function () { open(r.handle); });
            var f = el('button', 'shf-link', 'Forget'); f.type = 'button';
            f.title = 'Take “' + r.name + '” off this list. The folder and its files stay as they are.';
            f.setAttribute('aria-label', 'Forget ' + r.name + ' (the folder is not changed)');
            f.addEventListener('click', async function () { await forget(r.handle); draw(await recent()); });
            row.appendChild(b); row.appendChild(f); card.appendChild(row);
          });
        }
        card.appendChild(el('div', 'shf-label', 'Somewhere else'));
        var other = el('button', 'shf-btn', 'Choose a different folder…'); other.type = 'button';
        other.addEventListener('click', function () { pick(false); });
        var r1 = el('div', 'shf-row'); r1.appendChild(other); card.appendChild(r1);
        if (opts.allowNew !== false) {
          var nw = el('button', 'shf-btn', 'Start a new Storyhold in a new folder…'); nw.type = 'button';
          nw.title = 'Make a new, empty folder first (on your Desktop, say) named “!” and your name (like “!Pat Smith”), then choose it here.';
          nw.addEventListener('click', function () { pick(true); });
          var r2 = el('div', 'shf-row'); r2.appendChild(nw); card.appendChild(r2);
        }
        card.appendChild(err);
        var foot = el('div', 'shf-foot');
        var cancel = el('button', 'shf-link', 'Cancel'); cancel.type = 'button';
        cancel.addEventListener('click', function () { close(null); });
        foot.appendChild(cancel); card.appendChild(foot);
        var focus = card.querySelector('.shf-main') || other;
        setTimeout(function () { focus.focus(); }, 0);
      }

      recent().then(function (list) { document.body.appendChild(back); draw(list); });
    });
  }

  // Open a remembered folder without the chooser. False if anything is in
  // the way (permission refused, folder moved, not a Storyhold): the
  // chooser then explains.
  async function openDirect(handle) {
    try {
      var perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') return false;
      var FC = await folderCheck();
      var k = await FC.inspect(handle);
      if (FC.problem(k, handle.name, 'open')) return false;
      await remember(handle);
      return true;
    } catch (e) { return false; }
  }

  // Links marked data-open-storyhold ("Open a Storyhold folder" on signin.html
  // and account.html) show the chooser first when this browser has opened
  // a Storyhold before; with none, they go straight on to the start screen,
  // which explains how to make and choose a folder.
  function wire() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-open-storyhold]').forEach(function (a) {
      if (a.__shf) return; a.__shf = true;
      a.addEventListener('click', async function (e) {
        if (!('showDirectoryPicker' in root) || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        var href = a.href;
        var list = await recent();
        var want = a.getAttribute('data-folder-name') || '';
        if (!list.length && !want) { location.href = href; return; }
        // The account's folder, opened here before: straight to the main
        // screen, no chooser. This click lets Chrome ask for permission.
        if (want) {
          var known = list.filter(function (r) { return r.name === want; })[0];
          if (known && await openDirect(known.handle)) { location.href = href; return; }
        }
        try { if (await choose({ title: 'Open a Storyhold folder', want: want })) location.href = href; }
        catch (err) { location.href = href; }
      });
    });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  }

  root.StoryholdFolders = { choose: choose, current: current, recent: recent, remember: remember, addRecent: addRecent, forget: forget, kindOf: kindOf, wire: wire };
})(typeof self !== 'undefined' ? self : this);
