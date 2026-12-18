// The Facebook review, shared by the "Run Facebook review" button on the
// Import/Export page (assets/facebook-review-page.js) and by
// tools/facebook-review.js and tools/facebook-export.js in Terminal.
//
// Nothing here reads or writes files. The callers read the Facebook export
// (posts, albums, videos), the Storyhold stories and observations, and any
// old checklists; build() turns them into the two checklists:
//
//   review-list.md        political posts, personal writing,
//                         photo albums, Angry Old Man videos
//   photo-text-review.md  every post with text and a photo/video
//
// Items Storyhold already has (an fb:<kind>:<id> in any story's or
// observation's original_file) are left out. Boxes already ticked in the
// old checklists are carried over by ID. Same export in, same files out.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StoryholdFacebookReview = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // RULES: tune these. Densities are matches per 100 words.
  // ---------------------------------------------------------------------------
  const RULES = {
    // review-list.md, groups 1 and 2: posts this long or longer.
    minWords: 50,

    // Group 1, Political Musings: political terms at or above this density.
    politicalDensity: 2.0,
    politicalTerms: [
      'trump\\w*', 'republican\\w*', 'democrat\\w*', 'gop', 'congress\\w*', 'senat\\w+', 'president\\w*',
      'impeach\\w*', 'election\\w*', 'vot\\w+', 'biden', 'obama', 'hillary', 'clinton', 'maga', 'fascis\\w*',
      'putin', 'electoral', 'politic\\w*', 'government', 'supreme court', 'mueller', 'pelosi', 'mcconnell',
      'liberal\\w*', 'conservative\\w*', 'hitler', 'nazi\\w*', 'democra\\w+', 'constitution\\w*', 'white house',
      'dictator\\w*', 'authoritarian\\w*', 'kremlin', 'russia\\w*', 'bannon', 'pence', 'musk', 'doge',
      'tariff\\w*', 'autocra\\w+', 'oligarch\\w*', 'treason'
    ],

    // Group 2, Personal writing: not political, and first-person words
    // (I, me, my, we, our...) at or above this density.
    personalFirstPersonDensity: 2.0,
    firstPersonTerms: ['i', "i'm", 'i’m', "i've", 'i’ve', "i'd", 'i’d', "i'll", 'i’ll', 'me', 'my', 'mine', 'myself', 'we', 'our', 'us'],
    // Post types never counted as personal writing (someone else's post).
    notPersonalTitles: /shared a post/i,

    // "(may be quoted or pasted)" on a political post: a shared link or
    // shared post, or almost no first-person words.
    quotedFirstPersonBelow: 0.5,
    quotedTitles: /shared a (post|link)/i,

    // "already in Storyhold: <id>" when this share of the distinct words
    // (4+ letters) in the start of a post appear in one existing story or
    // observation. Word overlap, not exact text, so edited copies still match.
    alreadyLeadWords: 40,
    alreadyOverlap: 0.8,

    // Group 3: albums Facebook makes on its own, never stories.
    albumSkipNames: [
      'Cover photos', 'Instagram Photos', 'Mobile uploads', 'OS X Photos', 'Photos', 'Profile pictures',
      'RealTimes Photos', 'SKETCH YOUR PHOTO Photos', 'Untitled album', 'Timeline photos'
    ],

    // Group 4: videos whose title or description matches this.
    musicVideoPattern: /\bAOM\b|angry old ?man/i,

    // photo-text-review.md: posts this long with at least one photo/video.
    photoTextMinWords: 25,

    // Snippet lengths (characters).
    reviewSnippet: 420,
    albumSnippet: 140,
    photoTextSnippet: 300
  };
  // ---------------------------------------------------------------------------

  // Dates in the checklists and stories are Craig's local dates, fixed to one
  // zone so the output doesn't depend on the machine's clock settings.
  const TIME_ZONE = 'America/New_York';

  // Facebook writes UTF-8 bytes as if each byte were a Latin-1 character
  // ("Â·" for "·", "â€™" for "’"). Re-decode any string that is pure Latin-1
  // range; leave the rest alone. U+FFFC (object replacement) is dropped.
  function fixText(s) {
    if (typeof s !== 'string') return s;
    let out = s;
    if (/[\u0080-ÿ]/.test(s) && !/[^\u0000-ÿ]/.test(s)) {
      const bytes = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      const decoded = new TextDecoder('utf-8').decode(bytes);
      if (!decoded.includes('�')) out = decoded;
    }
    return out.replace(/￼/g, '');
  }

  function fixDeep(v) {
    if (typeof v === 'string') return fixText(v);
    if (Array.isArray(v)) return v.map(fixDeep);
    if (v && typeof v === 'object') {
      const o = {};
      for (const k of Object.keys(v)) o[k] = fixDeep(v[k]);
      return o;
    }
    return v;
  }

  // JSON text from the export, parsed and repaired.
  const parseExportJSON = text => fixDeep(JSON.parse(text));

  const isPostsFile = name => /^your_posts_.*\.json$/.test(name);

  function words(text) {
    return text.split(/\s+/).filter(Boolean).length;
  }

  function collapse(text) {
    return text.split(/\s+/).filter(Boolean).join(' ');
  }

  // YYYY-MM-DD in TIME_ZONE.
  // Full local time with its offset, e.g. 2014-05-06T21:03:00-04:00.
  function localISO(ts) {
    const d = new Date(ts * 1000);
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(d).map(p => [p.type, p.value]));
    const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    const offMin = Math.round((wall - d.getTime()) / 60000);
    const sign = offMin < 0 ? '-' : '+';
    const abs = Math.abs(offMin);
    const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${off}`;
  }

  function localDate(ts) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date(ts * 1000));
  }

  function postText(p) {
    return (p.data || []).filter(d => typeof d.post === 'string').map(d => d.post).join('\n\n').trim();
  }

  function postMedia(p) {
    const out = [];
    for (const a of p.attachments || []) for (const d of a.data || []) if (d.media && d.media.uri) out.push(d.media);
    return out;
  }

  function postLinks(p) {
    const out = [];
    for (const a of p.attachments || []) for (const d of a.data || []) {
      const url = d.external_context && d.external_context.url;
      if (url && !out.includes(url)) out.push(url);
    }
    return out;
  }

  // postFiles: the parsed your_posts_*.json files, in file-name order.
  // Facebook often lists one post several times under the same timestamp
  // (once per attachment, or an empty shell beside the real one). The ID is
  // the timestamp, so keep the entry with the most words; on a tie, the
  // first one in file order.
  function postsFrom(postFiles) {
    const byTs = new Map();
    for (const list of postFiles) {
      for (const p of list) {
        if (!p.timestamp) continue;
        const text = postText(p);
        const prev = byTs.get(p.timestamp);
        if (!prev || words(text) > prev.words) {
          byTs.set(p.timestamp, {
            id: `fb:post:${p.timestamp}`, timestamp: p.timestamp, title: p.title || '',
            text, words: words(text), media: postMedia(p), links: postLinks(p)
          });
        }
      }
    }
    return [...byTs.values()].sort((a, b) => a.timestamp - b.timestamp);
  }

  // One parsed posts/album/<file>.json.
  function albumFrom(file, a) {
    return {
      id: `fb:album:${file}`, file, name: (a.name || '').trim(), description: (a.description || '').trim(),
      timestamp: a.last_modified_timestamp || 0, photos: a.photos || []
    };
  }

  // The parsed posts/your_videos.json, or null.
  function videosFrom(v) {
    return ((v && v.videos_v2) || []).map(x => ({
      id: `fb:video:${x.creation_timestamp}`, timestamp: x.creation_timestamp,
      title: (x.title || '').trim(), description: (x.description || '').trim(), uri: x.uri
    }));
  }

  // records: [{ folder, file, record }] for every story and observation.
  // Every Storyhold record that came from Facebook names its source in
  // original_file ("facebook export, fb:post:1252188891").
  function importedIds(records) {
    const ids = new Map();
    for (const { folder, file, record } of records) {
      for (const m of String(record.original_file || '').matchAll(/fb:(?:post|album|video):[^\s,]+/g)) {
        ids.set(m[0], `${folder}/${file}`);
      }
    }
    return ids;
  }

  const termRe = list => new RegExp('\\b(?:' + list.join('|') + ')\\b', 'gi');
  const POLITICAL_RE = termRe(RULES.politicalTerms);
  const FIRST_PERSON_RE = new RegExp("(?<![\\w'’])(?:" + RULES.firstPersonTerms.join('|') + ")(?![\\w'’])", 'gi');
  const density = (re, text, n) => ((text.match(re) || []).length / Math.max(1, n)) * 100;

  // Cut at the last space at or before max, then " …".
  function snippetAtWord(text, max) {
    const t = collapse(text);
    if (t.length <= max) return t;
    const cut = t.slice(0, max);
    const sp = cut.lastIndexOf(' ');
    return (sp > 0 ? cut.slice(0, sp) : cut) + ' …';
  }

  // Hard cut at max, then "…".
  function snippetHard(text, max) {
    const t = collapse(text);
    return t.length > max ? t.slice(0, max) + '…' : t;
  }

  const wordList = s => s.toLowerCase().replace(/https?:\/\/\S+/g, ' ').replace(/[’']/g, '').match(/[a-z0-9]+/g) || [];

  // Story/observation already holding this text (hand-entered before the
  // import existed), or null.
  function alreadyIn(text, haystacks) {
    const lead = [...new Set(wordList(text).slice(0, RULES.alreadyLeadWords).filter(w => w.length >= 4))];
    if (lead.length < 8) return null;
    const hit = haystacks.find(h => lead.filter(w => h.words.has(w)).length / lead.length >= RULES.alreadyOverlap);
    return hit ? hit.id : null;
  }

  // IDs ticked in an existing checklist's text: "- [x]", "- [ x]", "- [X ]"...
  function readTicks(text) {
    const ticked = new Set();
    if (!text) return ticked;
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (!/^- \[[^\]]*[xX][^\]]*\]/.test(line)) return;
      const m = (lines[i + 1] || '').match(/`(fb:(?:post|album|video):[^`]+)`/);
      if (m) ticked.add(m[1]);
    });
    return ticked;
  }

  // The five review groups, worked out once for both the checklists (build)
  // and the review screen (assets/facebook-review-page.js).
  // opts: { posts, albums, videos, records, includeImported }
  // Returns { political, personal, albums, videos, photoText, skipped,
  //           already(post) → id of a story already holding its text, or null }.
  function groups(opts) {
    const records = opts.records || [];
    const imported = importedIds(records);
    const haystacks = records
      .filter(r => !/fb:/.test(r.record.original_file || ''))
      .map(r => ({ id: r.record.id || r.file.replace(/\.json$/, ''), words: new Set(wordList((r.record.title || '') + ' ' + (r.record.description || ''))) }));
    const skipped = new Set();
    const keep = item => {
      if (!opts.includeImported && imported.has(item.id)) { skipped.add(item.id); return false; }
      return true;
    };
    // Groups 1 and 2.
    const political = [];
    const personal = [];
    for (const p of opts.posts) {
      if (p.words < RULES.minWords || !keep(p)) continue;
      const pol = density(POLITICAL_RE, p.text, p.words);
      const fp = density(FIRST_PERSON_RE, p.text, p.words);
      if (pol >= RULES.politicalDensity) {
        political.push(Object.assign({}, p, { quoted: RULES.quotedTitles.test(p.title) || p.links.length > 0 || fp < RULES.quotedFirstPersonBelow }));
      } else if (fp >= RULES.personalFirstPersonDensity && !RULES.notPersonalTitles.test(p.title)) {
        personal.push(p);
      }
    }
    // Own-voice first, then longest first; oldest first on a tie.
    political.sort((a, b) => (a.quoted - b.quoted) || (b.words - a.words) || (a.timestamp - b.timestamp));
    personal.sort((a, b) => (b.words - a.words) || (a.timestamp - b.timestamp));

    // Groups 3 and 4.
    const skipNames = new Set(RULES.albumSkipNames.map(n => n.toLowerCase()));
    const albums = opts.albums
      .filter(a => a.photos.length && !skipNames.has(a.name.toLowerCase()) && keep(a))
      .sort((a, b) => (a.timestamp - b.timestamp) || a.file.localeCompare(b.file));
    const videos = opts.videos
      .filter(v => RULES.musicVideoPattern.test(v.title + ' ' + v.description) && keep(v))
      .sort((a, b) => a.timestamp - b.timestamp);

    // photo-text-review.md.
    const photoText = opts.posts.filter(p => p.words >= RULES.photoTextMinWords && p.media.length && keep(p));

    return { political, personal, albums, videos, photoText, skipped, already: p => alreadyIn(p.text, haystacks) };
  }

  // opts: { posts, albums, videos, records, oldReview, oldPhotoText,
  //         includeImported }
  // Returns { review, photoText, counts, quoted, skipped, ticks, dropped }:
  // the two checklists as text, and numbers for the report.
  function build(opts) {
    const { political, personal, albums, videos, photoText, skipped, already: alreadyHit } = groups(opts);
    const ticks = new Set([...readTicks(opts.oldReview), ...readTicks(opts.oldPhotoText)]);
    const box = id => (ticks.has(id) ? '- [x]' : '- [ ]');

    const counts = {
      'Political Musings': political.length,
      'Personal writing': personal.length,
      'Photo albums': albums.length,
      'Angry Old Man videos': videos.length,
      'Photo-text posts': photoText.length
    };

    const postItem = (p, flags) => {
      const meta = [`**${localDate(p.timestamp)}**`, `${p.words} words`, `${p.media.length} media`, ...flags].join(' · ');
      return `${box(p.id)} ${meta}  \n  \`${p.id}\`  \n  ${snippetAtWord(p.text, RULES.reviewSnippet)}\n`;
    };
    const already = p => {
      const hit = alreadyHit(p);
      return hit ? [`*already in Storyhold: ${hit}*`] : [];
    };

    const review = [
      '# Facebook import — review list',
      '',
      'Tick the items you want imported by changing `- [ ]` to `- [x]`. Save when done.',
      'Nothing is imported until you run `node tools/facebook-import.js`. Items keep their original Facebook date.',
      'Text below is the start of each post; the import uses the full text.',
      '',
      `## 1. Political posts → Political Musings (${political.length})`,
      '',
      "Your own-voice posts first. Items marked *(may be quoted or pasted)* look like they include someone else's writing.",
      '',
      ...political.map(p => postItem(p, [...(p.quoted ? ['*(may be quoted or pasted)*'] : []), ...already(p)])),
      `## 2. Personal writing → Storyhold stories (${personal.length})`,
      '',
      `Posts of ${RULES.minWords}+ words in your own voice. Items already in Storyhold are marked.`,
      '',
      ...personal.map(p => postItem(p, already(p))),
      `## 3. Photo albums → Storyhold stories (${albums.length})`,
      '',
      'A ticked album becomes one story: its photos, with the album name and description as the start of the text.',
      '',
      ...albums.map(a => {
        const meta = [`**${localDate(a.timestamp)}**`, `**${a.name}**`, `${a.photos.length} photos`];
        if (a.description) meta.push(snippetAtWord(a.description, RULES.albumSnippet));
        return `${box(a.id)} ${meta.join(' · ')}  \n  \`${a.id}\`\n`;
      }),
      `## 4. Angry Old Man videos → Music Videos (${videos.length})`,
      '',
      ...videos.map(v => {
        const label = snippetAtWord([v.title, v.description].filter(Boolean).join(' '), RULES.albumSnippet);
        return `${box(v.id)} **${localDate(v.timestamp)}** · ${label}  \n  \`${v.id}\`\n`;
      })
    ].join('\n');

    const photo = [
      `# Facebook posts with text and photos/videos, not yet entered (${RULES.photoTextMinWords}+ words)`,
      '',
      `${photoText.length} posts, oldest first. Tick the ones you want, save, then run \`node tools/facebook-import.js\`.`,
      '',
      ...photoText.map(p =>
        `${box(p.id)} **${localDate(p.timestamp)}** · ${p.words} words · ${p.media.length} media  \n  \`${p.id}\`  \n  ${snippetHard(p.text, RULES.photoTextSnippet)}\n`)
    ].join('\n');

    const listed = new Set([...political, ...personal, ...albums, ...videos, ...photoText].map(i => i.id));
    const dropped = [...ticks].filter(id => !listed.has(id));
    return {
      review, photoText: photo, counts, quoted: political.filter(p => p.quoted).length,
      skipped: skipped.size, ticks: ticks.size, dropped
    };
  }

  return {
    RULES, TIME_ZONE, fixText, fixDeep, parseExportJSON, isPostsFile, words, collapse, localDate, localISO,
    postsFrom, albumFrom, videosFrom, importedIds, readTicks, groups, build, snippetAtWord
  };
});
