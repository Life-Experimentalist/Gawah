// One log_step per answer, with its reply time and token use. Usage messages are treated as
// snapshots: only the newest one of a turn is kept, and nothing is added up on the phone.

import type { VoiceApi } from './types.ts';

interface Detail { modality?: string; tokenCount?: number }

export interface UsageMetadata {
  promptTokenCount?: number;
  responseTokenCount?: number;
  thoughtsTokenCount?: number;
  promptTokensDetails?: Detail[];
  responseTokensDetails?: Detail[];
}

const whole = (n: number | undefined): number => Math.max(0, Math.round(n ?? 0));
const audio = (details: Detail[] | undefined): number =>
  whole(details?.filter((d) => d.modality === 'AUDIO').reduce((sum, d) => sum + (d.tokenCount ?? 0), 0));

export function createUsageLog({ dealId, api, model }: { dealId: string; api: VoiceApi; model(): string }) {
  let usage: UsageMetadata | undefined;
  let replyMs: number | undefined;
  /** The turn finished before its usage arrived. */
  let over = false;

  function flush(): void {
    over = false;
    if (!usage && replyMs === undefined) return;
    const args = {
      deal_id: dealId, step: 'Voice reply', model: model(),
      ...(replyMs === undefined ? {} : { reply_ms: whole(replyMs) }),
      ...(usage ? {
        input_tokens: whole(usage.promptTokenCount),
        output_tokens: whole((usage.responseTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)),
        input_audio_tokens: audio(usage.promptTokensDetails),
        output_audio_tokens: audio(usage.responseTokensDetails),
      } : {}),
    };
    usage = undefined;
    replyMs = undefined;
    // A lost measurement is not worth interrupting anybody for.
    api.act('log_step', args).catch(() => {});
  }

  return {
    metadata(next: UsageMetadata): void {
      usage = next;
      if (over) flush();
    },
    /** The agent started a new answer. */
    begin(): void {
      if (over) flush();
    },
    replied(ms: number): void {
      replyMs = ms;
    },
    turnComplete(): void {
      if (usage) flush();
      else over = true;
    },
    flush,
  };
}
