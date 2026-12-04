// Gawah's actions as an MCP server (Streamable HTTP, JSON answers, no session state), so an
// agent platform such as Gemini Enterprise can register and govern them.
//
// An MCP client can check a draft, send, ask for changes and read. It cannot approve: an answer
// to a read-back has to come from the person on their own phone.

import { dispatch } from '../core/actions.ts';
import { verifyChain } from '../core/ledger.ts';
import { dealActivity, dealRecord, Fault, listDeals } from '../core/service.ts';
import { ACTIONS, type JsonSchema } from '../core/tools.ts';
import type { App } from './app.ts';
import { mcpCaller, type Caller } from './auth.ts';
import { fail, json, readJson } from './wire.ts';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

interface Tool {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean };
}

const note = (readOnlyHint: boolean, destructiveHint = false) => ({ readOnlyHint, destructiveHint, openWorldHint: false });
const byDeal: JsonSchema = { type: 'object', properties: { deal_id: { type: 'string', description: 'The deal id' } }, required: ['deal_id'] };
const nothing: JsonSchema = { type: 'object', properties: {} };

const READERS: Tool[] = [
  { name: 'list_deals', description: 'List your deals, newest first.', inputSchema: nothing, annotations: note(true) },
  { name: 'get_activity', description: 'The log of every step taken on a deal.', inputSchema: byDeal, annotations: note(true) },
  { name: 'get_record', description: 'The sealed record of a deal, with a check of the whole ledger.', inputSchema: byDeal, annotations: note(true) },
  { name: 'verify_ledger', description: 'Check that no sealed record has been changed. Returns no deal contents.', inputSchema: nothing, annotations: note(true) },
];

function actionTool(def: (typeof ACTIONS)[number]): Tool {
  let { description, parameters } = def;
  if (def.name === 'save_draft') {
    // Only the check. The yes is spoken on the phone.
    const { reply: _reply, terms_hash: _hash, ...properties } = parameters.properties!;
    parameters = { ...parameters, properties };
    description = 'Check a draft of a deal against what was said. It reports what to ask, or that it is ready. Nothing is saved until the person says yes on their own phone.';
  }
  return { name: def.name, description, inputSchema: parameters, annotations: note(def.readOnly, def.name === 'withdraw') };
}

export const MCP_TOOLS: Tool[] = [...ACTIONS.filter((def) => def.mcp).map(actionTool), ...READERS];

async function callTool(app: App, caller: Caller, name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (name === 'verify_ledger') {
    const records = await app.deps.ledger.all();
    return { ok: true, records: records.length, chain: await verifyChain(records) };
  }
  if (caller.kind !== 'person') return { ok: false, code: 'forbidden', message: 'This needs a person\'s own key. The operator can only verify the ledger' };
  const me = caller.person;
  try {
    if (name === 'list_deals') {
      const deals = await listDeals(app.deps, me);
      return { ok: true, deals: deals.map((d) => ({ deal_id: d.id, status: d.status, title: d.terms?.title ?? d.proposed?.terms.title ?? '', with: (d.me === 'a' ? d.parties.b : d.parties.a)?.name ?? '' })) };
    }
    if (name === 'get_activity') return { ok: true, activity: await dealActivity(app.deps, me, String(args.deal_id)) };
    if (name === 'get_record') return { ok: true, ...(await dealRecord(app.deps, me, String(args.deal_id))) };
  } catch (error) {
    if (error instanceof Fault) return { ok: false, code: error.code, message: error.message };
    throw error;
  }
  return dispatch(app.deps, me, name, args, { via: 'mcp' });
}

type Message = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, any> };

async function answer(app: App, caller: Caller, message: Message): Promise<object | null> {
  const { id, method, params = {} } = message;
  const result = (value: unknown) => ({ jsonrpc: '2.0', id, result: value });
  const error = (code: number, text: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: text } });
  if (message.jsonrpc !== '2.0' || typeof method !== 'string') return error(-32600, 'Not a JSON-RPC 2.0 request');
  if (id === undefined) return null; // a notification

  if (method === 'initialize') {
    // Worth seeing in the logs the first time a new client connects.
    console.log('MCP initialize', JSON.stringify({ protocolVersion: params.protocolVersion, client: params.clientInfo?.name }));
    return result({
      protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[1],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'gawah-actions', version: '1.0.0' },
      instructions: 'Gawah witnesses spoken deals. You can draft, send, ask for changes and read. Only a person on their own phone can approve.',
    });
  }
  if (method === 'ping') return result({});
  if (method === 'tools/list') return result({ tools: MCP_TOOLS });
  if (method === 'tools/call') {
    const name = String(params.name);
    if (!MCP_TOOLS.some((t) => t.name === name)) return error(-32602, `Unknown tool ${name}`);
    const outcome = await callTool(app, caller, name, params.arguments ?? {});
    console.log('MCP call', JSON.stringify({ tool: name, ok: outcome.ok }));
    return result({ content: [{ type: 'text', text: JSON.stringify(outcome) }], structuredContent: outcome, isError: !outcome.ok });
  }
  return error(-32601, `Method not found: ${method}`);
}

export async function handleMcp(request: Request, app: App): Promise<Response> {
  // A browser page on another site must not be able to reach this endpoint.
  const origin = request.headers.get('origin');
  if (origin && URL.parse(origin)?.host !== (request.headers.get('host') ?? new URL(request.url).host)) {
    return fail(403, 'forbidden', 'Wrong origin');
  }
  // No server-initiated stream and no sessions to end.
  if (request.method !== 'POST') return fail(405, 'invalid', 'Send POST', { allow: 'POST' });
  try {
    const caller = await mcpCaller(request, app);
    if (!caller) return fail(401, 'forbidden', 'A bearer token is needed', { 'www-authenticate': 'Bearer' });
    let body: unknown;
    try {
      body = await readJson(request);
    } catch {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
    }
    const reply = await answer(app, caller, body as Message);
    return reply ? json(reply) : new Response(null, { status: 202 });
  } catch (error) {
    console.error(error);
    return fail(500, 'error', 'Something went wrong on the server');
  }
}
