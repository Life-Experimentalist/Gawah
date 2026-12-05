// One-use tokens that let a phone talk to Gemini Live without ever holding an API key. The model,
// the instruction and the tools are locked into the token here, so the phone cannot change what
// the voice agent is. If a locked token cannot be made, this fails: there is no unlocked fallback.

import { AiUnavailable } from '../core/ports.ts';
import type { LiveRequest, LiveTokens } from '../core/ports.ts';
import { describeStatus, describeThrown, postJson } from './http.ts';
import { buildLiveSetup } from './live.ts';
import { liveOpening } from './prompts.ts';
import { indiaDate } from '../core/util.ts';

export const DEFAULT_LIVE_MODEL = 'gemini-3.8-live';
export const DEFAULT_LIVE_VOICE = 'Kore';
/** The socket for ephemeral tokens. The phone adds "?access_token=" and the token. */
export const LIVE_SOCKET_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
const TOKEN_URL = 'https://generativelanguage.googleapis.com/v1beta/auth_tokens';
const SESSION_MS = 15 * 60_000;
const START_WITHIN_MS = 2 * 60_000;

export interface GeminiLiveTokensOptions {
  /** Gemini API keys. The next one is used when a key answers 429 or 503. */
  keys: string[];
  model?: string;
  voice?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => Date;
}

/**
 * The setup fields the token fixes, written the way the official JavaScript SDK writes them: one
 * level deep for an object with content, otherwise the field itself. Fields not named here stay
 * the phone's to set.
 */
export function fieldMask(setup: Record<string, unknown>): string {
  return Object.entries(setup).flatMap(([key, value]) => {
    const inner = value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];
    return inner.length ? inner.map((sub) => `${key}.${sub}`) : [key];
  }).join(',');
}

export function createGeminiLiveTokens(options: GeminiLiveTokensOptions): LiveTokens {
  const keys = options.keys.filter(Boolean);
  if (!keys.length) throw new Error('createGeminiLiveTokens needs at least one API key');
  const model = options.model ?? DEFAULT_LIVE_MODEL;
  const voice = options.voice ?? DEFAULT_LIVE_VOICE;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const send = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  let keyIndex = 0;

  return {
    async mint({ deal, side }: LiveRequest) {
      const at = now();
      const message = buildLiveSetup({ deal, side, model, voice, today: indiaDate(at) });
      // The resumption handle is only known to the phone, so that one field is left open.
      const { sessionResumption: _phoneSets, ...locked } = message.setup as Record<string, unknown>;
      const expiresAt = new Date(at.getTime() + SESSION_MS).toISOString();
      const body = {
        uses: 1,
        expireTime: expiresAt,
        newSessionExpireTime: new Date(at.getTime() + START_WITHIN_MS).toISOString(),
        bidiGenerateContentSetup: locked,
        fieldMask: fieldMask(locked),
      };
      for (let tried = 1; ; tried += 1) {
        let reply;
        try {
          reply = await postJson(send, TOKEN_URL, { 'x-goog-api-key': keys[keyIndex]! }, body, timeoutMs);
        } catch (error) {
          throw new AiUnavailable(`Gemini Live token failed: ${describeThrown(error, timeoutMs, keys)}`);
        }
        const name = (reply.body as { name?: unknown } | undefined)?.name;
        if (reply.status === 200 && typeof name === 'string' && name) {
          const opening = liveOpening(deal, side);
          return { provider: 'gemini', token: name, url: LIVE_SOCKET_URL, model, expiresAt, setup: message, ...(opening ? { opening } : {}) };
        }
        if ((reply.status === 429 || reply.status === 503) && tried < keys.length) {
          keyIndex = (keyIndex + 1) % keys.length;
          continue;
        }
        const why = reply.status === 200 ? 'the answer held no token' : describeStatus(reply, keys);
        throw new AiUnavailable(`Gemini Live token failed: ${why}`);
      }
    },
  };
}
