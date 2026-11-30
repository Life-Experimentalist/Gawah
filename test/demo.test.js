import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMOS } from '../src/demos.js';
import { Session } from '../src/session.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { makeDeps, fixedNow, tmpDir } from './helpers.js';

// The three scripted demos must keep working as the rules change.
async function run(demo) {
  const deps = makeDeps();
  const s = new Session({ id: 1, mode: demo.mode, parties: demo.parties, deps, now: fixedNow, demo: true });
  await s.start();
  const seen = [];
  for (const step of demo.steps) {
    const r = step.action === 'close' ? s.closeRound() : await s.say(step.who, step.text, { via: 'demo' });
    seen.push(r.state);
  }
  return { s, deps, seen };
}

test('demo "wage": filed, complete, balance is wages minus the advance', async () => {
  const { s, deps } = await run(DEMOS.find((d) => d.id === 'wage'));
  assert.equal(s.state, 'filed');
  const [rec] = deps.records.all();
  assert.equal(rec.status, 'complete');
  assert.equal(rec.demo, true);
  assert.deepEqual(rec.terms.map((t) => t.kind).sort(), ['advance', 'daily_rate', 'days_worked']);
  assert.equal(deps.records.verify().ok, true);
});

test('demo "conflict": goes through a conflict, then files at 45,000', async () => {
  const { s, deps, seen } = await run(DEMOS.find((d) => d.id === 'conflict'));
  assert.ok(seen.includes('conflict'));
  assert.equal(s.state, 'filed');
  assert.equal(deps.records.all()[0].terms[0].amount, 45000);
});

test('demo "amend": files 1.0.0, then amends it to 2.0.0 and keeps the original', async () => {
  const demo = DEMOS.find((d) => d.id === 'amend');
  const first = await run(demo);
  assert.equal(first.s.state, 'filed');
  const s2 = new Session({ id: 2, mode: demo.mode, parties: demo.parties, deps: first.deps, now: fixedNow, demo: true, amends: first.deps.records.get(first.s.recordId) });
  await s2.start();
  const seen = [];
  for (const step of demo.then.steps) seen.push((await s2.say(step.who, step.text, { via: 'demo' })).state);
  assert.ok(seen.includes('conflict'));
  assert.equal(s2.state, 'filed');
  const [a, b] = first.deps.records.all();
  assert.equal(a.terms.find((t) => t.kind === 'daily_rate').amount, 300);
  assert.equal(b.terms.find((t) => t.kind === 'daily_rate').amount, 350);
  assert.equal(b.semver, '2.0.0');
  assert.equal(first.deps.records.verify().ok, true);
});

test('demo "group": partial record, one objected, one silent', async () => {
  const { s, deps } = await run(DEMOS.find((d) => d.id === 'group'));
  assert.equal(s.state, 'filed');
  const [rec] = deps.records.all();
  assert.equal(rec.status, 'partial');
  assert.equal(rec.confirmations.Bala.status, 'objected');
  assert.equal(rec.confirmations.Chandu.status, 'silent');
});

test('API: "demo" is accepted as a channel only on a demo session', async () => {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: fixedNow }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body) => (await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
  try {
    const parties = [{ name: 'A', lang: 'hi' }, { name: 'B', lang: 'en' }];
    const plain = await call('POST', '/api/sessions', { mode: 'one-to-one', parties });
    const demo = await call('POST', '/api/sessions', { mode: 'one-to-one', parties, demo: true });
    assert.equal(plain.snapshot.demo, false);
    assert.equal(demo.snapshot.demo, true);
    await call('POST', `/api/sessions/${plain.id}/say`, { party: 'A', text: 'Gawah, note karo', via: 'demo' });
    await call('POST', `/api/sessions/${demo.id}/say`, { party: 'A', text: 'Gawah, note karo', via: 'demo' });
    const p = await call('GET', `/api/sessions/${plain.id}`);
    const d = await call('GET', `/api/sessions/${demo.id}`);
    assert.equal(p.log[0].via, 'voice'); // coerced: a normal session cannot claim "demo"
    assert.equal(d.log[0].via, 'demo');
  } finally {
    server.close();
  }
});
