// Who is calling. People hold a key made at sign-up. MCP clients may instead hold the operator
// token or a Google access token.

import { authenticate } from '../core/service.ts';
import type { PersonRef } from '../core/types.ts';
import { sha256 } from '../core/util.ts';
import type { App } from './app.ts';

export const bearer = (request: Request): string => /^Bearer (.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1].trim() ?? '';

const COOKIE = 'gawah_key';

/** The key kept in the sign-in cookie, for a phone whose site data was cleared. The header wins when both are sent. */
export const cookieKey = (request: Request): string =>
  /(?:^|;\s*)gawah_key=([^;]+)/.exec(request.headers.get('cookie') ?? '')?.[1] ?? '';

/** HttpOnly, so the page's scripts never see it. Lax, so another site cannot make this one act. A year, or 0 to clear. */
export const keyCookie = (key: string, secure: boolean): string =>
  `${COOKIE}=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${key ? 31_536_000 : 0}${secure ? '; Secure' : ''}`;

/** Compares digests, so the time taken says nothing about the secret. */
export const sameSecret = async (given: string, wanted: string): Promise<boolean> => (await sha256(given)) === (await sha256(wanted));

export type Caller =
  | { kind: 'person'; person: PersonRef }
  /** Can check the ledger. Cannot read or change any deal. */
  | { kind: 'operator'; name: string };

/** The verified email behind a Google access token issued to our OAuth client, or "". */
async function googleEmail(token: string, clientId: string, fetcher: typeof fetch): Promise<string> {
  const response = await fetcher('https://oauth2.googleapis.com/tokeninfo', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ access_token: token }),
  });
  if (!response.ok) return '';
  const info = (await response.json()) as { aud?: string; email?: string; email_verified?: string | boolean };
  return info.aud === clientId && String(info.email_verified) === 'true' ? (info.email ?? '').toLowerCase() : '';
}

export async function mcpCaller(request: Request, app: App): Promise<Caller | null> {
  const token = bearer(request);
  if (!token) return null;
  const { mcpToken, mcpClientId, mcpAccounts } = app.config;
  if (mcpToken && (await sameSecret(token, mcpToken))) return { kind: 'operator', name: 'operator token' };
  const person = await authenticate(app.deps, token);
  if (person) return { kind: 'person', person };
  if (!mcpClientId) return null;
  const email = await googleEmail(token, mcpClientId, app.fetch);
  if (!email || !Object.hasOwn(mcpAccounts, email)) return null;
  const linked = mcpAccounts[email] ? await app.deps.people.get(mcpAccounts[email]) : null;
  return linked ? { kind: 'person', person: { id: linked.id, name: linked.name, lang: linked.lang } } : { kind: 'operator', name: email };
}
