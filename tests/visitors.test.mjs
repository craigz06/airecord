import test from 'node:test';
import assert from 'node:assert/strict';
import { botIn, pageOf, noteName, readNote } from '../netlify/lib/visitors.mjs';
import { pageName, listHTML } from '../netlify/lib/visitor-list.mjs';
import { handle } from '../netlify/edge-functions/visitors.mjs';

test('only AI names and real pages are noted', () => {
  assert.equal(botIn('Mozilla/5.0 (iPhone) Safari/604.1'), null);
  assert.equal(botIn('Mozilla/5.0 (compatible; GPTBot/1.3)'), 'GPTBot');
  for (const p of ['/robots.txt', '/visitors', '/visitors.html', '/visitors.json', '/observe', '/assets/x.json', '/a.png', '/../x.md']) assert.equal(pageOf(p), null, p);
  for (const p of ['/', '/agents', '/agents.md', '/stories/2017-transformer.md', '/index.json']) assert.equal(pageOf(p), p);
  const v = readNote(noteName(new Date('2026-12-30T13:05:00Z'), 'GPTBot', 'yes', '/stories/2017-transformer.md'));
  assert.equal(v.page, '/stories/2017-transformer.md'); assert.equal(v.at, '2026-12-30T13:05:00Z');
});
test('page names', () => {
  assert.equal(pageName('/stories/2017-transformer.md'), '“Attention replaces recurrence: the Transformer”');
  assert.equal(pageName('/agents'), 'the invitation'); assert.equal(pageName('/people/openai.json'), 'Openai'); assert.equal(pageName('/'), 'the front page');
});
const keys = ['/', '/agents.md', '/agents'].map((p, i) => ({ key: noteName(new Date(Date.now() - i * 60000), 'ClaudeBot', 'yes', p) }));
const store = () => ({ list: async ({ prefix }) => ({ blobs: keys.filter(b => b.key.startsWith(prefix)) }) });
const next = async () => new Response('<p>top</p><!--visits-->CANNOT<!--/visits--><p>end</p>');
const get = (p, s = store) => handle(new Request('https://airecord.storyhold.net' + p), next, s);
test('the page gets the list, with no script', async () => {
  const t = await (await get('/visitors')).text();
  assert.match(t, /ClaudeBot/); assert.match(t, /the invitation/); assert.match(t, /top.*end/s); assert.doesNotMatch(t, /CANNOT|<script/);
});
test('the data and a failure', async () => {
  assert.equal((await (await get('/visitors.json')).json()).visits.length, 3);
  const bad = () => { throw new Error('down'); };
  assert.equal((await get('/visitors.json', bad)).status, 503); assert.match(await (await get('/visitors', bad)).text(), /CANNOT/);
  assert.match(listHTML([]), /No AI reader/);
});
