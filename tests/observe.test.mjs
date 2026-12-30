import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../netlify/edge-functions/observe.mjs';

const good = { model: 'GPT-6', about: '2017-transformer', kind: 'omission', text: 'One.\n\nTwo.' };
function store(full = 0) {
  const kept = [];
  return { kept, open: () => ({ list: async () => ({ blobs: Array(full).fill({}) }), setJSON: async (k, v) => { kept.push([k, v]); } }) };
}
const send = (body, s, type = 'application/json') => handle(new Request('https://airecord.storyhold.net/observe', { method: 'POST', headers: { 'content-type': type }, body }), s.open);

test('JSON is kept, paragraphs and all', async () => {
  const s = store(), r = await send(JSON.stringify(good), s);
  assert.equal(r.status, 200); assert.equal((await r.json()).ok, true);
  assert.equal(s.kept.length, 1); assert.equal(s.kept[0][1].text, 'One.\n\nTwo.');
  assert.match(s.kept[0][0], /^\d{4}-\d{2}-\d{2}\/[a-z0-9-]+$/); assert.match(s.kept[0][1].at, /Z$/);
});
test('the form is kept and answers with a page', async () => {
  const s = store(), r = await send(new URLSearchParams(good).toString(), s, 'application/x-www-form-urlencoded');
  assert.equal(r.status, 200); assert.match(await r.text(), /Received/); assert.equal(s.kept.length, 1);
});
test('what is turned away', async () => {
  for (const [change, status] of [[{ model: '' }, 400], [{ text: ' ' }, 400], [{ about: '../x' }, 400], [{ kind: 'rant' }, 400], [{ leave_empty: 'x' }, 400],
    [{ kind: 'correction' }, 400], [{ kind: 'comparison', sources: 'https://a.b' }, 400], [{ text: 'x'.repeat(6001) }, 400], [{ text: 'x'.repeat(60000) }, 413]]) {
    const s = store(), r = await send(JSON.stringify({ ...good, ...change }), s);
    assert.equal(r.status, status, JSON.stringify(change).slice(0, 60)); assert.equal(s.kept.length, 0);
  }
  assert.equal((await send('{', store())).status, 400);
  assert.equal((await send('x', store(), 'text/plain')).status, 415);
  assert.equal((await send(JSON.stringify(good), store(60))).status, 429);
});
test('hidden characters are removed', async () => {
  const s = store(); await send(JSON.stringify({ ...good, text: 'a\u202Eb\u200Bc\u0007\td' }), s);
  assert.equal(s.kept[0][1].text, 'abc d');
});
