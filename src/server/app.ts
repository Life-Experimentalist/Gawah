// Wires the core to this host's adapters.

import { createMemoryStore } from '../adapters/memory.ts';
import { createFakeAi, createFakeLiveTokens } from '../ai/fake.ts';
import type { Deps } from '../core/ports.ts';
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

export function createApp(env: Record<string, string | undefined>, fetcher: typeof fetch = fetch): App {
  const config = readConfig(env);
  if (config.ai !== 'fake' || config.store !== 'memory') {
    throw new Error('The Gemini and Google Cloud adapters are not wired in yet. Use AI_PROVIDER=fake and STORE=memory');
  }
  const deps: Deps = {
    ...createMemoryStore(),
    ai: createFakeAi(),
    live: createFakeLiveTokens(),
    now: () => new Date(),
    newId,
  };
  return { config, deps, fetch: fetcher };
}

// One per process, because the memory store lives in it. Kept on globalThis so a dev-server
// reload does not wipe it.
const holder = globalThis as typeof globalThis & { gawah?: App };

export const app = (): App => (holder.gawah ??= createApp(process.env));
