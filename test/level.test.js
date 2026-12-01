import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { tmpDir } from './helpers.js';

async function boot() {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  const reg = async (name, lang) => (await call('POST', '/api/people', { name, lang })).body;
  return { call, reg, close: () => server.close() };
}

test('the person who showed their code picks how careful; the one who scanned follows it', async () => {
  const c = await boot();
  try {
    const A = await c.reg('Ramesh', 'hi');
    const B = await c.reg('Meera', 'en');
    await c.call('POST', '/api/connect', { to: A.person.id }, B); // B scans A's code, so A is the host

    const asA = (await c.call('GET', `/api/contacts/${B.person.id}`, null, A)).body.level;
    const asB = (await c.call('GET', `/api/contacts/${A.person.id}`, null, B)).body.level;
    assert.deepEqual([asA.byMe, asB.byMe, asB.by, asA.chosen], [true, false, 'Ramesh', false]);

    // The scanner cannot set it, and what they ask for is not used.
    assert.equal((await c.call('PUT', `/api/contacts/${A.person.id}/level`, { level: 'casual' }, B)).status, 403);
    const asked = (await c.call('POST', '/api/deals', { with: A.person.id, consent: true, strictness: 'casual' }, B)).body;
    assert.equal(asked.strictness, 'standard'); // the default until A chooses

    // The host sets it once, and it holds for deals started by either person.
    assert.equal((await c.call('PUT', `/api/contacts/${B.person.id}/level`, { level: 'important' }, A)).status, 200);
    assert.equal((await c.call('PUT', `/api/contacts/${B.person.id}/level`, { level: 'nonsense' }, A)).status, 400);
    const byB = (await c.call('POST', '/api/deals', { with: A.person.id, consent: true, strictness: 'casual' }, B)).body;
    const byA = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true }, A)).body;
    assert.equal(byB.strictness, 'important');
    assert.equal(byA.strictness, 'important');

    // Asking for a level when the host starts a deal also remembers it for next time.
    const lower = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'casual' }, A)).body;
    assert.equal(lower.strictness, 'casual');
    assert.equal((await c.call('GET', `/api/contacts/${A.person.id}`, null, B)).body.level.value, 'casual');
  } finally { c.close(); }
});
