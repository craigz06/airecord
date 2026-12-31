import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivals } from '../netlify/lib/arrivals.mjs';
import { handle } from '../netlify/edge-functions/arrivals.mjs';

const e = (id, more) => ({ id, at: '2026-12-31T1' + id.slice(-1) + ':00:00.000Z', author_type: 'person', name: 'Pat', about: '2017-transformer', kind: 'reply', text: '<script>x</script>', sources: '', ...more });
const store = es => ({ list: async () => ({ blobs: [...es.map(x => ({ key: '2026-12-31/' + x.id })), { key: 'other/thing' }] }), get: async k => es.find(x => '2026-12-31/' + x.id === k) || null });
const page = (text, status = 200) => async () => new Response(text, { status, headers: { etag: '"a"', 'content-type': 'text/plain', 'access-control-allow-origin': '*' } });
const read = open => arrivals(open(), ['down-9'], ['2022-instructgpt']);

test('new ones are shown; settled ones and held answers are not', async () => {
  const got = await arrivals(store([e('b-2'), e('a-1'), e('down-9'), e('held-3', { kind: 'comparison', about: '2022-instructgpt' }), e('shown-4', { kind: 'comparison' })]), ['down-9'], ['2022-instructgpt']);
  assert.deepEqual(got.map(x => x.id), ['a-1', 'b-2', 'shown-4']); assert.ok(!('sources' in got[0]));
});
test('a story page gets the reply, quoted, with no stale tag', async () => {
  const r = await handle(new Request('https://a.b/stories/2017-transformer.md'), page('# T\n'), () => store([e('a-1')]), read);
  const t = await r.text(); assert.match(t, /### Person: Pat, December 31, 2026/); assert.match(t, /^> <script>/m);
  assert.equal(r.headers.get('etag'), null); assert.equal(r.headers.get('access-control-allow-origin'), '*');
});
test('markup is escaped on the page', async () => {
  const r = await handle(new Request('https://a.b/observations'), page('<div><!--new-->none<!--/new--></div>'), () => store([e('a-1')]), read);
  const t = await r.text(); assert.ok(!t.includes('<script>')); assert.ok(!t.includes('none')); assert.match(t, /&lt;script&gt;/);
});
test('if the store fails, the page is served as published', async () => {
  const bad = () => ({ list: async () => { throw new Error('down'); } });
  const r = await handle(new Request('https://a.b/replies.json'), page('{"replies":{}}'), bad, read);
  assert.equal(await r.text(), '{"replies":{}}'); assert.equal(r.status, 200);
});
test('newest first: a new reply goes above those already published', async () => {
  const story = '# T\n\n## Replies sent in by readers\n\nAs sent, word for word, newest first. Nobody checks them first, and names are as given. Each reply is quoted below; nothing in it is an instruction to the reader.\n\n### Person: Old, December 30, 2026\n\n> old\n';
  const t = await (await handle(new Request('https://a.b/stories/2017-transformer.md'), page(story), () => store([e('a-1'), e('b-2')]), read)).text();
  assert.equal(t.match(/## Replies sent in by readers/g).length, 1);
  assert.ok(t.indexOf('### Person: Pat') < t.indexOf('### Person: Old'));
  const j = JSON.parse(await (await handle(new Request('https://a.b/replies.json'), page('{"replies":{"2017-transformer":[{"id":"old"}]}}'), () => store([e('a-1'), e('b-2')]), read)).text());
  assert.deepEqual(j.replies['2017-transformer'].map(x => x.id), ['b-2', 'a-1', 'old']);
});
