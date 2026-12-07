// The whole voice call against a mock socket, fake audio and a hand-wound clock. The last test
// puts the real action dispatcher behind it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startVoice, type VoiceApi, type VoiceAudio, type VoiceEvents, type VoiceSocket } from '../src/client/live/index.ts';
import { fromBase64, pcmBytes, pcmFromBytes, toBase64 } from '../src/client/live/pcm.ts';
import { dispatch } from '../src/core/actions.ts';
import { addClip } from '../src/core/service.ts';
import type { ActionResult, LiveSession, PersonRef } from '../src/core/types.ts';
import { pair, udhaar } from './helpers.ts';

type Message = Record<string, any>;

function fakeClock() {
  let now = 0;
  let sleepers: { at: number; wake(): void }[] = [];
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  return {
    clock: { now: () => now, sleep: (ms: number) => new Promise<void>((wake) => { sleepers.push({ at: now + ms, wake }); }) },
    async advance(ms: number): Promise<void> {
      const end = now + ms;
      for (;;) {
        await settle();
        sleepers.sort((a, b) => a.at - b.at);
        const next = sleepers[0];
        if (!next || next.at > end) break;
        sleepers = sleepers.slice(1);
        now = next.at;
        next.wake();
      }
      now = end;
      await settle();
    },
  };
}

function fakeSocket(url: string) {
  const socket = {
    url,
    sent: [] as Message[],
    closed: false,
    onopen: null as VoiceSocket['onopen'],
    onmessage: null as VoiceSocket['onmessage'],
    onclose: null as VoiceSocket['onclose'],
    onerror: null as VoiceSocket['onerror'],
    send(data: string) { socket.sent.push(JSON.parse(data) as Message); },
    close() { socket.closed = true; },
    say(message: Message) { socket.onmessage?.({ data: JSON.stringify(message) }); },
    ready() { socket.onopen?.(); socket.say({ setupComplete: {} }); },
    drop(reason = '') { socket.onclose?.({ code: 1006, reason }); },
    responses: () => socket.sent.flatMap((m) => (m.toolResponse?.functionResponses ?? []) as Message[]),
  };
  return socket;
}

const content = (serverContent: Message): Message => ({ serverContent });
const heard = (text: string) => content({ inputTranscription: { text } });
const said = (text: string) => content({ outputTranscription: { text } });
const sound = (...samples: number[]) =>
  content({ modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: toBase64(pcmBytes(Int16Array.from(samples))) } }] } });
const done = content({ turnComplete: true });
const toolCall = (id: string, name: string, args: Message = {}): Message => ({ toolCall: { functionCalls: [{ id, name, args }] } });

interface World {
  act?: (name: string, args: Message) => Promise<ActionResult>;
  upload?: (wav: Uint8Array) => ReturnType<VoiceApi['uploadClip']>;
  provider?: LiveSession['provider'];
  dealId?: string;
  opening?: string;
}

function world(over: World = {}) {
  const time = fakeClock();
  const calls: { name: string; args: Message }[] = [];
  const log: string[] = [];
  const clips: Uint8Array[] = [];
  const sockets: ReturnType<typeof fakeSocket>[] = [];
  let sessions = 0;
  const api: VoiceApi = {
    async act(name, args) {
      calls.push({ name, args });
      log.push(name);
      return over.act ? over.act(name, args) : { ok: true };
    },
    async uploadClip(wav) {
      log.push('upload');
      clips.push(wav);
      return over.upload ? over.upload(wav) : { sha256: `clip${clips.length}`, bytes: wav.length, mime: 'audio/wav', by: 'a', at: '' };
    },
    async session() {
      sessions += 1;
      return {
        provider: over.provider ?? 'gemini', token: `tok${sessions}`,
        url: over.provider === 'vertex-relay' ? '/api/live/relay' : 'wss://live.test/ws',
        model: 'gemini-test', expiresAt: '',
        setup: { setup: { model: 'models/gemini-test', sessionResumption: {} } },
        ...(over.opening ? { opening: over.opening } : {}),
      };
    },
  };
  const audio = {
    on: undefined as Parameters<VoiceAudio['open']>[0] | undefined,
    played: [] as number[][],
    order: [] as string[],
    closed: false,
    async open(on: Parameters<VoiceAudio['open']>[0]) { audio.on = on; },
    play(pcm: Int16Array) { audio.played.push([...pcm]); audio.order.push('play'); },
    flush() { audio.order.push('flush'); },
    close() { audio.closed = true; },
  };
  const seen = {
    states: [] as string[], captions: [] as [string, string, boolean][], levels: [] as number[],
    tools: [] as [string, ActionResult][], replies: [] as number[], problems: [] as string[],
  };
  const events: VoiceEvents = {
    state: (s) => seen.states.push(s),
    caption: (who, text, final) => seen.captions.push([who, text, final]),
    level: (l) => seen.levels.push(l),
    tool: (name, result) => seen.tools.push([name, result]),
    replyTime: (ms) => seen.replies.push(ms),
    problem: (m) => seen.problems.push(m),
  };
  const start = () => startVoice({
    dealId: over.dealId ?? 'deal_1', api, events, audio, clock: time.clock,
    socket: (url) => { const s = fakeSocket(url); sockets.push(s); return s; },
  });
  /** Microphone input in 40 ms frames. */
  const mic = (ms: number, level: number) => {
    for (let left = ms; left > 0; left -= 40) audio.on!.frame(new Float32Array(640).fill(level), 16000);
  };
  const speak = (ms = 600) => { mic(ms, 0.2); mic(400, 0); };
  return { ...time, api, audio, seen, calls, log, clips, sockets, start, mic, speak, sessions: () => sessions };
}

async function connected(over: World = {}) {
  const w = world(over);
  const starting = w.start();
  await w.advance(0);
  w.sockets[0]!.ready();
  const call = await starting;
  return { ...w, call, socket: w.sockets[0]! };
}

const named = (calls: { name: string; args: Message }[], name: string) => calls.filter((c) => c.name === name).map((c) => c.args);

test('importing the client needs no browser', () => {
  assert.equal(typeof (globalThis as Record<string, unknown>).window, 'undefined');
  assert.equal(typeof (globalThis as Record<string, unknown>).AudioContext, 'undefined');
  assert.equal(typeof startVoice, 'function');
});

test('the Vertex relay uses a same-origin WebSocket with its ticket', async () => {
  const w = world({ provider: 'vertex-relay' });
  const starting = w.start();
  await w.advance(0);
  assert.equal(w.sockets[0]!.url, 'ws://localhost/api/live/relay?ticket=tok1');
  w.sockets[0]!.ready();
  await starting;
});

test('the setup goes first, then microphone audio once the service is ready', async () => {
  const w = world();
  const starting = w.start();
  await w.advance(0);
  const socket = w.sockets[0]!;
  assert.equal(socket.url, 'wss://live.test/ws?access_token=tok1');
  socket.onopen!();
  assert.deepEqual([...socket.sent], [{ setup: { model: 'models/gemini-test', sessionResumption: {} } }]);
  w.mic(40, 0.2);
  assert.equal(socket.sent.length, 1);
  socket.say({ setupComplete: {} });
  await starting;
  w.mic(40, 0.2);
  const frame = socket.sent[1]!.realtimeInput.audio;
  assert.equal(frame.mimeType, 'audio/pcm;rate=16000');
  assert.equal(fromBase64(frame.data).length, 1280);
  assert.ok(w.seen.levels.at(-1)! > 0.5);
  assert.deepEqual(w.seen.states, ['connecting', 'listening']);
});

test('the mic level is only reported when its step changes, so the page is not redrawn on every frame', async () => {
  const w = await connected();
  w.mic(400, 0.2);
  const steady = w.seen.levels.length;
  assert.ok(steady >= 1 && steady <= 2, `a steady voice reports its level ${steady} times`);
  w.mic(400, 0.2);
  assert.equal(w.seen.levels.length, steady);
  assert.ok(w.seen.levels.every((level) => level * 8 === Math.round(level * 8)));
});

test('a 48 kHz microphone is resampled before it is sent', async () => {
  const { audio, socket } = await connected();
  audio.on!.frame(new Float32Array(1920).fill(0.1), 48000);
  assert.equal(pcmFromBytes(fromBase64(socket.sent.at(-1)!.realtimeInput.audio.data)).length, 640);
});

test('without Gemini there is no voice call and no stand-in', async () => {
  const w = world({ provider: 'fake' });
  await assert.rejects(w.start(), /needs Gemini/);
  assert.equal(w.sockets.length, 0);
  assert.equal(w.audio.closed, true);
  assert.equal(w.seen.states.at(-1), 'closed');
});

test('model audio plays in order, captions build up and an interruption flushes at once', async () => {
  const { socket, audio, seen } = await connected();
  socket.say(sound(1, 2));
  socket.say(said('Namaste '));
  socket.say(sound(3));
  socket.say(said('Krishna'));
  assert.deepEqual(audio.played, [[1, 2], [3]]);
  assert.equal(seen.states.at(-1), 'speaking');
  socket.say(content({ interrupted: true }));
  assert.deepEqual(audio.order, ['play', 'play', 'flush']);
  assert.equal(seen.states.at(-1), 'listening');
  assert.deepEqual(seen.captions, [['gawah', 'Namaste', false], ['gawah', 'Namaste Krishna', false], ['gawah', 'Namaste Krishna', true]]);
  socket.say(done);
  socket.say(sound(4));
  audio.on!.idle();
  assert.equal(seen.states.at(-1), 'listening');
});

test('messages that arrive as Blobs keep their order', async () => {
  const w = world();
  const starting = w.start();
  await w.advance(0);
  const socket = w.sockets[0]!;
  socket.onopen!();
  socket.onmessage!({ data: new Blob([JSON.stringify({ setupComplete: {} })]) });
  socket.onmessage!({ data: new Blob([JSON.stringify(sound(7))]) });
  socket.say(content({ interrupted: true }));
  await starting;
  await w.advance(0);
  await w.advance(0);
  assert.deepEqual(w.audio.order, ['play', 'flush']);
});

test('a tool call waits until the words and audio before it are stored', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(heard('Komal ko atharah hazaar ka maal'));
  w.socket.say(toolCall('c1', 'save_draft', { deal_id: 'someone_else', reply: { via: 'tap' }, terms: { title: 't' } }));
  await w.advance(100);
  assert.deepEqual(w.log, ['upload']);
  assert.equal(w.seen.states.at(-1), 'checking');
  await w.advance(1000);
  assert.deepEqual(w.log, ['upload', 'add_statement', 'save_draft']);
  assert.deepEqual(named(w.calls, 'add_statement'), [{ deal_id: 'deal_1', text: 'Komal ko atharah hazaar ka maal', via: 'voice', clip: 'clip1' }]);
  assert.deepEqual(named(w.calls, 'save_draft'), [{ deal_id: 'deal_1', terms: { title: 't' } }]);
  assert.deepEqual(w.socket.responses(), [{ id: 'c1', name: 'save_draft', response: { ok: true } }]);
  assert.deepEqual(w.seen.tools, [['save_draft', { ok: true }]]);
  assert.deepEqual(w.seen.captions.at(-1), ['me', 'Komal ko atharah hazaar ka maal', true]);
  assert.equal(w.seen.states.at(-1), 'listening');
  const wav = w.clips[0]!;
  assert.equal(new TextDecoder().decode(wav.subarray(0, 4)), 'RIFF');
  assert.equal(wav.length, 44 + (600 + 300) * 32);
});

test('transcription that trails the tool call is still stored before it', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(toolCall('c1', 'get_deal'));
  await w.advance(900);
  w.socket.say(heard('maal '));
  await w.advance(300);
  w.socket.say(heard('kal denge'));
  await w.advance(1000);
  assert.deepEqual(w.log, ['upload', 'add_statement', 'get_deal']);
  assert.equal(named(w.calls, 'add_statement')[0]!.text, 'maal kal denge');
});

test('very late transcription becomes a second statement on the same audio', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(heard('pehla hissa'));
  w.socket.say(sound(1));
  await w.advance(700);
  w.socket.say(heard(' aur doosra'));
  await w.advance(700);
  assert.deepEqual(named(w.calls, 'add_statement').map((a) => [a.text, a.clip]), [['pehla hissa', 'clip1'], ['aur doosra', 'clip1']]);
  assert.equal(w.clips.length, 1);
});

test('a turn with no output from the agent is stored too, and noise is not', async () => {
  const w = await connected();
  w.mic(40, 0.5);
  w.socket.say(done);
  await w.advance(6000);
  assert.deepEqual(w.log, []);
  w.speak();
  w.socket.say(heard('suno'));
  w.socket.say(done);
  await w.advance(1000);
  assert.deepEqual(w.log, ['upload', 'add_statement']);
});

test('a turn with no transcript uploads audio while holding the tool call for about 1.5 seconds', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(toolCall('c1', 'get_deal'));
  await w.advance(100);
  assert.deepEqual(w.log, ['upload'], 'audio upload starts while transcript is still settling');
  await w.advance(1300);
  assert.deepEqual(w.log, ['upload'], 'the tool still waits for the transcript window');
  await w.advance(300);
  assert.deepEqual(w.log, ['upload', 'get_deal']);
});

test('a steady stream of transcript cannot hold a tool call back for more than 3 seconds', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(toolCall('c1', 'get_deal'));
  for (let at = 0; at < 2900; at += 200) {
    w.socket.say(heard('aur '));
    await w.advance(200);
  }
  await w.advance(300);
  assert.deepEqual(w.log.at(-1), 'get_deal');
  assert.ok(named(w.calls, 'add_statement')[0]!.text.startsWith('aur'));
});

test('speech that got no transcript still goes up as audio before a tool call', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(toolCall('c1', 'get_deal'));
  await w.advance(4000);
  assert.deepEqual(w.log, ['upload', 'get_deal']);
});

const checked = async (name: string): Promise<ActionResult> => (name === 'save_draft' ? { ok: true, stage: 'read_back', terms_hash: 'h' } : { ok: true });

/** The person states the deal, the agent has it checked and reads it back. */
async function readBack(w: Awaited<ReturnType<typeof connected>>) {
  w.speak();
  w.socket.say(heard('atharah hazaar ka maal'));
  w.socket.say(toolCall('c1', 'save_draft', { terms: {} }));
  await w.advance(1000);
  w.socket.say(sound(1));
  w.socket.say(said('Atharah hazaar, theek hai?'));
  w.socket.say(done);
}

test('after a read-back, the spoken answer is attached with its audio, words and the read-back', async () => {
  const w = await connected({ act: checked });
  await readBack(w);
  w.speak();
  w.socket.say(heard('haan theek hai'));
  w.socket.say(toolCall('c2', 'save_draft', { terms: {}, terms_hash: 'h', reply: { via: 'tap' } }));
  await w.advance(1000);
  assert.deepEqual(named(w.calls, 'save_draft')[1], {
    deal_id: 'deal_1', terms: {}, terms_hash: 'h',
    reply: { via: 'voice', clip: 'clip2', transcript: 'haan theek hai', readback: 'Atharah hazaar, theek hai?' },
  });
});

test('when the person said nothing after the read-back, no answer is sent, whatever the model claims', async () => {
  const w = await connected({ act: checked });
  await readBack(w);
  w.socket.say(toolCall('c2', 'save_draft', { terms: {}, terms_hash: 'h', reply: { via: 'voice', clip: 'invented' } }));
  await w.advance(1000);
  assert.deepEqual(named(w.calls, 'save_draft')[1], { deal_id: 'deal_1', terms: {}, terms_hash: 'h' });
});

test('a typed answer is stored, sent to the agent and attached as typed', async () => {
  const w = await connected();
  w.socket.say(said('Atharah hazaar. Manzoor?'));
  w.socket.say(done);
  await w.call.sendText('  haan  ');
  assert.deepEqual(named(w.calls, 'add_statement'), [{ deal_id: 'deal_1', text: 'haan', via: 'type' }]);
  assert.deepEqual(w.socket.sent.at(-1), { realtimeInput: { text: 'haan' } });
  w.socket.say(toolCall('c1', 'record_approval', { terms_hash: 'h' }));
  await w.advance(100);
  assert.deepEqual(named(w.calls, 'record_approval'), [
    { deal_id: 'deal_1', terms_hash: 'h', reply: { via: 'type', text: 'haan', readback: 'Atharah hazaar. Manzoor?' } },
  ]);
});

test('typed words that cannot be stored are not sent to the agent', async () => {
  const w = await connected({ act: async () => ({ ok: false, code: 'wrong_state', message: 'This deal is closed' }) });
  await assert.rejects(w.call.sendText('haan'), /This deal is closed/);
  assert.equal(w.socket.sent.some((m) => m.realtimeInput?.text), false);
});

test('a cancelled tool call is neither run nor answered', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(heard('ruko'));
  w.socket.say(toolCall('c1', 'save_draft', { terms: {} }));
  w.socket.say({ toolCallCancellation: { ids: ['c1'] } });
  await w.advance(2000);
  assert.deepEqual(w.log, ['upload', 'add_statement']);
  assert.deepEqual(w.socket.responses(), []);
});

test('a failed server call is still answered, saying nothing was saved', async () => {
  const w = await connected({ act: async () => { throw new Error('offline'); } });
  w.socket.say(toolCall('c1', 'send_to_other'));
  await w.advance(100);
  const [response] = w.socket.responses();
  assert.equal(response!.response.ok, false);
  assert.match(response!.response.message, /not saved/);
});

test('a tool call is not relayed while what was said cannot be stored, and the upload is retried', async () => {
  let down = true;
  const w = await connected({
    upload: async (wav) => {
      if (down) throw new Error('offline');
      return { sha256: 'later', bytes: wav.length, mime: 'audio/wav', by: 'a', at: '' };
    },
  });
  w.speak();
  w.socket.say(heard('maal'));
  w.socket.say(toolCall('c1', 'send_to_other'));
  await w.advance(1000);
  assert.equal(named(w.calls, 'send_to_other').length, 0);
  assert.match(w.socket.responses()[0]!.response.message, /nothing was saved/);
  assert.ok(w.seen.problems.length);
  down = false;
  w.socket.say(toolCall('c2', 'send_to_other'));
  await w.advance(1000);
  assert.deepEqual(w.calls.map((c) => c.name), ['add_statement', 'send_to_other']);
  assert.equal(w.calls[0]!.args.clip, 'later');
});

/** What the page's HTTP client throws when the server answers with an error. */
const httpError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

test('audio the server refuses does not block later tool calls or repeat the warning', async () => {
  const closed = { ok: false, code: 'wrong_state', message: 'This deal is closed' } as const;
  const w = await connected({
    upload: async () => { throw httpError(409, 'wrong_state', 'This deal is closed'); },
    act: async (name) => (name === 'add_statement' ? closed : { ok: true }),
  });
  for (const [id, words] of [['c1', 'shukriya'], ['c2', 'aur ek baat']]) {
    w.speak();
    w.socket.say(heard(words!));
    w.socket.say(toolCall(id!, 'get_deal'));
    await w.advance(1000);
  }
  assert.deepEqual(w.socket.responses().map((r) => r.response.ok), [true, true]);
  assert.equal(w.clips.length, 2);
  assert.deepEqual(w.seen.problems, ['This deal is closed']);
  await assert.rejects(w.call.sendText('haan'), /This deal is closed/);
});

test('when only the audio is refused the words are still stored, and wordless audio is let go', async () => {
  const w = await connected({ upload: async () => { throw httpError(409, 'wrong_state', 'This deal has too much audio'); } });
  w.speak();
  w.socket.say(heard('maal'));
  w.socket.say(toolCall('c1', 'get_deal'));
  await w.advance(1000);
  assert.deepEqual(named(w.calls, 'add_statement'), [{ deal_id: 'deal_1', text: 'maal', via: 'voice' }]);
  assert.match(w.seen.problems[0]!, /without the audio.*too much audio/);
  w.speak();
  w.socket.say(toolCall('c2', 'get_deal'));
  await w.advance(4000);
  assert.equal(named(w.calls, 'get_deal').length, 2);
  assert.match(w.seen.problems.at(-1)!, /not saved.*too much audio/);
});

test('the invite code never reaches the voice agent, while the page still gets it', async () => {
  const w = await connected({
    act: async (name) => (name === 'send_to_other'
      ? { ok: true, invite_code: 'i_secret' }
      : { ok: true, deal: { id: 'deal_1', inviteCode: 'i_secret' } }),
  });
  w.socket.say(toolCall('c1', 'send_to_other'));
  w.socket.say(toolCall('c2', 'get_deal'));
  await w.advance(100);
  assert.deepEqual(w.socket.responses().map((r) => r.response), [{ ok: true, share_invite_link: true }, { ok: true, deal: { id: 'deal_1' } }]);
  assert.equal(w.seen.tools[0]![1].invite_code, 'i_secret');
});

test('after the terms are handed back or change, an old read-out is not sent with a later yes', async () => {
  const w = await connected({
    act: async (name, args) => (name === 'record_approval' && args.terms_hash === 'old'
      ? { ok: false, code: 'stale_terms', message: 'The terms changed' }
      : { ok: true }),
  });
  const hear = async (agent: string, person: string, id: string, name: string, args: Message) => {
    w.socket.say(sound(1));
    w.socket.say(said(agent));
    w.socket.say(done);
    w.speak();
    w.socket.say(heard(person));
    w.socket.say(toolCall(id, name, args));
    await w.advance(1000);
  };
  await hear('Paintalees din. Manzoor?', 'saath din karo', 'c1', 'request_change', { note: 'saath din' });
  await hear('Bhej diya.', 'haan', 'c2', 'record_approval', { terms_hash: 'old' });
  await hear('Saath din. Manzoor?', 'haan ji', 'c3', 'record_approval', { terms_hash: 'new' });
  assert.deepEqual(named(w.calls, 'record_approval').map((a) => a.reply?.readback), ['Bhej diya.', 'Saath din. Manzoor?']);
});

test('an answer kept for another try is never moved to different terms', async () => {
  let code: 'ai_unavailable' | 'conflict' = 'ai_unavailable';
  const w = await connected({
    act: async (name) => (name === 'record_approval' ? { ok: false, code, message: 'not saved' } : { ok: true }),
  });
  w.socket.say(said('Manzoor?'));
  w.socket.say(done);
  await w.call.sendText('haan');
  for (const [id, terms_hash] of [['c1', 'h1'], ['c2', 'h1'], ['c3', 'h2'], ['c4', 'h2']]) {
    w.socket.say(toolCall(id!, 'record_approval', { terms_hash }));
    await w.advance(100);
  }
  assert.deepEqual(named(w.calls, 'record_approval').map((a) => a.reply?.text), ['haan', 'haan', undefined, undefined]);
  code = 'conflict';
  await w.call.sendText('theek');
  for (const [id, terms_hash] of [['c5', 'h2'], ['c6', 'h3']]) {
    w.socket.say(toolCall(id!, 'record_approval', { terms_hash }));
    await w.advance(100);
  }
  assert.deepEqual(named(w.calls, 'record_approval').slice(4).map((a) => a.reply?.text), ['theek', undefined]);
});

test('reply time runs from the last speech to the first audio, and each answer is logged once', async () => {
  const w = await connected();
  w.mic(600, 0.2);
  await w.advance(500);
  w.mic(200, 0);
  await w.advance(200);
  w.socket.say(sound(1));
  w.socket.say(sound(2));
  assert.deepEqual(w.seen.replies, [700]);
  const usage = (prompt: number, response: number) => ({
    usageMetadata: {
      promptTokenCount: prompt, responseTokenCount: response, thoughtsTokenCount: 5,
      promptTokensDetails: [{ modality: 'AUDIO', tokenCount: 90 }, { modality: 'TEXT', tokenCount: 30 }],
      responseTokensDetails: [{ modality: 'AUDIO', tokenCount: 20 }],
    },
  });
  w.socket.say(usage(100, 10));
  w.socket.say(usage(120, 30));
  w.socket.say(done);
  await w.advance(100);
  assert.deepEqual(named(w.calls, 'log_step'), [{
    deal_id: 'deal_1', step: 'Voice reply', model: 'gemini-test', reply_ms: 700,
    input_tokens: 120, output_tokens: 35, input_audio_tokens: 90, output_audio_tokens: 20,
  }]);
});

test('usage that arrives after the turn has finished is still logged', async () => {
  const w = await connected();
  w.socket.say(sound(1));
  w.socket.say(done);
  w.socket.say({ usageMetadata: { promptTokenCount: 8, responseTokenCount: 2 } });
  await w.advance(100);
  assert.equal(named(w.calls, 'log_step').length, 1);
  assert.equal(named(w.calls, 'log_step')[0]!.reply_ms, undefined);
});

const handle = (newHandle: string, resumable = true): Message => ({ sessionResumptionUpdate: { newHandle, resumable } });

test('on goAway it moves to a fresh token and resumes with the newest usable handle', async () => {
  const w = await connected();
  w.socket.say(handle('h1'));
  w.socket.say(handle('h2', false));
  w.socket.say({ goAway: { timeLeft: '10s' } });
  await w.advance(0);
  assert.equal(w.socket.closed, true);
  const next = w.sockets[1]!;
  assert.equal(next.url, 'wss://live.test/ws?access_token=tok2');
  next.ready();
  assert.deepEqual(next.sent[0], { setup: { model: 'models/gemini-test', sessionResumption: { handle: 'h1' } } });
  assert.deepEqual(w.seen.states, ['connecting', 'listening', 'connecting', 'listening']);
});

test('a goAway during a tool call waits until the call is answered', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(heard('maal'));
  w.socket.say(toolCall('c1', 'get_deal'));
  w.socket.say({ goAway: {} });
  assert.equal(w.socket.closed, false);
  await w.advance(1000);
  assert.equal(w.socket.responses().length, 1);
  assert.equal(w.socket.closed, false);
  w.socket.say(sound(1));
  w.socket.say(done);
  await w.advance(0);
  assert.equal(w.socket.closed, true);
  assert.equal(w.sockets.length, 2);
});

test('a tool call from a lost connection is not answered on the new one', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(heard('maal'));
  w.socket.say(toolCall('c1', 'send_to_other'));
  w.socket.drop();
  await w.advance(0);
  w.sockets[1]!.ready();
  await w.advance(2000);
  assert.deepEqual(w.log, ['upload', 'add_statement']);
  assert.deepEqual(w.sockets[1]!.responses(), []);
});

test('after repeated failures it drops the handle, then gives up and releases everything', async () => {
  const w = await connected();
  w.socket.say(handle('h1'));
  w.socket.drop('bad');
  await w.advance(0);
  w.sockets[1]!.onopen!();
  assert.equal(w.sockets[1]!.sent[0]!.setup.sessionResumption.handle, 'h1');
  w.sockets[1]!.drop('bad');
  await w.advance(1000);
  w.sockets[2]!.drop('bad');
  await w.advance(2000);
  w.sockets[3]!.onopen!();
  assert.deepEqual(w.sockets[3]!.sent[0]!.setup.sessionResumption, {});
  assert.match(w.seen.problems[0]!, /starts again/);
  w.sockets[3]!.drop('bad');
  await w.advance(10_000);
  assert.equal(w.sockets.length, 4);
  assert.equal(w.sessions(), 4);
  assert.match(w.seen.problems.at(-1)!, /connection was lost.*bad/);
  assert.equal(w.seen.states.at(-1), 'closed');
  assert.equal(w.audio.closed, true);
});

test('a service that never completes the setup makes the start fail', async () => {
  const w = world();
  const failed = assert.rejects(w.start(), /connection was lost/);
  await w.advance(60_000);
  await failed;
  assert.equal(w.sockets.length, 4);
  assert.ok(w.sockets.every((s) => s.closed));
  assert.equal(w.audio.closed, true);
});

test('stop releases the microphone and socket, keeps what was said and does not reconnect', async () => {
  const w = await connected();
  w.speak();
  w.socket.say(heard('bas'));
  w.call.stop();
  w.call.stop();
  assert.equal(w.audio.closed, true);
  assert.equal(w.socket.closed, true);
  assert.equal(w.seen.states.at(-1), 'closed');
  w.socket.say(sound(1));
  w.socket.drop();
  await w.advance(20_000);
  assert.equal(w.sockets.length, 1);
  assert.deepEqual(w.audio.played, []);
  assert.deepEqual(w.log, ['upload', 'add_statement']);
  await assert.rejects(w.call.sendText('x'), /closed/);
});

test('against the real dispatcher: two spoken calls take a deal from draft to sealed', async () => {
  const server = await pair();
  const { deps, dealId } = server;
  const phone = (who: PersonRef): World => ({
    dealId,
    act: (name, args) => dispatch(deps, who, name, args, { via: 'agent' }),
    upload: (wav) => addClip(deps, who, dealId, wav, 'audio/wav').catch((error: Error) => {
      throw httpError(409, (error as Error & { code: string }).code, error.message);
    }),
  });
  type Phone = Awaited<ReturnType<typeof connected>>;
  const until = async (w: Phone, count: number) => {
    for (let i = 0; i < 500 && w.seen.tools.length < count; i++) {
      await w.advance(50);
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    assert.equal(w.seen.tools.length, count);
    return w.seen.tools.at(-1)![1] as Message;
  };

  const a = await connected(phone(server.krishna));
  a.speak();
  a.socket.say(heard('Komal ko atharah hazaar ka maal udhaar'));
  a.socket.say(toolCall('c1', 'save_draft', { terms: udhaar }));
  const draft = await until(a, 1);
  assert.equal(draft.stage, 'read_back', JSON.stringify(draft));
  a.socket.say(said('Atharah hazaar, pentalis din. Theek hai?'));
  a.socket.say(sound(1));
  a.socket.say({ usageMetadata: { promptTokenCount: 100, responseTokenCount: 20 } });
  a.socket.say(done);
  // Two real recordings are never the same bytes, and the server tells clips apart by their bytes.
  a.speak(520);
  a.socket.say(heard('haan theek hai'));
  a.socket.say(toolCall('c2', 'save_draft', { terms: udhaar, terms_hash: draft.terms_hash }));
  const saved = await until(a, 2);
  assert.equal(saved.stage, 'saved', JSON.stringify(saved));
  a.call.stop();
  const sent = await dispatch(deps, server.krishna, 'send_to_other', { deal_id: dealId }, { via: 'tap' });
  assert.equal(sent.ok, true, JSON.stringify(sent));

  const b = await connected(phone(server.komal));
  b.socket.say(said('Krishna meku maal istaru. Sare na?'));
  b.socket.say(done);
  b.speak(480);
  b.socket.say(heard('sare'));
  b.socket.say(toolCall('c1', 'record_approval', { terms_hash: draft.terms_hash }));
  const sealed = await until(b, 1);
  assert.equal(sealed.stage, 'sealed', JSON.stringify(sealed));
  // Talk after sealing is refused by the server, and must not stop later calls.
  b.speak(440);
  b.socket.say(heard('dhanyavaadalu'));
  b.socket.say(toolCall('c2', 'get_deal'));
  const after = await until(b, 2);
  assert.equal(after.ok, true, JSON.stringify(after));
  b.call.stop();

  const deal = await server.deal();
  assert.equal(deal.approvals.a!.via, 'voice');
  assert.equal(deal.approvals.b!.via, 'voice');
  assert.equal(deal.statements.length, 3);
  assert.ok(deal.statements.every((s) => s.clip));
  assert.ok((await deps.activity.list(dealId)).some((entry) => entry.models.some((m) => m.task === 'live' && m.inputTokens === 100)));
});

test('while a tool call is being worked on the agent is sent silence, so noise cannot cancel it', async () => {
  let finish = (_result: ActionResult) => {};
  const w = await connected({
    act: (name) => (name === 'get_deal' ? new Promise<ActionResult>((resolve) => { finish = resolve; }) : Promise.resolve({ ok: true } as ActionResult)),
  });
  const lastFrame = () => pcmFromBytes(fromBase64(w.socket.sent.filter((m) => m.realtimeInput?.audio).at(-1)!.realtimeInput.audio.data));
  w.socket.say(toolCall('c1', 'get_deal'));
  await w.advance(100);
  w.mic(40, 0.2);
  assert.ok(lastFrame().every((sample) => sample === 0), 'silence while the call is open');
  assert.ok(w.seen.levels.every((level) => level === 0), 'the ring stays flat');
  finish({ ok: true } as ActionResult);
  await w.advance(100);
  w.mic(40, 0.2);
  assert.ok(lastFrame().some((sample) => sample !== 0), 'heard again once it is answered');
});

test('a tool call the service cancelled no longer holds the microphone back', async () => {
  const w = await connected({ act: (name) => (name === 'get_deal' ? new Promise<ActionResult>(() => {}) : Promise.resolve({ ok: true } as ActionResult)) });
  w.socket.say(toolCall('c1', 'get_deal'));
  await w.advance(100);
  w.socket.say({ toolCallCancellation: { ids: ['c1'] } });
  w.mic(40, 0.2);
  const frames = w.socket.sent.filter((m) => m.realtimeInput?.audio);
  assert.ok(pcmFromBytes(fromBase64(frames.at(-1)!.realtimeInput.audio.data)).some((sample) => sample !== 0));
});

const typed = (socket: ReturnType<typeof fakeSocket>) => socket.sent.flatMap((m) => (m.realtimeInput?.text ? [m.realtimeInput.text as string] : []));

test('the opening cue is sent once on a new call, is not the person\'s words and is not repeated on resume', async () => {
  const w = await connected({ opening: 'cue from the phone' });
  assert.deepEqual(typed(w.socket), ['cue from the phone']);
  w.socket.say(sound(1));
  w.socket.say(toolCall('c1', 'record_approval', { terms_hash: 'h' }));
  await w.advance(100);
  assert.deepEqual(named(w.calls, 'add_statement'), []);
  assert.deepEqual(named(w.calls, 'record_approval'), [{ terms_hash: 'h', deal_id: 'deal_1' }], 'no answer is attached');
  w.socket.say(done);
  w.socket.say(handle('h1'));
  w.socket.say({ goAway: {} });
  await w.advance(100);
  w.sockets[1]!.ready();
  await w.advance(100);
  assert.deepEqual(typed(w.sockets[1]!), []);
});

test('without an opening cue nothing is said for the phone', async () => {
  const { socket } = await connected();
  assert.deepEqual(typed(socket), []);
});

test('noise between a tool result and the answer does not shorten the reply time', async () => {
  const w = await connected();
  w.mic(600, 0.2);
  await w.advance(200);
  w.socket.say(toolCall('c1', 'get_deal'));
  await w.advance(3000);
  assert.equal(w.socket.responses().length, 1);
  w.mic(80, 0.2);
  await w.advance(100);
  w.socket.say(sound(1));
  assert.deepEqual(w.seen.replies, [3300]);
});
