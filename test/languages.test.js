import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { LANGS, LANGUAGES, MACHINE_LANGUAGES, ALL_LANGUAGES, isLang, isKnownLang, isMachine, promptName } from '../src/langs.js';
import { numbersIn, sameNumbers } from '../src/localise.js';
import { explainText } from '../src/messages.js';
import { tmpDir } from './helpers.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A stand-in for Gemini's text endpoint. `make(english, systemText)` returns what the model "says". */
const fakeGemini = (make) => async (url, init) => {
  assert.match(String(url), /generativelanguage\.googleapis\.com/);
  const body = JSON.parse(init.body);
  const user = body.contents?.[0]?.parts?.[0]?.text ?? '';
  const system = body.systemInstruction?.parts?.[0]?.text ?? '';
  return json({ candidates: [{ content: { parts: [{ text: make(user, system) }] } }] });
};

async function boot(env = {}, fetchImpl) {
  const config = loadConfig({ DATA_DIR: tmpDir(), ...env });
  const server = createApp({ config, fetchImpl, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  const reg = async (name, lang) => (await call('POST', '/api/people', { name, lang })).body;
  // A (Hindi) speaks a loan; B scans A's code and reads it in `langB`.
  const dealFor = async (langB) => {
    const A = await reg('Ramesh', 'hi');
    const B = await reg('Meera', langB);
    await call('POST', '/api/connect', { to: A.person.id }, B);
    const d = (await call('POST', '/api/deals', { with: B.person.id, consent: true }, A)).body;
    await call('POST', `/api/deals/${d.id}/statement`, { text: 'Main Meera ko 5000 rupaye dunga, 30 din mein wapas', via: 'text' }, A);
    return { A, B, id: d.id };
  };
  return { call, reg, dealFor, close: () => server.close() };
}

test('registry: three languages have fixed wording, the rest are machine-tier and say so', () => {
  assert.deepEqual(LANGS, ['en', 'hi', 'te']);
  assert.ok(Object.keys(MACHINE_LANGUAGES).length >= 70, 'many more languages than three');
  assert.equal(isLang('ta'), false); // fixed wording only
  assert.equal(isKnownLang('ta'), true);
  assert.equal(isMachine('ta'), true);
  assert.equal(isMachine('hi'), false);
  assert.equal(isKnownLang('xx'), false);
  for (const l of Object.values(MACHINE_LANGUAGES)) {
    assert.equal(l.tier, 'machine');
    assert.equal(l.reviewed, false, `${l.name} must never claim a native review`);
    assert.match(l.bcp47, /^[a-z]{2,3}-/);
  }
  for (const l of Object.values(LANGUAGES)) assert.equal(l.tier, 'fixed');
  assert.deepEqual(Object.keys(ALL_LANGUAGES).slice(0, 3), ['en', 'hi', 'te']); // fixed first
  assert.equal(promptName('ta'), 'Tamil (Tamil script)');
  assert.equal(promptName('fr'), 'French');
});

test('number check: same numbers pass, any change fails, grouping marks do not matter', () => {
  assert.deepEqual(numbersIn('₹5,00,000 due in 30 days'), ['500000', '30']);
  assert.deepEqual(numbersIn('५००० और ३०'), ['5000', '30']); // Devanagari digits
  assert.deepEqual(numbersIn('5.000 € dans 30 jours'), ['5000', '30']);
  assert.equal(sameNumbers('₹5,000 due in 30 days', '5 000 ₹ dans 30 jours'), true);
  assert.equal(sameNumbers('₹5,000', '₹6,000'), false);
  assert.equal(sameNumbers('₹5,000', 'cinq mille'), false); // a number written as words is not provable, so it fails
  assert.equal(sameNumbers('₹5,000', '₹5,000 et 3 jours'), false); // an added number fails too
});

test('the English source for a machine translation keeps amounts as digits; read-aloud text keeps words', () => {
  const terms = [{ kind: 'credit', amount: 5000, dueInDays: 30 }];
  const written = explainText({ lang: 'en', from: 'Ramesh', terms, written: true });
  const spoken = explainText({ lang: 'en', from: 'Ramesh', terms });
  assert.match(written, /₹5,000/);
  assert.match(spoken, /five thousand/);
});

test('a person can be registered in any known language, and an unknown one falls back', async () => {
  const c = await boot();
  try {
    assert.equal((await c.reg('Lakshmi', 'ta')).person.lang, 'ta');
    assert.equal((await c.reg('Pierre', 'fr')).person.lang, 'fr');
    assert.equal((await c.reg('Nobody', 'xx')).person.lang, 'hi');
    const L = await c.reg('Lakshmi', 'en');
    assert.equal((await c.call('PATCH', '/api/me', { lang: 'sw' }, L)).body.person.lang, 'sw');
    assert.ok((await c.call('GET', '/api/config')).body.allLanguages.ta);
  } finally { c.close(); }
});

test('a machine translation that keeps the numbers is shown, labelled as machine-made', async () => {
  const c = await boot({ GEMINI_API_KEYS: 'k1', AI_PROVIDER: 'gemini' }, fakeGemini((english) => `[fr] ${english}`));
  try {
    const { B, id } = await c.dealFor('fr');
    const r = (await c.call('GET', `/api/deals/${id}/localised`, null, B)).body;
    assert.equal(r.lang, 'fr');
    assert.equal(r.note, 'machine');
    assert.equal(r.provider, 'gemini');
    assert.equal(r.explain.machine, true);
    assert.match(r.explain.text, /^\[fr\] .*₹5,000/);
    assert.ok(Object.values(r.questions).length > 0);
  } finally { c.close(); }
});

test('a translation that changes a number is thrown away and the English is shown instead', async () => {
  const c = await boot({ GEMINI_API_KEYS: 'k1', AI_PROVIDER: 'gemini' }, fakeGemini((english) => english.replace('5,000', '6,000')));
  try {
    const { B, id } = await c.dealFor('fr');
    const r = (await c.call('GET', `/api/deals/${id}/localised`, null, B)).body;
    assert.equal(r.explain.machine, false);
    assert.match(r.explain.text, /₹5,000/);
    assert.doesNotMatch(r.explain.text, /6,000/);
    assert.notEqual(r.note, 'machine');
  } finally { c.close(); }
});

test('with no model set up, a machine-tier language gets the English and a plain note', async () => {
  const c = await boot();
  try {
    const { B, id } = await c.dealFor('ta');
    const r = (await c.call('GET', `/api/deals/${id}/localised`, null, B)).body;
    assert.equal(r.note, 'no-model');
    assert.equal(r.explain.machine, false);
    assert.match(r.explain.text, /Ramesh recorded this deal/);
  } finally { c.close(); }
});

test('a language with fixed wording needs no machine translation', async () => {
  let calls = 0;
  const c = await boot({ GEMINI_API_KEYS: 'k1' }, async () => { calls++; return json({}); });
  try {
    const { B, id } = await c.dealFor('te');
    calls = 0; // recording the statement may call the model (translate, summarise); the localised route must not
    const r = (await c.call('GET', `/api/deals/${id}/localised`, null, B)).body;
    assert.deepEqual(r, { lang: 'te', note: 'fixed' });
    assert.equal(calls, 0);
  } finally { c.close(); }
});
