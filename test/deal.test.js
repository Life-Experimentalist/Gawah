import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { lawyerCheck } from '../src/lawyer.js';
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
    assert.match(forB.terms[0].text, /Credit ₹5,000, due in 30 days/);
    assert.match(forB.explain, /^Ramesh recorded this deal with you\./);
    assert.match(forB.explain, /five thousand rupees, due in thirty days/); // amounts are read as words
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
    const casual = await ids('casual');
    assert.deepEqual(casual.ids, []);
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

test('beyond Gawah: a property deal cannot be sent, and a lawyer brief is ready to download', async () => {
  const c = await boot();
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B);
    const s = (await say(c, A, d.id, 'Meri zameen ki registry 200000 mein Meera ko dunga, 30 din mein')).body;
    assert.equal(s.lawyer.level, 'required');
    assert.equal(s.canSend, false);
    assert.equal((await c.call('POST', `/api/deals/${d.id}/send`, {}, A)).status, 422);
    const md = (await c.call('GET', `/api/deals/${d.id}/brief?format=md`, null, A)).body;
    assert.match(md, /# Gawah matter brief: Ramesh and Meera/);
    assert.match(md, /land, a flat, a registry or a will/);
    assert.match(md, /Meri zameen ki registry/); // their own words
    assert.match(md, /not legal advice/);
    const html = (await c.call('GET', `/api/deals/${d.id}/brief`, null, B)).body;
    assert.match(html, /<h1>Gawah matter brief/);
    assert.equal((await c.call('GET', `/api/deals/${d.id}/brief`)).status, 401);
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
  const c = await boot({ WISPR_API_KEY: 'wk', GEMINI_API_KEYS: 'KEYEXAMPLE000000001234', LLM_PROVIDER: 'off' }, fetchImpl);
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

test('an AI failure never blocks the deal: the rules summary is still there', async () => {
  const c = await boot({ ANTHROPIC_API_KEY: 'ak' }, async () => json({ error: 'overloaded' }, 529));
  try {
    const { A, B } = await c.pair();
    const d = await c.deal(A, B, { strictness: 'casual' });
    const s = (await say(c, A, d.id, 'Main Meera ko 5000 dunga')).body;
    assert.equal(s.translation, null);
    assert.equal(s.summary.ai, null);
    assert.equal(s.summary.rulesEn[0], 'Credit ₹5,000');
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
  const c = await boot({ GEMINI_API_KEYS: 'KEYEXAMPLE000000000001,KEYEXAMPLE000000000002', LLM_PROVIDER: 'off', STT_PROVIDER: 'gemini' }, async (url, init) => {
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
  assert.equal(r('mera plot bech raha hu').level, 'required');
  assert.equal(r('flat kiraye par, 5000 rent').level, 'none');
  assert.equal(r('court mein case hai').level, 'required');
  assert.equal(r('x', [{ amount: 600000 }]).level, 'required');
  assert.equal(r('x', [{ amount: 150000 }]).level, 'recommend');
  assert.equal(r('byaj 2% par', [{ amount: 60000 }]).reasons.some((x) => x.id === 'interest'), true);
  assert.equal(r('Ramesh ko 800 roz', [{ amount: 800 }]).level, 'none');
});

test('checklist: nothing is asked for a plain casual deal, and answered items stay answered', () => {
  const terms = [{ kind: 'credit', amount: 5000 }];
  const open = (items) => items.filter((i) => i.status === 'open').map((i) => i.id);
  assert.deepEqual(open(buildChecklist({ level: 'casual', terms })), []);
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
