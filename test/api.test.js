import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { tmpDir } from './helpers.js';

async function boot() {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { call, close: () => server.close() };
}

test('API: a witnessed deal end to end, then verify, outbox and balance', async () => {
  const { call, close } = await boot();
  try {
    const { body: made } = await call('POST', '/api/sessions', { mode: 'one-to-one', parties: [{ name: 'Ramesh', lang: 'hi' }, { name: 'Meera', lang: 'en' }] });
    const id = made.id;
    const say = (party, text, extra = {}) => call('POST', `/api/sessions/${id}/say`, { party, text, ...extra });

    await say('Ramesh', 'Gawah, note karo');
    await say('Ramesh', 'haan');
    await say('Meera', 'yes');
    await say('Ramesh', 'dedh sau rupaye roz, do hazaar advance mila');
    await say('Ramesh', '10 din kaam kiya');
    await say('Ramesh', 'bas');
    await say('Ramesh', 'haan');
    const last = await say('Meera', 'haan');
    assert.equal(last.body.state, 'filed');

    const recs = await call('GET', '/api/records');
    assert.equal(recs.body.length, 1);
    assert.equal(recs.body[0].terms.length, 3);
    assert.equal((await call('GET', '/api/records/verify')).body.ok, true);
    assert.equal((await call('GET', '/api/outbox')).body.length, 2);

    const bal = await call('GET', '/api/balance?a=Ramesh&b=Meera');
    assert.equal(bal.body.wages, 1500);
    assert.equal(bal.body.due, -500);
  } finally {
    close();
  }
});

test('API: bad input returns a clear error', async () => {
  const { call, close } = await boot();
  try {
    const bad = await call('POST', '/api/sessions', { parties: [{ name: 'A' }] });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /2 to 8/);
    assert.equal((await call('GET', '/api/sessions/99')).status, 404);
    assert.equal((await call('GET', '/api/balance')).status, 400);
    assert.equal((await call('GET', '/healthz')).body.ok, true);
  } finally {
    close();
  }
});
