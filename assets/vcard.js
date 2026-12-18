// Phone contacts: read a vCard file (.vcf, as exported by the Mac's Contacts
// app or an iPhone). lifeline.html's Contacts rail keeps only each name and
// its phone numbers (contactList), saved as contacts/phone-contacts.json,
// which is kept in the private git repo (so it syncs between computers) but
// never goes into the published site, family copies or the AI Primer.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StoryholdVcard = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // vCard text escapes: \n, \, \; and \\.
  function unescape(s) {
    return String(s || '').replace(/\\([nN,;\\:])/g, function (_, c) { return c === 'n' || c === 'N' ? '\n' : c; });
  }
  // Split on ; (or ,) that are not escaped.
  function splitUnescaped(s, sep) {
    var out = [], cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === '\\' && i + 1 < s.length) { cur += c + s[i + 1]; i++; continue; }
      if (c === sep) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    return out;
  }
  function tidy(s) { return unescape(s).replace(/\s*\n\s*/g, ', ').replace(/\s+/g, ' ').trim(); }

  // Apple's built-in labels look like _$!<Mobile>!$_.
  function appleLabel(s) {
    var m = /^_\$!<(.*)>!\$_$/.exec(String(s || '').trim());
    return m ? m[1] : String(s || '').trim();
  }
  var TYPE_NAMES = { cell: 'mobile', iphone: 'iPhone', home: 'home', work: 'work', main: 'main', fax: 'fax', pager: 'pager', other: 'other' };
  function labelFromTypes(types) {
    for (var i = 0; i < types.length; i++) {
      var t = types[i].toLowerCase();
      if (t === 'fax') return types.some(function (x) { return /^home$/i.test(x); }) ? 'home fax' : 'work fax';
    }
    for (var j = 0; j < types.length; j++) {
      var n = TYPE_NAMES[types[j].toLowerCase()];
      if (n) return n;
    }
    return '';
  }

  // One content line -> {group, name, params: {type: [...], ...}, value}.
  function parseLine(line) {
    var colon = -1, quoted = false;
    for (var i = 0; i < line.length; i++) {
      if (line[i] === '"') quoted = !quoted;
      else if (line[i] === ':' && !quoted) { colon = i; break; }
    }
    if (colon < 0) return null;
    var head = line.slice(0, colon), value = line.slice(colon + 1);
    var parts = head.split(';');
    var name = parts.shift(), group = '';
    var dot = name.indexOf('.');
    if (dot >= 0) { group = name.slice(0, dot); name = name.slice(dot + 1); }
    var params = { type: [] };
    parts.forEach(function (p) {
      var eq = p.indexOf('=');
      var k = (eq >= 0 ? p.slice(0, eq) : 'type').toLowerCase();
      var v = (eq >= 0 ? p.slice(eq + 1) : p).replace(/^"|"$/g, '');
      if (k === 'type') v.split(',').forEach(function (x) { if (x) params.type.push(x); });
      else params[k] = v;
    });
    return { group: group, name: name.toUpperCase(), params: params, value: value };
  }

  // The whole file -> [contact]. Each contact:
  // {name, first, last, organization, title, business, phones: [{label, value}],
  //  emails: [{label, value}], addresses: [{label, street, city, region,
  //  postcode, country}], urls: [{label, value}], related: [{label, name}],
  //  birthday, note, uid, hasPhoto}
  function parse(text) {
    // Unfold: a line that starts with a space or tab continues the one before.
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    var out = [], card = null, labels = {};
    lines.forEach(function (raw) {
      if (!raw.trim()) return;
      var l = parseLine(raw);
      if (!l) return;
      if (l.name === 'BEGIN' && /^vcard$/i.test(l.value.trim())) {
        card = { name: '', first: '', last: '', organization: '', title: '', business: false, phones: [], emails: [], addresses: [], urls: [], related: [], birthday: '', note: '', uid: '', hasPhoto: false, _items: [] };
        labels = {};
        return;
      }
      if (!card) return;
      if (l.name === 'END') { finish(card, labels); out.push(card); card = null; return; }
      if (l.name === 'X-ABLABEL' && l.group) { labels[l.group] = appleLabel(tidy(l.value)); return; }
      card._items.push(l);
    });
    return out;
  }

  function finish(card, labels) {
    card._items.forEach(function (l) {
      var label = (l.group && labels[l.group]) || labelFromTypes(l.params.type);
      var v = l.value;
      switch (l.name) {
        case 'FN': card.name = tidy(v); break;
        case 'N': {
          var n = splitUnescaped(v, ';').map(tidy);
          card.last = n[0] || ''; card.first = n[1] || '';
          break;
        }
        case 'ORG': card.organization = splitUnescaped(v, ';').map(tidy).filter(Boolean).join(', '); break;
        case 'TITLE': card.title = tidy(v); break;
        case 'TEL': if (tidy(v)) card.phones.push({ label: label, value: tidy(v) }); break;
        case 'EMAIL': if (tidy(v)) card.emails.push({ label: label, value: tidy(v) }); break;
        case 'URL': if (tidy(v)) card.urls.push({ label: label, value: tidy(v) }); break;
        case 'ADR': {
          var a = splitUnescaped(v, ';').map(tidy);
          var addr = { label: label, street: [a[0], a[1], a[2]].filter(Boolean).join(', '), city: a[3] || '', region: a[4] || '', postcode: a[5] || '', country: a[6] || '' };
          if (addr.street || addr.city || addr.region || addr.postcode || addr.country) card.addresses.push(addr);
          break;
        }
        case 'X-ABRELATEDNAMES': if (tidy(v)) card.related.push({ label: label, name: tidy(v) }); break;
        case 'BDAY': card.birthday = tidy(v).replace(/^-{2}/, ''); break;
        case 'NOTE': card.note = unescape(v).trim(); break;
        case 'UID': card.uid = tidy(v); break;
        case 'PHOTO': card.hasPhoto = true; break;
        case 'X-ABSHOWAS': if (/company/i.test(v)) card.business = true; break;
      }
    });
    delete card._items;
    if (!card.name) card.name = [card.first, card.last].filter(Boolean).join(' ') || card.organization;
  }

  // Names compare without case, accents, punctuation or extra spaces.
  function nameKey(s) {
    return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Name and phone numbers only, one entry per name (cards with the same
  // name are combined), sorted by name.
  function contactList(text) {
    var byKey = {}, out = [];
    parse(text).forEach(function (c) {
      if (!c.name) return;
      var k = nameKey(c.name) || c.name;
      var e = byKey[k];
      if (!e) { e = byKey[k] = { name: c.name, phones: [] }; out.push(e); }
      c.phones.forEach(function (t) {
        var digits = t.value.replace(/[^0-9]/g, '');
        if (!e.phones.some(function (x) { return x.value.replace(/[^0-9]/g, '') === digits; })) e.phones.push({ label: t.label, value: t.value });
      });
    });
    return out.sort(function (x, y) { return x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }); });
  }

  return { parse: parse, contactList: contactList, nameKey: nameKey };
});
