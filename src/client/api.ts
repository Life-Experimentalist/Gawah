// The page's calls to its own server. The key stays on this phone.

import type { ActionResult, ActivityEntry, Clip, DealView, LiveSession, PersonRef, SealedRecord } from '../core/types.ts';

export interface ServerConfig {
  ai: 'gemini' | 'fake';
  store: 'memory' | 'google';
  accessCodeRequired: boolean;
  signUpOpen: boolean;
}

export interface Session {
  person: PersonRef;
  token: string;
  /** The code that signs this person back in on another phone. Only people who signed up here have one. */
  code?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const KEY = 'gawah.session';

export function readSession(): Session | null {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}

export function writeSession(session: Session | null): void {
  if (session) globalThis.localStorage.setItem(KEY, JSON.stringify(session));
  else globalThis.localStorage.removeItem(KEY);
}

/** A phone whose site data was cleared still holds the sign-in cookie. Ask the server who it is, and keep the answer. */
export async function restoreSession(): Promise<Session | null> {
  const saved = readSession();
  if (saved) return saved;
  try {
    const response = await fetch('/api/me');
    if (!response.ok) return null;
    // The key stays in the cookie, which the page cannot read, so there is no token here.
    const session: Session = { person: ((await response.json()) as { person: PersonRef }).person, token: '' };
    writeSession(session);
    return session;
  } catch {
    return null;
  }
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const token = readSession()?.token;
  const headers = new Headers(init.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError(0, 'offline', 'Could not reach Gawah. Check the connection and try again');
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
  throw new ApiError(response.status, body?.code ?? 'error', body?.message ?? `The server answered ${response.status}`);
}

const get = async <T>(path: string): Promise<T> => (await send(path)).json() as Promise<T>;
const post = async <T>(path: string, body: unknown = {}): Promise<T> =>
  (await send(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<T>;

const deal = (id: string) => `/api/deals/${encodeURIComponent(id)}`;

export const api = {
  config: () => get<ServerConfig>('/api/config'),
  signUp: async (name: string, lang: string, accessCode?: string): Promise<Session> => {
    const { person, token, signInCode } = await post<{ person: PersonRef; token: string; signInCode: string }>('/api/people', { name, lang, accessCode });
    return { person, token, code: signInCode };
  },
  signIn: (code: string) => post<Session>('/api/people/signin', { code }),
  signOut: () => post<{ ok: true }>('/api/people/signout').catch(() => undefined),
  invite: (code: string) => get<{ from: { name: string; lang: string }; taken: boolean }>(`/api/invites/${encodeURIComponent(code)}`),
  join: async (code: string) => (await post<{ deal: DealView }>(`/api/invites/${encodeURIComponent(code)}/join`)).deal,
  deals: async () => (await get<{ deals: DealView[] }>('/api/deals')).deals,
  createDeal: async (withPersonId?: string) => (await post<{ deal: DealView }>('/api/deals', { with: withPersonId })).deal,
  deal: async (id: string) => (await get<{ deal: DealView }>(deal(id))).deal,
  consent: async (id: string) => (await post<{ deal: DealView }>(`${deal(id)}/consent`)).deal,
  activity: async (id: string) => (await get<{ activity: ActivityEntry[] }>(`${deal(id)}/activity`)).activity,
  record: (id: string) => get<{ record: SealedRecord; chain: { ok: boolean; count: number } }>(`${deal(id)}/record`),
  /** `via` says who acted: a button, the keyboard, or the voice agent being relayed. */
  act: (id: string, name: string, args: Record<string, unknown> = {}, via: 'agent' | 'tap' | 'type' = 'tap') =>
    post<ActionResult>('/api/agent/act', { name, args: { ...args, deal_id: id }, via }),
  uploadClip: async (id: string, audio: Uint8Array, mime = 'audio/wav') => {
    const response = await send(`${deal(id)}/clips`, { method: 'POST', headers: { 'content-type': mime }, body: audio as Uint8Array<ArrayBuffer> });
    return ((await response.json()) as { clip: Clip }).clip;
  },
  clip: async (id: string, sha: string) => (await send(`${deal(id)}/clips/${sha}`)).blob(),
  liveSession: async (id: string) => (await post<{ session: LiveSession }>('/api/live/token', { deal_id: id })).session,
};
