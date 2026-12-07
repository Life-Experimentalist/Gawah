// The page's API, as a plain Request -> Response function so any host can serve it.

import { dispatch, type Via } from '../core/actions.ts';
import { AiUnavailable } from '../core/ports.ts';
import {
  addClip, authenticate, createDeal, createPerson, dealActivity, dealRecord, Fault, giveConsent, joinDeal,
  listDeals, loadDeal, logActivity, openDeal, readClip, sideOf, signIn, viewFor,
} from '../core/service.ts';
import type { PersonRef } from '../core/types.ts';
import { Invalid } from '../core/util.ts';
import type { App } from './app.ts';
import { bearer, cookieKey, keyCookie } from './auth.ts';
import { fail, json, readBytes, readJson } from './wire.ts';

interface Call {
  app: App;
  request: Request;
  params: string[];
  me: PersonRef;
}

interface Route {
  method: 'GET' | 'POST';
  /** Path segments after /api; ":" matches any one segment. */
  path: string[];
  /** Usable without signing in. */
  open?: boolean;
  run(call: Call): Promise<Response>;
}

const MAX_AUDIO = 10 * 1024 * 1024;

const text = (value: unknown, name: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Invalid(`${name} is required`);
  return value;
};

/** A page on another site cannot send application/json without a preflight, so a form post cannot set the cookie. */
function jsonOnly(request: Request): void {
  const type = request.headers.get('content-type');
  if (type && !/^application\/json(;|$)/i.test(type)) throw new Invalid('send JSON');
}

async function signUp({ app, request }: Call): Promise<Response> {
  jsonOnly(request);
  const body = await readJson(request);
  const created = await createPerson(app.deps, text(body.name, 'name'), text(body.lang, 'lang'));
  return json(created, 201, { 'set-cookie': keyCookie(created.token, app.config.production) });
}

async function liveSession({ app, request, me }: Call): Promise<Response> {
  const body = await readJson(request);
  const { value: deal } = await loadDeal(app.deps, text(body.deal_id, 'deal_id'));
  const side = sideOf(deal, me.id);
  // The microphone streams straight to the model, so consent comes first.
  if (!deal.consent[side]) throw new Fault('no_consent', 'Agree to recording first');
  if (deal.status !== 'drafting' && deal.status !== 'sent') throw new Fault('wrong_state', 'This deal is closed');
  const session = await app.deps.live.mint({ deal, side });
  await logActivity(app.deps, deal.id, { action: 'live_session', actor: 'gawah', side, via: 'server', ok: true, summary: `Voice session for ${me.name}`, human: false });
  return json({ session });
}

const ROUTES: Route[] = [
  {
    method: 'GET', path: ['config'], open: true,
    async run({ app }) {
      const { ai, store } = app.config;
      return json({ ai, store, accessCodeRequired: false, signUpOpen: true });
    },
  },
  { method: 'POST', path: ['people'], open: true, run: signUp },
  {
    method: 'POST', path: ['people', 'signin'], open: true,
    async run({ app, request }) {
      jsonOnly(request);
      const found = await signIn(app.deps, text((await readJson(request)).code, 'code'));
      if (!found) return fail(403, 'forbidden', 'That sign-in code is not right');
      return json(found, 200, { 'set-cookie': keyCookie(found.token, app.config.production) });
    },
  },
  { method: 'POST', path: ['people', 'signout'], open: true, async run({ app }) { return json({ ok: true }, 200, { 'set-cookie': keyCookie('', app.config.production) }); } },
  {
    // The code is the secret. It shows only who sent it, never the deal.
    method: 'GET', path: ['invites', ':'], open: true,
    async run({ app, params }) {
      const deal = await app.deps.deals.findByInvite(params[0]);
      if (!deal) throw new Fault('not_found', 'This invite is not valid');
      return json({ from: { name: deal.parties.a.name, lang: deal.parties.a.lang }, taken: Boolean(deal.parties.b) });
    },
  },
  {
    method: 'POST', path: ['invites', ':', 'join'],
    async run({ app, me, params }) { return json({ deal: viewFor(await joinDeal(app.deps, me, params[0]), 'b') }); },
  },
  { method: 'GET', path: ['me'], async run({ me }) { return json({ person: me }); } },
  { method: 'GET', path: ['deals'], async run({ app, me }) { return json({ deals: await listDeals(app.deps, me) }); } },
  {
    method: 'POST', path: ['deals'],
    async run({ app, me, request }) {
      const body = await readJson(request);
      const deal = await createDeal(app.deps, me, typeof body.with === 'string' ? body.with : undefined);
      return json({ deal: viewFor(deal, 'a') }, 201);
    },
  },
  { method: 'GET', path: ['deals', ':'], async run({ app, me, params }) { return json({ deal: await openDeal(app.deps, me, params[0]) }); } },
  {
    method: 'POST', path: ['deals', ':', 'consent'],
    async run({ app, me, params }) {
      const deal = await giveConsent(app.deps, me, params[0]);
      return json({ deal: viewFor(deal, sideOf(deal, me.id)) });
    },
  },
  {
    method: 'POST', path: ['deals', ':', 'clips'],
    async run({ app, me, params, request }) {
      const mime = (request.headers.get('content-type') ?? '').split(';')[0].trim();
      return json({ clip: await addClip(app.deps, me, params[0], await readBytes(request, MAX_AUDIO), mime) }, 201);
    },
  },
  {
    method: 'GET', path: ['deals', ':', 'clips', ':'],
    async run({ app, me, params }) {
      const { bytes, mime } = await readClip(app.deps, me, params[0], params[1]);
      return new Response(bytes as Uint8Array<ArrayBuffer>, {
        headers: { 'content-type': mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
      });
    },
  },
  { method: 'GET', path: ['deals', ':', 'activity'], async run({ app, me, params }) { return json({ activity: await dealActivity(app.deps, me, params[0]) }); } },
  { method: 'GET', path: ['deals', ':', 'record'], async run({ app, me, params }) { return json(await dealRecord(app.deps, me, params[0])); } },
  {
    method: 'POST', path: ['agent', 'act'],
    async run({ app, me, request }) {
      const body = await readJson(request);
      const via = body.via as Via;
      // "mcp" is reserved for the MCP endpoint.
      if (via !== 'agent' && via !== 'tap' && via !== 'type') throw new Invalid('via must be agent, tap or type');
      return json(await dispatch(app.deps, me, text(body.name, 'name'), body.args ?? {}, { via }));
    },
  },
  { method: 'POST', path: ['live', 'token'], run: liveSession },
];

function match(segments: string[], path: string[]): string[] | null {
  if (segments.length !== path.length) return null;
  const params: string[] = [];
  for (const [i, part] of path.entries()) {
    if (part === ':') params.push(segments[i]);
    else if (part !== segments[i]) return null;
  }
  return params;
}

const STATUS: Record<Fault['code'], number> = { not_found: 404, forbidden: 403, wrong_state: 409, no_consent: 403, conflict: 409 };

export async function handle(request: Request, app: App): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/health' || pathname === '/healthz') return json({ ok: true, ai: app.config.ai, store: app.config.store });
  const [root, ...segments] = pathname.split('/').filter(Boolean);
  const found = root === 'api' ? ROUTES.flatMap((route) => {
    const params = match(segments, route.path);
    return params ? [{ route, params }] : [];
  }) : [];
  if (!found.length) return fail(404, 'not_found', 'No such address');
  const chosen = found.find((f) => f.route.method === request.method);
  if (!chosen) return fail(405, 'invalid', 'That method is not used here', { allow: found.map((f) => f.route.method).join(', ') });

  // The cookie is SameSite=Lax already. This also refuses a change that a browser says began on another site.
  if (request.method !== 'GET' && request.headers.get('sec-fetch-site') === 'cross-site') return fail(403, 'forbidden', 'Only the Gawah pages may do that');
  try {
    let me: PersonRef | null = null;
    if (!chosen.route.open) {
      me = await authenticate(app.deps, bearer(request) || cookieKey(request));
      if (!me) return fail(401, 'forbidden', 'Sign in again');
    }
    return await chosen.route.run({ app, request, params: chosen.params, me: me! });
  } catch (error) {
    if (error instanceof Invalid) return fail(400, 'invalid', error.message);
    if (error instanceof Fault) return fail(STATUS[error.code], error.code, error.message);
    if (error instanceof AiUnavailable) {
      console.error('AI unavailable:', error.message);
      return fail(503, 'ai_unavailable', 'Gemini is not available just now. The buttons still work');
    }
    console.error(error);
    return fail(500, 'error', 'Something went wrong on the server');
  }
}
