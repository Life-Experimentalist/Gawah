import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { extractTerms, familyOf, MONEY_KINDS } from '../src/extract.js';
import { resolveFavours, favourKey } from '../src/favour.js';
import { PACKS, checkPack } from '../src/locales/index.js';
import { describeTerm } from '../src/messages.js';
import { diffTerms, bumpFor } from '../src/versioning.js';
import { plainTerm } from '../src/agreement.js';
import { readStatement } from '../src/reader.js';
import { tmpDir } from './helpers.js';

const NOW = new Date('2026-12-02T10:00:00+05:30'); // a Wednesday
const read = (text, opts = {}) => extractTerms(text, { now: NOW, ...opts }).terms;
const one = (text, opts) => { const t = read(text, opts); assert.equal(t.length, 1, `${text} -> ${JSON.stringify(t)}`); return t[0]; };

// ---- reading, by rules ---------------------------------------------------------------------------------------------
test('an IOU in either direction needs no words about what it is', () => {
  const mine = one('I owe you one');
  assert.equal(mine.kind, 'favour');
  assert.equal(mine.iou, true);
  assert.deepEqual(mine.sides.map((s) => [s.by, s.what]), [['speaker', null]]);
  const yours = one('you owe me a favour');
  assert.deepEqual(yours.sides.map((s) => [s.by, s.what]), [['other', null]]);
  assert.equal(mine.amount, undefined, 'no amount is ever invented');
});

test('a swap: each person does something for the other, in their own words', () => {
  const t = one("I'll drive you to the airport on Sunday and you will water my plants");
  assert.equal(t.iou, false);
  assert.deepEqual(t.sides.map((s) => [s.by, s.what]), [['speaker', 'drive you to the airport on Sunday'], ['other', 'water my plants']]);
  assert.equal(t.sides[0].dueOn, '2026-12-06', 'the date belongs to the side that said it');
  assert.equal(t.sides[1].dueOn, undefined);
});

test('the order of the two halves does not matter, and "if" makes a swap', () => {
  const a = one("you'll water my plants and I'll drive you to the airport");
  assert.deepEqual(a.sides.map((s) => s.by).sort(), ['other', 'speaker']);
  const b = one("I'll lend you my car if you lend me your camera");
  assert.deepEqual(b.sides.map((s) => s.what), ['lend you my car', 'lend me your camera']);
});

test('a one-way favour needs a cue; a bare promise is left alone', () => {
  const t = one("I'll help you move on Saturday");
  assert.deepEqual(t.sides.map((s) => [s.by, s.what, s.dueOn]), [['speaker', 'help you move on Saturday', '2026-12-05']]);
  assert.equal(one('I will cook dinner for you on Friday').sides[0].dueOn, '2026-12-04');
  assert.deepEqual(read('I will think about it'), []);
});

test('money anywhere in the sentence means it is not a favour', () => {
  const t = read("I'll fix your bike, you pay me 500");
  assert.equal(t.some((x) => x.kind === 'favour'), false);
  assert.equal(t[0].amount, 500);
  assert.equal(read('Ravi lent me 500 rupees')[0].kind, 'credit');
  assert.equal(read("I owe you one, I'll pay you back on Sunday").some((x) => x.kind === 'favour'), false);
  const owed = read('I owe you 500 rupees');
  assert.equal(owed.some((x) => x.kind === 'favour'), false);
  assert.equal(owed[0].amount, 500);
});

test('a favour sentence is not also read as a debt, a loan or a wage', () => {
  for (const s of ['I owe you one', "I'll help you move and you will lend me your tools", 'you owe me a favour']) {
    const t = read(s);
    assert.ok(t.every((x) => x.kind === 'favour'), `${s} -> ${JSON.stringify(t)}`);
  }
});

test('Hindi in Latin letters, Devanagari and Telugu are read by their own packs', () => {
  const hl = one('main tumhara ek kaam kar dunga aur tum mera kaam karoge');
  assert.deepEqual(hl.sides.map((s) => [s.by, s.what]), [['speaker', 'tumhara ek kaam kar dunga'], ['other', 'mera kaam karoge']]);
  assert.equal(one('tumhara ehsaan hai mujh par, main chuka dunga').iou, true);
  const hi = one('मैं तुम्हारी गाड़ी धो दूंगा और तुम मेरा खाना बना दोगे');
  assert.deepEqual(hi.sides.map((s) => s.by), ['speaker', 'other']);
  const te = one('నేను నీకు సహాయం చేస్తాను, నువ్వు నాకు సహాయం చేస్తావు');
  assert.deepEqual(te.sides.map((s) => s.by), ['speaker', 'other']);
});

test('every pack that reads favours passes the pack check, and a broken one is refused', () => {
  const withFavour = PACKS.filter((p) => p.favour);
  assert.ok(withFavour.length >= 4);
  for (const p of withFavour) assert.deepEqual(checkPack(p), [], p.id);
  const broken = structuredClone(PACKS.find((p) => p.id === 'en'));
  broken.favour = { ...broken.favour, order: 'VSO' };
  assert.ok(checkPack(broken).some((m) => /favour/i.test(m)));
  const noWords = structuredClone(PACKS.find((p) => p.id === 'en'));
  noWords.favour = { ...noWords.favour, iDo: [] };
  assert.ok(checkPack(noWords).some((m) => /favour/i.test(m)));
});

test('a model never suggests a favour', () => {
  assert.equal(MONEY_KINDS.includes('favour'), false);
});

// ---- who is who, and how a favour is kept --------------------------------------------------------------------------
const ASHA = { id: 'p1', name: 'Asha' };
const BEN = { id: 'p2', name: 'Ben' };

test('speaker and other become real people, with names', () => {
  const [t] = resolveFavours([one("I'll drive you to the airport and you will water my plants")], ASHA, BEN);
  assert.deepEqual(t.sides.map((s) => [s.by, s.name, s.to]), [['p1', 'Asha', 'Ben'], ['p2', 'Ben', 'Asha']]);
  assert.equal(favourKey(t), 'p1+p2');
  const [iou] = resolveFavours([one('you owe me one')], ASHA, BEN);
  assert.equal(familyOf(iou), 'favour:iou:p2');
});

test('describeTerm says what was said, who owes whom, and that nothing is paid, in English, Hindi and Telugu', () => {
  const [swap] = resolveFavours([one("I'll drive you to the airport on Sunday and you will water my plants")], ASHA, BEN);
  const [iou] = resolveFavours([one('I owe you one')], ASHA, BEN);
  const [solo] = resolveFavours([one("I'll help you move on Saturday")], ASHA, BEN);
  for (const lang of ['en', 'hi', 'te']) {
    for (const t of [swap, iou, solo]) {
      const text = describeTerm(t, lang);
      assert.ok(text.includes('Asha'), `${lang}: ${text}`);
      assert.ok(text.length > 20 && !/undefined|null|NaN/.test(text), `${lang}: ${text}`);
    }
  }
  assert.match(describeTerm(swap, 'en'), /Each does something for the other, nothing paid/);
  assert.match(describeTerm(swap, 'en'), /drive you to the airport on Sunday/);
  assert.match(describeTerm(iou, 'en'), /Asha owes Ben a favour, nothing paid/);
  assert.match(describeTerm(solo, 'en'), /Asha will .*help you move on Saturday.*nothing paid|nothing paid.*help you move/);
  assert.match(describeTerm(swap, 'hi'), /[ऀ-ॿ]/);
  assert.match(describeTerm(swap, 'te'), /[ఀ-౿]/);
});

test('plain words for the evidence pack quote the favour and never say money', () => {
  const [swap] = resolveFavours([one("I'll drive you to the airport on Sunday and you will water my plants")], ASHA, BEN);
  const text = plainTerm(swap, {});
  assert.match(text, /with no money/);
  assert.match(text, /"drive you to the airport on Sunday"/);
  assert.match(text, /by 6 December 2026/);
  assert.doesNotMatch(text, /₹|rupee/i);
});

test('versions: a new favour is minor, a different favour is major, moving its date is a patch', () => {
  const mk = (txt) => resolveFavours([one(txt)], ASHA, BEN);
  const a = mk("I'll help you move on Saturday");
  assert.equal(bumpFor(diffTerms([], a)), 'minor');
  const sameLaterDay = mk("I'll help you move on Sunday");
  // same words but another day: the words differ ("on Sunday"), so this is a different favour
  assert.equal(bumpFor(diffTerms(a, sameLaterDay)), 'major');
  const moved = structuredClone(a);
  moved[0].sides[0].dueOn = '2026-12-09';
  assert.equal(bumpFor(diffTerms(a, moved)), 'patch');
  assert.equal(bumpFor(diffTerms(a, a)), null);
});

// ---- the path through the app ---------------------------------------------------------------------------------------
function boot(reply) {
  const config = loadConfig({ DATA_DIR: tmpDir(), GEMINI_API_KEYS: 'test-key' });
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    const user = body.contents?.[0]?.parts?.[0]?.text ?? '';
    const sys = body.systemInstruction?.parts?.[0]?.text ?? '';
    const text = /into English/.test(sys) && reply ? reply(user) : 'ok';
    const payload = JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
    return { ok: true, status: 200, text: async () => payload };
  };
  const server = createApp({ config, fetchImpl, now: () => NOW }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const raw = await res.text();
    try { return { status: res.status, body: JSON.parse(raw) }; } catch { return { status: res.status, body: raw }; }
  };
  return { call, close: () => server.close() };
}

async function twoPeople(c, langs = ['en', 'hi']) {
  const A = (await c.call('POST', '/api/people', { name: 'Asha', lang: langs[0] })).body;
  const B = (await c.call('POST', '/api/people', { name: 'Ben', lang: langs[1] })).body;
  assert.equal((await c.call('POST', '/api/connect', { to: A.person.id }, B)).status, 200);
  const made = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true }, A)).body;
  return { A, B, id: made.id };
}

test('through the app: a swap is read, asks no amount, asks the date, takes a date change, is approved and sealed', async () => {
  const c = boot();
  try {
    const { A, B, id } = await twoPeople(c);
    const said = await c.call('POST', `/api/deals/${id}/statement`, { text: "I'll drive you to the airport on Sunday and you will water my plants", via: 'text' }, A);
    assert.equal(said.status, 200);
    const d = said.body;
    assert.equal(d.terms.length, 1);
    assert.equal(d.terms[0].kind, 'favour');
    assert.match(d.terms[0].en, /Each does something for the other, nothing paid/);
    const items = Object.fromEntries(d.checklist.map((i) => [i.id, i.status]));
    assert.equal(items.amount, 'fixed', 'a favour has no amount to ask for');
    assert.equal(items.favour_when, 'open', 'one side has a date, the other has none');
    assert.ok(!('favour_what' in items) || items.favour_what !== 'open', 'both sides said what they will do');

    const moved = await c.call('POST', `/api/deals/${id}/statement`, { text: 'make it Monday instead', via: 'text' }, A);
    assert.equal(moved.status, 200);
    assert.match(moved.body.terms[0].en, /7 December 2026/);
    assert.equal(moved.body.terms.length, 1, 'a date change moves the favour, it does not add a second term');
    assert.equal(moved.body.checklist.find((i) => i.id === 'favour_when').status, 'fixed');

    assert.equal((await c.call('POST', `/api/deals/${id}/send`, null, A)).status, 200);
    const approved = await c.call('POST', `/api/deals/${id}/approve`, {}, B);
    assert.equal(approved.body.status, 'filed');
    const rec = (await c.call('GET', `/api/records/${approved.body.record.id}`, null, A)).body;
    assert.equal(rec.terms[0].kind, 'favour');
    assert.deepEqual(rec.terms[0].sides.map((s) => s.name), ['Asha', 'Ben']);
    assert.equal((await c.call('GET', '/api/records/verify', null, A)).body.ok, true);

    const ev = (await c.call('GET', `/api/deals/${id}/evidence`, null, A)).body;
    assert.match(ev, /each said they will do something for the other, with no money/);
    assert.match(ev, /"water my plants"/);
    const doc = (await c.call('GET', `/api/deals/${id}/document`, null, A)).body;
    assert.match(String(doc), /nothing paid/);
    const brief = (await c.call('GET', `/api/deals/${id}/brief?format=md`, null, A)).body;
    assert.match(String(brief), /nothing paid/);
  } finally { c.close(); }
});

test('through the app: an IOU asks what the favour is, and the answer is kept as said', async () => {
  const c = boot();
  try {
    const { A, id } = await twoPeople(c);
    const d = (await c.call('POST', `/api/deals/${id}/statement`, { text: 'I owe you one', via: 'text' }, A)).body;
    assert.equal(d.terms[0].kind, 'favour');
    assert.match(d.terms[0].en, /Asha owes Ben a favour, nothing paid/);
    const items = Object.fromEntries(d.checklist.map((i) => [i.id, i.status]));
    assert.equal(items.favour_what, 'open', 'an IOU with no words about what it is still has a question');
    assert.equal(items.amount, 'fixed');
    const next = await c.call('POST', `/api/deals/${id}/answer`, { item: 'favour_what', text: 'drive me to the station when I ask' }, A);
    assert.equal(next.status, 200);
    assert.equal(next.body.checklist.find((i) => i.id === 'favour_what').status, 'fixed');
  } finally { c.close(); }
});

test('through the app: a favour said in a language with no pack is read from the labelled translation', async () => {
  const c = boot(() => "I will drive you to the station, and you will help me move on Sunday.");
  try {
    const { A, id } = await twoPeople(c, ['kn', 'en']);
    const said = (await c.call('POST', `/api/deals/${id}/statement`, { text: 'ನಾನು ನಿಮ್ಮನ್ನು ನಿಲ್ದಾಣಕ್ಕೆ ಬಿಡುತ್ತೇನೆ, ನೀವು ನನಗೆ ಸಹಾಯ ಮಾಡಿ', via: 'text' }, A)).body;
    assert.equal(said.terms[0]?.kind, 'favour');
    assert.equal(said.statements[0].read.how, 'translation');
    assert.match(said.statements[0].text, /ನಾನು/, 'the words stay exactly as said');
  } finally { c.close(); }
});

test('the reader reports a favour found in a translation as read from it', async () => {
  const providers = { llm: { available: true, translate: async () => ({ text: 'I will help you paint on Saturday.', provider: 'test-model' }) } };
  const { found, read } = await readStatement('ನಾನು ಬಣ್ಣ ಹಚ್ಚಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ ಶನಿವಾರ', { now: NOW, providers });
  assert.equal(found.terms[0]?.kind, 'favour');
  assert.equal(read?.how, 'translation');
});
