import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGeminiAi, DEFAULT_JUDGE_MODEL, FALLBACK_JUDGE_MODELS } from '../src/ai/gemini.ts';
import { AiUnavailable } from '../src/core/ports.ts';
import type { AssessInput, CheckReplyInput } from '../src/core/ports.ts';
import type { DraftVerdict, ReplyVerdict, Terms } from '../src/core/types.ts';
import { sha256 } from '../src/core/util.ts';

const KEY_1 = 'test-key-one';
const KEY_2 = 'test-key-two';

const terms: Terms = {
  title: 'Stock on credit', kind: 'goods on credit',
  payments: [{ from: 'b', to: 'a', rupees: 18000, what: 'stock', dueDate: '2027-01-18' }],
  obligations: [], conditions: [],
};
const parties = { a: { id: 'p_a', name: 'Krishna', lang: 'hi' }, b: { id: 'p_b', name: 'Komal', lang: 'te' } };

const draft: DraftVerdict = {
  allowed: true, refusal: '', issues: [], strictness: 'standard', lawyer: { level: 'none', reasons: [] }, sameAsDealId: '',
};
const reply: ReplyVerdict = { decision: 'yes', heard: 'haan', readbackComplete: true, acknowledgesLawyer: false, ask: '' };

const assessInput: AssessInput = { terms, parties, statements: [], audio: [], earlier: [], today: '2026-12-04' };
const replyInput: CheckReplyInput = {
  terms, parties, side: 'b', lawyer: { level: 'none', reasons: [] }, readback: '18000 rupaye', text: 'haan',
};

const said = (answer: unknown, extra: Record<string, unknown> = {}) => ({
  status: 200,
  body: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(answer) }] } }], ...extra },
});

type Scripted = { status: number; body: unknown } | Error;

/** Answers in order; the last answer repeats. */
function mock(...replies: Scripted[]) {
  const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    const next = replies[Math.min(calls.length, replies.length) - 1]!;
    if (next instanceof Error) throw next;
    return new Response(typeof next.body === 'string' ? next.body : JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return { send, calls };
}

const gemini = (send: typeof fetch, keys = [KEY_1, KEY_2]) => createGeminiAi({ keys, fetch: send });

test('assess sends the key in a header, structured output, audio inline, and counts tokens', async () => {
  const bytes = new TextEncoder().encode('clip');
  const hash = await sha256(bytes);
  const { send, calls } = mock(said(draft, {
    usageMetadata: {
      promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30,
      promptTokensDetails: [{ modality: 'TEXT', tokenCount: 60 }, { modality: 'AUDIO', tokenCount: 40 }],
    },
  }));
  const result = await gemini(send).assess({
    ...assessInput,
    statements: [{ id: 's_7', by: 'a', at: '2026-12-04T09:00:00.000Z', via: 'voice', text: 'stock', clip: hash }],
    audio: [{ mime: 'audio/mp4;codecs=mp4a', bytes }],
  });

  assert.deepEqual(result.value, draft);
  assert.equal(result.use.task, 'judge-draft');
  assert.equal(result.use.model, DEFAULT_JUDGE_MODEL);
  assert.equal(result.use.fake, false);
  assert.deepEqual(
    [result.use.inputTokens, result.use.outputTokens, result.use.inputAudioTokens, result.use.outputAudioTokens],
    [100, 50, 40, 0],
  );

  const call = calls[0]!;
  assert.equal(call.url, `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_JUDGE_MODEL}:generateContent`);
  assert.equal(call.headers['x-goog-api-key'], KEY_1);
  assert.equal(call.body.store, false);
  assert.equal(call.body.generationConfig.temperature, 0);
  assert.equal(call.body.generationConfig.responseMimeType, 'application/json');
  assert.equal(call.body.generationConfig.responseSchema.type, 'OBJECT');
  const parts = call.body.contents[0].parts;
  assert.match(parts[0].text, /^CASE DATA/);
  assert.match(parts[1].text, /statement "s_7"/);
  assert.equal(parts[2].inlineData.mimeType, 'audio/m4a');
  assert.equal(parts[2].inlineData.data, Buffer.from(bytes).toString('base64'));
  assert.ok(!JSON.stringify(parts[0]).includes('p_a'), 'internal ids of people are not sent');
});

test('the draft Judge thinks at low unless a level is set', async () => {
  for (const [thinkingLevel, sent] of [[undefined, 'low'], ['medium', 'medium']] as const) {
    const { send, calls } = mock(said(draft));
    await createGeminiAi({ keys: [KEY_1], fetch: send, thinkingLevel }).assess(assessInput);
    assert.deepEqual(calls[0]!.body.generationConfig.thinkingConfig, { thinkingLevel: sent });
  }
});

test('no retired model is left in the Judge fallback chain', () => {
  assert.deepEqual(FALLBACK_JUDGE_MODELS, ['gemini-3.5-flash']);
  assert.ok(!FALLBACK_JUDGE_MODELS.includes('gemini-3.6-flash'));
});

test('429 and 503 move to the next key', async () => {
  for (const status of [429, 503]) {
    const { send, calls } = mock({ status, body: {} }, said(draft));
    await createGeminiAi({ keys: [KEY_1, KEY_2], model: 'only-this', fetch: send }).assess(assessInput);
    assert.deepEqual(calls.map((c) => c.headers['x-goog-api-key']), [KEY_1, KEY_2]);
  }
});

test('when every key and model is busy it gives up', async () => {
  const alone = (send: typeof fetch) => createGeminiAi({ keys: [KEY_1, KEY_2], model: 'only-this', fetch: send });
  const quota = mock({ status: 429, body: {} });
  await assert.rejects(alone(quota.send).assess(assessInput), AiUnavailable);
  assert.equal(quota.calls.length, 2);
  const overloaded = mock({ status: 503, body: {} });
  await assert.rejects(alone(overloaded.send).assess(assessInput), AiUnavailable);
  assert.equal(overloaded.calls.length, 3, 'both keys and one retry');
});

test('an overloaded model hands over to the next at once, and the one that answered is recorded', async () => {
  const urls = (calls: { url: string }[]) => calls.map((c) => c.url.split('/models/')[1]!.split(':')[0]);
  const { send, calls } = mock({ status: 503, body: {} }, said(draft));
  const result = await gemini(send).assess(assessInput);
  assert.deepEqual(urls(calls), [DEFAULT_JUDGE_MODEL, FALLBACK_JUDGE_MODELS[0]]);
  assert.equal(result.use.model, FALLBACK_JUDGE_MODELS[0]);

  const judge = mock({ status: 503, body: {} }, said(draft));
  const ai = gemini(judge.send);
  await ai.assess(assessInput);
  await ai.assess(assessInput);
  assert.deepEqual(urls(judge.calls), [DEFAULT_JUDGE_MODEL, FALLBACK_JUDGE_MODELS[0], FALLBACK_JUDGE_MODELS[0]], 'the busy model rests');

  const quota = mock({ status: 429, body: {} }, { status: 429, body: {} }, said(draft));
  await gemini(quota.send).assess(assessInput);
  assert.deepEqual(urls(quota.calls), [DEFAULT_JUDGE_MODEL, DEFAULT_JUDGE_MODEL, FALLBACK_JUDGE_MODELS[0]], 'every key first when the quota ran out');

  const down = mock({ status: 503, body: {} });
  await assert.rejects(gemini(down.send).assess(assessInput), (error: Error) =>
    error instanceof AiUnavailable && FALLBACK_JUDGE_MODELS.every((name) => error.message.includes(name)));

  const refused = mock({ status: 400, body: {} });
  await assert.rejects(gemini(refused.send).assess(assessInput), AiUnavailable);
  assert.equal(refused.calls.length, 1, 'a request the model refuses is not sent to another');

  for (const status of [503, 404]) {
    const cloud = mock({ status, body: {} }, said(draft));
    const onCloud = await createGeminiAi({ backend: 'vertex', project: 'p', getAccessToken: async () => 'token', fetch: cloud.send }).assess(assessInput);
    assert.deepEqual(
      cloud.calls.map((c) => c.url.split('/models/')[1]!.split(':')[0]),
      [DEFAULT_JUDGE_MODEL, FALLBACK_JUDGE_MODELS[0]],
      `on Agent Platform HTTP ${status} hands over at once`,
    );
    assert.equal(onCloud.use.model, FALLBACK_JUDGE_MODELS[0]);
  }
});

test('a server or network error is tried once more, a refused request is not', async () => {
  const server = mock({ status: 500, body: 'oops' }, said(draft));
  await gemini(server.send).assess(assessInput);
  assert.equal(server.calls.length, 2);

  const network = mock(new TypeError('fetch failed'));
  await assert.rejects(gemini(network.send).assess(assessInput), /request failed: fetch failed/);
  assert.equal(network.calls.length, 2);

  const refused = mock({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: `bad key ${KEY_1}` } } });
  await assert.rejects(gemini(refused.send).assess(assessInput), (error: Error) => {
    assert.ok(error instanceof AiUnavailable);
    assert.match(error.message, /HTTP 400 INVALID_ARGUMENT/);
    assert.ok(!error.message.includes(KEY_1));
    return true;
  });
  assert.equal(refused.calls.length, 1);
});

test('no answer in time is AiUnavailable', async () => {
  const send = ((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
    const alive = setTimeout(() => {}, 5000);
    init.signal!.addEventListener('abort', () => { clearTimeout(alive); reject(init.signal!.reason); });
  })) as typeof fetch;
  await assert.rejects(
    createGeminiAi({ keys: [KEY_1], fetch: send, timeoutMs: 20 }).assess(assessInput),
    (error: Error) => error instanceof AiUnavailable && /no answer within 20 ms/.test(error.message),
  );
});

const modelOf = (url: string) => url.split('/models/')[1]!.split(':')[0]!;

/** Each model answers as told; "silent" waits until the call is given up. */
function byModel(answers: Record<string, 'silent' | { status: number; body: unknown; after?: number }>) {
  const asked: string[] = [];
  const dropped: string[] = [];
  const send = ((url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const model = modelOf(url);
    asked.push(model);
    const answer = answers[model] ?? 'silent';
    let answered = false;
    const timer = setTimeout(
      () => {
        if (answer === 'silent') return;
        answered = true;
        resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
      },
      answer === 'silent' ? 5000 : answer.after ?? 0,
    );
    init.signal!.addEventListener('abort', () => {
      if (answered) return;
      clearTimeout(timer);
      dropped.push(model);
      reject(init.signal!.reason);
    });
  })) as typeof fetch;
  return { send, asked, dropped };
}

const [SECOND] = FALLBACK_JUDGE_MODELS as [string];
const ALL_JUDGES = [DEFAULT_JUDGE_MODEL, ...FALLBACK_JUDGE_MODELS];

test('a slow model gets company, the first answer wins and the rest are given up', async () => {
  const slow = byModel({ [SECOND]: said(draft) });
  const ai = createGeminiAi({ keys: [KEY_1], fetch: slow.send, hedgeAfterMs: 100, timeoutMs: 4000 });
  const result = await ai.assess(assessInput);
  assert.equal(result.use.model, SECOND);
  assert.deepEqual(slow.asked, [DEFAULT_JUDGE_MODEL, SECOND]);
  assert.deepEqual(slow.dropped, [DEFAULT_JUDGE_MODEL]);
  await ai.assess(assessInput);
  assert.deepEqual(slow.asked.slice(2), [SECOND], 'the overtaken model rests');

  const late = byModel({ [DEFAULT_JUDGE_MODEL]: { ...said(draft), after: 300 } });
  const first = await createGeminiAi({ keys: [KEY_1], fetch: late.send, hedgeAfterMs: 100, timeoutMs: 4000 }).assess(assessInput);
  assert.equal(first.use.model, DEFAULT_JUDGE_MODEL, 'a model that was only late can still answer');
  assert.ok(late.dropped.includes(SECOND));
});

test('when every model is silent the whole ask gives up after one time limit', async () => {
  const silent = byModel({});
  const started = Date.now();
  await assert.rejects(
    createGeminiAi({ keys: [KEY_1], fetch: silent.send, hedgeAfterMs: 50, timeoutMs: 600 }).assess(assessInput),
    (error: Error) => error instanceof AiUnavailable && ALL_JUDGES.every((m) => error.message.includes(m)),
  );
  assert.ok(Date.now() - started < 2000);
  assert.deepEqual(silent.asked, ALL_JUDGES, 'a silent model is not asked twice');
});

test('a bad answer from any model ends the ask, even while another is still thinking', async () => {
  const blocked = { status: 200, body: { promptFeedback: { blockReason: 'SAFETY' } } };
  const bad = byModel({ [SECOND]: blocked });
  await assert.rejects(
    createGeminiAi({ keys: [KEY_1], fetch: bad.send, hedgeAfterMs: 200, timeoutMs: 4000 }).assess(assessInput),
    /blocked/,
  );
  assert.deepEqual(bad.asked, [DEFAULT_JUDGE_MODEL, SECOND, SECOND]);
  assert.ok(bad.dropped.includes(DEFAULT_JUDGE_MODEL));
});

test('a verdict that is cut short, blocked or off the shape is never used', async () => {
  const candidate = (finishReason: string, text: string) => ({ status: 200, body: { candidates: [{ finishReason, content: { parts: [{ text }] } }] } });
  const { allowed: _gone, ...noAllowed } = draft;
  const bad: [string, { status: number; body: unknown }][] = [
    ['cut short', candidate('MAX_TOKENS', JSON.stringify(draft))],
    ['blocked', { status: 200, body: { promptFeedback: { blockReason: 'SAFETY' } } }],
    ['no candidate', { status: 200, body: {} }],
    ['not JSON', candidate('STOP', '{"allowed": tr')],
    ['not a JSON body', { status: 200, body: '<html>' }],
    ['a field missing', said(noAllowed)],
    ['a value outside the enum', said({ ...draft, strictness: 'extreme' })],
    ['text where a flag belongs', said({ ...draft, allowed: 'true' })],
    ['allowed with a refusal', said({ ...draft, refusal: 'no' })],
    ['refused without a reason', said({ ...draft, allowed: false })],
    ['an issue with nothing to ask', said({ ...draft, issues: [{ kind: 'missing', field: 'x', why: 'y', ask: '' }] })],
    ['an earlier deal that was not offered', said({ ...draft, sameAsDealId: 'd_other' })],
  ];
  for (const [name, answer] of bad) {
    const { send, calls } = mock(answer);
    await assert.rejects(gemini(send).assess(assessInput), AiUnavailable, name);
    assert.equal(calls.length, 2, name);
  }
});

test('thought parts are left out of the answer', async () => {
  const { send } = mock({
    status: 200,
    body: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking', thought: true }, { text: JSON.stringify(draft) }] } }] },
  });
  assert.deepEqual((await gemini(send).assess(assessInput)).value, draft);
});

test('checkReply keeps what the code can know for itself', async () => {
  const wav = { mime: 'audio/wav', bytes: new Uint8Array([1]) };
  const check = async (input: Partial<CheckReplyInput>, answer: Partial<ReplyVerdict>) => {
    const { send, calls } = mock(said({ ...reply, ...answer }));
    const result = await gemini(send).checkReply({ ...replyInput, ...input });
    assert.equal(calls[0]!.body.generationConfig.temperature, 0);
    return result.value;
  };
  assert.equal((await check({}, { readbackComplete: false })).readbackComplete, false);
  assert.equal((await check({ readback: '' }, { readbackComplete: false })).readbackComplete, true);
  assert.equal((await check({ readback: ' ', audio: wav }, { readbackComplete: true })).readbackComplete, false);
  assert.equal((await check({}, { acknowledgesLawyer: true })).acknowledgesLawyer, false);
  assert.equal((await check({ lawyer: { level: 'strong', reasons: ['land'] } }, { acknowledgesLawyer: true })).acknowledgesLawyer, true);
  await assert.rejects(check({ audio: wav }, { heard: '' }), AiUnavailable);
});

test('summarise returns one summary per language, in the order asked', async () => {
  const summary = (lang: string) => ({ lang, title: 't', lines: ['18000'], spoken: 's' });
  const input = { terms, parties, langs: ['hi', 'te'] };
  const good = mock(said({ summaries: [summary('te'), summary('hi')] }));
  const result = await gemini(good.send).summarise(input);
  assert.deepEqual(result.value.map((s) => s.lang), ['hi', 'te']);
  assert.equal(good.calls[0]!.body.generationConfig.temperature, undefined);

  const dated = mock(said({ summaries: [summary('te'), summary('hi')] }));
  const due = { ...terms, payments: [{ from: 'b' as const, to: 'a' as const, rupees: 18000, what: 'loan', dueDate: '2027-02-03' }] };
  await gemini(dated.send).summarise({ ...input, terms: due });
  const sent = JSON.stringify(dated.calls[0]!.body.contents);
  assert.ok(sent.includes('3 फ़रवरी 2027') && sent.includes('3 ఫిబ్రవరి, 2027'), 'each language gets the date written out');

  for (const summaries of [[summary('hi')], [summary('hi'), summary('hi')], [summary('hi'), { ...summary('te'), lines: [] }]]) {
    await assert.rejects(gemini(mock(said({ summaries })).send).summarise(input), AiUnavailable);
  }
});

test('brief is put together from every section, and a missing one fails', async () => {
  const section = (heading: string) => ({ heading, body: `${heading} body` });
  const answer = {
    title: 'Brief', whyLawyer: section('Why'), people: section('People'), terms: section('Terms'),
    ownWords: { heading: 'Words', body: 'x'.repeat(6000) }, gaps: section('Gaps'), questions: section('Questions'), evidence: section('Evidence'),
  };
  const input = { terms, parties, statements: [], lawyer: { level: 'strong' as const, reasons: [] }, lang: 'en' };
  const { value } = await gemini(mock(said(answer)).send).brief(input);
  assert.match(value, /^# Brief\n\n## Why\n\nWhy body\n\n## People/);
  assert.ok(value.length > 6000);
  await assert.rejects(gemini(mock(said({ ...answer, gaps: undefined })).send).brief(input), AiUnavailable);
});

test('the Vertex backend uses a bearer token and the aiplatform address', async () => {
  for (const [location, host] of [[undefined, 'aiplatform.googleapis.com'], ['asia-south1', 'asia-south1-aiplatform.googleapis.com']] as const) {
    const { send, calls } = mock(said(draft));
    await createGeminiAi({ backend: 'vertex', project: 'proj', location, getAccessToken: async () => 'tok', fetch: send }).assess(assessInput);
    assert.equal(calls[0]!.url, `https://${host}/v1/projects/proj/locations/${location ?? 'global'}/publishers/google/models/${DEFAULT_JUDGE_MODEL}:generateContent`);
    assert.equal(calls[0]!.headers.authorization, 'Bearer tok');
    assert.equal(calls[0]!.headers['x-goog-api-key'], undefined);
    assert.equal('store' in calls[0]!.body, false);
  }
  const { send, calls } = mock(said(draft));
  const broken = createGeminiAi({ backend: 'vertex', project: 'proj', getAccessToken: async () => { throw new Error('no metadata'); }, fetch: send });
  await assert.rejects(broken.assess(assessInput), AiUnavailable);
  assert.equal(calls.length, 0);
});

test('missing credentials are refused at start', () => {
  assert.throws(() => createGeminiAi({}), /API key/);
  assert.throws(() => createGeminiAi({ keys: [''] }), /API key/);
  assert.throws(() => createGeminiAi({ backend: 'vertex', project: 'proj' }), /getAccessToken/);
});

test('every built-in task thinks at low, and a set level wins', async () => {
  const lawyer = { level: 'strong' as const, reasons: [] };
  const tasks: Record<string, (ai: ReturnType<typeof createGeminiAi>) => Promise<unknown>> = {
    'judge-draft': (ai) => ai.assess(assessInput),
    'judge-reply': (ai) => ai.checkReply(replyInput),
    summary: (ai) => ai.summarise({ terms, parties, langs: ['hi'] }),
    brief: (ai) => ai.brief({ terms, parties, statements: [], lawyer, lang: 'en' }),
  };
  const first = async (run: (ai: ReturnType<typeof createGeminiAi>) => Promise<unknown>, thinkingLevel?: 'high') => {
    const { send, calls } = mock(said({}));
    await Promise.allSettled([run(createGeminiAi({ keys: [KEY_1], fetch: send, thinkingLevel }))]);
    return calls[0]!.body.generationConfig.thinkingConfig?.thinkingLevel;
  };
  for (const [task, run] of Object.entries(tasks)) {
    assert.equal(await first(run), 'low', task);
    assert.equal(await first(run, 'high'), 'high', task);
  }
});
