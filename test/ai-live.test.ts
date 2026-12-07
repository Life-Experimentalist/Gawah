import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLiveSetup, liveDeclarations } from '../src/ai/live.ts';
import { createGeminiLiveTokens, DEFAULT_LIVE_MODEL, LIVE_SOCKET_URL } from '../src/ai/tokens.ts';
import { createRelayTicket, createVertexLiveTokens, verifyRelayTicket } from '../src/ai/vertex-live.ts';
import { AiUnavailable } from '../src/core/ports.ts';
import type { Deal } from '../src/core/types.ts';

const KEY_1 = 'live-key-one';
const KEY_2 = 'live-key-two';

const deal: Deal = {
  id: 'd_1', createdAt: '2026-12-04T09:00:00.000Z', updatedAt: '2026-12-04T09:00:00.000Z', inviteCode: 'INVITE99',
  parties: { a: { id: 'p_a', name: 'Krishna', lang: 'hi' }, b: { id: 'p_b', name: 'Komal', lang: 'te' } },
  status: 'sent', consent: {}, statements: [], clips: [], version: 1, approvals: {},
  terms: { title: 'Stock', kind: 'goods on credit', payments: [{ from: 'b', to: 'a', rupees: 18000, what: 'stock' }], obligations: [], conditions: [] },
  termsHash: 'abc123',
};

test('Vertex Live sessions use a signed short-lived relay ticket and qualified model', async () => {
  const now = new Date('2026-12-06T10:00:00.000Z');
  const live = createVertexLiveTokens({
    project: 'test-project', location: 'asia-south1', relaySecret: 'test-secret', now: () => now,
  });
  const session = await live.mint({ deal, side: 'a' });
  assert.equal(session.provider, 'vertex-relay');
  assert.equal(session.url, '/api/live/relay');
  assert.equal(
    (session.setup.setup as Record<string, unknown>).model,
    'projects/test-project/locations/asia-south1/publishers/google/models/gemini-3.8-live',
  );
  assert.equal(await verifyRelayTicket(session.token, 'test-secret', now.getTime()), true);
  assert.equal(await verifyRelayTicket(session.token, 'wrong-secret', now.getTime()), false);
  assert.equal(await verifyRelayTicket(session.token, 'test-secret', now.getTime() + 120_001), false);
});

test('relay tickets reject malformed and excessively long-lived values', async () => {
  assert.equal(await verifyRelayTicket('not-a-ticket', 'secret'), false);
  const now = Date.parse('2026-12-06T10:00:00.000Z');
  const ticket = await createRelayTicket('secret', now + 120_001);
  assert.equal(await verifyRelayTicket(ticket, 'secret', now), false);
});

test('each side gets its own tools, all blocking, and never writes the id or the reply', () => {
  const names = (side: 'a' | 'b') => liveDeclarations(side).map((d) => d.name);
  assert.ok(names('a').includes('save_draft') && !names('a').includes('record_approval'));
  assert.ok(names('b').includes('record_approval') && !names('b').includes('save_draft'));
  for (const side of ['a', 'b'] as const) {
    for (const declaration of liveDeclarations(side)) {
      assert.equal(declaration.behavior, 'BLOCKING');
      const parameters = declaration.parameters as { properties: Record<string, unknown> } | undefined;
      if (!parameters) continue;
      const keys = Object.keys(parameters.properties);
      assert.ok(keys.length > 0, `${declaration.name} has an empty object schema`);
      assert.ok(!keys.includes('deal_id') && !keys.includes('reply'));
    }
  }
});

test('the setup message asks for audio, transcripts, compression and resumption, and carries the deal', () => {
  const { setup } = buildLiveSetup({ deal, side: 'b', model: 'some-live', voice: 'Kore', today: '2026-12-04' }) as { setup: any };
  assert.equal(setup.model, 'models/some-live');
  assert.deepEqual(setup.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.deepEqual(setup.inputAudioTranscription, {
    languageCodes: ['te-IN', 'en-IN'],
    customVocabulary: ['Krishna', 'Komal', 'Gawah', 'rupee', 'rupees', 'lakh', 'lakhs', 'crore', 'crores', 'udhaar'],
    mode: 'VERBATIM',
  });
  assert.deepEqual([setup.outputAudioTranscription, setup.sessionResumption], [{}, {}]);
  assert.ok(setup.contextWindowCompression.slidingWindow);
  assert.ok(setup.realtimeInputConfig.automaticActivityDetection);
  const instruction = setup.systemInstruction.parts[0].text;
  for (const piece of ['18000', 'abc123', 'Komal', '2026-12-04']) assert.ok(instruction.includes(piece), piece);
  assert.ok(!instruction.includes('INVITE99'), 'the invite code is not given to the voice agent');
});

test('input transcription hints the speaker screen language plus Indian English', () => {
  const hints = (side: 'a' | 'b', changed: Partial<Deal> = {}) =>
    (buildLiveSetup({ deal: { ...deal, ...changed }, side, model: 'some-live', voice: 'Kore' }) as any).setup.inputAudioTranscription.languageCodes;
  assert.deepEqual(hints('a'), ['hi-IN', 'en-IN']);
  assert.deepEqual(hints('b'), ['te-IN', 'en-IN']);
  assert.deepEqual(hints('a', { parties: { a: { id: 'p_a', name: 'Krishna', lang: 'en' } } }), ['en-IN']);
  assert.deepEqual(hints('b', { parties: { a: deal.parties.a } }), ['en-IN']);
});

test('the voice agent is told to date clear timing, to say back what it caught and to ask about a repeat', () => {
  const { setup } = buildLiveSetup({ deal: { ...deal, status: 'drafting' }, side: 'a', model: 'some-live', voice: 'Kore', today: '2026-12-04' }) as { setup: any };
  const instruction = setup.systemInstruction.parts[0].text;
  assert.match(instruction, /set "dueDate" too/);
  assert.match(instruction, /say back the part you did catch/);
  assert.match(instruction, /new deal or the same one/);
});

type Scripted = { status: number; body: unknown } | Error;

function mock(...replies: Scripted[]) {
  const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    const next = replies[Math.min(calls.length, replies.length) - 1]!;
    if (next instanceof Error) throw next;
    return new Response(JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return { send, calls };
}

const now = () => new Date('2026-12-04T10:00:00.000Z');

test('a token is one use, short lived, and locks the model, the instruction and the tools', async () => {
  const { send, calls } = mock({ status: 200, body: { name: 'auth_tokens/xyz' } });
  const session = await createGeminiLiveTokens({ keys: [KEY_1], fetch: send, now }).mint({ deal, side: 'b' });
  const { url, headers, body } = calls[0]!;
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/auth_tokens');
  assert.equal(headers['x-goog-api-key'], KEY_1);
  assert.equal(body.uses, 1);
  assert.equal(body.expireTime, '2026-12-04T10:15:00.000Z');
  assert.equal(body.newSessionExpireTime, '2026-12-04T10:02:00.000Z');
  assert.equal(body.bidiGenerateContentSetup.model, `models/${DEFAULT_LIVE_MODEL}`);
  assert.equal('sessionResumption' in body.bidiGenerateContentSetup, false);
  const mask = body.fieldMask.split(',');
  for (const field of [
    'model', 'systemInstruction.parts', 'tools', 'generationConfig.responseModalities',
    'inputAudioTranscription.languageCodes', 'inputAudioTranscription.customVocabulary', 'inputAudioTranscription.mode',
  ]) {
    assert.ok(mask.includes(field), field);
  }
  assert.ok(!mask.some((field: string) => field.startsWith('sessionResumption')));

  assert.deepEqual(
    [session.provider, session.token, session.url, session.model, session.expiresAt],
    ['gemini', 'auth_tokens/xyz', LIVE_SOCKET_URL, DEFAULT_LIVE_MODEL, '2026-12-04T10:15:00.000Z'],
  );
  assert.deepEqual((session.setup as any).setup.sessionResumption, {});
  assert.ok(!JSON.stringify(session).includes(KEY_1));
});

test('a busy key moves to the next one', async () => {
  const { send, calls } = mock({ status: 429, body: {} }, { status: 200, body: { name: 'auth_tokens/two' } });
  const session = await createGeminiLiveTokens({ keys: [KEY_1, KEY_2], fetch: send, now }).mint({ deal, side: 'a' });
  assert.equal(session.token, 'auth_tokens/two');
  assert.deepEqual(calls.map((c) => c.headers['x-goog-api-key']), [KEY_1, KEY_2]);
});

test('when a locked token cannot be made, it fails and never asks for an unlocked one', async () => {
  const failures: [string, Scripted, number][] = [
    ['the lock is rejected', { status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: `field mask ${KEY_1}` } } }, 1],
    ['no token in the answer', { status: 200, body: {} }, 1],
    ['every key is busy', { status: 503, body: {} }, 2],
    ['the network is down', new TypeError('fetch failed'), 1],
  ];
  for (const [name, answer, expected] of failures) {
    const { send, calls } = mock(answer);
    await assert.rejects(createGeminiLiveTokens({ keys: [KEY_1, KEY_2], fetch: send, now }).mint({ deal, side: 'a' }), (error: Error) => {
      assert.ok(error instanceof AiUnavailable, name);
      assert.ok(!error.message.includes(KEY_1), name);
      return true;
    });
    assert.equal(calls.length, expected, name);
    for (const call of calls) assert.ok(call.body.bidiGenerateContentSetup && call.body.fieldMask, name);
  }
  assert.throws(() => createGeminiLiveTokens({ keys: [] }), /API key/);
});

test('the voice agent is given the date and the statement times as they are in India', async () => {
  const late: Deal = { ...deal, statements: [{ id: 's1', by: 'a', at: '2026-12-04T19:00:00.000Z', via: 'type', text: 'udhaar diya' }] };
  const { send, calls } = mock({ status: 200, body: { name: 'auth_tokens/one' } });
  await createGeminiLiveTokens({ keys: [KEY_1], fetch: send, now: () => new Date('2026-12-04T19:00:00.000Z') }).mint({ deal: late, side: 'a' });
  const instruction = calls[0]!.body.bidiGenerateContentSetup.systemInstruction.parts[0].text;
  assert.ok(instruction.includes('"today":"2026-12-05"') || instruction.includes('"today": "2026-12-05"'));
  assert.ok(instruction.includes('2026-12-05T00:30:00.000+05:30'));
});

test('the voice agent is given each date in words in the listener\'s language, and the terms are untouched', () => {
  const dated: Deal = {
    ...deal,
    terms: {
      ...deal.terms!, payments: [{ from: 'b', to: 'a', rupees: 18000, what: 'stock', dueDate: '2027-01-19' }],
      obligations: [{ who: 'a', what: 'deliver', dueDate: '2027-02-03' }],
    },
  };
  const instruction = (side: 'a' | 'b') => (buildLiveSetup({ deal: dated, side, model: 'some-live', voice: 'Kore' }) as any).setup.systemInstruction.parts[0].text as string;
  assert.match(instruction('b'), /"2027-01-19":"[^"]*జనవరి[^"]*"/);
  assert.match(instruction('b'), /"2027-02-03":"[^"]*ఫిబ్రవరి[^"]*"/);
  assert.match(instruction('a'), /"2027-01-19":"[^"]*जनवरी[^"]*"/);
  assert.match(instruction('b'), /"dueDate":"2027-01-19"/);
  assert.match(instruction('b'), /dates_in_words/);
});

test('the voice agent is told to write the terms in the language the person speaks', () => {
  const { setup } = buildLiveSetup({ deal: { ...deal, status: 'drafting' }, side: 'a', model: 'some-live', voice: 'Kore' }) as { setup: any };
  assert.match(setup.systemInstruction.parts[0].text, /in the language the person is speaking, in that language's own script/);
});

test('a session says the agent should speak first only when something is waiting to be told', async () => {
  const opening = async (changed: Partial<Deal>, side: 'a' | 'b') => {
    const { send } = mock({ status: 200, body: { name: 'auth_tokens/o' } });
    return (await createGeminiLiveTokens({ keys: [KEY_1], fetch: send, now }).mint({ deal: { ...deal, ...changed }, side })).opening;
  };
  const asked = { by: 'b' as const, note: '60 days', at: '2026-12-04T09:00:00.000Z' };
  assert.match((await opening({}, 'b'))!, /From the phone, not from the person/);
  assert.match((await opening({ status: 'drafting', changeRequest: asked }, 'a'))!, /From the phone/);
  assert.equal(await opening({ status: 'drafting' }, 'a'), undefined);
  assert.equal(await opening({ status: 'drafting', changeRequest: { ...asked, by: 'a' } }, 'a'), undefined);
  assert.equal(await opening({ status: 'drafting', changeRequest: asked }, 'b'), undefined);
  assert.equal(await opening({}, 'a'), undefined);
});

test('the sign-up language is only the screen language: the voice agent follows what the person speaks', () => {
  const text = (side: 'a' | 'b') => (buildLiveSetup({ deal, side, model: 'some-live', voice: 'Kore' }) as any).setup.systemInstruction.parts[0].text as string;
  for (const side of ['a', 'b'] as const) {
    assert.match(text(side), /is the language of their screen, not necessarily the one they speak/);
    assert.match(text(side), /never ask them which language they want/);
    assert.match(text(side), /"screen_language"/);
  }
});

test('the voice agent is gemini-4-live unless the environment names another', () => {
  assert.equal(DEFAULT_LIVE_MODEL, 'gemini-4-live');
});
