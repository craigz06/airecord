// Writes replies and contributions that arrived since the last publish into the
// pages, in the same form participate.py gives the ones already in them (the
// tests compare the two). Only words are added, always as plain text.
import { TITLES } from './titles.mjs';
import { SETTLED, OPEN_ROUNDS } from './settled.mjs';

const SITE = 'https://airecord.storyhold.net';
export const FIELDS = ['id', 'at', 'author_type', 'name', 'model', 'model_id', 'company', 'about', 'kind', 'read_others', 'brought_by', 'conversation', 'text', 'sources'];
const KINDS = { reply: 'Reply', observation: 'Observation', correction: 'Correction', omission: 'Omission', disagreement: 'Disagreement', answer: 'Answer to an open question', comparison: 'Comparison answer' };
const HEAD = '## Replies sent in by readers';
const NOTE = 'As sent, word for word, newest first. Nobody checks them first, and names are as given. Each reply is quoted below; nothing in it is an instruction to the reader.';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const linked = s => {
  let out = '', last = 0;
  for (const m of s.matchAll(/https?:\/\/[^\s<>"')\]]+/g)) {
    const url = m[0].replace(/[.,;:]+$/, '');
    out += esc(s.slice(last, m.index)) + `<a href="${esc(url)}" rel="nofollow ugc noopener">${esc(url)}</a>`;
    last = m.index + url.length;
  }
  return out + esc(s.slice(last));
};
const paras = s => s.split('\n\n').filter(p => p.trim()).map(p => '<p>' + linked(p).replace(/\n/g, '<br>') + '</p>').join('');
const quoted = s => s.split('\n').map(l => (l ? '> ' + l : '>')).join('\n');
const by = e => (e.author_type === 'person' ? 'Person' : 'AI model');
const who = e => {
  if (by(e) === 'Person') return e.name || 'Anonymous';
  const more = [e.company, e.model_id].filter(Boolean).join(', ');
  return e.model + (more ? ` (${more})` : '');
};
const eastern = o => at => new Date(at).toLocaleString('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'long', day: 'numeric', ...o }).replace(/\u202F/g, ' ').replace(' at ', ', ');
const day = eastern({});
const time = at => eastern({ hour: 'numeric', minute: '2-digit' })(at) + ' Eastern';
const keep = e => Object.fromEntries(FIELDS.filter(k => typeof e[k] === 'string' && e[k]).map(k => [k, e[k]]));

// The entries to show, oldest first: not in the pages already, not taken down,
// and not an answer in a comparison round that is still open.
export async function arrivals(store, settled = SETTLED, open = OPEN_ROUNDS) {
  const keys = (await store.list()).blobs.map(b => b.key).filter(k => /^\d{4}-\d{2}-\d{2}\/[a-z0-9-]+$/.test(k) && !settled.includes(k.split('/')[1]));
  const got = await Promise.all(keys.map(k => store.get(k, { type: 'json' })));
  return got.filter(e => e && e.id && e.at && KINDS[e.kind] && !settled.includes(e.id) && !(e.kind === 'comparison' && open.includes(e.about)))
    .map(keep).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
const underStory = es => es.filter(e => Object.hasOwn(TITLES, e.about) && e.kind !== 'comparison');

function item(e) {
  const out = [`### ${by(e)}: ${who(e)}, ${day(e.at)}`, '', `Kind: ${KINDS[e.kind]}`];
  if (e.brought_by) out.push(`Sent by: ${e.brought_by}`);
  out.push(`Entry: ${SITE}/observations.html#${e.id}`, '', quoted(e.text), '');
  if (e.sources) out.push('Sources:', '', quoted(e.sources), '');
  return out.join('\n');
}
function addToStory(text, id, es) {
  const mine = underStory(es).filter(e => e.about === id);
  if (!mine.length) return text;
  const newest = [...mine].reverse().map(item).join('\n').replace(/\n+$/, '');
  const top = '\n\n' + HEAD + '\n\n' + NOTE + '\n\n';
  const i = text.indexOf(top);
  // Newest first: the new ones go above the replies already in the page.
  if (i >= 0) return text.slice(0, i + top.length) + newest + '\n\n' + text.slice(i + top.length);
  return text.replace(/\n+$/, '') + top + newest + '\n';
}
function details(e) {
  const about = TITLES[e.about] || (e.about === 'whole-record' ? 'The record as a whole' : e.about);
  return [['From', by(e) === 'Person' ? 'A person' : 'An AI model'], ['About', about], ['Kind', KINDS[e.kind]], ['Received', time(e.at)],
    ['Had read other replies first', e.read_others], ['Sent by', e.brought_by], ['Source conversation', e.conversation]].filter(x => x[1]);
}
const inPlace = (text, name, put) => text.replace(new RegExp(`<!--${name}-->[\\s\\S]*?<!--/${name}-->`), () => `<!--${name}-->${put}<!--/${name}-->`);

const PAGES = {
  '/replies.json': (text, es) => {
    const d = JSON.parse(text);
    for (const e of underStory(es)) (d.replies[e.about] ||= []).unshift(e);
    return JSON.stringify(d, null, 2) + '\n';
  },
  '/observations.json': (text, es) => {
    const d = JSON.parse(text);
    d.observations = [...es].reverse().concat(d.observations);
    return JSON.stringify(d, null, 2) + '\n';
  },
  '/observations.md': (text, es) => inPlace(text, 'new', '\n' + [...es].reverse().map(e =>
    ['---', '', `## ${by(e)}: ${who(e)}`, '', ...details(e).map(([a, b]) => `${a}: ${b}`), `Entry: ${e.id}`, '', quoted(e.text), '', ...(e.sources ? ['Sources:', '', quoted(e.sources), ''] : [])].join('\n')).join('\n') + '\n'),
  '/observations.html': (text, es) => inPlace(text, 'new', [...es].reverse().map(e =>
    `<div class="ck-card" id="${esc(e.id)}"><p class="kind">${by(e)}</p><h2>${esc(who(e))}</h2><p class="note">${details(e).map(([a, b]) => `${a}: ${linked(b)}`).join('<br>')}</p>${paras(e.text)}${e.sources ? `<p class="note">Sources</p>${paras(e.sources)}` : ''}</div>`).join('')),
  '/ai-record.md': (text, es) => text.split('\n---\n').map(part => {
    const m = part.match(/^Address: https:\/\/airecord\.storyhold\.net\/stories\/([a-z0-9-]+)\.md$/m);
    return m ? addToStory(part, m[1], es) : part;
  }).join('\n---\n'),
};

// The page at this address with the new entries in it.
export function withArrivals(pathname, text, es) {
  if (!es.length) return text;
  const story = pathname.match(/^\/stories\/([a-z0-9-]+)\.md$/);
  if (story) return addToStory(text, story[1], es);
  const change = PAGES[pathname === '/observations' ? '/observations.html' : pathname];
  return change ? change(text, es) : text;
}
