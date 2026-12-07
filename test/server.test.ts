import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp, type App } from '../src/server/app.ts';
import { handle } from '../src/server/http.ts';
import { handleMcp, MCP_TOOLS } from '../src/server/mcp.ts';
import { udhaar, wav } from './helpers.ts';

const BASE = 'http://gawah.test';

interface Options {
  token?: string;
  body?: unknown;
  raw?: Uint8Array;
  type?: string;
  headers?: Record<string, string>;
}

function request(method: string, path: string, options: Options = {}): Request {
  const headers: Record<string, string> = { ...options.headers };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.type) headers['content-type'] = options.type;
  const body = options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  return new Request(`${BASE}${path}`, { method, headers, body: body as BodyInit | undefined });
}

async function call(app: App, method: string, path: string, options: Options = {}): Promise<{ status: number; body: any }> {
  const response = await handle(request(method, path, options), app);
  return { status: response.status, body: await response.json() };
}

const rpc = async (app: App, token: string, method: string, params: unknown = {}) => {
  const response = await handleMcp(request('POST', '/mcp', { token, body: { jsonrpc: '2.0', id: 1, method, params } }), app);
  return { status: response.status, body: response.status === 200 ? ((await response.json()) as any) : null };
};

const signUp = async (app: App, name: string, lang: string) => (await call(app, 'POST', '/api/people', { body: { name, lang } })).body;

/** Two people, a deal between them, both consented. */
async function twoPeople(env: Record<string, string> = {}, fetcher?: typeof fetch) {
  const app = createApp(env, fetcher);
  const krishna = await signUp(app, 'Krishna', 'hi');
  const komal = await signUp(app, 'Komal', 'te');
  const { deal } = (await call(app, 'POST', '/api/deals', { token: krishna.token })).body;
  await call(app, 'POST', `/api/invites/${deal.inviteCode}/join`, { token: komal.token });
  for (const who of [krishna, komal]) await call(app, 'POST', `/api/deals/${deal.id}/consent`, { token: who.token });
  return { app, krishna, komal, dealId: deal.id as string, invite: deal.inviteCode as string };
}

test('a deal goes from draft to sealed record over HTTP', async () => {
  const w = await twoPeople();
  const act = async (token: string, name: string, args: object, via = 'agent') =>
    (await call(w.app, 'POST', '/api/agent/act', { token, body: { name, args: { deal_id: w.dealId, ...args }, via } })).body;

  const checked = await act(w.krishna.token, 'save_draft', { terms: udhaar });
  assert.equal(checked.stage, 'read_back', JSON.stringify(checked));

  const clip = await call(w.app, 'POST', `/api/deals/${w.dealId}/clips`, { token: w.krishna.token, raw: wav('haan'), type: 'audio/wav' });
  assert.equal(clip.status, 201);
  const saved = await act(w.krishna.token, 'save_draft', { terms: udhaar, terms_hash: checked.terms_hash, reply: { via: 'voice', clip: clip.body.clip.sha256, transcript: 'haan' } });
  assert.equal(saved.stage, 'saved', JSON.stringify(saved));
  assert.equal((await act(w.krishna.token, 'send_to_other', {})).ok, true);
  const sealed = await act(w.komal.token, 'record_approval', { terms_hash: checked.terms_hash, reply: { via: 'tap' } }, 'tap');
  assert.equal(sealed.stage, 'sealed', JSON.stringify(sealed));

  const record = await call(w.app, 'GET', `/api/deals/${w.dealId}/record`, { token: w.komal.token });
  assert.deepEqual(record.body.chain, { ok: true, count: 1 });
  const audio = await handle(request('GET', `/api/deals/${w.dealId}/clips/${clip.body.clip.sha256}`, { token: w.komal.token }), w.app);
  assert.equal(audio.headers.get('content-type'), 'audio/wav');
});

test('the API needs a key and hides deals from strangers', async () => {
  const w = await twoPeople();
  assert.equal((await call(w.app, 'GET', '/api/deals')).status, 401);
  assert.equal((await call(w.app, 'GET', '/api/deals', { token: `${w.krishna.person.id}.wrong` })).status, 401);
  const stranger = await signUp(w.app, 'Someone', 'en');
  assert.equal((await call(w.app, 'GET', `/api/deals/${w.dealId}`, { token: stranger.token })).status, 404);
  assert.equal((await call(w.app, 'POST', '/api/live/token', { token: stranger.token, body: { deal_id: w.dealId } })).status, 404);
  const preview = await call(w.app, 'GET', `/api/invites/${w.invite}`);
  assert.deepEqual(preview.body, { from: { name: 'Krishna', lang: 'hi' }, taken: true });
});

test('unknown addresses and wrong methods answer in JSON', async () => {
  const app = createApp({});
  assert.equal((await call(app, 'GET', '/api/nothing')).status, 404);
  assert.equal((await call(app, 'DELETE', '/api/deals')).status, 405);
  // Cloud Run reserves some addresses ending in "z", so /health is the one the deploy checks use.
  for (const path of ['/health', '/healthz']) assert.equal((await call(app, 'GET', path)).body.ai, 'fake');
});

test('the page cannot claim to be MCP, and no voice session starts without consent', async () => {
  const app = createApp({});
  const krishna = await signUp(app, 'Krishna', 'hi');
  const { deal } = (await call(app, 'POST', '/api/deals', { token: krishna.token })).body;
  const spoofed = await call(app, 'POST', '/api/agent/act', { token: krishna.token, body: { name: 'get_deal', args: { deal_id: deal.id }, via: 'mcp' } });
  assert.equal(spoofed.status, 400);
  const early = await call(app, 'POST', '/api/live/token', { token: krishna.token, body: { deal_id: deal.id } });
  assert.equal(early.body.code, 'no_consent');
  await call(app, 'POST', `/api/deals/${deal.id}/consent`, { token: krishna.token });
  const session = await call(app, 'POST', '/api/live/token', { token: krishna.token, body: { deal_id: deal.id } });
  assert.equal(session.body.session.provider, 'fake');
});

test('sign-up is open, also in production (demo)', async () => {
  const production = createApp({ NODE_ENV: 'production', AI_PROVIDER: 'fake', STORE: 'memory' });
  assert.equal((await call(production, 'POST', '/api/people', { body: { name: 'A', lang: 'en' } })).status, 201);
});

test('a body over the limit is refused', async () => {
  const app = createApp({});
  const big = await call(app, 'POST', '/api/people', { body: { name: 'x'.repeat(200_000), lang: 'en' } });
  assert.equal(big.status, 400);
});

test('MCP lists the actions and cannot approve for anyone', async () => {
  const w = await twoPeople();
  assert.equal((await rpc(w.app, '', 'tools/list')).status, 401);
  const hello = await rpc(w.app, w.krishna.token, 'initialize', { protocolVersion: '2025-06-18' });
  assert.equal(hello.body.result.protocolVersion, '2025-06-18');
  const names = (await rpc(w.app, w.krishna.token, 'tools/list')).body.result.tools.map((t: any) => t.name);
  assert.ok(names.includes('save_draft') && names.includes('verify_ledger'));
  assert.ok(!names.includes('record_approval') && !names.includes('add_statement'));
  assert.ok(!('reply' in MCP_TOOLS.find((t) => t.name === 'save_draft')!.inputSchema.properties!));

  const tool = async (name: string, args: object) => (await rpc(w.app, w.krishna.token, 'tools/call', { name, arguments: args })).body.result;
  const checked = await tool('save_draft', { deal_id: w.dealId, terms: udhaar });
  assert.equal(checked.structuredContent.stage, 'read_back');
  const forced = await tool('save_draft', { deal_id: w.dealId, terms: udhaar, terms_hash: checked.structuredContent.terms_hash, reply: { via: 'type', text: 'yes' } });
  assert.equal(forced.isError, true);
  assert.equal(forced.structuredContent.code, 'forbidden');

  const notification = await handleMcp(request('POST', '/mcp', { token: w.krishna.token, body: { jsonrpc: '2.0', method: 'notifications/initialized' } }), w.app);
  assert.equal(notification.status, 202);
  assert.equal((await handleMcp(request('GET', '/mcp', { token: w.krishna.token }), w.app)).status, 405);
  const foreign = request('POST', '/mcp', { token: w.krishna.token, body: {}, headers: { origin: 'https://elsewhere.example' } });
  assert.equal((await handleMcp(foreign, w.app)).status, 403);
});

test('the operator can verify the ledger and read no deal', async () => {
  const w = await twoPeople({ MCP_TOKEN: 'operator-secret' });
  const tool = async (name: string, args: object) => (await rpc(w.app, 'operator-secret', 'tools/call', { name, arguments: args })).body.result.structuredContent;
  assert.equal((await tool('verify_ledger', {})).ok, true);
  assert.equal((await tool('get_deal', { deal_id: w.dealId })).code, 'forbidden');
  assert.equal((await tool('get_record', { deal_id: w.dealId })).code, 'forbidden');
});

test('a Google token works only for our client and a listed account', async () => {
  let info = { aud: 'client-1', email: 'Krishna@example.com', email_verified: 'true' };
  const google = (async () => new Response(JSON.stringify(info))) as typeof fetch;
  const app = createApp({ MCP_GOOGLE_CLIENT_ID: 'client-1', MCP_ALLOWED_EMAILS: 'audit@example.com' }, google);
  const krishna = await signUp(app, 'Krishna', 'hi');
  assert.equal((await rpc(app, 'ya29.token', 'ping')).status, 401);
  app.config.mcpAccounts['krishna@example.com'] = krishna.person.id;
  const mine = await rpc(app, 'ya29.token', 'tools/call', { name: 'list_deals', arguments: {} });
  assert.equal(mine.body.result.structuredContent.ok, true);
  info = { ...info, aud: 'someone-else' };
  assert.equal((await rpc(app, 'ya29.token', 'ping')).status, 401);
});

test('real adapters are chosen from the environment, and missing settings stop the start', () => {
  assert.throws(() => createApp({ AI_PROVIDER: 'gemini' }), /key/i);
  assert.throws(() => createApp({ STORE: 'google' }), /project/i);
  const app = createApp({
    AI_PROVIDER: 'gemini', GEMINI_API_KEYS: 'k1, k2', STORE: 'google', GOOGLE_CLOUD_PROJECT: 'demo', AUDIO_BUCKET: 'demo-audio',
  });
  assert.deepEqual([app.config.ai, app.config.store, app.config.gemini.keys], ['gemini', 'google', ['k1', 'k2']]);
  // The stand-in never reads keys, even when they are present.
  assert.deepEqual(createApp({ GEMINI_API_KEYS: 'k1' }).config.gemini.keys, []);
});

test('the voice can run in its own location, falling back to the shared one', async () => {
  const base = { AI_PROVIDER: 'gemini', GEMINI_BACKEND: 'vertex', STORE: 'memory', GOOGLE_CLOUD_PROJECT: 'demo', LIVE_RELAY_SECRET: 's' };
  const deal = {
    id: 'd_1', createdAt: '2026-12-04T09:00:00.000Z', updatedAt: '2026-12-04T09:00:00.000Z', inviteCode: 'INVITE99',
    parties: { a: { id: 'p_a', name: 'Krishna', lang: 'hi' }, b: { id: 'p_b', name: 'Komal', lang: 'te' } },
    status: 'sent', consent: {}, statements: [], clips: [], version: 1, approvals: {}, terms: udhaar, termsHash: 'abc123',
  } as unknown as Parameters<App['deps']['live']['mint']>[0]['deal'];
  const model = async (env: Record<string, string>) => {
    const session = await createApp({ ...base, ...env }).deps.live.mint({ deal: deal, side: 'a' });
    return (session.setup.setup as Record<string, unknown>).model;
  };
  assert.match(String(await model({})), /locations\/global\//);
  assert.match(String(await model({ GOOGLE_CLOUD_LOCATION: 'asia-south1' })), /locations\/asia-south1\//);
  assert.match(String(await model({ GOOGLE_CLOUD_LOCATION: 'asia-south1', GEMINI_LIVE_LOCATION: 'us-central1' })), /locations\/us-central1\//);
});

test('sign-up and sign-in set an HttpOnly cookie that works as the key, and sign-out clears it', async () => {
  const app = createApp({});
  const post = (path: string, body: object = {}) =>
    handle(new Request(`http://x${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), app);
  const up = await post('/api/people', { name: 'Krishna', lang: 'hi' });
  const cookie = up.headers.get('set-cookie') ?? '';
  assert.match(cookie, /^gawah_key=\S+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=31536000$/);
  const { signInCode } = await up.json();

  const me = (headers: Record<string, string>) => handle(new Request('http://x/api/me', { headers }), app);
  const sent = cookie.split(';')[0];
  assert.equal((await me({ cookie: `theme=dark; ${sent}` })).status, 200);
  assert.equal((await me({ cookie: 'gawah_key=wrong' })).status, 401);
  assert.equal((await me({})).status, 401);

  const again = await post('/api/people/signin', { code: signInCode });
  assert.equal((await me({ cookie: again.headers.get('set-cookie')!.split(';')[0] })).status, 200);

  const out = await post('/api/people/signout');
  assert.match(out.headers.get('set-cookie') ?? '', /^gawah_key=; .*Max-Age=0/);
});

test('a form post from another site cannot sign anyone in or change a deal', async () => {
  const app = createApp({});
  const form = (path: string, headers: Record<string, string>) =>
    handle(new Request(`http://x${path}`, { method: 'POST', headers, body: '{"name":"Eve","lang":"hi"}' }), app);
  assert.equal((await form('/api/people', { 'content-type': 'text/plain' })).status, 400);
  assert.equal((await form('/api/people', { 'content-type': 'application/x-www-form-urlencoded' })).status, 400);
  assert.equal((await form('/api/people', { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await form('/api/people', { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' })).status, 201);
});
