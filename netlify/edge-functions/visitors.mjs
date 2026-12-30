// visitors.html with the list written in, and the same list as /visitors.json:
// the AI readers noted by ai-visitors.mjs over the last 14 days. Kept for five
// minutes at Netlify, so a busy page doesn't read the notes each time.
import { getStore } from '../lib/blobs.mjs';
import { PREFIX, lastDays, readNote } from '../lib/visitors.mjs';
import { listHTML } from '../lib/visitor-list.mjs';

const DAYS = 14;
const FRESH = { 'cache-control': 'public, max-age=60', 'netlify-cdn-cache-control': 'public, s-maxage=300' };

export async function handle(request, next, store) {
  const json = new URL(request.url).pathname.endsWith('.json');
  let visits = null;
  try {
    const notes = store();
    const days = await Promise.all(lastDays(new Date(), DAYS).map(d => notes.list({ prefix: PREFIX + d + '/' })));
    visits = days.flatMap(d => d.blobs.map(b => readNote(b.key))).filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  } catch (e) { console.error('visitors: list not read:', e && e.message); }
  const keep = visits ? FRESH : { 'cache-control': 'no-store' };
  if (json) return Response.json(visits ? { days: DAYS, visits } : { error: 'unavailable' }, { status: visits ? 200 : 503, headers: { ...keep, 'access-control-allow-origin': '*' } });
  const page = await next();
  if (!visits || page.status !== 200) return page;   // the page itself says the list can't be read
  const html = (await page.text()).replace(/<!--visits-->[\s\S]*?<!--\/visits-->/, () => listHTML(visits));
  return new Response(html, { headers: { ...keep, 'content-type': 'text/html; charset=utf-8' } });
}

export default (request, context) => handle(request, () => context.next(), () => getStore('visitors'));
export const config = { path: ['/visitors', '/visitors.html', '/visitors.json'], method: 'GET', cache: 'manual' };
