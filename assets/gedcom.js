// Family-tree import (GEDCOM .ged files) for Import/Export: reads the file,
// turns each person into a Storyhold person record, compares them with the
// people already in the Storyhold, and lists proposed changes for review.
// It writes nothing itself: the page shows the proposals, and applies only
// the ones that stay ticked (apply()), then saves the records it returns.
//
// Ported from the GEDCOM lab (lab/gedcom/*.py on the gedcom-lab branch,
// Dec 11, 2026), which was tested on the GEDCOM 5.5.1, 5.5.5 and 7.0
// sample files. Shared by lifeline.html and the Node tests
// (tests/gedcom/test-gedcom.js).
//
//   Reading: UTF-8 with or without a byte-order mark (else Latin-1, with a
//   warning), CRLF or LF, CONT/CONC continuation lines, @@ escapes, unknown
//   and _underscore tags kept. Bad lines become warnings, never errors.
//
//   Proposals:
//     NEW_PERSON  someone not in the Storyhold yet: a full record
//     FILL_EMPTY  a field that is empty in the Storyhold
//     REFINE      the file says more ("1922" -> "October 17, 1922",
//                 "North Carolina" -> "Asheville, North Carolina")
//     CONFLICT    both have a value and they differ (unticked by default)
//     LINK        a family link the Storyhold doesn't have yet
//
//   Matching an existing person, in order: a source id recorded by an
//   earlier import (file + xref, or _UID); the same name (or alias,
//   nickname) with birth years no more than 2 apart; the same name once
//   accents, punctuation and suffixes like Jr or MD are dropped.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.StoryholdGedcom = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  // ---------------------------------------------------------------- reading
  var STANDARD_TAGS = new Set(('ABBR ADDR ADOP ADR1 ADR2 ADR3 AFN AGE AGNC ALIA ANCE ANCI ANUL ASSO AUTH ' +
    'BAPL BAPM BARM BASM BIRT BLES BLOB BURI CALN CAST CAUS CENS CHAN CHAR CHIL ' +
    'CHR CHRA CITY CONC CONF CONL CONT COPR CORP CREA CREM CROP CTRY DATA DATE ' +
    'DEAT DESC DESI DEST DIV DIVF DSCR EDUC EMAIL EMIG ENDL ENGA EVEN EXID FACT ' +
    'FAM FAMC FAMF FAMS FAX FCOM FILE FORM GEDC GIVN GRAD HEAD HEIGHT HUSB IDNO ' +
    'IMMI INDI INIL LANG LATI LEFT LONG MAP MARB MARC MARL MARR MARS MEDI MIME ' +
    'NAME NATI NATU NCHI NICK NMR NO NOTE NPFX NSFX OBJE OCCU ORDI ORDN PAGE ' +
    'PEDI PHON PHRASE PLAC POST PROB PROP PUBL QUAY REFN RELA RELI REPO RESI ' +
    'RESN RETI RFN RIN ROLE ROMN SCHMA SDATE SEX SLGC SLGS SNOTE SOUR SPFX SSN ' +
    'STAE STAT SUBM SUBN SURN TAG TEMP TEXT TIME TITL TOP TRAN TRLR TYPE UID ' +
    'VERS WIDTH WIFE WILL WWW').split(' '));
  var LINE_RE = /^\s*(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Za-z0-9_]+)(?:[ \t](.*))?$/;
  var POINTER_RE = /^@[^@\s#][^@]*@$/;
  var MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var OTHER_CALENDARS = ['HEBREW', 'FRENCH_R', 'FRENCH R', '@#DHEBREW@', '@#DFRENCH R@', '@#DROMAN@', '@#DUNKNOWN@'];

  function Node(level, tag, xref, value, line, parent) {
    this.level = level; this.tag = tag; this.xref = xref || null; this.value = value || '';
    this.children = []; this.line = line || 0; this.parent = parent || null;
  }
  Node.prototype.all = function (tag) { return this.children.filter(function (c) { return c.tag === tag; }); };
  Node.prototype.first = function (tag) {
    for (var i = 0; i < this.children.length; i++) if (this.children[i].tag === tag) return this.children[i];
    return null;
  };
  // Value at a tag path, e.g. node.get('BIRT', 'DATE'); '' if missing.
  Node.prototype.get = function () {
    var node = this;
    for (var i = 0; i < arguments.length && node; i++) node = node.first(arguments[i]);
    return node ? node.value : '';
  };
  Node.prototype.isPointer = function () { return !!this.value && POINTER_RE.test(this.value); };
  Node.prototype.toDict = function () {
    var d = { tag: this.tag };
    if (this.xref) d.xref = this.xref;
    if (this.value) d.value = this.value;
    if (this.children.length) d.children = this.children.map(function (c) { return c.toDict(); });
    return d;
  };

  function isExtraTag(tag) { return tag.charAt(0) === '_' || !STANDARD_TAGS.has(tag); }

  // Bytes (ArrayBuffer or Uint8Array) to text: UTF-8 (byte-order mark or
  // not), UTF-16 with a byte-order mark, else Latin-1 with a warning.
  function decode(bytes, warnings) {
    var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) u8 = u8.subarray(3);
    else if ((u8[0] === 0xFF && u8[1] === 0xFE) || (u8[0] === 0xFE && u8[1] === 0xFF)) {
      return new TextDecoder(u8[0] === 0xFF ? 'utf-16le' : 'utf-16be').decode(u8.subarray(2));
    }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch (e) {
      if (warnings) warnings.push('The file isn’t UTF-8, so it was read as Latin-1. Accented letters may be wrong.');
      return new TextDecoder('latin1').decode(u8);
    }
  }

  function unescape(value, version) {
    if (value.indexOf('@@') < 0) return value;
    if (version.charAt(0) === '7') return value.slice(0, 2) === '@@' ? value.slice(1) : value;
    return value.split('@@').join('@');
  }

  function parse(text) {
    var g = { version: '', header: null, records: [], byXref: {}, warnings: [] };
    function warn(line, msg) { g.warnings.push(line ? 'line ' + line + ': ' + msg : msg); }
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    if (lines.length && lines[0].charCodeAt(0) === 0xFEFF) lines[0] = lines[0].slice(1);

    // HEAD.GEDC.VERS first, because @@ escaping depends on it.
    var inGedc = false;
    for (var k = 0; k < Math.min(lines.length, 200); k++) {
      var hm = /^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/.exec(lines[k]);
      if (!hm) continue;
      if (hm[1] === '0' && hm[2] !== 'HEAD') break;
      if (hm[1] === '1') inGedc = hm[2] === 'GEDC';
      else if (inGedc && hm[1] === '2' && hm[2] === 'VERS') { g.version = hm[3] || ''; break; }
    }

    var stack = [], last = null;
    for (var n = 1; n <= lines.length; n++) {
      var raw = lines[n - 1];
      if (!raw.trim()) continue;
      var m = LINE_RE.exec(raw);
      if (!m) { warn(n, 'Not a GEDCOM line, skipped: ' + JSON.stringify(raw.slice(0, 60))); continue; }
      var level = parseInt(m[1], 10), xref = m[2] || null, tag = m[3].toUpperCase(), value = m[4] || '';
      if (!POINTER_RE.test(value)) value = unescape(value, g.version);

      if (tag === 'CONT' || tag === 'CONC') {
        if (!last || level !== last.level + 1) { warn(n, tag + ' with nothing to continue, skipped.'); continue; }
        last.value += (tag === 'CONT' ? '\n' : '') + value;
        continue;
      }
      if (level === 0) {
        var rec = new Node(0, tag, xref, value, n);
        g.records.push(rec);
        if (tag === 'HEAD' && !g.header) g.header = rec;
        if (xref) {
          if (g.byXref[xref]) warn(n, 'Duplicate xref ' + xref + '; links go to the first.');
          else g.byXref[xref] = rec;
        }
        stack = [rec]; last = rec;
        continue;
      }
      if (!stack.length) { warn(n, 'Line before any level-0 record, skipped.'); continue; }
      if (level > stack.length) {
        warn(n, 'Level jumps from ' + (stack.length - 1) + ' to ' + level + '; attached below the line above.');
        level = stack.length;
      }
      var parent = stack[level - 1];
      var node = new Node(level, tag, xref, value, n, parent);
      parent.children.push(node);
      stack.length = level;
      stack.push(node);
      last = node;
    }

    if (!g.records.length || g.records[0].tag !== 'HEAD') warn(0, 'The file doesn’t start with a HEAD record.');
    if (!g.records.length || g.records[g.records.length - 1].tag !== 'TRLR') warn(0, 'The file doesn’t end with a TRLR record (it may be cut off).');
    if (!g.version) warn(0, 'No GEDCOM version in the header.');
    else if (!/^(5\.5|7)/.test(g.version)) warn(0, 'GEDCOM version ' + g.version + ' is not one this reader was built for.');
    var chr = g.header ? g.header.get('CHAR') : '';
    if (chr && ['UTF-8', 'UNICODE', 'ASCII'].indexOf(chr.toUpperCase()) < 0) warn(0, 'The header says CHAR ' + chr + '; some letters may be wrong.');

    (function walkAll(nodes) {
      nodes.forEach(function (nd) {
        if (nd.isPointer() && nd.value !== '@VOID@' && !g.byXref[nd.value]) warn(nd.line, nd.tag + ' points at ' + nd.value + ', which is not in the file.');
        walkAll(nd.children);
      });
    })(g.records);

    g.ofType = function (tag) { return g.records.filter(function (r) { return r.tag === tag; }); };
    g.people = g.ofType('INDI');
    g.families = g.ofType('FAM');
    g.resolve = function (p) { return !p || p === '@VOID@' ? null : (g.byXref[p] || null); };
    return g;
  }

  // ------------------------------------------------------------------ dates
  function dateYear(text) {
    if (!text) return null;
    var up = String(text).toUpperCase();
    if (OTHER_CALENDARS.some(function (c) { return up.indexOf(c) >= 0; }) || /(^|\s)_[A-Z0-9_]+/.test(up)) return null;
    up = up.replace(/\(.*?\)/g, ' ').replace('@#DGREGORIAN@', ' ').replace('@#DJULIAN@', ' ').replace(/\b(GREGORIAN|JULIAN)\b/g, ' ');
    var toks = up.match(/\d+(?:\/\d+)?/g) || [];
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i].split('/')[0];
      if (t.length >= 3) {
        var y = parseInt(t, 10);
        return /\b(BC|BCE|B\.C\.)/.test(up) ? -y : y;
      }
    }
    return null;
  }
  function dateParts(text) {
    var year = null, month = null, day = null;
    String(text || '').toUpperCase().replace(/,/g, ' ').split(/\s+/).forEach(function (t) {
      if (!t) return;
      if (MONTHS[t.slice(0, 3)] && month === null && !/^\d/.test(t)) month = MONTHS[t.slice(0, 3)];
      else if (/^\d+$/.test(t)) {
        if (t.length >= 3) year = parseInt(t, 10);
        else if (day === null) day = parseInt(t, 10);
      }
    });
    return [year, month, day];
  }
  // GEDCOM date to Storyhold wording: 1 JAN 1980 -> January 1, 1980;
  // ABT 1922 -> about 1922; BET 1940 AND 1945 -> between 1940 and 1945.
  function storyholdDate(text) {
    var t = String(text || '').trim();
    if (!t) return '';
    if (dateYear(t) === null) return t;
    function one(part) {
      var toks = part.trim().split(/\s+/);
      if (toks.length === 3 && /^\d+$/.test(toks[0]) && MONTHS[toks[1].slice(0, 3).toUpperCase()] && /^\d+$/.test(toks[2])) {
        return MONTH_NAMES[MONTHS[toks[1].slice(0, 3).toUpperCase()] - 1] + ' ' + parseInt(toks[0], 10) + ', ' + toks[2];
      }
      if (toks.length === 2 && MONTHS[toks[0].slice(0, 3).toUpperCase()] && /^\d+$/.test(toks[1])) {
        return MONTH_NAMES[MONTHS[toks[0].slice(0, 3).toUpperCase()] - 1] + ' ' + toks[1];
      }
      return part.trim();
    }
    var m = /^(BET|FROM)\s+(.+?)\s+(AND|TO)\s+(.+)$/i.exec(t);
    if (m) {
      var bet = m[1].toUpperCase() === 'BET';
      return (bet ? 'between ' : 'from ') + one(m[2]) + (bet ? ' and ' : ' to ') + one(m[4]);
    }
    m = /^(ABT|EST|CAL|BEF|AFT|FROM|TO|INT)\.?\s+(.+)$/i.exec(t);
    if (m) {
      var word = { ABT: 'about', EST: 'about', CAL: 'about', BEF: 'before', AFT: 'after', FROM: 'from', TO: 'to', INT: '' }[m[1].toUpperCase()];
      return (word + ' ' + one(m[2].replace(/\s*\(.*\)$/, ''))).trim();
    }
    return one(t);
  }
  // Comparable form of a date in GEDCOM or Storyhold wording.
  function dateKey(text) {
    var t = String(text || '').trim().toLowerCase().replace(/[,.]/g, ' ');
    if (!t) return null;
    var first = t.split(/\s+/)[0], qual = '';
    [[['abt', 'about', 'circa', 'ca', 'c', 'est', 'cal'], 'about'], [['bef', 'before'], 'before'],
     [['aft', 'after'], 'after'], [['bet', 'between'], 'between'], [['from'], 'from']].some(function (w) {
      if (w[0].indexOf(first) >= 0) { qual = w[1]; return true; }
      return false;
    });
    // Storyhold writes month names in full: "january" -> JAN.
    var p = dateParts(t.replace(/\b([a-z]{3})[a-z]+\b/g, '$1'));
    if (p[0] === null) return ['text', t.replace(/\s+/g, ' ')];
    return [qual, p[0], p[1], p[2]];
  }
  function sameKey(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // ------------------------------------------------------------- ids, names
  var PLAIN = { 'ß': 'ss', 'ø': 'o', 'Ø': 'O', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE', 'þ': 'th', 'ı': 'i' };
  // Accented letters to plain ones: 'Ács Kállós' -> 'Acs Kallos'.
  function plainLetters(s) {
    return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/[ßøØłŁđĐæÆœŒþı]/g, function (c) { return PLAIN[c]; });
  }
  // lifeline.html slugify(), with accented letters made plain first.
  function slugify(name) {
    var s = plainLetters(name).toLowerCase().trim()
      .replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-');
    return s || 'unnamed';
  }
  function cleanName(v) { return String(v || '').replace(/\//g, ' ').replace(/\s+/g, ' ').trim(); }
  function nameOf(node) {
    var s = cleanName(node.value);
    if (!s) s = cleanName(['NPFX', 'GIVN', 'SPFX', 'SURN', 'NSFX'].map(function (t) { return node.get(t); }).filter(Boolean).join(' '));
    return s;
  }
  function fold(s) { return plainLetters(s).toLowerCase(); }
  function exactKey(s) { return String(s || '').replace(/\//g, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); }
  var SUFFIXES = new Set('md dds jr sr ii iii iv v phd esq dr mr mrs ms rev lt cmndr capt col sgt rn do'.split(' '));
  function normName(s) {
    s = fold(s).replace(/\//g, ' ').replace(/"[^"]*"|\([^)]*\)/g, ' ');
    return s.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(function (w) { return w && !SUFFIXES.has(w); }).join(' ');
  }

  // ------------------------------------------------------------- converting
  var RELATIONS = ['parents', 'siblings', 'spouses', 'children', 'stepParents', 'stepSiblings'];
  var MAPPED = new Set(['NAME', 'BIRT', 'DEAT', 'OCCU', 'EDUC', 'RESI', 'NOTE', 'SNOTE', 'FAMC', 'FAMS', '_UID', 'UID']);
  var MILITARY_TAGS = new Set(['_MILT', '_MILI', '_MIL', '_MILITARY', '_MILITARY_SERVICE']);
  // Places the person lived. Burial and cremation are left out: a cemetery is not a home.
  var LIVED_EVENTS = new Set(['BIRT', 'CHR', 'BAPM', 'RESI', 'CENS', 'EMIG', 'IMMI', 'NATU', 'GRAD', 'RETI', 'OCCU', 'EDUC', 'EVEN', 'FACT', 'DEAT']);

  function addressOf(node) {
    var a = node.first('ADDR');
    if (!a) return '';
    return [a.value].concat(['ADR1', 'ADR2', 'CITY', 'STAE', 'POST', 'CTRY'].map(function (t) { return a.get(t); }))
      .filter(Boolean).map(function (p) { return p.replace(/\n/g, ', '); }).join(', ');
  }
  function placeOf(node) { return node.get('PLAC') || addressOf(node); }
  function noteText(g, node) {
    if (node.isPointer()) { var r = g.resolve(node.value); return r ? r.value : ''; }
    return node.value;
  }
  function isMilitary(node) {
    return MILITARY_TAGS.has(node.tag) || ((node.tag === 'EVEN' || node.tag === 'FACT') && node.get('TYPE').toLowerCase().indexOf('milit') >= 0);
  }
  function militaryText(node) {
    var t = [node.value && node.value !== 'Y' ? node.value : '', storyholdDate(node.get('DATE')), placeOf(node)].filter(Boolean).join(', ');
    return t || node.get('TYPE') || 'Military service';
  }
  // 'adopted', 'foster', ... from a FAMC line's PEDI; '' for birth.
  function pedigreeWord(famc) {
    var p = famc && famc.first('PEDI');
    if (!p) return '';
    var w = (p.get('PHRASE') || p.value || '').trim().toLowerCase().replace(/^_+/, '');
    return (w === '' || w === 'birth' || w === 'birt') ? '' : w;
  }

  function familyIndex(g) {
    var famc = new Map(), fams = new Map();
    function addChild(who, fam, pedi) {
      if (!who || !fam) return;
      if (!famc.has(who)) famc.set(who, []);
      var lst = famc.get(who);
      for (var i = 0; i < lst.length; i++) {
        if (lst[i][0] === fam) { if (pedi && !lst[i][1]) lst[i] = [fam, pedi]; return; }
      }
      lst.push([fam, pedi]);
    }
    function addPartner(who, fam) {
      if (!who || !fam) return;
      if (!fams.has(who)) fams.set(who, []);
      if (fams.get(who).indexOf(fam) < 0) fams.get(who).push(fam);
    }
    g.people.forEach(function (p) {
      var key = p.xref || 'line:' + p.line;
      p.all('FAMC').forEach(function (c) { addChild(key, g.resolve(c.value), pedigreeWord(c)); });
      p.all('FAMS').forEach(function (s) { addPartner(key, g.resolve(s.value)); });
    });
    g.families.forEach(function (f) {
      f.all('CHIL').forEach(function (c) { addChild(c.value, f, ''); });
      f.all('HUSB').concat(f.all('WIFE')).forEach(function (p) { addPartner(p.value, f); });
    });
    return { famc: famc, fams: fams };
  }
  function indi(g, p) { var r = g.resolve(p); return r && r.tag === 'INDI' ? p : null; }
  function partners(g, fam) { return fam.all('HUSB').concat(fam.all('WIFE')).map(function (p) { return indi(g, p.value); }).filter(Boolean); }
  function kids(g, fam) { return fam.all('CHIL').map(function (c) { return indi(g, c.value); }).filter(Boolean); }

  function relations(g, key, idx) {
    var rel = {}; RELATIONS.forEach(function (r) { rel[r] = []; });
    var pedigree = {};
    function add(r, x) { if (x && x !== key && rel[r].indexOf(x) < 0) rel[r].push(x); }
    var famc = idx.famc, fams = idx.fams, birthParents = new Set();
    (famc.get(key) || []).forEach(function (fp) {
      partners(g, fp[0]).forEach(function (x) {
        add('parents', x);
        if (fp[1]) { if (!(x in pedigree)) pedigree[x] = fp[1]; } else birthParents.add(x);
      });
      kids(g, fp[0]).forEach(function (x) { add('siblings', x); });
    });
    birthParents.forEach(function (x) { delete pedigree[x]; });
    var parents = new Set(rel.parents);
    rel.parents.forEach(function (par) {
      (fams.get(par) || []).forEach(function (fam) {
        partners(g, fam).forEach(function (x) { if (x !== par && !parents.has(x)) add('stepParents', x); });
        kids(g, fam).forEach(function (c) { if (c !== key && rel.siblings.indexOf(c) < 0) add('siblings', c); });
      });
    });
    rel.stepParents.forEach(function (sp) {
      (fams.get(sp) || []).forEach(function (fam) {
        kids(g, fam).forEach(function (c) {
          var cp = new Set();
          (famc.get(c) || []).forEach(function (fp) { partners(g, fp[0]).forEach(function (x) { cp.add(x); }); });
          var shares = false; cp.forEach(function (x) { if (parents.has(x)) shares = true; });
          if (c !== key && !shares && rel.siblings.indexOf(c) < 0) add('stepSiblings', c);
        });
      });
    });
    (fams.get(key) || []).forEach(function (fam) {
      partners(g, fam).forEach(function (x) { add('spouses', x); });
      kids(g, fam).forEach(function (x) {
        add('children', x);
        (famc.get(x) || []).forEach(function (fp) { if (fp[0] === fam && fp[1] && !(x in pedigree)) pedigree[x] = fp[1]; });
      });
    });
    return { rel: rel, pedigree: pedigree };
  }

  // Every person in the file as a draft record. Family lists still hold
  // GEDCOM xrefs (in _family and _pedigree) until ids are given out.
  function convert(g, fileLabel, today) {
    var idx = familyIndex(g);
    return g.people.map(function (p) {
      var key = p.xref || 'line:' + p.line;
      var names = [];
      p.all('NAME').forEach(function (n) { var s = nameOf(n); if (s && names.indexOf(s) < 0) names.push(s); });
      var nick = ''; p.all('NAME').some(function (n) { nick = n.get('NICK'); return !!nick; });
      var birt = p.first('BIRT'), deat = p.first('DEAT');
      var uid = p.get('_UID') || p.get('UID');
      var src = { file: fileLabel, xref: p.xref };
      if (!p.xref) src.line = p.line;
      if (uid) src.uid = uid;
      var places = [];
      p.children.forEach(function (ev) {
        if (LIVED_EVENTS.has(ev.tag) || isMilitary(ev)) {
          var pl = placeOf(ev);
          if (pl && !places.some(function (x) { return x.toLowerCase() === pl.toLowerCase(); })) places.push(pl);
        }
      });
      var occupations = p.all('OCCU').map(function (o) { return o.value; }).filter(Boolean);
      var education = p.all('EDUC').map(function (e) { return e.value || e.get('TYPE') || placeOf(e); }).filter(Boolean);
      var military = p.children.filter(isMilitary).map(militaryText);
      var notes = p.all('NOTE').concat(p.all('SNOTE')).map(function (n) { return noteText(g, n); }).filter(Boolean);
      var r = relations(g, key, idx);
      var rec = {
        _xref: key, _family: r.rel, _pedigree: r.pedigree,
        _birthYear: birt ? dateYear(birt.get('DATE')) : null,
        _extra: p.children.filter(function (c) { return !MAPPED.has(c.tag) && !isMilitary(c); }).map(function (c) { return c.toDict(); }),
        id: null,
        name: names[0] || 'Unnamed',
        nickname: nick,
        birth: { date: birt ? storyholdDate(birt.get('DATE')) : '', place: birt ? placeOf(birt) : '' },
        death: { date: deat ? storyholdDate(deat.get('DATE')) : '', place: deat ? placeOf(deat) : '' }
      };
      RELATIONS.forEach(function (x) { rec[x] = []; });
      rec.placesLived = places;
      rec.occupation = occupations.join('; ');
      rec.education = education;
      rec.military = military.join('; ');
      rec.biography = notes.join('\n\n');
      rec.hero_video = ''; rec.photos = []; rec.videos = []; rec.stories = [];
      rec.updated = today;
      rec.aliases = names.slice(1);
      rec.source_ids = [src];
      rec.pedigree = {};
      return rec;
    });
  }

  // ------------------------------------------------------------- comparing
  var US_STATES = { al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california', co: 'colorado', ct: 'connecticut',
    de: 'delaware', dc: 'district of columbia', fl: 'florida', ga: 'georgia', hi: 'hawaii', id: 'idaho', il: 'illinois', 'in': 'indiana',
    ia: 'iowa', ks: 'kansas', ky: 'kentucky', la: 'louisiana', me: 'maine', md: 'maryland', ma: 'massachusetts', mi: 'michigan',
    mn: 'minnesota', ms: 'mississippi', mo: 'missouri', mt: 'montana', ne: 'nebraska', nv: 'nevada', nh: 'new hampshire',
    nj: 'new jersey', nm: 'new mexico', ny: 'new york', nc: 'north carolina', nd: 'north dakota', oh: 'ohio', ok: 'oklahoma',
    or: 'oregon', pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina', sd: 'south dakota', tn: 'tennessee', tx: 'texas',
    ut: 'utah', vt: 'vermont', va: 'virginia', wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming' };
  var USA = new Set(['usa', 'us', 'u s a', 'u s', 'united states', 'united states of america']);

  function normText(s) { return fold(s).replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function placeParts(s) {
    var parts = [];
    String(s || '').split(',').forEach(function (p) {
      p = normText(p);
      p = US_STATES[p] || p;
      if (USA.has(p)) p = 'usa';
      if (p && parts.indexOf(p) < 0) parts.push(p);
    });
    return parts;
  }
  function subset(a, b) { return a.length < b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }
  // 'same', 'refine' (the file says more), 'less' (Storyhold says more) or 'differ'.
  function compareText(sh, gd) {
    var a = normText(sh), b = normText(gd);
    if (a === b) return 'same';
    if (a && b.indexOf(a) >= 0) return 'refine';
    if (b && a.indexOf(b) >= 0) return 'less';
    return 'differ';
  }
  function comparePlace(sh, gd) {
    var a = placeParts(sh), b = placeParts(gd);
    if (sameKey(a, b)) return 'same';
    if (subset(a, b)) return 'refine';
    if (subset(b, a)) return 'less';
    var na = a.join(' '), nb = b.join(' ');
    if (na && nb.indexOf(na) >= 0) return 'refine';
    if (nb && na.indexOf(nb) >= 0) return 'less';
    return 'differ';
  }
  function compareDate(sh, gd) {
    var a = dateKey(sh), b = dateKey(gd);
    if (sameKey(a, b)) return 'same';
    if (a[0] === 'text' || b[0] === 'text') return compareText(sh, gd);
    function within(less, more) {
      if (less[1] !== more[1]) return false;
      if ((less[0] !== '' && less[0] !== 'about') || (more[0] !== '' && more[0] !== less[0])) return false;
      return [2, 3].every(function (i) { return less[i] === null || less[i] === more[i]; });
    }
    function detail(k) { return (k[2] !== null) + (k[3] !== null) + (k[0] === '' ? 1 : 0); }
    if (within(a, b) && detail(b) > detail(a)) return 'refine';
    if (within(b, a) && detail(a) > detail(b)) return 'less';
    return 'differ';
  }
  function mergeList(sh, gd, cmp) {
    var merged = sh.slice(), notes = [];
    gd.forEach(function (item) {
      var results = merged.map(function (x) { return cmp(x, item); });
      if (results.indexOf('same') >= 0 || results.indexOf('less') >= 0) return;
      var i = results.indexOf('refine');
      if (i >= 0) { notes.push('“' + merged[i] + '” → “' + item + '”'); merged[i] = item; }
      else { notes.push('adds “' + item + '”'); merged.push(item); }
    });
    return { merged: merged, notes: notes };
  }

  function birthYearOf(rec) {
    var b = rec && rec.birth;
    var k = b && typeof b === 'object' ? dateKey(b.date) : null;
    return k && k[0] !== 'text' ? k[1] : null;
  }

  function Matcher(people) {
    var self = this;
    this.sh = people; this.bySource = {}; this.byExact = {}; this.byNorm = {};
    function put(map, k, id) { (map[k] = map[k] || new Set()).add(id); }
    Object.keys(people).forEach(function (id) {
      var r = people[id];
      (r.source_ids || []).forEach(function (s) {
        if (!s || typeof s !== 'object') return;
        if (s.uid) self.bySource['uid:' + String(s.uid).toUpperCase()] = id;
        if (s.file && s.xref) self.bySource[s.file + '|' + s.xref] = id;
      });
      [r.name, r.nickname].concat(r.aliases || []).forEach(function (n) {
        if (n && typeof n === 'string') { put(self.byExact, exactKey(n), id); put(self.byNorm, normName(n), id); }
      });
    });
  }
  Matcher.prototype.pick = function (cands, gyear, possible, why) {
    var self = this, ok = [];
    Array.from(cands).sort().forEach(function (id) {
      var y = birthYearOf(self.sh[id]);
      var close = gyear === null || y === null ? null : Math.abs(gyear - y) <= 2;
      if (close === false) possible.push({ id: id, name: self.sh[id].name, why_not: why + ', but born ' + gyear + ' and ' + y });
      else ok.push([id, close]);
    });
    if (ok.length === 1) return ok[0];
    if (ok.length > 1) {
      var sure = ok.filter(function (c) { return c[1] === true; });
      if (sure.length === 1) return sure[0];
      ok.forEach(function (c) { possible.push({ id: c[0], name: self.sh[c[0]].name, why_not: why + ', but more than one person fits' }); });
    }
    return null;
  };
  // {id, confidence, reason, possible}; id null when there is no match.
  Matcher.prototype.match = function (p) {
    var self = this, s = p.source_ids[0];
    var keys = (s.uid ? ['uid:' + String(s.uid).toUpperCase()] : []).concat([s.file + '|' + s.xref]);
    for (var i = 0; i < keys.length; i++) {
      if (this.bySource[keys[i]]) return { id: this.bySource[keys[i]], confidence: 1, reason: 'brought in from this file before', possible: [] };
    }
    var gyear = p._birthYear, names = [p.name].concat(p.aliases), possible = [];
    var cands = new Set();
    names.forEach(function (n) { (self.byExact[exactKey(n)] || []).forEach(function (id) { cands.add(id); }); });
    var c = this.pick(cands, gyear, possible, 'same name');
    if (c) return { id: c[0], confidence: c[1] ? 0.95 : 0.85, reason: c[1] ? 'same name and birth year' : 'same name (no birth year to check)', possible: possible };
    cands = new Set();
    names.forEach(function (n) { var k = normName(n); if (k) (self.byNorm[k] || []).forEach(function (id) { cands.add(id); }); });
    c = this.pick(cands, gyear, possible, 'nearly the same name');
    if (c) return { id: c[0], confidence: c[1] ? 0.8 : 0.55, reason: c[1] ? 'nearly the same name and birth year' : 'nearly the same name (no birth year to check)', possible: possible };
    return { id: null, confidence: 0, reason: 'no one with this name yet', possible: possible };
  };

  function isEmpty(v) { return v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length); }
  var FIELD_LABELS = { 'birth.date': 'Birth date', 'birth.place': 'Birthplace', 'death.date': 'Death date', 'death.place': 'Place of death',
    nickname: 'Nickname', occupation: 'Occupation', military: 'Military', biography: 'Biography', placesLived: 'Places lived',
    education: 'Education', aliases: 'Other names', source_ids: 'Where this person came from', pedigree: 'Adopted, foster, …' };

  // FILL_EMPTY, REFINE and CONFLICT proposals for one matched person.
  function compare(p, existing) {
    var out = [];
    function prop(type, field, from, to, note) {
      out.push({ type: type, person_id: existing.id, person_name: existing.name || existing.id, field: field,
        label: FIELD_LABELS[field] || field, from: from, to: to, note: note || '' });
    }
    function check(field, sh, gd, cmp) {
      if (isEmpty(gd)) return;
      if (isEmpty(sh)) { prop('FILL_EMPTY', field, sh, gd); return; }
      var r = cmp(sh, gd);
      if (r === 'refine') prop('REFINE', field, sh, gd);
      else if (r === 'differ') prop('CONFLICT', field, sh, gd);
    }
    [['birth', 'date'], ['birth', 'place'], ['death', 'date'], ['death', 'place']].forEach(function (sk) {
      var sec = existing[sk[0]] && typeof existing[sk[0]] === 'object' ? existing[sk[0]] : {};
      check(sk[0] + '.' + sk[1], sec[sk[1]] || '', p[sk[0]][sk[1]], sk[1] === 'date' ? compareDate : comparePlace);
    });
    ['nickname', 'occupation', 'military', 'biography'].forEach(function (f) {
      check(f, typeof existing[f] === 'string' ? existing[f] : '', p[f], compareText);
    });
    ['placesLived', 'education'].forEach(function (f) {
      var sh = (Array.isArray(existing[f]) ? existing[f] : []).filter(function (x) { return typeof x === 'string'; });
      if (!p[f].length) return;
      if (!sh.length) { prop('FILL_EMPTY', f, [], p[f]); return; }
      var m = mergeList(sh, p[f], f === 'placesLived' ? comparePlace : compareText);
      if (m.notes.length) prop('REFINE', f, sh, m.merged, m.notes.join('; '));
    });
    var known = Array.isArray(existing.source_ids) ? existing.source_ids : [];
    var src = p.source_ids[0];
    if (!known.some(function (k) { return sameKey(k, src); })) {
      prop('FILL_EMPTY', 'source_ids', known, known.concat([src]), 'So a later import of this file finds this person at once.');
    }
    var have = new Set([existing.name, existing.nickname].concat(existing.aliases || []).filter(Boolean).map(exactKey));
    var add = [p.name].concat(p.aliases).filter(function (a) { return !have.has(exactKey(a)); });
    if (add.length) {
      if (existing.aliases && existing.aliases.length) prop('REFINE', 'aliases', existing.aliases, existing.aliases.concat(add));
      else prop('FILL_EMPTY', 'aliases', [], add);
    }
    var shPed = existing.pedigree && typeof existing.pedigree === 'object' ? existing.pedigree : {};
    var missing = {}, differ = {}, before = {};
    Object.keys(p.pedigree).forEach(function (k) {
      if (!(k in shPed)) missing[k] = p.pedigree[k];
      else if (shPed[k] !== p.pedigree[k]) { differ[k] = p.pedigree[k]; before[k] = shPed[k]; }
    });
    if (Object.keys(missing).length) {
      if (!Object.keys(shPed).length) prop('FILL_EMPTY', 'pedigree', {}, missing);
      else prop('REFINE', 'pedigree', shPed, Object.assign({}, shPed, missing));
    }
    if (Object.keys(differ).length) prop('CONFLICT', 'pedigree', before, Object.assign({}, shPed, differ));
    return out;
  }

  // ------------------------------------------------------------- proposing
  // text: the file's text; fileLabel: its name; existing: {id: record} of
  // the people already in the Storyhold. options.newId(name, isTaken)
  // makes an id for a new person (default: slug + 4 random characters,
  // the way assets/records.js does it). Returns {proposals, warnings,
  // summary}. Each proposal has .checked (ticked unless a CONFLICT).
  function propose(text, fileLabel, existing, options) {
    options = options || {};
    var today = options.today || new Date().toISOString().slice(0, 10);
    var makeId = options.newId || function (name, isTaken) {
      var R = root.StoryholdRecords;
      return R.newId(slugify(name), isTaken);
    };
    var g = parse(text);
    var people = convert(g, fileLabel, today);
    var matcher = new Matcher(existing);
    var results = {}, claimed = {};
    people.forEach(function (p) {
      var m = matcher.match(p);
      if (m.id && claimed[m.id]) {
        var prev = claimed[m.id];
        if (prev.confidence >= m.confidence) {
          m.possible.push({ id: m.id, name: existing[m.id].name, why_not: 'already matched to another person in this file' });
          m = { id: null, confidence: 0, reason: 'its best match was taken by someone else in the file', possible: m.possible };
        } else {
          results[prev.xref] = { id: null, confidence: 0, reason: 'its best match was taken by someone else in the file', possible: [] };
        }
      }
      if (m.id) claimed[m.id] = { confidence: m.confidence, xref: p._xref };
      results[p._xref] = m;
    });

    var taken = new Set(Object.keys(existing)), ids = {}, names = {};
    Object.keys(existing).forEach(function (id) { names[id] = existing[id].name || id; });
    people.forEach(function (p) {
      var m = results[p._xref];
      if (m.id) ids[p._xref] = m.id;
      else {
        var id = makeId(p.name, function (c) { return taken.has(c); });
        taken.add(id);
        ids[p._xref] = id;
        names[id] = p.name;
      }
    });
    people.forEach(function (p) {
      p.id = ids[p._xref];
      RELATIONS.forEach(function (r) { p[r] = p._family[r].filter(function (x) { return x in ids; }).map(function (x) { return ids[x]; }); });
      p.pedigree = {};
      Object.keys(p._pedigree).forEach(function (x) { if (x in ids) p.pedigree[ids[x]] = p._pedigree[x]; });
    });

    var proposals = [], counts = { NEW_PERSON: 0, FILL_EMPTY: 0, REFINE: 0, CONFLICT: 0, LINK: 0 };
    people.forEach(function (p) {
      var m = results[p._xref];
      if (!m.id) {
        var record = {};
        Object.keys(p).forEach(function (k) { if (k.charAt(0) !== '_') record[k] = p[k]; });
        if (!record.aliases.length) delete record.aliases;
        if (!Object.keys(record.pedigree).length) delete record.pedigree;
        record.created = today;
        proposals.push({ type: 'NEW_PERSON', person_id: p.id, person_name: p.name, record: record, possible: m.possible, reason: m.reason });
        counts.NEW_PERSON++;
        return;
      }
      var ex = existing[m.id];
      compare(p, ex).forEach(function (c) { c.reason = m.reason; c.confidence = m.confidence; proposals.push(c); counts[c.type]++; });
      RELATIONS.forEach(function (rel) {
        var have = new Set((ex[rel] || []).filter(function (x) { return typeof x === 'string'; }));
        p[rel].forEach(function (lid) {
          if (have.has(lid)) return;
          var link = { type: 'LINK', person_id: m.id, person_name: ex.name || m.id, relation: rel,
            link_id: lid, link_name: names[lid] || lid, reason: m.reason, confidence: m.confidence };
          if (p.pedigree[lid]) link.pedigree = p.pedigree[lid];
          proposals.push(link);
          counts.LINK++;
        });
      });
    });
    proposals.forEach(function (p, i) { p.key = p.type + ':' + i; p.checked = p.type !== 'CONFLICT'; });
    return {
      proposals: proposals, warnings: g.warnings,
      summary: { file: fileLabel, version: g.version, people: g.people.length, families: g.families.length, counts: counts }
    };
  }

  // ---------------------------------------------------------------- applying
  function setPath(rec, field, value) {
    var parts = field.split('.');
    if (parts.length === 2) {
      if (!rec[parts[0]] || typeof rec[parts[0]] !== 'object') rec[parts[0]] = {};
      rec[parts[0]][parts[1]] = value;
    } else rec[field] = value;
  }
  function getPath(rec, field) {
    var parts = field.split('.');
    return parts.length === 2 ? (rec[parts[0]] || {})[parts[1]] : rec[field];
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  // The ticked proposals as records to write. Never overwrites a person
  // file that exists; a field is changed only if it still holds what it
  // held when the proposal was made; a family link is made only to someone
  // who exists or is being added now. Returns {records: {id: record},
  // created: [ids], changed: [ids], skipped: [{proposal, why}]}.
  function apply(proposals, existing, today) {
    today = today || new Date().toISOString().slice(0, 10);
    var chosen = proposals.filter(function (p) { return p.checked; });
    var out = {}, created = [], changed = [], skipped = [];
    chosen.forEach(function (p) {
      if (p.type !== 'NEW_PERSON') return;
      if (existing[p.person_id]) { skipped.push({ proposal: p, why: 'a person with this id already exists' }); return; }
      out[p.person_id] = clone(p.record);
      created.push(p.person_id);
    });
    function editable(id) {
      if (!out[id]) { if (!existing[id]) return null; out[id] = clone(existing[id]); changed.push(id); }
      return out[id];
    }
    chosen.forEach(function (p) {
      if (p.type === 'NEW_PERSON') return;
      var rec = editable(p.person_id);
      if (!rec) { skipped.push({ proposal: p, why: 'that person is no longer there' }); return; }
      if (p.type === 'LINK') {
        if (!existing[p.link_id] && !out[p.link_id]) { skipped.push({ proposal: p, why: p.link_name + ' isn’t being added' }); return; }
        if (!Array.isArray(rec[p.relation])) rec[p.relation] = [];
        if (rec[p.relation].indexOf(p.link_id) < 0) rec[p.relation].push(p.link_id);
        if (p.pedigree) { if (!rec.pedigree || typeof rec.pedigree !== 'object') rec.pedigree = {}; rec.pedigree[p.link_id] = p.pedigree; }
        return;
      }
      var now = getPath(existing[p.person_id], p.field);
      if (p.type === 'FILL_EMPTY' ? !isEmpty(now) && p.field !== 'source_ids' : !sameKey(now, p.from)) {
        skipped.push({ proposal: p, why: 'it was changed since the file was read' }); return;
      }
      setPath(rec, p.field, clone(p.to));
    });
    // New people: drop links to anyone who isn't there and isn't being added.
    created.forEach(function (id) {
      var rec = out[id];
      RELATIONS.forEach(function (r) { rec[r] = (rec[r] || []).filter(function (x) { return existing[x] || out[x]; }); });
      if (rec.pedigree) Object.keys(rec.pedigree).forEach(function (x) { if (!existing[x] && !out[x]) delete rec.pedigree[x]; });
    });
    changed.forEach(function (id) { out[id].updated = today; });
    return { records: out, created: created, changed: changed, skipped: skipped };
  }

  return {
    decode: decode, parse: parse, convert: convert, propose: propose, apply: apply,
    storyholdDate: storyholdDate, dateYear: dateYear, slugify: slugify, plainLetters: plainLetters,
    compareDate: compareDate, comparePlace: comparePlace, compareText: compareText,
    RELATIONS: RELATIONS, FIELD_LABELS: FIELD_LABELS
  };
});
