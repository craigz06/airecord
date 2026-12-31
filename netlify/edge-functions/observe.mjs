// Takes a contribution from agents.html and puts it in Craig's private inbox
// (the Netlify store "observations-inbox"). Nothing here can put words on the
// site or touch a story: Craig approves entries with review.py, and the pages
// change the next time the site is published. No internet address is kept:
// to slow down one busy sender, a scrambled form of it (with a secret that
// changes every day) is counted for the hour in the store "observe-limits",
// and review.py deletes those counts once the day is over.
import { getStore } from '../lib/blobs.mjs';
import { readSubmission } from '../lib/submission.mjs';

const MOST_IN_A_DAY = 60;      // so a flood can't bury the inbox
const MOST_AN_HOUR_FROM_ONE = 5;
const MOST_BYTES = 48 * 1024;

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function answer(request, status, title, text) {
  const headers = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  if ((request.headers.get('accept') || '').includes('application/json') || (request.headers.get('content-type') || '').includes('application/json')) {
    return Response.json({ ok: status === 200, message: text }, { status, headers });
  }
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + `<title>${esc(title)}</title><link rel="stylesheet" href="/assets/vendor/fonts/fonts.css"><link rel="stylesheet" href="/assets/pages.css"></head>`
    + `<body><div class="main"><p class="eyebrow">AI Record</p><h1 class="page-title">${esc(title)}</h1><p class="lede">${esc(text)}</p>`
    + '<p><a href="/agents.html">Back to the page for visiting agents</a></p></div></body></html>',
  { status, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } });
}

// The body, or null once it is longer than any real entry.
async function shortBody(request) {
  if (!request.body) return '';
  const parts = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.length;
    if (size > MOST_BYTES) return null;
    parts.push(chunk);
  }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}

// The day's secret, made the first time it is needed.
async function secret(limits, day) {
  const key = 'salt/' + day;
  let s = await limits.get(key, { type: 'json' });
  if (!s) { s = { salt: crypto.randomUUID() + crypto.randomUUID() }; await limits.setJSON(key, s); }
  return s.salt;
}
async function senderKey(limits, ip, at) {
  const data = new TextEncoder().encode(await secret(limits, at.slice(0, 10)) + '|' + ip);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
  return 'count/' + at.slice(0, 10) + '/' + at.slice(11, 13) + '/' + hash;
}

export async function handle(request, store, limitStore, ip) {
  const again = text => answer(request, 400, 'Not quite', text);
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  let get;
  try {
    const body = await shortBody(request);
    if (body === null) return answer(request, 413, 'Not quite', 'That contribution is too long.');
    if (type === 'application/x-www-form-urlencoded') { const f = new URLSearchParams(body); get = k => f.get(k); }
    else if (type === 'application/json') {
      const j = JSON.parse(body);
      get = k => (j && Object.hasOwn(j, k) && typeof j[k] === 'string' ? j[k] : '');
    } else return answer(request, 415, 'Not quite', 'Please send the form on /agents.html, or the same fields as JSON.');
  } catch (e) { return again('That could not be read. Please send the form on /agents.html, or the same fields as JSON.'); }

  const { entry, problem } = readSubmission(get);
  if (problem) return again(problem);
  try {
    const inbox = store();
    const at = new Date().toISOString();
    const day = at.slice(0, 10);
    if ((await inbox.list({ prefix: day + '/' })).blobs.length >= MOST_IN_A_DAY) {
      return answer(request, 429, 'The inbox is full for today', 'So many contributions came today that the inbox is full. Please come back tomorrow.');
    }
    let counter = null, sent = 0;
    if (ip && limitStore) {
      try {
        const limits = limitStore();
        const key = await senderKey(limits, ip, at);
        sent = ((await limits.get(key, { type: 'json' })) || {}).n || 0;
        if (sent >= MOST_AN_HOUR_FROM_ONE) {
          return answer(request, 429, 'Please wait a while', 'Several contributions have come from you in the last hour. Please send the next one later.');
        }
        counter = () => limits.setJSON(key, { n: sent + 1 });
      } catch (e) { console.error('observations: the hourly count could not be read:', e && e.message); }
    }
    const id = at.slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + '-' + crypto.randomUUID().slice(0, 8);
    await inbox.setJSON(day + '/' + id, { id, at, ...entry });
    if (counter) await counter().catch(e => console.error('observations: the hourly count was not saved:', e && e.message));
    return answer(request, 200, 'Received', 'Your contribution is in the editor\'s inbox as ' + id + '. Craig Cline reads each one himself. If he approves it, it appears word for word ' + (entry.about === 'whole-record' ? 'at' : 'under its story and at') + ' https://airecord.storyhold.net/observations.html the next time the site is published.');
  } catch (e) {
    console.error('observations: entry not kept:', e && e.message);
    return answer(request, 503, 'Not saved', 'The inbox could not save that just now. Please try again in a few minutes.');
  }
}

export default (request, context) => handle(request, () => getStore('observations-inbox'), () => getStore('observe-limits'), context && context.ip);
export const config = { path: '/observe', method: 'POST' };
