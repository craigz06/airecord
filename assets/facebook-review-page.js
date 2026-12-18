// "Run Facebook review" on the Import/Export page (lifeline.html): the same
// review as `node tools/facebook-review.js`, run in the browser through the
// connected Storyhold folder, so no Terminal is needed.
//
// It looks for the Facebook download in facebook-data-craig/ inside the
// Storyhold folder, builds the two checklists with
// assets/facebook-review-core.js and saves them into that folder
// (review-list.md and photo-text-review.md), keeping boxes already ticked.
//
// StoryholdFacebookReviewPage.run(rootHandle) resolves to
// { ok, text } for the status line under the button. importFolder copies
// a picked download in; status says what the folder holds now.
(function () {
  'use strict';
  var EXPORT_FOLDER = 'facebook-data-craig';
  var core = window.StoryholdFacebookReview;

  async function subdir(dir, name) {
    try { return await dir.getDirectoryHandle(name); } catch (e) { return null; }
  }
  async function readText(dir, name) {
    try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (e) { return null; }
  }
  async function names(dir, kind) {
    var out = [];
    for await (var entry of dir.values()) if (entry.kind === kind) out.push(entry.name);
    return out.sort(function (a, b) { return a.localeCompare(b); });
  }

  // Every folder under dir (a few levels down) that holds
  // your_facebook_activity/posts/your_posts_*.json, by path.
  async function findExportRoots(dir, pathSoFar, depth, out) {
    var activity = await subdir(dir, 'your_facebook_activity');
    var posts = activity && await subdir(activity, 'posts');
    if (posts && (await names(posts, 'file')).some(core.isPostsFile)) out.push({ path: pathSoFar, posts: posts, dir: dir });
    if (depth >= 3) return out;
    for (var name of await names(dir, 'directory')) {
      if (name === 'your_facebook_activity') continue;
      await findExportRoots(await dir.getDirectoryHandle(name), pathSoFar ? pathSoFar + '/' + name : name, depth + 1, out);
    }
    return out;
  }

  async function loadRecords(root) {
    var out = [];
    for (var folder of ['stories', 'observations']) {
      var dir = await subdir(root, folder);
      if (!dir) continue;
      for (var file of await names(dir, 'file')) {
        if (!file.endsWith('.json') || file === 'index.json') continue;
        try { out.push({ folder: folder, file: file, record: JSON.parse(await readText(dir, file)) }); } catch (e) { /* unreadable: skip */ }
      }
    }
    return out;
  }

  async function writeText(dir, name, text) {
    var w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }

  // The newest Facebook download in facebook-data-craig, read: its posts,
  // albums and videos, and the Storyhold stories and observations.
  // Resolves to { ok:false, text } or { ok:true, exportDir, dir, posts, albums, videos, records }.
  async function load(root) {
    if (!core) return { ok: false, text: 'The review code did not load. Reload the page and try again.' };
    if (!root) return { ok: false, text: 'Connect your Storyhold folder first (top right).' };

    var exportDir = await subdir(root, EXPORT_FOLDER);
    if (!exportDir) {
      return { ok: false, text: 'No Facebook download found. Put it in a folder named ' + EXPORT_FOLDER +
        ' inside your Storyhold folder, then click again.' };
    }
    var roots = await findExportRoots(exportDir, '', 0, []);
    if (!roots.length) {
      return { ok: false, text: 'The ' + EXPORT_FOLDER + ' folder has no Facebook posts in it (your_posts_….json). ' +
        'Download your Facebook information in JSON format, not HTML, and unzip it there.' };
    }
    // Several downloads side by side: Facebook names them by date, so the
    // last by name is the newest.
    roots.sort(function (a, b) { return a.path.localeCompare(b.path); });
    var posts = roots[roots.length - 1].posts;

    var postFiles = [];
    for (var f of (await names(posts, 'file')).filter(core.isPostsFile)) postFiles.push(core.parseExportJSON(await readText(posts, f)));
    var albums = [];
    var albumDir = await subdir(posts, 'album');
    if (albumDir) {
      for (var a of (await names(albumDir, 'file')).filter(function (n) { return n.endsWith('.json'); })) {
        albums.push(core.albumFrom(a, core.parseExportJSON(await readText(albumDir, a))));
      }
    }
    var videosText = await readText(posts, 'your_videos.json');
    return {
      ok: true, exportDir: exportDir, dir: roots[roots.length - 1].dir,
      posts: core.postsFrom(postFiles), albums: albums,
      videos: videosText ? core.videosFrom(core.parseExportJSON(videosText)) : [],
      records: await loadRecords(root)
    };
  }

  async function run(root) {
    var d = await load(root);
    if (!d.ok) return d;
    var exportDir = d.exportDir;
    var out = core.build({
      posts: d.posts,
      albums: d.albums,
      videos: d.videos,
      records: d.records,
      oldReview: await readText(exportDir, 'review-list.md'),
      oldPhotoText: await readText(exportDir, 'photo-text-review.md')
    });
    await writeText(exportDir, 'review-list.md', out.review);
    await writeText(exportDir, 'photo-text-review.md', out.photoText);

    var c = out.counts;
    var text = 'Saved review-list.md and photo-text-review.md in ' + EXPORT_FOLDER + '. ' +
      c['Political Musings'] + ' political, ' + c['Personal writing'] + ' personal, ' +
      c['Photo albums'] + ' albums, ' + c['Angry Old Man videos'] + ' Angry Old Man videos, ' +
      c['Photo-text posts'] + ' photo posts. ' +
      (out.skipped ? out.skipped + ' already in Storyhold were left out. ' : '') +
      (out.ticks ? (out.ticks - out.dropped.length) + ' ticked boxes kept.' : '');
    return { ok: true, text: text.trim() };
  }

  // "Import Facebook data": copy an unzipped Facebook download (a folder
  // the owner picks) into facebook-data-craig/<its name>.
  // onProgress(filesCopied) is called as it goes.
  async function copyDir(from, to, onFile) {
    for await (var entry of from.values()) {
      if (entry.name.charAt(0) === '.') continue;
      if (entry.kind === 'directory') {
        await copyDir(entry, await to.getDirectoryHandle(entry.name, { create: true }), onFile);
      } else {
        var file = await entry.getFile();
        var w = await (await to.getFileHandle(entry.name, { create: true })).createWritable();
        await file.stream().pipeTo(w);
        onFile();
      }
    }
  }
  async function importFolder(root, picked, onProgress) {
    if (!root) return { ok: false, text: 'Connect your Storyhold folder first (top right).' };
    if (picked.name === EXPORT_FOLDER) return { ok: false, text: 'That is the ' + EXPORT_FOLDER + ' folder itself. Pick the Facebook download instead.' };
    if (!(await findExportRoots(picked, '', 0, [])).length) {
      return { ok: false, text: '"' + picked.name + '" has no Facebook posts in it (your_posts_….json). ' +
        'Pick the unzipped download, in JSON format, not HTML.' };
    }
    var exportDir = await root.getDirectoryHandle(EXPORT_FOLDER, { create: true });
    var n = 0;
    await copyDir(picked, await exportDir.getDirectoryHandle(picked.name, { create: true }), function () {
      n++; if (onProgress && n % 25 === 0) onProgress(n);
    });
    return { ok: true, text: 'Copied ' + n + (n === 1 ? ' file' : ' files') + ' from "' + picked.name + '" into ' + EXPORT_FOLDER + '.' };
  }

  // The sorted list of what a download holds (assets/facebook-contents.js),
  // saved beside your_facebook_activity/ as storyhold-contents.json and .md.
  var CONTENTS = 'storyhold-contents';
  async function listFiles(dir, prefix, out) {
    for await (var entry of dir.values()) {
      if (entry.name.charAt(0) === '.' || (!prefix && entry.name.indexOf(CONTENTS + '.') === 0)) continue;
      if (entry.kind === 'directory') await listFiles(entry, prefix + entry.name + '/', out);
      else out.push({ path: prefix + entry.name, size: (await entry.getFile()).size });
    }
    return out;
  }
  async function saveContents(dir, name, files) {
    if (!window.StoryholdFacebookContents) return null;
    var c = await window.StoryholdFacebookContents.build(dir, files || await listFiles(dir, '', []), name);
    await writeText(dir, CONTENTS + '.json', JSON.stringify(c.data, null, 2) + '\n');
    await writeText(dir, CONTENTS + '.md', c.markdown);
    return c.data;
  }
  async function loadContents(dir, name) {
    var text = await readText(dir, CONTENTS + '.json');
    if (text) { try { return JSON.parse(text); } catch (e) { /* rebuild below */ } }
    return saveContents(dir, name);
  }

  // "Process Facebook data" with the zip Facebook sends: unzip it into
  // facebook-data-craig/<zip name>, a file at a time (assets/zip-read.js).
  // Files already there at the same size are skipped, so a second run is quick.
  async function importZip(root, file, onProgress) {
    if (!root) return { ok: false, text: 'Connect your Storyhold folder first (top right).' };
    if (!window.StoryholdZip) return { ok: false, text: 'The unzip code did not load. Reload the page and try again.' };
    var list = (await window.StoryholdZip.entries(file)).filter(function (e) {
      var parts = e.name.split('/');
      return e.name && !/\/$/.test(e.name) && e.name.charAt(0) !== '/' && parts.indexOf('..') < 0 &&
        parts[0] !== '__MACOSX' && parts[parts.length - 1].charAt(0) !== '.';
    });
    if (!list.some(function (e) { return /(^|\/)your_facebook_activity\/posts\/your_posts_[^/]*\.json$/.test(e.name); })) {
      return { ok: false, text: '"' + file.name + '" has no Facebook posts in it (your_posts_….json). ' +
        'Download your information in JSON format, not HTML.' };
    }
    var exportDir = await root.getDirectoryHandle(EXPORT_FOLDER, { create: true });
    var dest = await exportDir.getDirectoryHandle(file.name.replace(/\.zip$/i, ''), { create: true });
    var dirs = { '': dest };
    async function dirFor(path) {
      if (dirs[path]) return dirs[path];
      var cut = path.lastIndexOf('/');
      var parent = await dirFor(cut < 0 ? '' : path.slice(0, cut));
      return (dirs[path] = await parent.getDirectoryHandle(path.slice(cut + 1), { create: true }));
    }
    var done = 0, copied = 0;
    for (var e of list) {
      var cut = e.name.lastIndexOf('/');
      var dir = await dirFor(cut < 0 ? '' : e.name.slice(0, cut));
      var base = e.name.slice(cut + 1);
      var have = null;
      try { have = await (await dir.getFileHandle(base)).getFile(); } catch (err) { /* not there yet */ }
      if (!have || have.size !== e.size) {
        var w = await (await dir.getFileHandle(base, { create: true })).createWritable();
        await (await window.StoryholdZip.stream(file, e)).pipeTo(w);
        copied++;
      }
      done++;
      if (onProgress && done % 50 === 0) onProgress(done, list.length);
    }
    // The download's own top folder: where your_facebook_activity/ starts.
    var postsAt = list.find(function (e) { return /(^|\/)your_facebook_activity\/posts\/your_posts_[^/]*\.json$/.test(e.name); }).name;
    var prefix = postsAt.slice(0, postsAt.indexOf('your_facebook_activity/'));
    var top = prefix ? await dirFor(prefix.replace(/\/$/, '')) : dest;
    await saveContents(top, dest.name, list.filter(function (e) { return e.name.indexOf(prefix) === 0; })
      .map(function (e) { return { path: e.name.slice(prefix.length), size: e.size }; }));
    return { ok: true, text: 'Unzipped "' + file.name + '" into ' + EXPORT_FOLDER + ': ' + list.length + ' files' +
      (copied < list.length ? ' (' + (list.length - copied) + ' were already there)' : '') + '.' };
  }

  // What is in facebook-data-craig now: each download's name and the
  // dates of its first and last post. Resolves to { ok, empty, text }.
  function dayText(ts) {
    return new Date(ts * 1000).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  async function status(root) {
    if (!root) return { ok: false, empty: true, text: 'Connect your Storyhold folder to see what is there.' };
    var exportDir = await subdir(root, EXPORT_FOLDER);
    var roots = exportDir ? await findExportRoots(exportDir, '', 0, []) : [];
    if (!roots.length) return { ok: true, empty: true, text: 'Nothing in ' + EXPORT_FOLDER + ' yet.' };
    roots.sort(function (a, b) { return a.path.localeCompare(b.path); });
    var lines = [];
    for (var r of roots) {
      var stamps = [];
      for (var f of (await names(r.posts, 'file')).filter(core.isPostsFile)) {
        try { core.postsFrom([core.parseExportJSON(await readText(r.posts, f))]).forEach(function (p) { stamps.push(p.timestamp); }); } catch (e) { /* unreadable: skip */ }
      }
      var name = r.path || EXPORT_FOLDER;
      var got = name.match(/(\d{4})-(\d{2})-(\d{2})/);
      var line = (roots.length > 1 ? name + ': ' : '') + (stamps.length
        ? stamps.length + ' posts, ' + dayText(Math.min.apply(null, stamps)) + ' to ' + dayText(Math.max.apply(null, stamps))
        : 'no posts');
      if (got) line += ' · downloaded ' + dayText(Date.UTC(+got[1], got[2] - 1, +got[3], 12) / 1000);
      lines.push(line);
    }
    var newest = roots[roots.length - 1], contents = null;
    try { contents = await loadContents(newest.dir, newest.path || EXPORT_FOLDER); } catch (e) { /* no list: the line above still shows */ }
    return { ok: true, empty: false, text: lines.join('\n'), contents: contents ? contents.kinds.map(function (k) { return { title: k.title, text: k.summary }; }) : [] };
  }

  // The review screen (Import/Export → Review posts): the five groups,
  // less what is already in Storyhold and what was skipped before.
  // Skips are kept in facebook-data-craig/review-skipped.json. Claude's
  // reading of each post, when there is one, is facebook-data-craig/
  // claude-picks.json: { picks: { <post id>: { score 1-5, keep, why } } }.
  var SKIPS = 'review-skipped.json';
  var PICKS = 'claude-picks.json';
  async function loadReview(root) {
    var d = await load(root);
    if (!d.ok) return d;
    var g = core.groups({ posts: d.posts, albums: d.albums, videos: d.videos, records: d.records });
    var skipped = [];
    try { skipped = JSON.parse(await readText(d.exportDir, SKIPS) || '{}').skipped || []; } catch (e) { /* none yet */ }
    var picks = {};
    try { picks = JSON.parse(await readText(d.exportDir, PICKS) || '{}').picks || {}; } catch (e) { /* not read by Claude yet */ }
    return {
      ok: true, dir: d.dir, exportDir: d.exportDir, skipped: skipped, picks: picks, already: g.already,
      groups: [
        { key: 'personal', title: 'Personal writing', note: 'Longer posts in your own voice.', items: g.personal },
        { key: 'political', title: 'Political', note: 'Kept ones are tagged Political Musings. Own-voice posts first.', items: g.political, tag: 'political-musing' },
        { key: 'photoText', title: 'Photo posts', note: 'Posts with photos or videos and some words, oldest first.', items: g.photoText },
        { key: 'albums', title: 'Albums', note: 'Each album you keep becomes one story with all its photos.', items: g.albums },
        { key: 'videos', title: 'Angry Old Man videos', note: 'Kept ones go to Music Videos.', items: g.videos, tag: 'aom-music-video' }
      ]
    };
  }
  async function saveSkips(exportDir, ids) {
    await writeText(exportDir, SKIPS, JSON.stringify({ skipped: ids }, null, 2) + '\n');
  }
  // A media file inside the download, by its Facebook uri
  // ("your_facebook_activity/posts/media/…"), or null.
  async function mediaFile(dir, uri) {
    var parts = String(uri || '').split('/').filter(Boolean);
    try {
      for (var i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
      return await (await dir.getFileHandle(parts[parts.length - 1])).getFile();
    } catch (e) { return null; }
  }

  window.StoryholdFacebookReviewPage = { load: load, loadReview: loadReview, saveSkips: saveSkips, mediaFile: mediaFile, run: run, status: status, importFolder: importFolder, importZip: importZip, EXPORT_FOLDER: EXPORT_FOLDER };
})();
