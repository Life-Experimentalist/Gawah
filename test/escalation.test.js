import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { escalationFor, higher } from '../src/escalation.js';
import { tmpDir } from './helpers.js';

const policy = loadConfig({}).policy;
const up = (terms, current = 'casual', lawyer = { level: 'none' }) => escalationFor({ terms, lawyer, policy, current });

test('escalation: what the details point to, and why', () => {
  assert.equal(up([{ kind: 'credit', amount: 500 }]), null);
  assert.equal(up([{ kind: 'credit', amount: 9999 }]), null);
  assert.equal(up([{ kind: 'credit', amount: 10000 }]).level, 'standard');
  assert.equal(up([{ kind: 'credit', amount: 100000 }]).level, 'important');
  assert.equal(up([{ kind: 'credit', amount: 500, dueInDays: 31 }]).level, 'standard');
  assert.equal(up([{ kind: 'credit', amount: 500, dueInDays: 181 }]).level, 'important');
  assert.equal(up([{ kind: 'credit', amount: 3, repayAmount: 6 }]).reasons[0].id, 'repay_more');
  assert.equal(up([{ kind: 'credit', amount: 3, repayAmount: 3 }]), null);
  assert.equal(up([{ kind: 'deposit', amount: 500 }]).level, 'standard');
  assert.equal(up([{ kind: 'credit', amount: 500 }], 'casual', { level: 'strong' }).level, 'important');
});

test('escalation: never down, and nothing to add once the level is already there', () => {
  assert.equal(higher('important', 'casual'), 'important');
  assert.equal(up([{ kind: 'credit', amount: 15000 }], 'important'), null);
  assert.equal(up([{ kind: 'credit', amount: 15000 }], 'standard'), null);
  assert.equal(up([{ kind: 'credit', amount: 150000 }], 'standard').level, 'important');
  assert.deepEqual(up([{ kind: 'credit', amount: 150000, dueInDays: 40 }], 'standard').reasons.map((r) => r.id), ['amount_important']); // only what raised it
});

async function boot() {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
  };
  return { call, close: () => server.close() };
}

test('escalation end to end: it goes up when the amount grows, stays up when the amount shrinks, and an amendment keeps it', async () => {
  const c = await boot();
  try {
    const A = (await c.call('POST', '/api/people', { name: 'Ramesh', lang: 'en' })).body;
    const B = (await c.call('POST', '/api/people', { name: 'Meera', lang: 'en' })).body;
    await c.call('POST', '/api/connect', { to: A.person.id }, B);
    const d = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'casual', demo: false }, A)).body;
    assert.equal(d.strictness, 'casual');
    const say = (id, text) => c.call('POST', `/api/deals/${id}/statement`, { text, via: 'text' }, A);
    let v = (await say(d.id, 'I gave him 500 rupees')).body;
    assert.equal(v.strictness, 'casual');
    assert.deepEqual(v.escalations, []);
    v = (await say(d.id, '500 nahi, 25000')).body; // a correction
    assert.equal(v.strictness, 'standard');
    assert.equal(v.escalations.length, 1);
    assert.match(v.escalations[0].reasons[0], /₹10,000 or more/);
    v = (await say(d.id, '25000 nahi, 400')).body;
    assert.equal(v.strictness, 'standard'); // the amount went down; the level did not
    assert.equal(v.escalations.length, 1);
    for (const i of v.checklist.filter((x) => x.status === 'open')) await c.call('POST', `/api/deals/${d.id}/answer`, { item: i.id, skip: true }, A);
    await c.call('POST', `/api/deals/${d.id}/send`, {}, A);
    const done = (await c.call('POST', `/api/deals/${d.id}/approve`, {}, B)).body;
    const rec = (await c.call('GET', `/api/records/${done.record.id}`)).body;
    assert.equal(rec.strictness, 'standard');
    assert.deepEqual(rec.escalations[0].reasons, ['amount_standard']);
    // A change to the sealed deal is at least as careful as the deal it changes, even if the pair is set to casual.
    await c.call('PUT', `/api/contacts/${B.person.id}/level`, { level: 'casual' }, A).catch(() => {});
    const amend = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true, amends: done.record.id, strictness: 'casual' }, A)).body;
    assert.equal(amend.strictness, 'standard');
    assert.match(amend.escalations[0].reasons[0], /earlier record was at the standard level/);
  } finally { c.close(); }
});
