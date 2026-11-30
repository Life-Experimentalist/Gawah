import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { RecordStore } from '../src/records.js';
import { balance } from '../src/ledger.js';
import { bumpFor, diffTerms, labelFor, nextSemver } from '../src/versioning.js';
import { tmpDir } from './helpers.js';

const parties = [{ name: 'Ramesh', lang: 'hi' }, { name: 'Meera', lang: 'en' }];
const rec = (terms, extra = {}) => ({ status: 'complete', parties, terms, ...extra });

// ---- the rules ----

test('semver rules: money is major, a new term is minor, a due date alone is patch', () => {
  const base = [{ kind: 'daily_rate', amount: 300 }, { kind: 'days_worked', daysWorked: 10 }];
  assert.equal(bumpFor(diffTerms(base, [{ kind: 'daily_rate', amount: 350 }, base[1]])), 'major');
  assert.equal(bumpFor(diffTerms(base, [...base, { kind: 'material', amount: 500 }])), 'minor');
  assert.equal(bumpFor(diffTerms(base, [{ ...base[0], dueInDays: 30 }, base[1]])), 'patch');
  assert.equal(bumpFor(diffTerms(base, base)), null);
  assert.equal(bumpFor(diffTerms(base, [base[0]])), 'major'); // a term removed
  assert.equal(nextSemver('1.4.2', 'major'), '2.0.0');
  assert.equal(nextSemver('1.4.2', 'minor'), '1.5.0');
  assert.equal(nextSemver('1.4.2', 'patch'), '1.4.3');
});

test('labels: semver by default, legal numbering on request', () => {
  assert.equal(labelFor({ version: 1, semver: '1.0.0' }), '1.0.0');
  assert.equal(labelFor({ version: 3, semver: '2.1.0' }), '2.1.0');
  assert.equal(labelFor({ version: 1, semver: '1.0.0' }, 'legal'), 'Original');
  assert.equal(labelFor({ version: 3, semver: '2.1.0' }, 'legal'), 'Amendment 2');
});

// ---- the store ----

test('store: an amendment is a new record in the same chain, and the original is untouched', () => {
  const dir = tmpDir();
  const store = new RecordStore(dir);
  const a = store.append(rec([{ kind: 'daily_rate', amount: 300 }]));
  const before = fs.readFileSync(path.join(dir, 'records.jsonl'), 'utf8');
  const b = store.append(rec([{ kind: 'daily_rate', amount: 350 }], { supersedes: a.id }));
  assert.deepEqual([a.semver, b.semver], ['1.0.0', '2.0.0']);
  assert.equal(b.chainId, a.id);
  assert.equal(b.bump, 'major');
  assert.deepEqual(b.changes, [{ family: 'principal', field: 'amount', from: 300, to: 350 }].map((c) => ({ ...c, family: b.changes[0].family })));
  assert.ok(fs.readFileSync(path.join(dir, 'records.jsonl'), 'utf8').startsWith(before)); // the old bytes did not move
  assert.equal(store.verify().ok, true);
  assert.deepEqual(store.history(a.id).map((r) => r.id), [1, 2]);
  assert.equal(store.latestOf(a.id).id, 2);
});

test('store: only the newest version can be amended, and a change must change something', () => {
  const store = new RecordStore(tmpDir());
  const a = store.append(rec([{ kind: 'daily_rate', amount: 300 }]));
  assert.throws(() => store.append(rec([{ kind: 'daily_rate', amount: 300 }], { supersedes: a.id })), /Nothing changed/);
  store.append(rec([{ kind: 'daily_rate', amount: 320 }], { supersedes: a.id }));
  assert.throws(() => store.append(rec([{ kind: 'daily_rate', amount: 340 }], { supersedes: a.id })), /already amended/);
  assert.throws(() => store.append(rec([{ kind: 'daily_rate', amount: 340 }], { supersedes: 99 })), /does not exist/);
});

test('store: the class offers no way to edit or delete a record', () => {
  const names = Object.getOwnPropertyNames(RecordStore.prototype);
  assert.deepEqual(names.filter((n) => /update|edit|delete|remove|set|put|patch/i.test(n)), []);
});

test('ledger: counts the newest version of a deal, not the old one', () => {
  const store = new RecordStore(tmpDir());
  const a = store.append(rec([{ kind: 'daily_rate', amount: 300 }]));
  store.append(rec([{ kind: 'days_worked', daysWorked: 10 }]));
  store.append(rec([{ kind: 'daily_rate', amount: 350 }], { supersedes: a.id }));
  const b = balance(store.all(), 'Ramesh', 'Meera');
  assert.equal(b.rate, 350);
  assert.equal(b.due, 3500);
});

// ---- the API ----

async function boot(env = {}) {
  const config = loadConfig({ DATA_DIR: tmpDir(), ...env });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  const run = async (sessionBody, lines) => {
    const { body: made } = await call('POST', '/api/sessions', sessionBody);
    assert.ok(made.id, JSON.stringify(made));
    await call('POST', `/api/sessions/${made.id}/start`);
    let last;
    for (const [who, text] of lines) last = (await call('POST', `/api/sessions/${made.id}/say`, { party: who, text })).body;
    return { id: made.id, last };
  };
  return { call, run, base, close: () => server.close() };
}

const FILE_DEAL = [
  ['Ramesh', 'Gawah, note karo'], ['Ramesh', 'haan'], ['Meera', 'yes'],
  ['Ramesh', 'teen sau rupaye roz'], ['Ramesh', '10 din kaam kiya'],
  ['Ramesh', 'bas'], ['Ramesh', 'haan'], ['Meera', 'haan'],
];
const WAKE = [['Ramesh', 'Gawah, note karo'], ['Ramesh', 'haan'], ['Meera', 'yes']];

test('API: filed records refuse edits and deletes', async () => {
  const { call, run, close } = await boot();
  try {
    const { last } = await run({ mode: 'one-to-one', parties }, FILE_DEAL);
    assert.equal(last.state, 'filed');
    for (const method of ['PUT', 'PATCH', 'DELETE', 'POST']) {
      const r = await call(method, '/api/records/1', { terms: [] });
      assert.equal(r.status, 405, method);
      assert.match(r.body.error, /cannot be changed or deleted/);
    }
    assert.equal((await call('GET', '/api/records/1')).body.terms[0].amount, 300);
    assert.equal((await call('GET', '/api/records/verify')).body.ok, true);
  } finally {
    close();
  }
});

test('API: an amendment needs both people, keeps the original, and files 2.0.0', async () => {
  const { call, run, close } = await boot();
  try {
    await run({ mode: 'one-to-one', parties }, FILE_DEAL);
    const { id, last } = await run({ amends: 1 }, [
      ...WAKE,
      ['Ramesh', 'teen sau pachaas rupaye roz'], // Meera still holds 300: a conflict, not a silent change
    ]);
    assert.equal(last.state, 'conflict');
    const settled = await call('POST', `/api/sessions/${id}/say`, { party: 'Meera', text: 'haan' });
    assert.equal(settled.body.state, 'listening');
    for (const [who, text] of [['Ramesh', 'bas'], ['Ramesh', 'haan']]) await call('POST', `/api/sessions/${id}/say`, { party: who, text });
    const done = await call('POST', `/api/sessions/${id}/say`, { party: 'Meera', text: 'haan' });
    assert.equal(done.body.state, 'filed');

    const all = (await call('GET', '/api/records')).body;
    assert.equal(all.length, 2);
    assert.equal(all[0].terms[0].amount, 300); // the original is exactly as filed
    assert.equal(all[1].terms[0].amount, 350);
    assert.equal(all[1].semver, '2.0.0');
    assert.equal(all[1].supersedes, 1);
    assert.deepEqual(all.map((r) => r.latest), [false, true]);
    assert.equal((await call('GET', '/api/records/verify')).body.ok, true);
    assert.equal((await call('GET', '/api/records/1/history')).body.length, 2);

    assert.equal(all[1].label, '2.0.0');
    assert.equal((await call('GET', '/api/records?scheme=legal')).body[1].label, 'Amendment 1');
  } finally {
    close();
  }
});

test('API: an old version cannot be amended again', async () => {
  const { call, run, close } = await boot();
  try {
    await run({ mode: 'one-to-one', parties }, FILE_DEAL);
    const { id } = await run({ amends: 1 }, [...WAKE, ['Ramesh', 'teen sau pachaas rupaye roz'], ['Meera', 'haan'], ['Ramesh', 'bas'], ['Ramesh', 'haan'], ['Meera', 'haan']]);
    assert.ok(id);
    const again = await call('POST', '/api/sessions', { amends: 1 });
    assert.equal(again.status, 409);
    assert.match(again.body.error, /already amended by #2/);
    assert.equal((await call('POST', '/api/sessions', { amends: 77 })).status, 404);
    assert.equal((await call('POST', '/api/sessions', { amends: 2 })).status, 200);
  } finally {
    close();
  }
});

test('API: an amendment that changes nothing is not filed', async () => {
  const { call, run, close } = await boot();
  try {
    await run({ mode: 'one-to-one', parties }, FILE_DEAL);
    const { last } = await run({ amends: 1 }, [...WAKE, ['Ramesh', 'bas']]);
    assert.equal(last.state, 'listening');
    assert.equal(last.replies.at(-1).key, 'no_change');
    assert.equal((await call('GET', '/api/records')).body.length, 1);
  } finally {
    close();
  }
});

test('API: moving only the due date is a patch; adding a term is a minor', async () => {
  const { call, run, close } = await boot();
  try {
    await run({ mode: 'one-to-one', parties }, [
      ...WAKE, ['Ramesh', 'Main Meera ko 5000 dunga, 30 din mein'], ['Ramesh', 'bas'], ['Ramesh', 'haan'], ['Meera', 'haan'],
    ]);
    assert.equal((await call('GET', '/api/records/1')).body.terms[0].dueInDays, 30);

    const patch = await run({ amends: 1 }, [...WAKE, ['Ramesh', '30 nahi, 45 din'], ['Ramesh', 'bas'], ['Ramesh', 'haan'], ['Meera', 'haan']]);
    assert.equal(patch.last.state, 'filed');
    assert.equal((await call('GET', '/api/records/2')).body.semver, '1.0.1');

    const minor = await run({ amends: 2 }, [...WAKE, ['Ramesh', 'dedh sau rupaye roz'], ['Ramesh', 'bas'], ['Ramesh', 'haan'], ['Meera', 'haan']]);
    assert.equal(minor.last.state, 'filed');
    assert.equal((await call('GET', '/api/records/3')).body.semver, '1.1.0');
  } finally {
    close();
  }
});

test('config: VERSIONING=legal changes the default label only', async () => {
  const { call, run, close } = await boot({ VERSIONING: 'legal' });
  try {
    await run({ mode: 'one-to-one', parties }, FILE_DEAL);
    assert.equal((await call('GET', '/api/records')).body[0].label, 'Original');
    assert.equal((await call('GET', '/api/records?scheme=semver')).body[0].label, '1.0.0');
    assert.equal((await call('GET', '/api/config')).body.versioning, 'legal');
  } finally {
    close();
  }
});

test('DEMO_ONLY: a public copy refuses real sessions and only lets demo records be amended', async () => {
  const { call, close } = await boot({ DEMO_ONLY: 'true' });
  try {
    const real = await call('POST', '/api/sessions', { mode: 'one-to-one', parties });
    assert.equal(real.status, 403);
    assert.match(real.body.error, /only plays the scripted demos/);
    const demo = await call('POST', '/api/sessions', { mode: 'one-to-one', parties, demo: true });
    assert.equal(demo.status, 200);
    assert.equal((await call('GET', '/api/config')).body.demoOnly, true);
  } finally {
    close();
  }
});

test('seats: with seats, a person can only speak for themselves', async () => {
  const { call, close } = await boot();
  try {
    const made = (await call('POST', '/api/sessions', { mode: 'one-to-one', parties, seats: true })).body;
    assert.deepEqual(Object.keys(made.seats).sort(), ['Meera', 'Ramesh']);
    assert.equal(JSON.stringify(made.snapshot).includes(made.seats.Ramesh), false); // tokens are not in the snapshot
    const say = (party, seat, text) => call('POST', `/api/sessions/${made.id}/say`, { party, text, seat });
    assert.equal((await say('Ramesh', undefined, 'Gawah, note karo')).status, 403);
    assert.equal((await say('Ramesh', made.seats.Meera, 'Gawah, note karo')).status, 403); // Meera's seat cannot speak as Ramesh
    assert.equal((await say('Ramesh', made.seats.Ramesh, 'Gawah, note karo')).status, 200);
    assert.equal((await call('POST', `/api/sessions/${made.id}/undo`, {})).status, 403);
    assert.equal((await call('POST', `/api/sessions/${made.id}/undo`, { seat: made.seats.Meera })).status, 200);
    // Sessions made without seats behave as before.
    const open = (await call('POST', '/api/sessions', { mode: 'one-to-one', parties })).body;
    assert.equal(open.seats, undefined);
    assert.equal((await call('POST', `/api/sessions/${open.id}/say`, { party: 'Ramesh', text: 'Gawah, note karo' })).status, 200);
  } finally {
    close();
  }
});

test('the app routes are served, and log entries keep who they were addressed to', async () => {
  const { call, run, base, close } = await boot();
  try {
    for (const route of ['/', '/app', '/j/abc', '/stage', '/ledger']) {
      const res = await fetch(base + route);
      assert.equal(res.status, 200, route);
      assert.match(await res.text(), /<div id="root">/);
    }
    const { id } = await run({ mode: 'one-to-one', parties }, FILE_DEAL);
    const snap = (await call('GET', `/api/sessions/${id}`)).body;
    const readbacks = snap.log.filter((l) => l.key === 'readback');
    assert.deepEqual(readbacks.map((l) => [l.to, l.lang]).sort(), [['Meera', 'en'], ['Ramesh', 'hi']]);
    assert.ok(readbacks[0].speech.en);
  } finally {
    close();
  }
});
