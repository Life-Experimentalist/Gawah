// Money, dates and the running cost of a deal, as the page shows them.

import type { ActivityEntry, Lang, ModelUse } from '../core/types.ts';

export const rupees = (amount: number): string => `₹${new Intl.NumberFormat('en-IN').format(amount)}`;

const locale = (lang: Lang): string => `${lang}-IN`;

/** "2027-01-18" in the reader's language. The date is not shifted by the phone's time zone. */
export function dateText(isoDate: string, lang: Lang): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export const timeText = (at: string, lang: Lang): string =>
  new Intl.DateTimeFormat(locale(lang), { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(new Date(at));

// Paid tier list prices in US dollars per million tokens, read from
// https://aistudio.google.com/docs/pricing on 4 December 2026. 3.8 Flash and 3.6 Flash list the
// same prices and no separate audio price, so audio sent to them is counted at the input price.
interface Price {
  textIn: number;
  audioIn: number;
  textOut: number;
  audioOut: number;
}

function priceOf(model: string, at: string): Price | null {
  const name = model.replace(/^models\//, '');
  if (name === 'gemini-3.8-flash' || name === 'gemini-3.6-flash') {
    const later = at >= '2027-01-01';
    const textIn = later ? 1.5 : 0.75;
    const textOut = later ? 7.5 : 3.75;
    return { textIn, audioIn: textIn, textOut, audioOut: textOut };
  }
  if (name === 'gemini-3.8-live' || name === 'gemini-4-live') return { textIn: 0.75, audioIn: 3, textOut: 4.5, audioOut: 12 };
  return null;
}

/** inputTokens and outputTokens include the audio ones. */
function costOf(use: ModelUse, at: string): number | null {
  const price = priceOf(use.model, at);
  if (!price || use.fake) return null;
  const total =
    (use.inputTokens - use.inputAudioTokens) * price.textIn + use.inputAudioTokens * price.audioIn +
    (use.outputTokens - use.outputAudioTokens) * price.textOut + use.outputAudioTokens * price.audioOut;
  return total / 1_000_000;
}

export interface Usage {
  /** Steps that needed a person, and steps Gawah did alone. */
  human: number;
  automatic: number;
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  /** Estimate at list price. Null when there is nothing real and fully priced to add up. */
  usd: number | null;
  /** Middle voice reply time, or null when none was measured. */
  replyMs: number | null;
}

export function usageOf(activity: ActivityEntry[]): Usage {
  const uses = activity.flatMap((entry) => entry.models.map((use) => ({ use, at: entry.at })));
  // A scripted stand-in is not a model call, so it adds nothing to the counts.
  const real = uses.filter(({ use }) => !use.fake);
  const costs = uses.map(({ use, at }) => costOf(use, at));
  const replies = activity.flatMap((entry) => (entry.replyMs === undefined ? [] : [entry.replyMs])).sort((a, b) => a - b);
  const human = activity.filter((entry) => entry.human).length;
  const sum = (pick: (use: ModelUse) => number) => real.reduce((total, { use }) => total + pick(use), 0);
  return {
    human,
    automatic: activity.length - human,
    modelCalls: real.length,
    inputTokens: sum((use) => use.inputTokens),
    outputTokens: sum((use) => use.outputTokens),
    usd: costs.length && costs.every((c) => c !== null) ? costs.reduce<number>((total, c) => total + c!, 0) : null,
    replyMs: replies.length ? replies[Math.floor(replies.length / 2)] : null,
  };
}

export type Block = { kind: 'title' | 'heading' | 'text'; text: string } | { kind: 'list'; items: string[] };

/** The lawyer brief arrives as light Markdown. This splits it into blocks the page can show. */
export function briefBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of markdown.split('\n')) {
    const line = raw.trim().replaceAll('**', '');
    if (!line) continue;
    const heading = /^(#+)\s+(.*)$/.exec(line);
    const item = /^[-*•]\s+(.*)$/.exec(line);
    if (heading) blocks.push({ kind: heading[1] === '#' ? 'title' : 'heading', text: heading[2]! });
    else if (item) {
      const last = blocks.at(-1);
      if (last?.kind === 'list') last.items.push(item[1]!);
      else blocks.push({ kind: 'list', items: [item[1]!] });
    } else blocks.push({ kind: 'text', text: line.replace(/^>\s*/, '') });
  }
  return blocks;
}
