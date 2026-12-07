// Everything the server reads from the environment, in one place.

import { readGeminiKeys } from '../ai/keys.ts';

export interface Config {
  production: boolean;
  ai: 'gemini' | 'fake';
  store: 'memory' | 'google';
  /** Only read when ai is "gemini". Undefined means the adapter's default. */
  gemini: { keys: string[]; backend: 'developer' | 'vertex'; model?: string; liveModel?: string; voice?: string; location?: string; liveLocation?: string; thinking?: 'low' | 'medium' | 'high' };
  /** Signs the short-lived ticket the phone shows the voice relay. Only read when the backend is "vertex". */
  liveRelaySecret: string;
  /** Only read when store is "google" or the Judge runs on Vertex. */
  google: { project: string; bucket: string; database?: string; emulatorHost?: string };
  /** Asked for at sign-up. In production, sign-up is closed without it. */
  accessCode: string;
  /** A static operator credential for MCP. It can audit the ledger and nothing else. */
  mcpToken: string;
  /** OAuth client id whose Google access tokens MCP accepts. */
  mcpClientId: string;
  /** Google account email to the person it may act for through MCP. "" means audit only. */
  mcpAccounts: Record<string, string>;
}

type Env = Record<string, string | undefined>;

function choice<T extends string>(env: Env, name: string, options: readonly T[], fallback: T): T {
  const value = env[name]?.trim();
  if (!value) return fallback;
  if (!options.includes(value as T)) throw new Error(`${name} must be one of ${options.join(', ')}`);
  return value as T;
}

/** "a@x.com,b@y.com=p_123" */
function accounts(list: string): Record<string, string> {
  const pairs = list.split(',').map((entry) => entry.split('=').map((part) => part.trim()));
  return Object.fromEntries(pairs.filter(([email]) => email).map(([email, person]) => [email.toLowerCase(), person ?? '']));
}

export function readConfig(env: Env): Config {
  // Cloud Run sets K_SERVICE.
  const production = env.NODE_ENV === 'production' || Boolean(env.K_SERVICE);
  const ai = choice(env, 'AI_PROVIDER', ['gemini', 'fake'], production ? 'gemini' : 'fake');
  const set = (name: string) => env[name]?.trim() || undefined;
  return {
    production,
    ai,
    store: choice(env, 'STORE', ['memory', 'google'], production ? 'google' : 'memory'),
    gemini: {
      keys: ai === 'gemini' ? readGeminiKeys(env) : [],
      backend: choice(env, 'GEMINI_BACKEND', ['developer', 'vertex'], 'developer'),
      model: set('GEMINI_MODEL'),
      liveModel: set('GEMINI_LIVE_MODEL'),
      voice: set('GEMINI_LIVE_VOICE'),
      location: set('GOOGLE_CLOUD_LOCATION'),
      liveLocation: set('GEMINI_LIVE_LOCATION'),
      thinking: set('GEMINI_THINKING') ? choice<'low' | 'medium' | 'high'>(env, 'GEMINI_THINKING', ['low', 'medium', 'high'], 'low') : undefined,
    },
    google: {
      project: set('GOOGLE_CLOUD_PROJECT') ?? '',
      bucket: set('AUDIO_BUCKET') ?? '',
      database: set('FIRESTORE_DATABASE'),
      emulatorHost: set('FIRESTORE_EMULATOR_HOST'),
    },
    liveRelaySecret: env.LIVE_RELAY_SECRET?.trim() ?? '',
    accessCode: env.ACCESS_CODE?.trim() ?? '',
    mcpToken: env.MCP_TOKEN?.trim() ?? '',
    mcpClientId: env.MCP_GOOGLE_CLIENT_ID?.trim() ?? '',
    mcpAccounts: accounts(env.MCP_ALLOWED_EMAILS ?? ''),
  };
}
