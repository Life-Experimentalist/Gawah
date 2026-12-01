import test from 'node:test';
import assert from 'node:assert/strict';
import { isConfirmation, isRefusal } from '../src/confirm.js';
import { LiveAgent } from '../src/live-agent.js';
import { liveFunctions, createLiveToken, LIVE_INSTRUCTION } from '../src/live.js';
import { TOOLS } from '../src/tools.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { tmpDir } from './helpers.js';

test('a plain yes unlocks; a number, a no, or a long answer does not', () => {
  for (const y of ['yes', 'Haan, sahi hai', 'हाँ ठीक है', 'అవును సరే', 'ji', 'okay']) assert.equal(isConfirmation(y), true, y);
  for (const n of ['no', 'nahi', '30 nahi, 45', 'haan but 45', 'yes no', 'wait', 'hmm', '', 'the amount is right but the day is wrong because it was monday']) assert.equal(isConfirmation(n), false, n);
  assert.equal(isRefusal('nahi nahi'), true);
  assert.equal(isRefusal('yes'), false);
});

test('the model is offered the rules plus one action, as Gemini function declarations', () => {
  const f = liveFunctions();
  assert.deepEqual(f.map((x) => x.name), [...TOOLS.map((t) => t.name).filter((n) => n !== 'say_amount'), 'save_statement']); // say_amount stays on /mcp only
  for (const x of f) { assert.equal(x.parameters.type, 'OBJECT'); assert.ok(!JSON.stringify(x).includes('additionalProperties')); }
  assert.match(LIVE_INSTRUCTION, /You decide nothing/);
});

// A fake transport: the agent gets the real rules through callTool, a clock we move, and a list of what was saved.
function rig() {
  let t = 1000;
  const tool = (n) => TOOLS.find((x) => x.name === n);
  const saved = []; const sent = [];
  const agent = new LiveAgent({
    callTool: async (name, args) => tool(name).run(args),
    save: async (text) => { saved.push(text); },
    sendToolResponse: (r) => sent.push(...r),
    now: () => t,
  });
  const call = (name, args, id = `c${sent.length + 1}`) => agent.onMessage({ toolCall: { functionCalls: [{ id, name, args }] } }).then(() => sent.at(-1).response);
  const user = (text) => agent.onMessage({ serverContent: { inputTranscription: { text } } });
  const modelSpeaks = async () => { await agent.onMessage({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA', mimeType: 'audio/pcm;rate=24000' } }] } } }); await agent.onMessage({ serverContent: { turnComplete: true } }); };
  return { agent, saved, sent, call, user, modelSpeaks, tick: (ms) => { t += ms; } };
}
const WORDS = 'Main Meera ko 5000 rupaye udhaar de raha hu, 30 din mein wapas';

test('save is refused until the words went through the rules, were read back, and a plain yes followed', async () => {
  const r = rig();
  assert.match((await r.call('save_statement', { text: WORDS })).error, /read_terms/);
  const read = await r.call('read_terms', { text: WORDS });
  assert.ok(read.terms.length > 0);
  assert.match((await r.call('save_statement', { text: WORDS })).error, /Read the terms back/);
  await r.modelSpeaks(); // the model spoke the read-back
  assert.match((await r.call('save_statement', { text: WORDS })).error, /not said yes/);
  await r.user('haan sahi hai');
  await r.agent.onMessage({ serverContent: { turnComplete: true } }); // flushes the user's words
  const done = await r.call('save_statement', { text: WORDS });
  assert.equal(done.saved, true);
  assert.deepEqual(r.saved, [WORDS]);
  // and the gate closes again: a second save needs a new read-back
  assert.match((await r.call('save_statement', { text: WORDS })).error, /read_terms/);
});

test('different words from the ones read back are refused, even after a yes', async () => {
  const r = rig();
  await r.call('read_terms', { text: WORDS });
  await r.modelSpeaks(); await r.user('yes'); await r.agent.onMessage({ serverContent: { turnComplete: true } });
  assert.match((await r.call('save_statement', { text: 'Main Meera ko 50000 rupaye de raha hu' })).error, /exact words/);
  assert.equal(r.saved.length, 0);
});

test('a spoken correction after the read-back resets the gate; the model must read back again', async () => {
  const r = rig();
  await r.call('read_terms', { text: WORDS });
  await r.modelSpeaks();
  await r.user('30 nahi, 45');
  await r.agent.onMessage({ serverContent: { turnComplete: true } });
  assert.ok(r.agent.trace.some((e) => e.type === 'correction'));
  assert.match((await r.call('save_statement', { text: WORDS })).error, /read_terms/);
  const fixed = 'Main Meera ko 5000 rupaye udhaar de raha hu, 45 din mein wapas';
  await r.call('read_terms', { text: fixed }); await r.modelSpeaks(); await r.user('haan'); await r.agent.onMessage({ serverContent: { turnComplete: true } });
  assert.equal((await r.call('save_statement', { text: fixed })).saved, true);
});

test('a court or police case is never saved, whatever the model does, and counts as a human handoff', async () => {
  const r = rig();
  const w = 'Meera ke khilaf court mein case hai, main 5000 rupaye dunga';
  await r.call('read_terms', { text: w }); await r.modelSpeaks(); await r.user('yes'); await r.agent.onMessage({ serverContent: { turnComplete: true } });
  const out = await r.call('save_statement', { text: w });
  assert.match(out.error, /lawyer or the court/);
  assert.equal(r.saved.length, 0);
  assert.equal(r.agent.stats().handoffs, 1);
});

test('words with no amount or term are not saved', async () => {
  const r = rig();
  await r.call('read_terms', { text: 'hello how are you' }); await r.modelSpeaks(); await r.user('yes'); await r.agent.onMessage({ serverContent: { turnComplete: true } });
  assert.match((await r.call('save_statement', { text: 'hello how are you' })).error, /no amount/);
});

test('latency is measured from the last voice frame to the first audio back; interruptions are counted', async () => {
  const r = rig();
  r.agent.voice(); r.tick(640);
  await r.agent.onMessage({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AA' } }] } } });
  await r.agent.onMessage({ serverContent: { turnComplete: true } });
  r.agent.voice(); r.tick(900);
  await r.agent.onMessage({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AA' } }] } } });
  await r.agent.onMessage({ serverContent: { interrupted: true } });
  const s = r.agent.stats();
  assert.deepEqual([s.lastMs, s.medianMs, s.turns, s.interruptions], [900, 770, 2, 1]);
});

test('a tool the model cancelled gets no response; an unknown tool is an error, not a crash', async () => {
  const r = rig();
  await r.agent.onMessage({ toolCallCancellation: { ids: ['x1'] } });
  await r.agent.onMessage({ toolCall: { functionCalls: [{ id: 'x1', name: 'read_terms', args: { text: WORDS } }] } });
  assert.equal(r.sent.length, 0);
  assert.match((await r.call('delete_everything', {}, 'x2')).error, /Unknown tool/);
});

test('the live token is made server-side with the key in a header, one use, and never returned with the key', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push({ url: String(url), init, body: JSON.parse(init.body) }); return new Response(JSON.stringify({ name: 'auth_tokens/abc' }), { status: 200 }); };
  const out = await createLiveToken({ apiKey: 'K123', model: 'gemini-3.8-live', fetchImpl, now: () => Date.parse('2026-12-01T10:00:00Z') });
  assert.equal(out.token, 'auth_tokens/abc');
  assert.equal(seen[0].url, 'https://generativelanguage.googleapis.com/v1beta/auth_tokens');
  assert.equal(seen[0].init.headers['x-goog-api-key'], 'K123');
  assert.equal(seen[0].body.uses, 1);
  assert.equal(seen[0].body.liveConnectConstraints.model, 'models/gemini-3.8-live');
  assert.equal(seen[0].body.newSessionExpireTime, '2026-12-01T10:01:00Z');
  assert.ok(!JSON.stringify(out).includes('K123'));
});

test('if Google refuses the model lock, the token is asked for once more without it', async () => {
  let n = 0; const bodies = [];
  const fetchImpl = async (u, init) => { bodies.push(JSON.parse(init.body)); n += 1; return n === 1 ? new Response('{}', { status: 400 }) : new Response(JSON.stringify({ name: 't2' }), { status: 200 }); };
  assert.equal((await createLiveToken({ apiKey: 'k', model: 'm', fetchImpl })).token, 't2');
  assert.ok(bodies[0].liveConnectConstraints && !bodies[1].liveConnectConstraints);
});

async function withApp(env, fetchImpl, fn) {
  const server = createApp({ config: loadConfig({ DATA_DIR: tmpDir(), ...env }), fetchImpl }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { server.close(); }
}
const reg = async (base) => { const p = await (await fetch(base + '/api/people', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Ramesh', lang: 'hi' }) })).json(); return { authorization: `Bearer ${p.person.id}.${p.key}`, 'content-type': 'application/json' }; };

test('the token route is off without a key and on a public demo; with a key it returns the tools and the instruction', async () => {
  await withApp({}, undefined, async (base) => {
    assert.equal((await (await fetch(base + '/api/config')).json()).live.available, false);
    assert.equal((await fetch(base + '/api/live/token', { method: 'POST', headers: await reg(base) })).status, 501);
  });
  await withApp({ GEMINI_API_KEYS: 'K1', DEMO_ONLY: 'true' }, undefined, async (base) => {
    assert.equal((await (await fetch(base + '/api/config')).json()).live.available, false);
    const r = await fetch(base + '/api/live/token', { method: 'POST', headers: await reg(base) });
    assert.equal(r.status, 501);
    assert.match((await r.json()).error, /public demo/);
  });
  const fetchImpl = async () => new Response(JSON.stringify({ name: 'auth_tokens/zzz' }), { status: 200 });
  await withApp({ GEMINI_API_KEYS: 'K1' }, fetchImpl, async (base) => {
    assert.deepEqual((await (await fetch(base + '/api/config')).json()).live, { available: true, model: 'gemini-3.8-live' });
    const noAuth = await fetch(base + '/api/live/token', { method: 'POST' });
    assert.equal(noAuth.status, 401);
    const j = await (await fetch(base + '/api/live/token', { method: 'POST', headers: await reg(base) })).json();
    assert.equal(j.token, 'auth_tokens/zzz');
    assert.equal(j.functions.at(-1).name, 'save_statement');
    assert.ok(!JSON.stringify(j).includes('K1'));
  });
});

test('read_terms hands the model the exact sentence to say, built by rules with amounts as words', async () => {
  const r = rig();
  const read = await r.call('read_terms', { text: WORDS });
  assert.match(read.say.en, /^I heard: .*five thousand.*\. Is that right\?$/);
  assert.match(read.say.hi, /^मैंने सुना: .*पाँच हज़ार.*क्या यह सही है\?$/);
  assert.match(read.next, /word for word/);
  const none = await r.call('read_terms', { text: 'hello how are you' });
  assert.equal(none.say, undefined);
});

test('a silent turn after read_terms is not a read-back: a yes does not unlock saving', async () => {
  const r = rig();
  await r.call('read_terms', { text: WORDS });
  await r.agent.onMessage({ serverContent: { turnComplete: true } }); // the model ended its turn without a word
  await r.user('yes'); await r.agent.onMessage({ serverContent: { turnComplete: true } });
  assert.match((await r.call('save_statement', { text: WORDS })).error, /Read the terms back/);
  assert.equal(r.saved.length, 0);
});

test('spoken words with no audio frames (output transcription) also count as the read-back', async () => {
  const r = rig();
  await r.call('read_terms', { text: WORDS });
  await r.agent.onMessage({ serverContent: { outputTranscription: { text: 'I heard five thousand rupees. Is that right?' } } });
  await r.agent.onMessage({ serverContent: { turnComplete: true } });
  await r.user('yes'); await r.agent.onMessage({ serverContent: { turnComplete: true } });
  assert.equal((await r.call('save_statement', { text: WORDS })).saved, true);
});

test('keys can come from a file, one per line, joined with GEMINI_API_KEYS and de-duplicated', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keys-'));
  const f = path.join(dir, 'k.txt');
  fs.writeFileSync(f, 'KEYFILE0000000000001\r\nKEYFILE0000000000002\nKEYENV00000000000001\n');
  const cfg = loadConfig({ GEMINI_API_KEYS: 'KEYENV00000000000001', GEMINI_KEYS_FILE: f });
  assert.deepEqual(cfg.geminiKeys, ['KEYENV00000000000001', 'KEYFILE0000000000001', 'KEYFILE0000000000002']);
  assert.equal(loadConfig({ GEMINI_KEYS_FILE: path.join(dir, 'missing.txt') }).geminiKeys.length, 0);
});
