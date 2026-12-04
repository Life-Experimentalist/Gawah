// The shapes of the voice client. The page uses the first group; the rest are the browser pieces
// that tests replace.

import type { ActionResult, Clip, LiveSession } from '../../core/types.ts';

export interface VoiceApi {
  /** POST /api/agent/act with via "agent". */
  act(name: string, args: Record<string, unknown>): Promise<ActionResult>;
  /** POST /api/deals/:id/clips, audio/wav. */
  uploadClip(wav: Uint8Array): Promise<Clip>;
  /** POST /api/live/token. Called again to reconnect. */
  session(): Promise<LiveSession>;
}

export type VoiceState = 'connecting' | 'listening' | 'speaking' | 'checking' | 'closed';

export interface VoiceEvents {
  state(state: VoiceState): void;
  /** `text` is the whole turn so far. */
  caption(who: 'me' | 'gawah', text: string, done: boolean): void;
  /** Microphone level, 0 to 1. */
  level(level: number): void;
  /** After each tool call the phone relayed or answered. */
  tool(name: string, result: ActionResult): void;
  /** End of the person's speech to first audio back. */
  replyTime(ms: number): void;
  problem(message: string): void;
}

export interface VoiceCall {
  sendText(text: string): Promise<void>;
  stop(): void;
}

export interface VoiceSocket {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  onerror: (() => void) | null;
}

export interface VoiceAudio {
  /** Opens the microphone. `frame` gets mono samples at `rate`; `idle` means playback ran out. */
  open(on: { frame(samples: Float32Array, rate: number): void; idle(): void }): Promise<void>;
  /** Queues model audio, PCM16 mono at 24 kHz, to follow what is already queued. */
  play(pcm: Int16Array): void;
  /** Drops all queued audio at once. */
  flush(): void;
  close(): void;
}

export interface VoiceClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export interface VoiceOptions {
  dealId: string;
  api: VoiceApi;
  events: VoiceEvents;
  socket?: (url: string) => VoiceSocket;
  audio?: VoiceAudio;
  clock?: VoiceClock;
}
