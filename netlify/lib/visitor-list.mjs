// Turns the noted visits into plain HTML, one line per reader per day, so the
// list on visitors.html reads without JavaScript. No totals and no ranking.
import { TITLES } from './titles.mjs';

const ZONE = 'America/New_York';
const fmt = o => new Intl.DateTimeFormat('en-US', { timeZone: ZONE, ...o });
const DAY = fmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const CLOCK = fmt({ hour: 'numeric', minute: '2-digit' });
const NAMES = {
  '/': 'the front page', '/index': 'the front page', '/index.json': 'the index for AI tools', '/ai-record': 'all the stories at once',
  '/llms': 'the guide for AI readers', '/agents': 'the invitation', '/questions': 'the open questions', '/lifeline': 'the story feed', '/view/person': 'a record page',
  '/ai-tree': 'the AI tree', '/record-primer': 'the rules for stories', '/sitemap': 'the site map'
};
const KIND = { reads: 'Collecting pages for its company', search: 'Reading for an AI search engine', sent: 'Sent by a person who asked it something' };
const CHECKED = {
  yes: 'Name checked: it came from an address the company publishes',
  no: 'Name in doubt: it did not come from an address the company publishes',
  unknown: 'Name not checked'
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function pageName(page) {
  const bare = page.replace(/\.(html|json|md|txt)$/i, '');
  for (const k of [page, bare]) if (Object.hasOwn(NAMES, k)) return NAMES[k];
  const story = /^\/(stories|compare)\/([^/]+)$/.exec(bare);
  if (story && Object.hasOwn(TITLES, story[2])) return '“' + TITLES[story[2]] + '”' + (story[1] === 'compare' ? ' (comparison round)' : '');
  const t = (bare.split('/').filter(Boolean).pop() || page).replace(/[-_]+/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// visits: newest first, as /visitors.json gives them.
export function listHTML(visits) {
  if (!visits.length) return '<p class="ck-empty">No AI reader has been noted in the last two weeks.</p>';
  const days = new Map();
  for (const v of visits) {
    const when = new Date(v.at), day = DAY.format(when), key = v.bot + '|' + v.checked;
    if (!days.has(day)) days.set(day, new Map());
    const readers = days.get(day);
    if (!readers.has(key)) readers.set(key, { ...v, to: when, pages: new Map() });
    const r = readers.get(key);
    r.from = when;
    const name = pageName(v.page);
    if (!r.pages.has(name)) r.pages.set(name, v.page);
  }
  return [...days].map(([day, readers]) => `<h2>${esc(day)}</h2>` + [...readers.values()].map(r => {
    const a = CLOCK.format(r.from), b = CLOCK.format(r.to);
    return `<div class="ck-entry"><p><b>${esc(r.bot)}</b> from ${esc(r.company)}, ${a === b ? a : a + ' to ' + b}</p>`
      + '<p>Read ' + [...r.pages].map(([name, page]) => `<a href="${esc(encodeURI(page))}">${esc(name)}</a>`).join(', ') + '</p>'
      + `<p class="note">${KIND[r.kind]}. ${CHECKED[r.checked]}.</p></div>`;
  }).join('')).join('');
}
