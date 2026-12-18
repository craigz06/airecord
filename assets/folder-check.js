// The one Storyhold folder check (Dec 16, 2026). Every place that opens or
// connects a folder uses it: the folder chooser ("Open a Storyhold
// folder", assets/folder-chooser.js), the save prompts on every page
// (assets/records.js checkFolder), and lifeline.html's start screen.
//
// What a real Storyhold folder contains, so what this looks for:
//   - storyhold-app.json (written by Storyhold on the web into a new
//     folder, and present in Mac copies made by make-blank), or
//   - a people/ folder with at least one person .json file (every
//     Storyhold has one; Craig's "!Craig" has 140+).
// people/index.json is NOT required: it is a list Storyhold keeps of the
// files in people/, so when it is missing it is rebuilt (rebuildIndex),
// never a reason to turn the folder away.
//
// Kinds:
//   storyhold  a Storyhold folder
//   empty      nothing in it yet (fine for a new Storyhold)
//   program    a full Storyhold program copy (has generate-archive.js and
//              no storyhold-app.json), e.g. ~/Projects/storyhold or a lab
//              copy: not a folder to open on the website
//   other      some other folder
//   gone       the browser remembered it, but it was moved, renamed or
//              deleted since, so it can't be read any more
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StoryholdFolderCheck = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Files the computer adds by itself, and Storyhold's own test file.
  var IGNORED = ['.DS_Store', 'desktop.ini', 'Thumbs.db', '.localized', 'storyhold-check.txt'];
  var MARKER = 'storyhold-app.json';

  function isGoneError(e) {
    return !!e && (e.name === 'NotFoundError' || e.name === 'InvalidStateError');
  }

  async function inspect(handle) {
    var names = [];
    try {
      for await (var name of handle.keys()) if (IGNORED.indexOf(name) < 0) names.push(name);
    } catch (e) {
      if (isGoneError(e)) return { kind: 'gone', names: [], people: 0, hasIndex: false };
      throw e;
    }
    if (!names.length) return { kind: 'empty', names: names, people: 0, hasIndex: false };
    var people = 0, hasIndex = false;
    if (names.indexOf('people') >= 0) {
      try {
        var dir = await handle.getDirectoryHandle('people', { create: false });
        for await (var entry of dir.values()) {
          if (entry.kind !== 'file') continue;
          if (entry.name === 'index.json') hasIndex = true;
          else if (/\.json$/i.test(entry.name)) people++;
        }
      } catch (e) { /* people is a file, or unreadable: counts as none */ }
    }
    var marker = names.indexOf(MARKER) >= 0;
    var kind;
    if (!marker && names.indexOf('generate-archive.js') >= 0) kind = 'program';
    else if (marker || people > 0) kind = 'storyhold';
    else kind = 'other';
    return { kind: kind, names: names, people: people, hasIndex: hasIndex };
  }

  // A sentence for the person, or '' when the folder is fine for the job.
  // job: 'open' (an existing Storyhold) or 'new' (must be empty).
  function problem(result, folderName, job) {
    var name = '“' + (folderName || 'That folder') + '”';
    var some = result.names.slice(0, 3).join(', ') + (result.names.length > 3 ? '…' : '');
    if (result.kind === 'gone') {
      return name + ' was moved, renamed or deleted since this browser last used it. Choose it again from where it is now.';
    }
    if (job === 'new') {
      return result.kind === 'empty' ? '' : name + ' isn’t empty. For a new Storyhold, make a new, empty folder named “!” and your name (like “!Pat Smith”), and choose that.';
    }
    if (result.kind === 'storyhold' || result.kind === 'empty') return '';
    if (result.kind === 'program') {
      return name + ' is a full copy of the Storyhold program (it has generate-archive.js), not a Storyhold folder. Choose your Storyhold folder instead: its name starts with “!”, like “!Craig”.';
    }
    return name + ' isn’t a Storyhold folder: it has no people folder (it has ' + some + '). Folders Storyhold opens start with “!”, like “!Craig”.';
  }

  // people/index.json: the list of every file in people/ (the same list
  // lifeline.html's regenerateIndex writes). Needs permission to write.
  async function rebuildIndex(handle) {
    var dir = await handle.getDirectoryHandle('people', { create: false });
    var files = [];
    for await (var entry of dir.values()) {
      if (entry.kind === 'file' && entry.name !== 'index.json') files.push(entry.name);
    }
    files.sort();
    var fh = await dir.getFileHandle('index.json', { create: true });
    var w = await fh.createWritable();
    await w.write(JSON.stringify({ files: files }, null, 2) + '\n');
    await w.close();
    return files.length;
  }

  return { inspect: inspect, problem: problem, rebuildIndex: rebuildIndex, isGoneError: isGoneError, IGNORED: IGNORED, MARKER: MARKER };
});
