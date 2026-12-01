import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fsStorage, sqlStorage } from '../src/storage.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { RecordStore } from '../src/records.js';
import { tmpDir } from './helpers.js';

/** Stands in for a Durable Object's `ctx.storage.sql`, using Node's built-in SQLite. */
const fakeSql = () => {
  const db = new DatabaseSync(':memory:');
  return {
    // Like the real thing, a statement runs when exec is called, not when the cursor is read.
    exec: (q, ...b) => { const st = db.prepare(q); const out = /^\s*select/i.test(q) ? st.all(...b) : (st.run(...b), []); return { toArray: () => out }; },
  };
};

const backends = {
  fs: () => fsStorage(tmpDir()),
  sql: () => sqlStorage(fakeSql()),
};

for (const [name, make] of Object.entries(backends)) {
  test(`${name} storage: write, read, append, list, exists`, () => {
    const s = make();
    assert.equal(s.read('nothing.json'), null);
    assert.equal(s.exists('nothing.json'), false);
    s.write('people.json', '{"a":1}');
    assert.equal(s.read('people.json'), '{"a":1}');
    s.write('people.json', '{"a":2}'); // a rewrite replaces
    assert.equal(s.read('people.json'), '{"a":2}');
    s.append('ledger.jsonl', 'one\n');
    s.append('ledger.jsonl', 'two\n');
    assert.equal(s.read('ledger.jsonl'), 'one\ntwo\n');
    s.write('deals/1.json', '{}');
    s.write('deals/2.json', '{}');
    s.write('audio/x.wav', Buffer.from([1, 2, 3]));
    assert.deepEqual(s.list('deals').sort(), ['deals/1.json', 'deals/2.json']);
    assert.equal(s.exists('audio/x.wav'), true);
    assert.deepEqual([...s.readBytes('audio/x.wav')], [1, 2, 3]);
    assert.ok(s.bytes() > 0);
  });

  test(`${name} storage: refuses names that could escape`, () => {
    const s = make();
    for (const bad of ['../x', '/etc/passwd', 'a//b', '']) assert.throws(() => s.write(bad, 'x'));
  });
}

test('sql storage: a recording bigger than one chunk comes back byte for byte', () => {
  const s = sqlStorage(fakeSql());
  const big = Buffer.alloc(2_500_000);
  for (let i = 0; i < big.length; i += 997) big[i] = i % 251;
  s.write('audio/big.wav', big);
  assert.deepEqual(s.readBytes('audio/big.wav'), big);
});

test('sql storage: wipe removes everything, and only wipe does', () => {
  const s = sqlStorage(fakeSql());
  s.write('a.json', '1');
  s.append('b.jsonl', 'x\n');
  s.wipe();
  assert.equal(s.exists('a.json'), false);
  assert.equal(s.read('b.jsonl'), null);
});

test('the hash chain is the same on either storage', () => {
  const body = { terms: [{ kind: 'credit', amount: 5000 }], by: 'a' };
  const a = new RecordStore(fsStorage(tmpDir()));
  const b = new RecordStore(sqlStorage(fakeSql()));
  const fa = a.file.add({ id: 1, prev: '0', body });
  const fb = b.file.add({ id: 1, prev: '0', body });
  assert.deepEqual(a.all(), b.all());
  assert.deepEqual(fa, fb);
});

test('the whole app runs on SQL storage and a restart finds everything again', async () => {
  const sql = fakeSql();
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const boot = () => {
    const server = createApp({ config, storage: sqlStorage(sql), now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (method, p, body, who) => {
      const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    return { call, close: () => server.close() };
  };
  const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40, 9)]).toString('base64');
  let c = boot();
  let before;
  const A = (await c.call('POST', '/api/people', { name: 'Ramesh', lang: 'hi' })).body;
  const B = (await c.call('POST', '/api/people', { name: 'Meera', lang: 'en' })).body;
  await c.call('POST', '/api/connect', { to: A.person.id }, B);
  const d = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'casual' }, A)).body;
  await c.call('POST', `/api/deals/${d.id}/statement`, { text: 'Main Meera ko 5000 dunga, 30 din mein', via: 'text', audio: wav, mime: 'audio/wav' }, A);
  await c.call('POST', `/api/deals/${d.id}/send`, {}, A);
  await c.call('POST', `/api/deals/${d.id}/approve`, { via: 'tap' }, B);
  try {
    before = (await c.call('GET', `/api/deals/${d.id}`, null, B)).body;
    assert.equal(before.status, 'filed');
  } finally { c.close(); }

  c = boot(); // a new app over the same database: what a Durable Object does when it wakes up
  try {
    const after = (await c.call('GET', `/api/deals/${d.id}`, null, B)).body;
    assert.equal(after.status, 'filed');
    assert.equal(after.record.id, before.record.id);
    assert.equal(after.clips.length, before.clips.length);
    assert.match(after.clips[0].sha256, /^[0-9a-f]{64}$/);
  } finally { c.close(); }
});
