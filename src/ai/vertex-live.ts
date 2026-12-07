import type { LiveRequest, LiveTokens } from '../core/ports.ts';
import { indiaDate } from '../core/util.ts';
import { buildLiveSetup } from './live.ts';
import { liveOpening } from './prompts.ts';
import { DEFAULT_LIVE_VOICE } from './tokens.ts';

const DEFAULT_MODEL = 'gemini-live-2.5-flash-native-audio';
const SESSION_MS = 15 * 60_000;
const START_WITHIN_MS = 2 * 60_000;
const encoder = new TextEncoder();

export interface VertexLiveTokensOptions {
  project: string;
  location: string;
  relaySecret: string;
  model?: string;
  voice?: string;
  now?: () => Date;
}

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function signature(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

export async function createRelayTicket(secret: string, expiresAt: number): Promise<string> {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const value = `${expiresAt}.${nonce}`;
  return `${value}.${await signature(value, secret)}`;
}

export async function verifyRelayTicket(ticket: string, secret: string, now = Date.now()): Promise<boolean> {
  const match = /^(\d{13})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(ticket);
  if (!match) return false;
  const expiresAt = Number(match[1]);
  if (expiresAt < now || expiresAt > now + START_WITHIN_MS) return false;
  const value = `${match[1]}.${match[2]}`;
  return sameText(match[3]!, await signature(value, secret));
}

export function createVertexLiveTokens(options: VertexLiveTokensOptions): LiveTokens {
  if (!options.project) throw new Error('Vertex Live needs GOOGLE_CLOUD_PROJECT');
  if (!options.location) throw new Error('Vertex Live needs GOOGLE_CLOUD_LOCATION');
  if (!options.relaySecret) throw new Error('Vertex Live needs LIVE_RELAY_SECRET');
  const model = options.model ?? DEFAULT_MODEL;
  const voice = options.voice ?? DEFAULT_LIVE_VOICE;
  const now = options.now ?? (() => new Date());
  const modelPath = `projects/${options.project}/locations/${options.location}/publishers/google/models/${model}`;

  return {
    async mint({ deal, side }: LiveRequest) {
      const at = now();
      const setup = buildLiveSetup({ deal, side, model, voice, today: indiaDate(at) });
      (setup.setup as Record<string, unknown>).model = modelPath;
      const opening = liveOpening(deal, side);
      return {
        provider: 'vertex-relay',
        token: await createRelayTicket(options.relaySecret, at.getTime() + START_WITHIN_MS),
        url: '/api/live/relay',
        model,
        expiresAt: new Date(at.getTime() + SESSION_MS).toISOString(),
        setup,
        ...(opening ? { opening } : {}),
      };
    },
  };
}
