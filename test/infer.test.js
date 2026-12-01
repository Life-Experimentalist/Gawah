import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { normalizeNumbers } from '../src/numbers.js';
import { findWhens, dueOf } from '../src/when.js';
import { nextPhase } from '../src/moon.js';
import { readDirection, readReference } from '../src/infer.js';
import { extractTerms } from '../src/extract.js';
import { mergeTerms } from '../src/deal.js';
import { tmpDir } from './helpers.js';

const NOW = new Date('2026-12-01T10:00:00Z'); // 15:30 on 1 December 2026 in India
const on = (s) => findWhens(s, NOW).map((w) => [w.key, w.role, w.on]);

test('numbers: "and" inside one number does not split it', () => {
  assert.match(normalizeNumbers('two hundred and fifty rupees'), /\b250 rupees/);
  assert.match(normalizeNumbers('one thousand and five hundred'), /\b1500\b/);
  assert.match(normalizeNumbers('two hundred and fifty rupees and ten days'), /250 rupees and 10 days/);
});

test('moon: the next full and new moon, checked against known dates', () => {
  assert.equal(nextPhase(NOW, 'full').toISOString().slice(0, 10), '2026-12-24');
  assert.equal(nextPhase(NOW, 'new').toISOString().slice(0, 10), '2026-12-09');
  assert.equal(nextPhase(new Date('2026-11-10T00:00:00Z'), 'full').toISOString().slice(0, 10), '2026-11-24');
});

test('dates: spoken days become dates, counted in India time', () => {
  assert.deepEqual(on('I need it by tomorrow'), [['tomorrow', 'due', '2026-12-02']]);
  assert.deepEqual(on('you can pay day after tomorrow'), [['day_after', 'due', '2026-12-03']]);
  assert.deepEqual(on('parso wapas dena'), [['day_after', 'due', '2026-12-03']]);
  assert.deepEqual(on('pay by next Monday'), [['weekday', 'due', '2026-12-07']]);
  assert.deepEqual(on('15 December ko'), [['date', 'due', '2026-12-15']]);
  assert.deepEqual(on('5 tarikh ko dunga'), [['day_of_month', 'due', '2026-12-05']]);
  assert.deepEqual(on('end of the month'), [['month_end', 'due', '2026-12-31']]);
  assert.deepEqual(on('पूर्णिमा को दूँगा'), [['full_moon', 'due', '2026-12-24']]);
  // 23:30 UTC on 1 December is already 2 December in India, so "tomorrow" is 3 December.
  assert.equal(findWhens('tomorrow', new Date('2026-12-01T20:00:00Z'))[0].on, '2026-12-03');
});

test('dates: "kal" looks back after a past verb and forward after a promise', () => {
  assert.deepEqual(on('maine kal diya tha'), [['tomorrow', 'given', '2026-11-30']]);
  assert.deepEqual(on('kal dunga'), [['tomorrow', 'due', '2026-12-02']]);
});

test('dates: a day after a past verb says when it happened, not when it is due', () => {
  const w = findWhens('next full moon he will pay me twice of what I paid him today', NOW);
  assert.equal(dueOf(w).on, '2026-12-24');
  assert.equal(dueOf(w).approx, true);
  assert.deepEqual(w.find((x) => x.role === 'given').on, '2026-12-01');
});

test('direction: who gave the money', () => {
  assert.equal(readDirection('I gave him 3 rs').dir, 'speaker_lent');
  assert.equal(readDirection('maine usko 200 rupaye udhaar diye').dir, 'speaker_lent');
  assert.equal(readDirection('I borrowed 500 from him').dir, 'speaker_borrowed');
  assert.equal(readDirection('he gave me 500').dir, 'speaker_borrowed');
  assert.equal(readDirection('I will pay it back on Friday').dir, 'speaker_borrowed');
  assert.equal(readDirection('I need it by tomorrow').dir, 'speaker_lent');
  assert.equal(readDirection('I will pay 500').strong, false); // "pay" alone is weak: it could be wages
  assert.equal(readDirection('Ramesh works 10 days'), null);
  assert.equal(readDirection('I gave him 3 and he gave me 5'), null); // points both ways: leave it to a question
});

test('reference: "twice of what I paid", and the words that only look like one', () => {
  assert.equal(readReference('he will pay me twice of what I paid').factor, 2);
  assert.equal(readReference('double the amount').factor, 2);
  assert.equal(readReference('dugna dena').factor, 2);
  assert.equal(readReference('half of what I gave').factor, 0.5);
  assert.equal(readReference('3 times what I gave').factor, 3);
  assert.equal(readReference('dedh guna').factor, 1.5);
  assert.equal(readReference('dedh sau rupaye'), null); // that is 150
  assert.equal(readReference('dhai hazaar'), null); // that is 2,500
  assert.equal(readReference('double shift for 2 days'), null);
  assert.equal(extractTerms('dedh sau rupaye roz').terms[0].amount, 150);
});

test('merge: a later sentence puts the date and the repayment on the amount said before', () => {
  const first = extractTerms('I gave him 3 rs', { now: NOW });
  let terms = mergeTerms([], first.terms, first.pendingDue, first.refine);
  assert.equal(terms[0].kind, 'credit'); // "gave him" makes it a loan
  assert.equal(terms[0].dir, 'speaker_lent');
  const second = extractTerms('next full moon he will pay me twice of what I paid him today', { now: NOW });
  assert.equal(second.flags.length, 0);
  terms = mergeTerms(terms, second.terms, second.pendingDue, second.refine);
  assert.equal(terms[0].amount, 3);
  assert.equal(terms[0].repayAmount, 6);
  assert.equal(terms[0].dueOn, '2026-12-24');
  assert.equal(terms[0].dueApprox, true);
  assert.equal(terms[0].givenOn, '2026-12-01');
  // The amount is corrected later: the repayment follows it.
  terms[0].amount = 5;
  assert.equal(mergeTerms(terms, [], null, null)[0].repayAmount, 10);
  // A repayment that would not be whole rupees is not invented.
  const half = mergeTerms([{ kind: 'credit', amount: 3 }], [], null, { factor: 0.5 });
  assert.equal(half[0].repayAmount, undefined);
  assert.equal(half[0].repayFactor, 0.5);
});

test('merge: "instead of tomorrow, day after" replaces the date', () => {
  const a = extractTerms('I gave him three rupees. I need it by tomorrow.', { now: NOW });
  let terms = mergeTerms([], a.terms, a.pendingDue, a.refine);
  assert.equal(terms[0].dueOn, '2026-12-02');
  const b = extractTerms('Sure, then instead of tomorrow you can pay day after', { now: NOW });
  terms = mergeTerms(terms, b.terms, b.pendingDue, b.refine);
  assert.equal(terms[0].dueOn, '2026-12-03');
  assert.equal(terms[0].dueInDays, 2);
  assert.equal(terms[0].amount, 3);
});

test('merge: a weak reading never turns plain wages into a loan', () => {
  const r = extractTerms('I will pay 500 tomorrow', { now: NOW });
  const terms = mergeTerms([], r.terms, r.pendingDue, r.refine);
  assert.equal(terms[0].kind, 'other');
  assert.equal(terms[0].dir, undefined);
  assert.equal(terms[0].dueOn, '2026-12-02');
});

async function boot() {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: () => NOW }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
  };
  return { call, close: () => server.close() };
}

test('end to end: "I gave him 3 rs", then "next full moon he will pay me twice of what I paid him today"', async () => {
  const c = await boot();
  try {
    const A = (await c.call('POST', '/api/people', { name: 'Ramesh', lang: 'en' })).body;
    const B = (await c.call('POST', '/api/people', { name: 'Meera', lang: 'hi' })).body;
    await c.call('POST', '/api/connect', { to: A.person.id }, B);
    const d = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'casual' }, A)).body;
    const say = (text) => c.call('POST', `/api/deals/${d.id}/statement`, { text, via: 'text' }, A);
    let v = (await say('I gave him 3 rs')).body;
    assert.equal(v.termsEn[0], 'Credit ₹3 (Ramesh gave, Meera pays back)');
    assert.equal(v.open, 0); // nothing to ask: the words already said who gave it
    v = (await say('next full moon he will pay me twice of what I paid him today')).body;
    assert.equal(v.termsEn[0], 'Credit ₹3 (Ramesh gave, Meera pays back), to be paid back: ₹6, due about 24 December 2026');
    // Paying back more than was given lifts the deal from casual to standard, and says why.
    assert.equal(v.strictness, 'standard');
    assert.equal(v.escalations[0].from, 'casual');
    assert.match(v.escalations[0].reasons[0], /More is to be paid back than was given/);
    for (const i of v.checklist.filter((x) => x.status === 'open')) await c.call('POST', `/api/deals/${d.id}/answer`, { item: i.id, skip: true }, A);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 200);
    const forB = (await c.call('GET', `/api/deals/${d.id}`, null, B)).body;
    assert.match(forB.explain, /Meera.*लौटाएगा|ने दिया/);
    assert.match(forB.explain, /24 दिसंबर 2026/);
    assert.match(forB.explain, /खगोल/); // told that the moon date is astronomical
    const done = (await c.call('POST', `/api/deals/${d.id}/approve`, {}, B)).body;
    const rec = (await c.call('GET', `/api/records/${done.record.id}`)).body;
    const t = rec.terms[0];
    assert.deepEqual([t.amount, t.repayAmount, t.dueOn, t.givenOn, t.creditor, t.debtor], [3, 6, '2026-12-24', '2026-12-01', A.person.id, B.person.id]);
    // The pack says it all in plain words, so nobody has to spell it out.
    const md = (await c.call('GET', `/api/deals/${d.id}/evidence`, null, B)).body;
    assert.match(md, /## Read this first/);
    assert.match(md, /Ramesh gave Meera ₹3 on 1 December 2026\. Meera is to pay back ₹6 \(2 times what was given\) around 24 December 2026\./);
    assert.match(md, /The date comes from the words "next full moon"/);
    assert.match(md, /Added: Credit ₹3 \(Ramesh gave, Meera pays back\)/);
    assert.match(md, /Changed: Credit ₹3 \(Ramesh gave, Meera pays back\) → Credit ₹3 \(Ramesh gave, Meera pays back\), to be paid back: ₹6, due about 24 December 2026/);
    assert.match(md, /How careful went up from casual to standard/);
    assert.match(md, /## Words used here/);
    const js = (await c.call('GET', `/api/deals/${d.id}/evidence?format=json`, null, B)).body;
    assert.equal(js.agreement.terms[0].repayRupees, 6);
    assert.equal(js.agreement.terms[0].dueIsApproximate, true);
    assert.equal(js.agreement.terms[0].gave, 'Ramesh');
    assert.deepEqual(js.questions.map((q) => q.result).filter((r) => r === 'not answered'), []);
    const page = (await c.call('GET', `/api/deals/${d.id}/document`, null, B)).body;
    assert.match(page, /The agreement, in plain words/);
    assert.match(page, /Meera is to pay back ₹6 \(2 times what was given\) around 24 December 2026/);
  } finally { c.close(); }
});

test('end to end: a loan with no one named as the lender becomes a question, answered once', async () => {
  const c = await boot();
  try {
    const A = (await c.call('POST', '/api/people', { name: 'Ramesh', lang: 'en' })).body;
    const B = (await c.call('POST', '/api/people', { name: 'Meera', lang: 'en' })).body;
    await c.call('POST', '/api/connect', { to: A.person.id }, B);
    const d = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'casual' }, A)).body;
    let v = (await c.call('POST', `/api/deals/${d.id}/statement`, { text: '2000 rupees udhaar', via: 'text' }, A)).body;
    assert.deepEqual(v.checklist.filter((i) => i.status === 'open').map((i) => i.id), ['direction']);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422); // cannot send until it is settled
    v = (await c.call('POST', `/api/deals/${d.id}/answer`, { item: 'direction', choice: 'speaker_borrowed' }, A)).body;
    assert.equal(v.termsEn[0], 'Credit ₹2,000 (Meera gave, Ramesh pays back)');
  } finally { c.close(); }
});
