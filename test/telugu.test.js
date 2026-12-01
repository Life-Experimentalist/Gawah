import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { parseNumbers, normalizeNumbers, speakWords, asciiDigits } from '../src/numbers.js';
import { LANGS, LANGUAGES, isLang, pick, promptName } from '../src/langs.js';
import { describeTerm, explainText } from '../src/messages.js';
import { buildChecklist } from '../src/checklist.js';
import { lawyerCheck, STRONG_WARNING, ACK_LABEL } from '../src/lawyer.js';
import { extractTerms } from '../src/extract.js';
import { tmpDir } from './helpers.js';

const vals = (t) => parseNumbers(t).map((x) => x.value);

test('registry: English, Hindi and Telugu, and nothing is claimed as reviewed that is not', () => {
  assert.deepEqual(LANGS, ['en', 'hi', 'te']);
  assert.equal(isLang('te'), true);
  assert.equal(isLang('ta'), false);
  assert.equal(LANGUAGES.te.bcp47, 'te-IN');
  assert.equal(LANGUAGES.hi.reviewed, false);
  assert.equal(LANGUAGES.te.reviewed, false);
  assert.equal(pick({ en: 'a', hi: 'b' }, 'te'), 'a'); // falls back to English
  assert.equal(promptName('te'), 'Telugu (Telugu script)');
  assert.equal(promptName('en'), 'English');
});

test('Telugu digits and number words are read as numbers', () => {
  assert.equal(asciiDigits('౫౦౦ ౧౨'), '500 12');
  assert.deepEqual(vals('రెండు వందలు'), [200]);
  assert.deepEqual(vals('ఇరవై ఐదు'), [25]);
  assert.deepEqual(vals('ఐదు వేలు'), [5000]);
  assert.deepEqual(vals('పది వేల ఐదు వందలు'), [10500]);
  assert.deepEqual(vals('రెండున్నర వేలు'), [2500]);
  assert.deepEqual(vals('ఒక లక్ష'), [100000]);
  assert.deepEqual(vals('ఐదు లక్షలు'), [500000]);
  assert.equal(normalizeNumbers('రాముకు ౫౦౦ రూపాయలు'), 'రాముకు 500 రూపాయలు');
});

test('a tens word followed by a unit is one number, in English too', () => {
  assert.deepEqual(vals('twenty five'), [25]);
  assert.deepEqual(vals('fifty thousand'), [50000]);
  assert.deepEqual(vals('dedh sau'), [150]);
  assert.deepEqual(vals('pachas hazaar'), [50000]);
  assert.deepEqual(vals('5 10'), [5, 10]); // two figures stay two
});

test('speakWords in Telugu reads Indian places and round-trips through the parser', () => {
  assert.equal(speakWords(0, 'te'), 'సున్నా');
  assert.equal(speakWords(25, 'te'), 'ఇరవై ఐదు');
  assert.equal(speakWords(100, 'te'), 'వంద');
  assert.equal(speakWords(50000, 'te'), 'యాభై వేలు');
  assert.equal(speakWords(250000, 'te'), 'రెండు లక్షలు యాభై వేలు');
  assert.equal(speakWords(10000000, 'te'), 'కోటి');
  for (const n of [7, 19, 25, 100, 250, 1500, 2000, 50000, 250000, 500000, 12345678]) {
    assert.deepEqual(vals(speakWords(n, 'te')), [n], `${n}: ${speakWords(n, 'te')}`);
  }
});

test('terms, questions and the spoken explanation exist in Telugu', () => {
  assert.equal(describeTerm({ kind: 'credit', amount: 2000, dueInDays: 15 }, 'te', { words: 'te' }), 'అప్పు రెండు వేలు రూపాయలు, పదిహేను రోజుల్లో');
  const items = buildChecklist({ level: 'important', terms: [{ kind: 'credit', amount: 5000 }, { kind: 'material' }] });
  assert.ok(items.length >= 6);
  for (const i of items) {
    assert.ok(i.q.te, `${i.id} has no Telugu question`);
    for (const c of i.choices ?? []) assert.ok(c.te, `${i.id}/${c.id} has no Telugu choice`);
  }
  const text = explainText({ lang: 'te', from: 'రాము', terms: [{ kind: 'credit', amount: 2000 }], lawyer: 'strong' });
  assert.match(text, /రాము మీతో ఈ ఒప్పందాన్ని నమోదు చేశారు/);
  assert.match(text, /న్యాయవాది అవసరం/);
  assert.match(text, /ఆమోదించు నొక్కండి/);
});

test('every lawyer reason and warning has English, Hindi and Telugu text', () => {
  const policy = { escalateAbove: 500000 };
  const all = lawyerCheck({
    text: 'zameen registry court bachcha guarantee interest partner terminated',
    terms: [{ amount: 600000, dueInDays: 400 }], policy,
  });
  assert.equal(all.reasons.length, 10);
  for (const r of all.reasons) for (const l of LANGS) assert.ok(r[l], `${r.id} has no ${l}`);
  for (const l of LANGS) { assert.ok(STRONG_WARNING[l]); assert.ok(ACK_LABEL[l]); }
  assert.equal(lawyerCheck({ text: 'కోర్టులో కేసు ఉంది', terms: [], policy }).level, 'required');
  assert.equal(lawyerCheck({ text: 'వడ్డీ ఉంది', terms: [{ amount: 60000 }], policy }).level, 'recommend');
});

test('a Telugu speaker can register, and sees Telugu questions and the strong warning', async () => {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  try {
    const cfg = (await call('GET', '/api/config')).body;
    assert.deepEqual(Object.keys(cfg.languages), ['en', 'hi', 'te']);
    const A = (await call('POST', '/api/people', { name: 'Lakshmi', lang: 'te' })).body;
    const B = (await call('POST', '/api/people', { name: 'Ravi', lang: 'en' })).body;
    assert.equal(A.person.lang, 'te');
    assert.equal((await call('POST', '/api/people', { name: 'X', lang: 'zz' })).body.person.lang, 'hi'); // unknown falls back
    await call('POST', '/api/connect', { to: A.person.id }, B);
    const d = (await call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'standard' }, A)).body;
    const s = (await call('POST', `/api/deals/${d.id}/statement`, { text: 'నా భూమిని రవికి ఐదు లక్షలకు అమ్ముతున్నాను', via: 'text' }, A)).body;
    assert.equal(s.lawyer.level, 'strong');
    assert.match(s.lawyer.warning, /న్యాయవాదిని కలవండి/);
    assert.equal(s.lawyer.ackLabel, 'నేను ఇది చదివాను. అయినా దీన్ని నమోదు చేయండి.');
    assert.ok(s.terms.some((t) => /5,00,000/.test(t.en)), JSON.stringify(s.terms));
    assert.ok(s.checklist.every((q) => /[ఀ-౿]/.test(q.q)), 'questions are in Telugu script');
  } finally { server.close(); }
});

test('Telugu sentences become terms by rules, with case endings handled', () => {
  const t = (text) => extractTerms(text).terms.map(({ source, ...x }) => x);
  assert.deepEqual(t('నేను మీరాకు రెండు వేల రూపాయలు అప్పు ఇచ్చాను. పదిహేను రోజుల్లో తిరిగి ఇవ్వాలి.'), [{ kind: 'credit', amount: 2000, dueInDays: 15, confidence: 'high' }]);
  assert.deepEqual(t('రాముకు రోజుకు ఎనిమిది వందల రూపాయలు, పన్నెండు రోజులు పని చేశాడు'), [
    { kind: 'daily_rate', amount: 800, perDay: true, confidence: 'high' },
    { kind: 'days_worked', daysWorked: 12, confidence: 'high' },
  ]);
  assert.deepEqual(t('నా భూమిని రవికి ఐదు లక్షలకు అమ్ముతున్నాను'), [{ kind: 'other', amount: 500000, confidence: 'medium' }]);
  // "ఒక" is an article ("a/one"): it is a number only before a multiplier, so it raises no false question.
  assert.deepEqual(extractTerms('నా దగ్గర ఒక భూమి ఉంది').flags, []);
});
