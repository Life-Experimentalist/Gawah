import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { PACKS, checkPack, hasPack, packsFor } from '../src/locales/index.js';
import { isKnownLang } from '../src/langs.js';
import { findWhens } from '../src/when.js';
import { readDirection, readReference } from '../src/infer.js';
import { parseNumbers } from '../src/numbers.js';
import { readStatement } from '../src/reader.js';
import { tmpDir } from './helpers.js';

const NOW = new Date('2026-12-01T10:00:00Z'); // Tuesday 1 December 2026 in India
const first = (s, packs) => { const w = findWhens(s, NOW, packs ? { packs } : {}); return w[0] ? { key: w[0].key, on: w[0].on, role: w[0].role } : null; };

test('every language pack is complete, and says honestly whether it has been used', () => {
  const ids = new Set();
  for (const p of PACKS) {
    assert.deepEqual(checkPack(p), [], `${p.id} is incomplete`);
    assert.ok(!ids.has(p.id), `${p.id} is listed twice`);
    ids.add(p.id);
    assert.ok(isKnownLang(p.lang), `${p.id}: ${p.lang} is not a language Gawah knows`);
  }
  // Only the three in daily use are 'in use'; the rest say draft until a native speaker has read them.
  assert.deepEqual(PACKS.filter((p) => p.status === 'in use').map((p) => p.id).sort(), ['en', 'hi', 'hi-Latn']);
});

test('checkPack names what is missing', () => {
  const bad = checkPack({ id: 'xx', lang: 'xx', name: 'X', scripts: ['Latin'], status: 'draft', days: { today: ['x'], tomorrow: [], dayAfter: ['y'] }, words: {}, weekdays: [['a']], months: [], dayWord: [], past: ['p'], future: ['f'] });
  assert.ok(bad.includes('days.tomorrow is empty'));
  assert.ok(bad.includes('words.nextWeek is empty'));
  assert.ok(bad.includes('weekdays needs 7 lists, Sunday first'));
  assert.ok(bad.includes('months needs 12 lists, January first'));
  const badDir = checkPack({ ...PACKS[0], direction: { tokens: {}, lentStrong: ['{I} gave'] } });
  assert.ok(badDir.some((m) => m.includes('{I}')));
});

// The same meaning, said in each language. One engine, one set of dates.
const SAME = {
  en: { tomorrow: 'I will pay tomorrow', dayAfter: 'I will pay day after tomorrow', nextWeek: 'I will pay next week', monthEnd: 'I will pay by the end of the month', weekday: 'I will pay on Monday', date: 'I will pay on 5 March' },
  'hi-Latn': { tomorrow: 'kal dunga', dayAfter: 'parso dunga', nextWeek: 'agle hafte dunga', monthEnd: 'mahine ke ant tak dunga', weekday: 'somvar ko dunga', date: '5 maarch ko dunga' },
  hi: { tomorrow: 'कल दूंगा', dayAfter: 'परसों दूंगा', nextWeek: 'अगले हफ्ते दूंगा', monthEnd: 'महीने के अंत तक दूंगा', weekday: 'सोमवार को दूंगा', date: '5 मार्च को दूंगा' },
  te: { tomorrow: 'రేపు ఇస్తాను', dayAfter: 'ఎల్లుండి ఇస్తాను', nextWeek: 'వచ్చే వారం ఇస్తాను', monthEnd: 'నెలాఖరులో ఇస్తాను', weekday: 'సోమవారం ఇస్తాను', date: '5 మార్చి ఇస్తాను' },
  es: { tomorrow: 'te pago mañana', dayAfter: 'te pago pasado mañana', nextWeek: 'te pago la próxima semana', monthEnd: 'te pago a fin de mes', weekday: 'te pago el lunes', date: 'te pago el 5 de marzo' },
  fr: { tomorrow: 'je paierai demain', dayAfter: 'je paierai après-demain', nextWeek: 'je paierai la semaine prochaine', monthEnd: 'je paierai fin du mois', weekday: 'je paierai lundi', date: 'je paierai le 5 mars' },
  ta: { tomorrow: 'நாளை தருவேன்', dayAfter: 'நாளை மறுநாள் தருவேன்', nextWeek: 'அடுத்த வாரம் தருவேன்', monthEnd: 'மாத இறுதியில் தருவேன்', weekday: 'திங்கள் தருவேன்', date: '5 மார்ச் தருவேன்' },
  bn: { tomorrow: 'আগামীকাল দেব', dayAfter: 'পরশু দেব', nextWeek: 'আগামী সপ্তাহে দেব', monthEnd: 'মাসের শেষে দেব', weekday: 'সোমবার দেব', date: '5 মার্চ দেব' },
  mr: { tomorrow: 'उद्या देईन', dayAfter: 'परवा देईन', nextWeek: 'पुढच्या आठवड्यात देईन', monthEnd: 'महिन्याच्या शेवटी देईन', weekday: 'सोमवार देईन', date: '5 मार्च देईन' },
};
const EXPECT = { tomorrow: '2026-12-02', dayAfter: '2026-12-03', nextWeek: '2026-12-08', monthEnd: '2026-12-31', weekday: '2026-12-07', date: '2027-03-05' };

for (const [id, said] of Object.entries(SAME)) {
  test(`dates: the same six phrases are read the same way in ${id}`, () => {
    for (const [what, text] of Object.entries(said)) {
      const w = first(text);
      assert.ok(w, `${id}: "${text}" gave no date`);
      assert.equal(w.on, EXPECT[what], `${id}: "${text}" (${what}) -> ${w.on}`);
    }
  });
}

test('dates: a language is picked from its letters, so no setting is needed', () => {
  assert.deepEqual(packsFor('రేపు ఇస్తాను').packs.map((p) => p.id), ['te']);
  assert.deepEqual(packsFor('రేపు 500 rupees').packs.map((p) => p.id).sort(), ['en', 'hi-Latn', 'te']);
  assert.deepEqual(packsFor('कल दूंगा').packs.map((p) => p.id).sort(), ['hi', 'mr']);
  assert.deepEqual(packsFor('5 tarikh').packs.map((p) => p.id).sort(), ['en', 'hi-Latn']);
  // A Latin-letter pack that is not "always" joins when the text has its own date words, with no setting.
  assert.ok(packsFor('te pago pasado mañana').packs.some((p) => p.id === 'es'));
  assert.ok(!packsFor('I will pay tomorrow').packs.some((p) => p.id === 'es'));
  assert.deepEqual(packsFor('ನಾಳೆ ಕೊಡುತ್ತೇನೆ').uncovered, ['Kannada']);
  assert.equal(hasPack('te'), true);
  assert.equal(hasPack('kn'), false);
});

test('dates: "mañana" the morning is not a date; "mañana" tomorrow is', () => {
  assert.equal(first('te pago por la mañana'), null);
  assert.equal(first('nos vemos esta mañana'), null);
  assert.equal(first('te pago mañana').on, '2026-12-02');
  assert.equal(first('te pago pasado mañana').on, '2026-12-03');
});

test('dates: where a word points both ways, the tense decides in every language that has such a word', () => {
  assert.deepEqual(first('maine kal diye'), { key: 'tomorrow', on: '2026-11-30', role: 'given' });
  assert.deepEqual(first('kal dunga'), { key: 'tomorrow', on: '2026-12-02', role: 'due' });
  assert.deepEqual(first('গতকাল দিয়েছি'), { key: 'yesterday', on: '2026-11-30', role: 'given' });
  assert.deepEqual(first('পরশু দেব'), { key: 'day_after', on: '2026-12-03', role: 'due' });
  assert.equal(first('পরশু দিয়েছি').on, '2026-11-29');
  assert.equal(first('I paid yesterday').on, '2026-11-30');
  assert.equal(first('నిన్న ఇచ్చాను').role, 'given');
});

test('direction: who gave the money, in the languages that say it', () => {
  const d = (s) => readDirection(s)?.dir ?? null;
  assert.equal(d('le presté 500 a Juan'), 'speaker_lent');
  assert.equal(d('Juan me prestó 500'), 'speaker_borrowed');
  assert.equal(d('Juan me debe 500'), 'speaker_lent');
  assert.equal(d('j’ai prêté 500 à Paul'), 'speaker_lent');
  assert.equal(d("il m'a prêté 500"), 'speaker_borrowed');
  assert.equal(d('నేను అప్పు ఇచ్చాను'), 'speaker_lent');
  assert.equal(d('నేను అప్పు తీసుకున్నాను'), 'speaker_borrowed');
  assert.equal(d('नैंने कुछ किया'), null); // a word that says nothing about who gave is not guessed
  assert.equal(d('मैंने उधार दिया'), 'speaker_lent');
  assert.equal(d('maine 500 udhaar liye'), 'speaker_borrowed');
  assert.equal(d('I gave him 500'), 'speaker_lent');
  // A language with no direction patterns (Tamil, so far) is left for Gawah to ask.
  assert.equal(d('நான் 500 கொடுத்தேன்'), null);
});

test('reference: "twice", "double" in the languages that have it', () => {
  assert.equal(readReference('he will pay twice of what I gave').factor, 2);
  assert.equal(readReference('wo jitna maine diya uska dugna dega').factor, 2);
  assert.equal(readReference('రెట్టింపు ఇస్తాను').factor, 2);
  assert.equal(readReference('me devolverá el doble de lo que le presté').factor, 2);
  assert.equal(readReference('il rendra le double de ce que j’ai prêté').factor, 2);
  assert.equal(readReference('he will pay 3 times what I gave').factor, 3);
  assert.equal(readReference('pay in 5 days'), null);
  assert.equal(readReference('dedh sau rupaye'), null);
});

test('a pack may add number words, used only when that pack is among the readers', () => {
  const pack = { id: 'x', numbers: { small: [[7, 'siete']], mult: [[1000, 'mil']] } };
  assert.deepEqual(parseNumbers('siete mil pesos', { packs: [pack] }).map((s) => s.value), [7000]);
  assert.deepEqual(parseNumbers('siete mil pesos').map((s) => s.value), []);
});

// ---- the fallback: no pack, so the model translates and the same rules read the English ---------------------------
const KN = 'ನಾನು ರಾಮುಗೆ 500 ರೂಪಾಯಿ ಸಾಲ ಕೊಟ್ಟೆ, ನಾಳೆ ಕೊಡುತ್ತಾನೆ';
const providersWith = (reply) => ({ llm: { available: true, calls: [], async translate(text, from, to) { this.calls.push([text, from, to]); const r = await reply(text); return { text: r, provider: 'test-model' }; } } });

test('fallback: a language with no pack is translated to English, labelled, and the rules read the English', async () => {
  const providers = providersWith(() => 'I lent Ramu 500 rupees as a loan. He will pay me back tomorrow.');
  const { found, read } = await readStatement(KN, { now: NOW, providers, from: 'auto' });
  assert.deepEqual(providers.llm.calls, [[KN, 'auto', 'en']]);
  assert.equal(read.how, 'translation');
  assert.equal(read.provider, 'test-model');
  assert.equal(read.numbers, 'same');
  assert.match(read.english, /Ramu/);
  assert.equal(found.terms[0].amount, 500);
  assert.equal(found.terms[0].confidence, 'medium');
  assert.equal(found.refine.dir, 'speaker_lent');
  assert.equal(found.refine.due.on, '2026-12-02');
});

test('fallback: a translation that changes a number is thrown away, and nothing is taken from it', async () => {
  const providers = providersWith(() => 'I lent Ramu 5000 rupees. He will pay me back tomorrow.');
  const { found, read } = await readStatement(KN, { now: NOW, providers });
  assert.deepEqual(read, { how: 'none', why: 'numbers-differ' });
  assert.ok(!found.terms.some((t) => t.amount === 5000));
  assert.equal(found.refine, null);
});

test('fallback: with no model, or a model that fails, the words are kept and nothing is guessed', async () => {
  const none = await readStatement(KN, { now: NOW, providers: { llm: { available: false } } });
  assert.deepEqual(none.read, { how: 'none', why: 'no-model' });
  assert.equal(none.found.refine, null);
  const broken = await readStatement(KN, { now: NOW, providers: { llm: { available: true, translate: async () => { throw new Error('503'); } } } });
  assert.deepEqual(broken.read, { how: 'none', why: 'no-answer' });
  const empty = await readStatement(KN, { now: NOW, providers: providersWith(() => '') });
  assert.deepEqual(empty.read, { how: 'none', why: 'no-answer' });
});

test('fallback: a sentence the rules already read never goes to a model', async () => {
  for (const said of ['I gave Ramu 500 rupees, he will pay tomorrow', 'maine Ramu ko 500 udhaar diye, kal dega', 'రేపు 500 ఇస్తాను', 'te pago 500 pasado mañana']) {
    const providers = providersWith(() => { throw new Error('should not be called'); });
    const { read } = await readStatement(said, { now: NOW, providers });
    assert.equal(read, null, said);
    assert.equal(providers.llm.calls.length, 0, said);
  }
});

test('fallback: Latin letters from someone whose language has no Latin-letter pack are translated, if that adds something', async () => {
  const providers = providersWith(() => 'I gave Ravi 800 rupees; he will return it next week.');
  const said = 'nenu Ravi ki 800 appu icchanu, vachche vaaram istadu'; // romanised Telugu: the Telugu pack reads Telugu letters only
  const { found, read } = await readStatement(said, { now: NOW, providers, hints: ['te'] });
  assert.equal(found.terms[0].amount, 800);
  assert.equal(found.refine.dir, 'speaker_lent');
  assert.equal(read?.how, 'translation');
});

test('fallback: chatter with no figures costs one translation and ends as nothing, not as a term', async () => {
  const providers = providersWith(() => 'We talked about the weather.');
  const { found, read } = await readStatement('hemos hablado del clima hoy', { now: NOW, providers });
  assert.equal(found.terms.length, 0);
  assert.equal(read, null);
});

// ---- the whole path, through the app: what the person and the evidence pack see -----------------------------------
async function boot(reply) {
  const config = loadConfig({ DATA_DIR: tmpDir(), GEMINI_API_KEYS: 'test-key' });
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    const user = body.contents?.[0]?.parts?.[0]?.text ?? '';
    const sys = body.systemInstruction?.parts?.[0]?.text ?? '';
    const text = /into English/.test(sys) ? reply(user) : 'ok';
    const payload = JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
    return { ok: true, status: 200, text: async () => payload };
  };
  const server = createApp({ config, fetchImpl, now: () => NOW }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = res.headers.get('content-type') ?? '';
    const raw = await res.text();
    return { status: res.status, body: type.includes('json') ? JSON.parse(raw) : raw };
  };
  return { call, close: () => server.close() };
}

test('through the app: a Kannada statement is kept as said, read from the labelled translation, and the evidence pack says so', async () => {
  const c = await boot(() => 'I lent Ramu 500 rupees as a loan. He will pay me back tomorrow.');
  try {
    const A = (await c.call('POST', '/api/people', { name: 'Ravi', lang: 'kn' })).body;
    const B = (await c.call('POST', '/api/people', { name: 'Ramu', lang: 'en' })).body;
    assert.equal((await c.call('POST', '/api/connect', { to: A.person.id }, B)).status, 200);
    const made = (await c.call('POST', '/api/deals', { with: B.person.id, consent: true }, A)).body;
    const said = await c.call('POST', `/api/deals/${made.id}/statement`, { text: KN, via: 'text' }, A);
    assert.equal(said.status, 200);
    const d = said.body;
    const s = d.statements[0];
    assert.equal(s.text, KN, 'the words stay exactly as said');
    assert.equal(s.read.how, 'translation');
    assert.match(s.read.english, /lent Ramu 500/);
    assert.equal(d.terms[0].en, 'Credit ₹500 (Ravi gave, Ramu pays back), due 2 December 2026');
    const ev = await c.call('GET', `/api/deals/${made.id}/evidence`, null, A);
    assert.equal(ev.status, 200);
    const text = typeof ev.body === 'string' ? ev.body : JSON.stringify(ev.body);
    assert.match(text, /machine translation into English/);
    assert.match(text, new RegExp(KN.slice(0, 12)));
  } finally { c.close(); }
});

test('fallback: a translation that only repeats the words, or adds nothing, is not used and not labelled', async () => {
  const same = providersWith((t) => t);
  assert.equal((await readStatement('nenu Ravi ki 800 appu icchanu', { now: NOW, providers: same, hints: ['te'] })).read, null);
  const adds = providersWith(() => 'I paid 800.');
  assert.equal((await readStatement('800 icchanu ravi ki', { now: NOW, providers: adds, hints: ['te'] })).read, null);
});
