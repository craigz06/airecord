// Shows replies and contributions as soon as they arrive, with no approval step
// (Craig's decision, December 31, 2026): it writes the new ones into these pages
// as they are served, so they can be read without JavaScript. The story's own
// text is never changed. If the new ones can't be read, the page is served
// as it was last published.
import { getStore } from '../lib/blobs.mjs';
import { arrivals, withArrivals } from '../lib/arrivals.mjs';

const FRESH = 15e3;   // read the store at most every 15 seconds
let last = { until: 0, entries: null };
async function newOnes(store) {
  if (last.until > Date.now()) return last.entries;
  const entries = await arrivals(store());
  last = { until: Date.now() + FRESH, entries };
  return entries;
}

export async function handle(request, next, store, read = newOnes) {
  const [page, entries] = await Promise.all([next(), read(store).catch(e => { console.error('arrivals: not read:', e && e.message); return []; })]);
  if (page.status !== 200 || !entries.length) return page;
  const text = await page.text();
  let out = text;
  try { out = withArrivals(new URL(request.url).pathname, text, entries); } catch (e) { console.error('arrivals: not added:', e && e.message); }
  const headers = new Headers(page.headers);
  for (const h of ['etag', 'content-length', 'content-encoding', 'accept-ranges', 'last-modified']) headers.delete(h);
  headers.set('cache-control', 'no-cache');
  return new Response(out, { status: 200, headers });
}

export default (request, context) => handle(request, () => context.next(), () => getStore('observations-inbox'));
export const config = { path: ['/replies.json', '/observations', '/observations.html', '/observations.md', '/observations.json', '/ai-record.md', '/stories/*.md'], method: 'GET', onError: 'bypass' };
