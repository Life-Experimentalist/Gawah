import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTerms } from '../src/extract.js';
import { validateTerms, withAssist } from '../src/llm.js';

const fakeGemini = (args, status = 200) => async () => ({
  ok: status === 200,
  status,
  json: async () => ({ candidates: [{ content: { parts: [{ functionCall: { name: 'record_terms', args } }] } }] }),
});

test('validateTerms keeps good terms and drops bad ones', () => {
  const out = validateTerms([
    { kind: 'credit', amount: 45000, dueInDays: 30 },
    { kind: 'nonsense', amount: 5 },
    { kind: 'advance' }, // no value at all
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].viaAi, true);
  assert.equal(out[0].confidence, 'medium');
});

test('validateTerms rejects a whole answer with an absurd amount', () => {
  assert.deepEqual(validateTerms([{ kind: 'credit', amount: 9_999_999_999 }]), []);
  assert.deepEqual(validateTerms([{ kind: 'credit', amount: -5 }]), []);
});

test('mode off never calls the model', async () => {
  let called = false;
  const ex = withAssist(extractTerms, { mode: 'off', apiKey: 'k', fetchImpl: async () => { called = true; } });
  const r = await ex('kuch bhi');
  assert.equal(called, false);
  assert.equal(r.terms.length, 0);
});

test('assist asks the model only when the rules found nothing', async () => {
  let calls = 0;
  const fetchImpl = async (...a) => { calls++; return fakeGemini({ terms: [{ kind: 'credit', amount: 45000 }] })(...a); };
  const ex = withAssist(extractTerms, { mode: 'assist', apiKey: 'k', fetchImpl });

  const rules = await ex('Main Ramesh ko 50,000 dunga');
  assert.equal(rules.terms[0].amount, 50000);
  assert.equal(calls, 0);

  const ai = await ex('pichhle mahine wala hisaab wahi rahega');
  assert.equal(calls, 1);
  assert.equal(ai.terms[0].amount, 45000);
});

test('a failing model never breaks the session', async () => {
  const ex = withAssist(extractTerms, { mode: 'assist', apiKey: 'k', fetchImpl: fakeGemini({}, 503) });
  const r = await ex('kuch samajh nahi aaya');
  assert.equal(r.terms.length, 0);
});

test('AI_PROVIDER=gemini puts every model task on Gemini, and one setting can still override it', async () => {
  const { loadConfig } = await import('../src/config.js');
  const { makeProviders } = await import('../src/providers.js');
  const base = { GEMINI_API_KEYS: 'k1', WISPR_API_KEY: 'w', ANTHROPIC_API_KEY: 'a', DATA_DIR: '/tmp/x' };
  const all = makeProviders(loadConfig({ ...base, AI_PROVIDER: 'gemini' }));
  assert.deepEqual(all.stt.order, ['gemini']);
  assert.deepEqual(all.llm.order, ['gemini']);
  assert.equal(all.tts.available, true);
  const mixed = makeProviders(loadConfig({ ...base, AI_PROVIDER: 'gemini', LLM_PROVIDER: 'off' }));
  assert.deepEqual(mixed.stt.order, ['gemini']);
  assert.deepEqual(mixed.llm.order, []);
});
