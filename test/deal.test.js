import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { lawyerCheck, strongWarning } from '../src/lawyer.js';
import { LANGS } from '../src/langs.js';
import { buildChecklist } from '../src/checklist.js';
import { tmpDir } from './helpers.js';

const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40, 7)]); // not real speech; only its bytes matter here
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function boot(env = {}, fetchImpl) {
  const config = loadConfig({ DATA_DIR: tmpDir(), ...env });
  const server = createApp({ config, fetchImpl, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = res.headers.get('content-type') ?? '';
    const raw = Buffer.from(await res.arrayBuffer());
    return { status: res.status, type, body: type.includes('json') ? JSON.parse(raw.toString()) : raw.toString(), buf: raw };
  };
  const reg = async (name, lang) => (await call('POST', '/api/people', { name, lang })).body;
  const pair = async () => {
    const A = await reg('Ramesh', 'hi');
    const B = await reg('Meera', 'en');
    assert.equal((await call('POST', '/api/connect', { to: A.person.id }, B)).status, 200); // B scans A's QR
    return { A, B };
  };
  const deal = async (A, B, extra = {}) => (await call('POST', '/api/deals', { with: B.person.id, consent: true, ...extra }, A)).body;
  return { call, base, reg, pair, deal, close: () => server.close() };
}

const say = (c, A, id, text, extra = {}) => c.call('POST', `/api/deals/${id}/statement`, { text, via: 'text', ...extra }, A);

test('you can only start a deal with someone you scanned, and only with recording consent', async () => {
  const c = await boot();
  try {
    const A = await c.reg('Ramesh', 'hi');
    const B = await c.reg('Meera', 'en');
    assert.equal((await c.call('POST', '/api/deals', { with: B.person.id, consent: true }, A)).status, 403);
    await c.call('POST', '/api/connect', { to: A.person.id }, B);
    assert.equal((await c.call('POST', '/api/deals', { with: B.person.id }, A)).status, 400);
    assert.equal((await c.call('POST', '/api/deals', { with: B.person.id, consent: true }, A)).status, 200);
    // Both sides see the other in their contacts after one scan.
    assert.equal((await c.call('GET', '/api/me', null, A)).body.contacts[0].name, 'Meera');
    assert.equal((await c.call('GET', '/api/me', null, B)).body.contacts[0].name, 'Ramesh');
  } finally { c.close(); }
});

test('keys: no key, a wrong key, and someone else are all refused', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const C = await c.reg('Suresh', 'en');
    const d = await c.deal(A, B);
    assert.equal((await c.call('GET', `/api/deals/${d.id}`)).status, 401);
    assert.equal((await c.call('GET', `/api/deals/${d.id}`, null, { person: A.person, key: 'nope' })).status, 401);
    assert.equal((await c.call('GET', `/api/deals/${d.id}`, null, C)).status, 403);
    assert.equal((await c.call('GET', `/api/deals/${d.id}`, null, B)).status, 200);
  } finally { c.close(); }
});

test('casual deal: A speaks, B sees it in English and hears it explained, both approve, it is sealed', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Main Meera ko 5000 dunga, 30 din mein')).body;
    assert.equal(s.terms[0].kind, 'credit');
    assert.equal(s.open, 0);
    assert.match(s.terms[0].text, /उधार ₹5,000/); // A reads it in Hindi
    assert.equal((await c.call('POST', `/api/deals/${d.id}/approve`, {}, B)).status, 400); // nothing sent yet
    const sent = (await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).body;
    assert.equal(sent.status, 'sent');
    const forB = (await c.call('GET', `/api/deals/${d.id}`, null, B)).body;
    assert.equal(forB.canApprove, true);
    assert.match(forB.terms[0].text, /Credit ₹5,000 \(Ramesh gave, Meera pays back\), due in 30 days/);
    assert.match(forB.explain, /^Ramesh recorded this deal with you\./);
    assert.match(forB.explain, /five thousand rupees \(Ramesh gave, Meera pays back\), due in thirty days/); // amounts are read as words
    assert.equal((await c.call('POST', `/api/deals/${d.id}/approve`, {}, A)).status, 400); // A already approved by sending
    const done = (await c.call('POST', `/api/deals/${d.id}/approve`, {}, B)).body;
    assert.equal(done.status, 'filed');
    assert.equal(done.record.semver, '1.0.0');
    const rec = (await c.call('GET', `/api/records/${done.record.id}`)).body;
    assert.deepEqual(rec.parties.map((p) => p.name), ['Ramesh', 'Meera']);
    assert.ok(rec.approvals[A.person.id] && rec.approvals[B.person.id]);
    assert.equal((await c.call('GET', '/api/records/verify')).body.ok, true);
    assert.equal((await c.call('PUT', `/api/records/${rec.id}`, {})).status, 405);
  } finally { c.close(); }
});

test('strictness decides which questions are asked, and a skip is recorded and shown to B', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const ids = async (level) => {
      const d = await c.deal(A, B, { strictness: level });
      const s = (await say(c, A, d.id, 'Ramesh ko 800 rupaye roz dunga, 3 bori cement 1500')).body;
      return { d, s, ids: s.checklist.filter((i) => i.status === 'open').map((i) => i.id) };
    };
    // Material is enough on its own to lift a casual deal to standard (src/escalation.js), and it is said so.
    const casual = await ids('casual');
    assert.equal(casual.s.strictness, 'standard');
    assert.equal(casual.s.escalations[0].from, 'casual');
    assert.match(casual.s.escalations[0].reasons[0], /सामान या डिपॉज़िट/); // Ramesh reads Hindi
    assert.deepEqual(casual.ids.sort(), ['handover', 'payment_mode', 'when']);
    const standard = await ids('standard');
    assert.deepEqual(standard.ids.sort(), ['handover', 'payment_mode', 'when']);
    const important = await ids('important');
    for (const id of ['when', 'payment_mode', 'handover', 'late', 'dispute', 'cancel', 'quality', 'witness']) assert.ok(important.ids.includes(id), id);

    const { d } = standard;
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422); // questions still open
    assert.equal((await c.call('POST', `/api/deals/${d.id}/answer`, { item: 'when', value: 30 }, A)).body.open, 2);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/answer`, { item: 'payment_mode', choice: 'upi' }, A)).body.open, 1);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/answer`, { item: 'handover', choice: 'x' }, A)).status, 400); // text needed
    const after = (await c.call('POST', `/api/deals/${d.id}/answer`, { item: 'handover', skip: true }, A)).body;
    assert.equal(after.open, 0);
    assert.ok(after.terms.some((t) => /UPI/.test(t.text)));
    await c.call('POST', `/api/deals/${d.id}/send`, {}, A);
    const forB = (await c.call('GET', `/api/deals/${d.id}`, null, B)).body;
    assert.match(forB.explain, /chose not to cover: Who brings the material/);
  } finally { c.close(); }
});

test('a number the rules cannot place becomes a question and is never guessed', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Ramesh ko 12 dunga, 700 rupaye')).body;
    const flag = s.checklist.find((i) => i.key === 'flag');
    assert.ok(flag, JSON.stringify(s.checklist));
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422);
    const fixed = (await c.call('POST', `/api/deals/${d.id}/answer`, { item: flag.id, choice: 'days' }, A)).body;
    assert.ok(fixed.terms.some((t) => /12 days worked/.test(t.en)));
  } finally { c.close(); }
});

test('beyond Gawah: a deal that mentions a court case cannot be sent, and a lawyer brief is ready to download', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B);
    const s = (await say(c, A, d.id, 'Court mein case hai, Meera ko 20000 dunga')).body;
    assert.equal(s.lawyer.level, 'required');
    assert.equal(s.canSend, false);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422);
    // Confirming does not unlock it: there is nothing to confirm for a deal Gawah will not witness.
    assert.equal((await c.call('POST', `/api/deals/${d.id}/lawyer-ack`, {}, A)).status, 422);
    const md = (await c.call('GET', `/api/deals/${d.id}/brief?format=md`, null, A)).body;
    assert.match(md, /# Gawah matter brief: Ramesh and Meera/);
    assert.match(md, /Gawah will not witness this/);
    assert.match(md, /Court mein case hai/); // their own words
    assert.match(md, /not legal advice/);
    const html = (await c.call('GET', `/api/deals/${d.id}/brief`, null, B)).body;
    assert.match(html, /<h1>Gawah matter brief/);
    assert.equal((await c.call('GET', `/api/deals/${d.id}/brief`)).status, 401);
  } finally { c.close(); }
});

test('land: Gawah records it only after the seller confirms a strong lawyer warning, and the seal carries both', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Meri zameen ki registry 200000 mein Meera ko dunga')).body;
    assert.equal(s.lawyer.level, 'strong');
    assert.equal(s.canSend, false);
    assert.equal(s.lawyer.acknowledged, false);
    assert.match(s.lawyer.warning, /वैध नहीं बना सकता/); // Ramesh reads Hindi
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422);
    // Only the person writing the draft can confirm it.
    assert.equal((await c.call('POST', `/api/deals/${d.id}/lawyer-ack`, {}, B)).status, 403);
    const acked = (await c.call('POST', `/api/deals/${d.id}/lawyer-ack`, {}, A)).body;
    assert.equal(acked.lawyer.acknowledged, true);
    assert.equal(acked.canSend, true);
    // A land deal lifts the deal to the strictest level on its own, so its questions have to be answered or skipped first.
    assert.equal(acked.strictness, 'important');
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422);
    for (const i of acked.checklist.filter((x) => x.status === 'open')) await c.call('POST', `/api/deals/${d.id}/answer`, { item: i.id, skip: true }, A);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 200);
    // The buyer sees the warning before approving, and the spoken explanation says it too.
    const forB = (await c.call('GET', `/api/deals/${d.id}`, null, B)).body;
    assert.equal(forB.lawyer.level, 'strong');
    assert.match(forB.explain, /land, flat or will deal\. It needs a lawyer/);
    const done = (await c.call('POST', `/api/deals/${d.id}/approve`, { via: 'tap' }, B)).body;
    const rec = (await c.call('GET', `/api/records/${done.record.id}`)).body;
    assert.equal(rec.lawyer.level, 'strong');
    assert.deepEqual(rec.lawyer.reasons, ['property', 'large']); // ₹2 lakh also trips the large-amount advice
    assert.equal(rec.lawyer.acknowledged.by, A.person.id);
    const md = (await c.call('GET', `/api/deals/${d.id}/brief?format=md`, null, A)).body;
    assert.match(md, /recorded it, with a strong warning to see a lawyer/);
  } finally { c.close(); }
});

test('land: the confirmation is cancelled if the words change and the reason changes with them', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    await say(c, A, d.id, 'Meri zameen ki registry 200000 mein Meera ko dunga');
    assert.equal((await c.call('POST', `/api/deals/${d.id}/lawyer-ack`, {}, A)).body.canSend, true);
    // A court case is now mentioned: it becomes a deal Gawah will not witness, and the old confirmation is gone.
    const s = (await say(c, A, d.id, 'Is par court mein case bhi hai')).body;
    assert.equal(s.lawyer.level, 'required');
    assert.equal(s.canSend, false);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422);
  } finally { c.close(); }
});

test('the recording is kept as proof, hashed into the sealed record, and only the two people can play it', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const C = await c.reg('Suresh', 'en');
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Main Meera ko 5000 dunga', { via: 'voice', audio: WAV.toString('base64'), mime: 'audio/wav' })).body;
    const sha = createHash('sha256').update(WAV).digest('hex');
    assert.equal(s.statements[0].clip, sha);
    const played = await c.call('GET', `/api/deals/${d.id}/clips/${sha}`, null, B);
    assert.deepEqual(played.buf, WAV);
    assert.equal((await c.call('GET', `/api/deals/${d.id}/clips/${sha}`, null, C)).status, 403);
    await c.call('POST', `/api/deals/${d.id}/send`, {}, A);
    const done = (await c.call('POST', `/api/deals/${d.id}/approve`, { audio: WAV.toString('base64'), via: 'voice' }, B)).body;
    const rec = (await c.call('GET', `/api/records/${done.record.id}`)).body;
    assert.ok(rec.evidence.some((e) => e.sha256 === sha && e.kind === 'statement'));
    assert.ok(rec.evidence.some((e) => e.kind === 'approval'));
    assert.equal(rec.statements[0].audio, sha);
  } finally { c.close(); }
});

test('B can ask for a change: the deal goes back to A, approvals are cleared, and A can fix it', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    await say(c, A, d.id, 'Main Meera ko 5000 dunga');
    await c.call('POST', `/api/deals/${d.id}/send`, {}, A);
    assert.equal((await say(c, A, d.id, 'aur 200')).status, 400); // locked once sent
    const back = (await c.call('POST', `/api/deals/${d.id}/change`, { note: 'It was 4500' }, B)).body;
    assert.equal(back.status, 'draft');
    assert.equal(back.note.text, 'It was 4500');
    assert.deepEqual(back.approvals, {});
    const fixed = (await say(c, A, d.id, 'Nahi, 5000 nahi, 4500')).body;
    assert.match(fixed.terms[0].en, /4,500/);
  } finally { c.close(); }
});

test('after sealing, the deal can only be amended: new semver, the old record stays', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const file = async (level, text) => {
      const d = await c.deal(A, B, { strictness: level });
      await say(c, A, d.id, text);
      await c.call('POST', `/api/deals/${d.id}/send`, {}, A);
      return (await c.call('POST', `/api/deals/${d.id}/approve`, {}, B)).body;
    };
    const first = await file('casual', 'Ramesh ko 800 rupaye roz dunga');
    assert.equal(first.record.semver, '1.0.0');
    // Starting an amendment with nothing changed is refused at send.
    const am = (await c.call('POST', '/api/deals', { with: A.person.id, amends: first.record.id, consent: true, strictness: 'casual' }, B)).body;
    assert.equal(am.amends, first.record.id);
    assert.equal(am.terms[0].kind, 'daily_rate'); // starts from the filed terms
    assert.equal((await c.call('POST', `/api/deals/${am.id}/send`, {}, B)).status, 400);
    await say(c, B, am.id, '900 rupaye roz');
    await c.call('POST', `/api/deals/${am.id}/send`, {}, B);
    const done = (await c.call('POST', `/api/deals/${am.id}/approve`, {}, A)).body;
    assert.equal(done.record.semver, '2.0.0');
    const rec = (await c.call('GET', `/api/records/${done.record.id}`)).body;
    assert.equal(rec.supersedes, first.record.id);
    assert.deepEqual(rec.changes[0], { family: 'daily_rate', field: 'amount', from: 800, to: 900 });
    // The first can no longer be amended; the contact page shows one chain with two versions.
    assert.equal((await c.call('POST', '/api/deals', { with: B.person.id, amends: first.record.id, consent: true }, A)).status, 409);
    const hist = (await c.call('GET', `/api/contacts/${B.person.id}`, null, A)).body.history;
    assert.equal(hist.length, 1);
    assert.deepEqual(hist[0].versions.map((v) => v.label), ['1.0.0', '2.0.0']);
    const legal = (await c.call('GET', `/api/contacts/${B.person.id}?scheme=legal`, null, A)).body.history;
    assert.deepEqual(legal[0].versions.map((v) => v.label), ['Original', 'Amendment 1']);
  } finally { c.close(); }
});

test('a public demo copy only takes labelled demo deals, and never spends provider keys', async () => {
  let calls = 0;
  const c = await boot({ DEMO_ONLY: 'true', GEMINI_API_KEYS: 'KEYEXAMPLE000000001234', ANTHROPIC_API_KEY: 'x' }, async () => { calls++; return json({}); });
  try {
    const { A, B } = await c.pair();
    assert.equal((await c.call('POST', '/api/deals', { with: B.person.id, consent: true }, A)).status, 403);
    const d = await c.deal(A, B, { demo: true, strictness: 'casual' });
    assert.ok(d.id);
    const s = (await say(c, A, d.id, 'Main Meera ko 5000 dunga', { via: 'demo', demoExtras: { translation: { en: 'I will give Meera 5000.' }, summary: { en: 'Ramesh lends Meera 5000.' } } })).body;
    assert.equal(s.translation.provider, 'demo script');
    assert.equal(s.summary.ai.provider, 'demo script');
    assert.equal(calls, 0);
    assert.deepEqual((await c.call('GET', '/api/config')).body.providers, { stt: [], llm: [], tts: [] });
    assert.equal((await c.call('POST', '/api/tts', { text: 'hi' }, A)).status, 501);
  } finally { c.close(); }
});

test('"demo" lines are refused on a real deal', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B);
    assert.equal((await say(c, A, d.id, 'Main Meera ko 5000 dunga', { via: 'demo' })).status, 403);
  } finally { c.close(); }
});

// ---- providers: what is sent, in what order, and that Claude is never asked to hear ----

test('speech to text tries Wispr first, falls back to Gemini, and never calls Claude', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push({ url: String(url), headers: init.headers, body });
    if (String(url).includes('wisprflow')) return json({ error: 'down' }, 500);
    if (String(url).includes('generativelanguage')) return json({ candidates: [{ content: { parts: [{ text: 'Main Meera ko 5000 dunga, 30 din mein' }] } }] });
    throw new Error(`unexpected call to ${url}`);
  };
  const c = await boot({ WISPR_API_KEY: 'wk', GEMINI_API_KEYS: 'KEYEXAMPLE000000001234', LLM_PROVIDER: 'off', GEMINI_TRANSCRIBE_MODEL: '' }, fetchImpl);
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await c.call('POST', `/api/deals/${d.id}/statement`, { via: 'voice', audio: WAV.toString('base64') }, A)).body;
    assert.equal(s.statements[0].provider, 'gemini');
    assert.equal(s.terms[0].kind, 'credit');
    assert.equal(seen[0].url, 'https://platform-api.wisprflow.ai/api/v1/dash/api');
    assert.equal(seen[0].headers.authorization, 'Bearer wk');
    assert.deepEqual(seen[0].body.language, ['hi']);
    assert.equal(seen[0].body.audio, WAV.toString('base64'));
    assert.match(seen[1].url, /generativelanguage\.googleapis\.com\/v1beta\/models\/.+:generateContent$/);
    assert.equal(seen[1].headers['x-goog-api-key'], 'KEYEXAMPLE000000001234');
    assert.equal(seen[1].body.contents[0].parts[1].inlineData.mimeType, 'audio/wav');
    assert.ok(!seen.some((x) => x.url.includes('anthropic')));
  } finally { c.close(); }
});

test('Claude translates and summarises (text only); the terms still come from rules', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push({ url: String(url), headers: init.headers, body });
    assert.match(String(url), /api\.anthropic\.com\/v1\/messages/);
    const first = body.messages[0].content;
    const out = /^Transcript:/.test(first) ? 'Ramesh will lend Meera 5000 rupees, due in 30 days.' : 'I will give Meera 5000 rupees, in 30 days.';
    return json({ content: [{ type: 'text', text: out }] });
  };
  const c = await boot({ ANTHROPIC_API_KEY: 'ak' }, fetchImpl);
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Main Meera ko 5000 dunga, 30 din mein')).body;
    assert.equal(s.translation.en, 'I will give Meera 5000 rupees, in 30 days.');
    assert.equal(s.translation.provider, 'claude');
    assert.equal(s.summary.ai.en, 'Ramesh will lend Meera 5000 rupees, due in 30 days.');
    assert.equal(seen[0].headers['x-api-key'], 'ak');
    assert.ok(seen[0].headers['anthropic-version']);
    assert.equal(seen[0].body.model, 'claude-sonnet-5-5');
    assert.match(s.summary.rules[0], /उधार ₹5,000/); // the rules summary is separate and always there
  } finally { c.close(); }
});

test('the screen language is for text only: a Telugu statement from an English screen is translated to English, and its source is Telugu', async () => {
  const systems = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    systems.push(body.system ?? '');
    return json({ content: [{ type: 'text', text: 'I will give Meera 5000 rupees.' }] });
  };
  const c = await boot({ ANTHROPIC_API_KEY: 'ak' }, fetchImpl);
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'నేను మీరాకు 5000 రూపాయలు ఇస్తాను')).body;
    assert.equal(s.statements[0].lang, 'te');
    assert.equal(s.statements[0].detected, true);
    assert.equal(s.translation.en, 'I will give Meera 5000 rupees.');
    assert.ok(systems.some((x) => /Telugu/.test(x) && /into English/.test(x)), 'the source is named as Telugu');
  } finally { c.close(); }
});

test('romanised Hinglish: the source is "any language", and English is still made', async () => {
  const systems = [];
  const fetchImpl = async (url, init) => { systems.push(JSON.parse(init.body).system ?? ''); return json({ content: [{ type: 'text', text: 'I will give Meera 5000.' }] }); };
  const c = await boot({ ANTHROPIC_API_KEY: 'ak' }, fetchImpl);
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Main Meera ko 5000 dunga')).body;
    assert.equal(s.statements[0].detected, false); // Latin script: the rule does not guess a language
    assert.equal(s.translation.en, 'I will give Meera 5000.');
    assert.ok(systems.some((x) => /may use any language/.test(x) && /into English/.test(x)));
  } finally { c.close(); }
});

test('an AI failure never blocks the deal: the rules summary is still there', async () => {
  const c = await boot({ ANTHROPIC_API_KEY: 'ak' }, async () => json({ error: 'overloaded' }, 529));
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Main Meera ko 5000 dunga')).body;
    assert.equal(s.translation, null);
    assert.equal(s.summary.ai, null);
    assert.equal(s.summary.rulesEn[0], 'Credit ₹5,000 (Ramesh gave, Meera pays back)');
  } finally { c.close(); }
});

test('server voice returns a WAV from Gemini, and is refused without a provider', async () => {
  const pcm = Buffer.alloc(480, 1);
  const c = await boot({ GEMINI_API_KEYS: 'KEYEXAMPLE000000001234' }, async (url, init) => {
    assert.match(init.headers['x-goog-api-key'], /KEYEXAMPLE/);
    assert.deepEqual(JSON.parse(init.body).generationConfig.responseModalities, ['AUDIO']);
    return json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcm.toString('base64') } }] } }] });
  });
  const off = await boot();
  try {
    const { A } = await c.pair();
    const r = await c.call('POST', '/api/tts', { text: 'Namaste', lang: 'hi' }, A);
    assert.equal(r.status, 200);
    assert.equal(r.buf.subarray(0, 4).toString(), 'RIFF');
    assert.equal(r.buf.length, 44 + 480);
    const X = await off.reg('X', 'en');
    assert.equal((await off.call('POST', '/api/tts', { text: 'hi' }, X)).status, 501);
  } finally { c.close(); off.close(); }
});

test('Gemini keys are tried in turn when one is out of quota', async () => {
  const used = [];
  const c = await boot({ GEMINI_API_KEYS: 'KEYEXAMPLE000000000001,KEYEXAMPLE000000000002', LLM_PROVIDER: 'off', STT_PROVIDER: 'gemini', GEMINI_TRANSCRIBE_MODEL: '' }, async (url, init) => {
    used.push(init.headers['x-goog-api-key']);
    return used.length === 1 ? json({ error: { message: 'quota' } }, 429) : json({ candidates: [{ content: { parts: [{ text: 'Main Meera ko 900 dunga' }] } }] });
  });
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await c.call('POST', `/api/deals/${d.id}/statement`, { audio: WAV.toString('base64') }, A)).body;
    assert.match(s.terms[0].en, /900/);
    assert.deepEqual(used, ['KEYEXAMPLE000000000001', 'KEYEXAMPLE000000000002']);
  } finally { c.close(); }
});

// ---- the rules on their own ----

test('lawyer rules: required vs recommended', () => {
  const policy = { escalateAbove: 500000 };
  const r = (text, terms = []) => lawyerCheck({ text, terms, policy });
  assert.equal(r('mera plot bech raha hu').level, 'strong');
  assert.equal(r('मेरी ज़मीन बेचनी है').level, 'strong');
  assert.equal(r('నా భూమి అమ్మాలి').level, 'strong');
  assert.equal(r('ఫ్లాట్ అద్దెకు, అద్దె 5000').level, 'none');
  assert.equal(r('flat kiraye par, 5000 rent').level, 'none');
  assert.equal(r('court mein case hai').level, 'required');
  assert.equal(r('x', [{ amount: 600000 }]).level, 'strong'); // very large sums are recorded, with the confirm box
  assert.equal(r('x', [{ amount: 150000 }]).level, 'recommend');
  assert.equal(r('byaj 2% par', [{ amount: 60000 }]).reasons.some((x) => x.id === 'interest'), true);
  assert.equal(r('Ramesh ko 800 roz', [{ amount: 800 }]).level, 'none');
});

test('checklist: nothing is asked for a plain casual deal, and answered items stay answered', () => {
  const terms = [{ kind: 'credit', amount: 5000, creditor: 'a', debtor: 'b' }];
  const open = (items) => items.filter((i) => i.status === 'open').map((i) => i.id);
  assert.deepEqual(open(buildChecklist({ level: 'casual', terms })), []);
  // A loan with nobody named as the lender is the one thing asked, even on a casual deal.
  assert.deepEqual(open(buildChecklist({ level: 'casual', terms: [{ kind: 'credit', amount: 5000 }] })), ['direction']);
  const std = buildChecklist({ level: 'standard', terms });
  assert.deepEqual(open(std), ['when', 'payment_mode']);
  const kept = buildChecklist({ level: 'standard', terms, previous: std.map((i) => (i.id === 'when' ? { ...i, status: 'waived' } : i)) });
  assert.equal(kept.find((i) => i.id === 'when').status, 'waived');
});

test('a new due date replaces the old one (this is how an amendment moves a date)', async () => {
  const { mergeTerms } = await import('../src/deal.js');
  const before = [{ kind: 'credit', amount: 2000, dueInDays: 15 }];
  assert.equal(mergeTerms(before, [], 20)[0].dueInDays, 20);
  assert.equal(mergeTerms([{ kind: 'credit', amount: 2000 }], [], 20)[0].dueInDays, 20);
  assert.equal(mergeTerms([], [], 20).length, 0);
});

test('evidence pack: lists hashes, approvals and the lawyer confirmation; only the two people get it; the verifier catches tampering', async () => {
  const dir = tmpDir();
  const config = loadConfig({ DATA_DIR: dir });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, text: await res.text() };
  };
  try {
    const A = JSON.parse((await call('POST', '/api/people', { name: 'Ramesh', lang: 'hi' })).text);
    const B = JSON.parse((await call('POST', '/api/people', { name: 'Meera', lang: 'en' })).text);
    const C = JSON.parse((await call('POST', '/api/people', { name: 'Suresh', lang: 'en' })).text);
    await call('POST', '/api/connect', { to: A.person.id }, B);
    const d = JSON.parse((await call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'casual' }, A)).text);
    await call('POST', `/api/deals/${d.id}/statement`, { text: 'Meri zameen 200000 mein Meera ko dunga', via: 'voice', audio: WAV.toString('base64'), mime: 'audio/wav' }, A);
    const mid = JSON.parse((await call('POST', `/api/deals/${d.id}/lawyer-ack`, {}, A)).text);
    for (const i of mid.checklist.filter((x) => x.status === 'open')) await call('POST', `/api/deals/${d.id}/answer`, { item: i.id, skip: true }, A);
    await call('POST', `/api/deals/${d.id}/send`, {}, A);
    await call('POST', `/api/deals/${d.id}/approve`, { via: 'tap' }, B);
    const sha = createHash('sha256').update(WAV).digest('hex');
    const ev = await call('GET', `/api/deals/${d.id}/evidence`, null, B);
    assert.equal(ev.status, 200);
    assert.match(ev.text, /not\*\* a certificate under section 63\(4\)/);
    assert.ok(ev.text.includes(sha), 'recording hash is listed');
    assert.match(ev.text, /Sealed as record #1/);
    assert.match(ev.text, /read the strong warning and confirmed/);
    assert.match(ev.text, /does not prove who was speaking/);
    assert.equal((await call('GET', `/api/deals/${d.id}/evidence`, null, C)).status, 403);
    assert.equal((await call('GET', `/api/deals/${d.id}/evidence`)).status, 401);
    // The verifier, run on the data folder, passes; then a recording is changed and it fails.
    const { verifyFolder } = await import('../scripts/verify.js');
    const ok = verifyFolder(dir);
    assert.equal(ok.ok, true);
    assert.equal(ok.recordingsChecked, 1);
    fs.writeFileSync(path.join(dir, 'audio', `${sha}.wav`), Buffer.concat([WAV, Buffer.from('x')]));
    const bad = verifyFolder(dir);
    assert.equal(bad.ok, false);
    assert.equal(bad.problems[0].sha256, sha);
  } finally { server.close(); }
});

test('the lawyer brief lists as "answered" only the questions a person answered, not ones the words already covered', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'standard' });
    await say(c, A, d.id, 'Main Meera ko 5000 rupaye udhaar dunga'); // amount is in the words; "when" and "how" are open
    const s0 = (await c.call('GET', `/api/deals/${d.id}`, null, A)).body;
    const when = s0.checklist.find((i) => i.id === 'when');
    await c.call('POST', `/api/deals/${d.id}/answer`, { item: when.id, value: 30 }, A);
    const md = (await c.call('GET', `/api/deals/${d.id}/brief?format=md`, null, A)).body;
    assert.match(md, /Answered:\n- When will it be paid\?/);
    assert.doesNotMatch(md, /I could not find an amount/);
  } finally { c.close(); }
});

test('lawyer rules: everyday words are not mistaken for land, a court or a minor', () => {
  const policy = { escalateAbove: 500000 };
  const r = (text, terms = []) => lawyerCheck({ text, terms, policy });
  assert.equal(r('I will pay you 500 rupees on Friday').level, 'none');
  assert.equal(r('in case you are late I will wait').level, 'none');
  assert.equal(r('notice period 30 din').reasons.some((x) => x.id === 'court'), false);
  assert.equal(r('a minor repair on the gate').reasons.some((x) => x.id === 'minor'), false);
  assert.equal(r('this is my will').level, 'strong');
  assert.equal(r('legal notice aaya hai').level, 'required');
  assert.equal(r('court case chal raha hai').level, 'required');
});

test('a child being mentioned, or a very large sum, is recorded after the strong warning, with its own wording', () => {
  const policy = { escalateAbove: 500000 };
  const child = lawyerCheck({ text: 'bachche ki fees ke liye 2000 udhaar', terms: [{ amount: 2000 }], policy });
  assert.equal(child.level, 'strong');
  assert.deepEqual(child.reasons.map((x) => x.id), ['minor']);
  assert.match(strongWarning(['minor'], 'en'), /under 18/);
  assert.match(strongWarning(['high_value'], 'en'), /bank transfer/);
  assert.doesNotMatch(strongWarning(['high_value'], 'en'), /land/i);
  assert.match(strongWarning(['property', 'high_value'], 'en'), /land[\s\S]*large sum/i);
  for (const id of ['property', 'high_value', 'minor']) for (const l of LANGS) assert.ok(strongWarning([id], l).length > 40, `${id}/${l}`);
});
