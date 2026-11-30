import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../src/session.js';
import { makeDeps, fixedNow } from './helpers.js';

const pair = () => [{ name: 'Ramesh', lang: 'hi' }, { name: 'Suresh', lang: 'en' }];
const make = (extra = {}) => {
  const deps = makeDeps();
  const s = new Session({ id: 1, parties: pair(), deps, now: fixedNow, ...extra });
  return { s, deps };
};

async function toListening(s) {
  await s.say('Ramesh', 'Gawah, note karo');
  await s.say('Ramesh', 'haan');
  await s.say('Suresh', 'yes');
}

test('nothing happens until the wake phrase', async () => {
  const { s } = make();
  const r = await s.say('Ramesh', '50,000 dunga');
  assert.equal(r.state, 'idle');
  assert.equal(r.replies[0].key, 'not_started');
});

test('one refusal at consent stops the session', async () => {
  const { s } = make();
  await s.say('Ramesh', 'Gawah, note karo');
  await s.say('Ramesh', 'haan');
  const r = await s.say('Suresh', 'nahi');
  assert.equal(r.state, 'aborted');
  assert.equal(r.replies[0].key, 'consent_refused');
});

test('full deal: conflict, settle, read back in two languages, file', async () => {
  const { s, deps } = make();
  await toListening(s);
  assert.equal(s.state, 'listening');

  await s.say('Ramesh', 'Main Suresh ko 50,000 dunga, 30 din mein');
  assert.equal(s.state, 'listening');

  const c = await s.say('Suresh', 'Nahi, 45,000 baat hui thi');
  assert.equal(c.state, 'conflict');
  assert.deepEqual(c.snapshot.conflicts[0].values, { Ramesh: 50000, Suresh: 45000 });

  const settled = await s.say('Ramesh', 'chalo 45,000');
  assert.equal(settled.state, 'listening');
  assert.equal(settled.snapshot.draft[0].amount, 45000);
  assert.equal(settled.snapshot.draft[0].dueInDays, 30); // kept from the first statement

  const rb = await s.say('Ramesh', 'bas');
  assert.equal(rb.state, 'readback');
  const reads = rb.replies.filter((m) => m.key === 'readback');
  assert.deepEqual(reads.map((m) => [m.to, m.lang]), [['Ramesh', 'hi'], ['Suresh', 'en']]);
  assert.match(reads[0].speech.hi, /4 5 0 0 0/); // digit by digit
  assert.match(reads[1].en, /₹45,000/);

  await s.say('Ramesh', 'haan');
  assert.equal(s.state, 'readback'); // one is not enough
  const done = await s.say('Suresh', 'haan');
  assert.equal(done.state, 'filed');

  const [rec] = deps.records.all();
  assert.equal(rec.status, 'complete');
  assert.equal(rec.terms[0].amount, 45000);
  assert.equal(deps.outbox.all().length, 2);
  assert.equal(deps.reminders.all()[0].dueOn, '2026-12-31');
  assert.equal(deps.records.verify().ok, true);
});

test('a correction at read-back updates the term and reads back again', async () => {
  const { s } = make();
  await toListening(s);
  await s.say('Ramesh', '45,000 dunga, 30 din mein');
  await s.say('Ramesh', 'bas');
  const r = await s.say('Ramesh', '30 nahi, 45 din');
  assert.equal(r.state, 'readback');
  assert.equal(r.snapshot.draft[0].dueInDays, 45);
  assert.ok(r.replies.some((m) => m.key === 'correction'));
  assert.equal(r.replies.filter((m) => m.key === 'readback').length, 2);
});

test('a "no" at read-back goes back to listening', async () => {
  const { s } = make();
  await toListening(s);
  await s.say('Ramesh', '45,000 dunga');
  await s.say('Ramesh', 'bas');
  const r = await s.say('Suresh', 'nahi');
  assert.equal(r.state, 'listening');
  assert.equal(r.replies[0].key, 'what_wrong');
});

test('a tap is not enough above Rs 500; a spoken yes is', async () => {
  const { s } = make();
  await toListening(s);
  await s.say('Ramesh', '45,000 dunga');
  await s.say('Ramesh', 'bas');
  const r = await s.say('Ramesh', 'haan', { via: 'tap' });
  assert.equal(r.replies[0].key, 'need_voice');
  assert.equal(r.snapshot.confirms.Ramesh.status, 'pending');
  const ok = await s.say('Ramesh', 'haan', { via: 'voice' });
  assert.equal(ok.snapshot.confirms.Ramesh.status, 'confirmed');
});

test('noisy audio is never used; the third try asks for typing', async () => {
  const { s } = make();
  await toListening(s);
  const a = await s.say('Ramesh', '45,000 dunga', { confidence: 0.4 });
  const b = await s.say('Ramesh', '45,000 dunga', { confidence: 0.5 });
  const c = await s.say('Ramesh', '45,000 dunga', { confidence: 0.5 });
  assert.equal(a.replies[0].key, 'unclear');
  assert.equal(b.replies[0].key, 'unclear');
  assert.equal(c.replies[0].key, 'type_instead');
  assert.deepEqual(s.draft, []); // nothing was recorded from the noise
});

test('a garbled number is flagged, not guessed', async () => {
  const { s } = make();
  await toListening(s);
  const r = await s.say('Ramesh', 'paanch');
  assert.equal(r.replies[0].key, 'ambiguous_number');
  assert.deepEqual(s.draft, []);
});

test('property deals are declined and sent to a human', async () => {
  const { s, deps } = make();
  await toListening(s);
  const r = await s.say('Ramesh', 'Mera flat Suresh ko bech raha hoon, 40 lakh mein');
  assert.equal(r.state, 'escalated');
  assert.equal(r.replies[0].key, 'escalated_property');
  assert.equal(deps.cases.all()[0].reason, 'property');
  assert.equal(deps.records.all().length, 0); // nothing was filed
});

test('undo cancels and files nothing', async () => {
  const { s, deps } = make();
  await toListening(s);
  await s.say('Ramesh', '45,000 dunga');
  const r = await s.say('Ramesh', 'undo');
  assert.equal(r.state, 'aborted');
  assert.equal(deps.records.all().length, 0);
});

test('one-to-many: silence is flagged, never counted as yes', async () => {
  const deps = makeDeps();
  const s = new Session({
    id: 2,
    mode: 'one-to-many',
    parties: [{ name: 'Contractor', lang: 'hi' }, { name: 'Asha', lang: 'hi' }, { name: 'Bala', lang: 'hi' }, { name: 'Chandu', lang: 'hi' }],
    deps,
    now: fixedNow,
  });
  await s.say('Contractor', 'Gawah, note karo');
  for (const n of ['Contractor', 'Asha', 'Bala', 'Chandu']) await s.say(n, 'haan');
  assert.equal(s.state, 'listening');

  await s.say('Asha', '900 rupaye roz'); // a member cannot set terms
  assert.deepEqual(s.draft, []);

  await s.say('Contractor', 'Sabko 600 rupaye roz milenge');
  await s.say('Contractor', 'bas');
  assert.equal(s.state, 'readback');
  assert.equal(s.confirms.Contractor.status, 'confirmed'); // the speaker commits by speaking

  await s.say('Asha', 'haan');
  await s.say('Bala', 'nahi');
  const r = s.closeRound(); // Chandu said nothing
  assert.equal(r.state, 'filed');

  const [rec] = deps.records.all();
  assert.equal(rec.status, 'partial');
  assert.equal(rec.confirmations.Asha.status, 'confirmed');
  assert.equal(rec.confirmations.Bala.status, 'objected');
  assert.equal(rec.confirmations.Chandu.status, 'silent');
});

test('bad setup is rejected', () => {
  const deps = makeDeps();
  assert.throws(() => new Session({ id: 1, parties: [{ name: 'A' }], deps }), /2 to 8/);
  assert.throws(() => new Session({ id: 1, parties: [{ name: 'A' }, { name: 'A' }], deps }), /unique/);
});
