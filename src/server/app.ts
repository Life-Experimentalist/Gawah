// Wires the core to this host's adapters.

import { createGoogleStore, createMetadataToken } from '../adapters/google/index.ts';
import { createMemoryStore, type Store } from '../adapters/memory.ts';
import { createFakeAi, createFakeLiveTokens } from '../ai/fake.ts';
import { createGeminiAi } from '../ai/gemini.ts';
import { createGeminiLiveTokens } from '../ai/tokens.ts';
import { createVertexLiveTokens } from '../ai/vertex-live.ts';
import type { Ai, Deps, LiveTokens } from '../core/ports.ts';
import { readConfig, type Config } from './config.ts';

export interface App {
  config: Config;
  deps: Deps;
  fetch: typeof fetch;
}

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newId = (prefix: string): string => `${prefix}_${randomHex(prefix === 'k' ? 32 : 16)}`;

function createAiParts({ ai, gemini, google, liveRelaySecret }: Config, fetcher: typeof fetch): { ai: Ai; live: LiveTokens } {
  if (ai === 'fake') return { ai: createFakeAi(), live: createFakeLiveTokens() };
  const { keys, backend, model, liveModel, voice, location, liveLocation, thinking } = gemini;
  const vertex = backend === 'vertex'
    ? { project: google.project, location, getAccessToken: createMetadataToken({ fetch: fetcher }) }
    : {};
  return {
    ai: createGeminiAi({ keys, backend, model, thinkingLevel: thinking, ...vertex, fetch: fetcher }),
    live: backend === 'vertex'
      ? createVertexLiveTokens({
          project: google.project,
          location: liveLocation ?? location ?? 'global',
          relaySecret: liveRelaySecret,
          model: liveModel,
          voice,
        })
      : createGeminiLiveTokens({ keys, model: liveModel, voice, fetch: fetcher }),
  };
}

function createStore({ store, google }: Config, fetcher: typeof fetch): Store {
  return store === 'memory' ? createMemoryStore() : createGoogleStore({ ...google, fetch: fetcher });
}

export function createApp(env: Record<string, string | undefined>, fetcher: typeof fetch = fetch): App {
  const config = readConfig(env);
  const deps: Deps = { ...createStore(config, fetcher), ...createAiParts(config, fetcher), now: () => new Date(), newId };
  return { config, deps, fetch: fetcher };
}

// One per process, because the memory store lives in it. Kept on globalThis so a dev-server
// reload does not wipe it.
const holder = globalThis as typeof globalThis & { gawah?: App };

export const app = (): App => (holder.gawah ??= createApp(process.env));
