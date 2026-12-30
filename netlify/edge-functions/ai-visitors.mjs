// Notes which AI readers fetch pages on this site, for the list on
// visitors.html. It runs only for
// the names in ../lib/visitors.mjs, never for a person's browser. It never
// changes what the visitor gets, and if it fails the page is served as usual.
import { getStore } from '../lib/blobs.mjs';
import { BOTS, BOT_PATTERN, botIn, pageOf, onList, noteName } from '../lib/visitors.mjs';

// The companies' address lists, kept for 12 hours (10 minutes after a failure).
const lists = new Map();
async function addressList(url) {
  const have = lists.get(url);
  if (have && have.until > Date.now()) return have.list;
  let list = null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (r.ok) list = await r.json();
  } catch (e) { /* the name just goes unchecked */ }
  lists.set(url, { list, until: Date.now() + (list ? 12 * 3600e3 : 600e3) });
  return list;
}

async function note(bot, page, ip) {
  try {
    const url = BOTS[bot].addresses;
    const checked = url ? onList(ip, await addressList(url)) : 'unknown';
    await getStore('visitors').set(noteName(new Date(), bot, checked, page), '');
  } catch (e) { console.error('visitors: visit not noted:', e && e.message); }
}

export default async (request, context) => {
  const response = await context.next();
  const bot = botIn(request.headers.get('user-agent'));
  const page = pageOf(new URL(request.url).pathname);
  // 304: it already had the page and asked whether it changed.
  if (bot && page && (response.status === 200 || response.status === 304)) context.waitUntil(note(bot, page, context.ip));
  return response;
};

export const config = {
  path: '/*',
  excludedPath: ['/assets/*', '/photos/*', '/videos/*', '/audio/*', '/observe', '/visitors', '/visitors.html', '/visitors.json', '/robots.txt'],
  method: 'GET',
  header: { 'user-agent': BOT_PATTERN },
  onError: 'bypass'
};
