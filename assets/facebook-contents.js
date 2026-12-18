// What is in a Facebook download, sorted for later analysis.
//
// StoryholdFacebookContents.build(dir, files, name) looks at one unzipped
// download (dir: the folder holding your_facebook_activity/; files: every
// { path, size } in it, paths relative to dir; name: the download's folder
// name) and resolves to { data, markdown, summary }:
//   data      what storyhold-contents.json holds: each kind of material, its
//             counts and dates, and the folders it is in
//   markdown  the same, readable (storyhold-contents.md)
//   summary   one short line per kind, for the Import card
// It only reads; assets/facebook-review-page.js saves the two files.
(function () {
  'use strict';
  var core = window.StoryholdFacebookReview;

  var KINDS = [
    { key: 'posts', title: 'Posts', note: 'What you wrote on your timeline: the review lists come from here.' },
    { key: 'photos', title: 'Photos and albums', note: 'Pictures from your posts and albums.' },
    { key: 'videos', title: 'Videos', note: 'Videos you posted.' },
    { key: 'messages', title: 'Messages', note: 'Messenger conversations, with their photos and files.' },
    { key: 'comments', title: 'Comments and reactions', note: 'What you said on other posts, and what you liked.' },
    { key: 'community', title: 'Groups, events and pages', note: 'Groups you joined, events, pages, fundraisers, stories.' },
    { key: 'profile', title: 'Profile and friends', note: 'Your profile details and your friends list.' },
    { key: 'aside', title: 'Set aside', note: 'Facebook housekeeping, not about your life: ads, apps, logins, settings, logs and stickers.' },
    { key: 'other', title: 'Other', note: 'Anything not sorted above.' }
  ];
  var IMAGE = /\.(jpe?g|png|webp|avif|gif|heic|bmp|tiff?)$/i;
  var VIDEO = /\.(mp4|mov|m4v|webm|avi|3gp)$/i;

  function kindOf(p) {
    var a = 'your_facebook_activity/';
    if (p.indexOf(a + 'posts/media/stickers_used/') === 0) return 'aside';
    if (p.indexOf(a + 'messages/stickers_used/') === 0) return 'aside';
    if (p.indexOf(a + 'messages/') === 0) return 'messages';
    if (p.indexOf(a + 'posts/') === 0) {
      if (VIDEO.test(p) || /\/your_videos\.json$/.test(p)) return 'videos';
      if (IMAGE.test(p) || p.indexOf(a + 'posts/album/') === 0 || /\/your_uncategorized_photos\.json$/.test(p)) return 'photos';
      return 'posts';
    }
    if (p.indexOf(a + 'comments_and_reactions/') === 0) return 'comments';
    if (/^your_facebook_activity\/(groups|events|pages|fundraisers|stories|reels|activity_you're_tagged_in|your_places|polls|voting|saved_items_and_collections)\//.test(p)) return 'community';
    if (/^(personal_information|connections)\//.test(p)) return 'profile';
    if (/^(ads_information|apps_and_websites_off_of_facebook|logged_information|preferences|security_and_login_information)\//.test(p)) return 'aside';
    if (/^your_facebook_activity\/(facebook_gaming|facebook_marketplace|facebook_payments|navigation_bar|shops|ai|other_activity)\//.test(p)) return 'aside';
    return 'other';
  }

  async function readJSON(dir, path) {
    var parts = path.split('/');
    try {
      for (var i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
      return core.parseExportJSON(await (await (await dir.getFileHandle(parts[parts.length - 1])).getFile()).text());
    } catch (e) { return null; }
  }
  // How many items a Facebook JSON file holds: its list, or the first list in it.
  function itemsIn(j) {
    if (Array.isArray(j)) return j.length;
    if (j && typeof j === 'object') for (var k in j) if (Array.isArray(j[k])) return j[k].length;
    return 0;
  }
  function day(ms) {
    return new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function span(list) {
    if (!list.length) return '';
    var lo = list[0], hi = list[0];
    for (var i = 1; i < list.length; i++) { if (list[i] < lo) lo = list[i]; if (list[i] > hi) hi = list[i]; }
    return day(lo) + ' to ' + day(hi);
  }
  function n(x) { return Number(x).toLocaleString('en-US'); }
  function mb(bytes) { return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : bytes >= 1e6 ? Math.round(bytes / 1e6) + ' MB' : Math.max(1, Math.round(bytes / 1e3)) + ' KB'; }
  function plural(x, one, many) { return n(x) + ' ' + (x === 1 ? one : many); }

  async function build(dir, files, name) {
    var kinds = {};
    KINDS.forEach(function (k) { kinds[k.key] = { key: k.key, title: k.title, note: k.note, files: 0, bytes: 0, folders: {} }; });
    files.forEach(function (f) {
      var k = kinds[kindOf(f.path)];
      k.files++; k.bytes += f.size || 0;
      // Folders two deep (three in your_facebook_activity/, four for photo
      // and video albums), so each album is its own line.
      var depth = f.path.indexOf('your_facebook_activity/posts/media/') === 0 ? 4 : f.path.indexOf('your_facebook_activity/') === 0 ? 3 : 2;
      var folder = f.path.split('/').slice(0, depth);
      if (folder.length && /\./.test(folder[folder.length - 1])) folder.pop();
      var key = folder.join('/') || '(top)';
      var fo = k.folders[key] || (k.folders[key] = { files: 0, bytes: 0 });
      fo.files++; fo.bytes += f.size || 0;
    });
    var paths = files.map(function (f) { return f.path; });

    // Posts: the same count and dates the review uses.
    var stamps = [];
    for (var p of paths.filter(function (x) { return /^your_facebook_activity\/posts\/[^/]+$/.test(x) && core.isPostsFile(x.split('/').pop()); })) {
      var j = await readJSON(dir, p);
      if (j) core.postsFrom([j]).forEach(function (x) { stamps.push(x.timestamp * 1000); });
    }
    kinds.posts.count = stamps.length;
    kinds.posts.dates = span(stamps);
    kinds.posts.summary = plural(stamps.length, 'post', 'posts') + (stamps.length ? ', ' + kinds.posts.dates : '');

    var photoFiles = paths.filter(function (x) { return kindOf(x) === 'photos' && IMAGE.test(x); }).length;
    var albums = paths.filter(function (x) { return /^your_facebook_activity\/posts\/album\/[^/]+\.json$/.test(x); }).length;
    kinds.photos.count = photoFiles; kinds.photos.albums = albums;
    kinds.photos.summary = plural(photoFiles, 'photo', 'photos') + ', ' + plural(albums, 'album', 'albums');

    var videoFiles = paths.filter(function (x) { return kindOf(x) === 'videos' && VIDEO.test(x); }).length;
    kinds.videos.count = videoFiles;
    kinds.videos.summary = plural(videoFiles, 'video', 'videos');

    // Messages: one folder per conversation, message_1.json, message_2.json …
    var threads = {}, msgStamps = [], people = {};
    for (var m of paths.filter(function (x) { return /^your_facebook_activity\/messages\/[^/]+\/[^/]+\/message_\d+\.json$/.test(x); })) {
      var t = m.replace(/\/message_\d+\.json$/, '');
      threads[t] = true;
      var mj = await readJSON(dir, m);
      if (!mj) continue;
      (mj.messages || []).forEach(function (x) { if (x.timestamp_ms) msgStamps.push(x.timestamp_ms); });
      (mj.participants || []).forEach(function (x) { if (x.name) people[core.fixText(x.name)] = true; });
    }
    var threadCount = Object.keys(threads).length;
    var attachments = paths.filter(function (x) { return kindOf(x) === 'messages' && (IMAGE.test(x) || VIDEO.test(x) || /\.(aac|mp3|m4a|pdf|docx?|txt)$/i.test(x)); }).length;
    kinds.messages.count = msgStamps.length; kinds.messages.conversations = threadCount;
    kinds.messages.people = Object.keys(people).length; kinds.messages.attachments = attachments;
    kinds.messages.dates = span(msgStamps);
    kinds.messages.summary = plural(threadCount, 'conversation', 'conversations') + ', ' + plural(msgStamps.length, 'message', 'messages') +
      (msgStamps.length ? ', ' + kinds.messages.dates : '');

    var comments = 0, reactions = 0;
    for (var c of paths.filter(function (x) { return kindOf(x) === 'comments' && /\.json$/.test(x); })) {
      var cj = await readJSON(dir, c);
      if (/\/comments\.json$/.test(c)) comments += itemsIn(cj);
      else if (/likes_and_reactions(_\d+)?\.json$/.test(c)) reactions += itemsIn(cj);
    }
    kinds.comments.count = comments; kinds.comments.reactions = reactions;
    kinds.comments.summary = plural(comments, 'comment', 'comments') + ', ' + plural(reactions, 'reaction', 'reactions');

    var friends = 0;
    for (var fr of paths.filter(function (x) { return /^connections\/friends\/your_friends\.json$/.test(x); })) friends += itemsIn(await readJSON(dir, fr));
    kinds.profile.friends = friends;
    kinds.profile.summary = plural(friends, 'friend', 'friends') + ' and your profile';

    kinds.community.summary = plural(kinds.community.files, 'file', 'files');
    kinds.aside.summary = plural(kinds.aside.files, 'file', 'files') + ', ' + mb(kinds.aside.bytes);
    kinds.other.summary = plural(kinds.other.files, 'file', 'files');

    var list = KINDS.map(function (k) { return kinds[k.key]; }).filter(function (k) { return k.files; });
    var data = {
      download: name, made: new Date().toISOString(), files: files.length,
      bytes: files.reduce(function (s, f) { return s + (f.size || 0); }, 0),
      kinds: list.map(function (k) {
        var out = { key: k.key, title: k.title, summary: k.summary, files: k.files, bytes: k.bytes };
        ['count', 'dates', 'albums', 'conversations', 'people', 'attachments', 'reactions', 'friends'].forEach(function (f) { if (k[f] !== undefined) out[f] = k[f]; });
        out.folders = Object.keys(k.folders).sort().map(function (f) { return { path: f, files: k.folders[f].files, bytes: k.folders[f].bytes }; });
        return out;
      })
    };

    var md = '# What is in your Facebook download\n\n' +
      '`' + name + '`: ' + plural(files.length, 'file', 'files') + ', ' + mb(data.bytes) + '.\n' +
      'Sorted by Storyhold for later analysis. Made ' + day(Date.now()) + '; the machine-readable copy is storyhold-contents.json.\n';
    list.forEach(function (k) {
      md += '\n## ' + k.title + ': ' + k.summary + '\n\n' + k.note + '\n\n';
      Object.keys(k.folders).sort(function (a, b) { return k.folders[b].files - k.folders[a].files; }).slice(0, 25).forEach(function (f) {
        md += '- `' + f + '`: ' + plural(k.folders[f].files, 'file', 'files') + ', ' + mb(k.folders[f].bytes) + '\n';
      });
      var more = Object.keys(k.folders).length - 25;
      if (more > 0) md += '- and ' + n(more) + ' more folders\n';
    });

    return { data: data, markdown: md, summary: list.map(function (k) { return { title: k.title, text: k.summary }; }) };
  }

  window.StoryholdFacebookContents = { build: build, kindOf: kindOf };
})();
