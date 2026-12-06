// A scripted Judge for tests: each test says what the Judge would answer.

import { createMemoryStore } from '../src/adapters/memory.ts';
import type { Ai, Deps } from '../src/core/ports.ts';
import { addClip, createDeal, createPerson, giveConsent, joinDeal } from '../src/core/service.ts';
import type { DraftVerdict, ModelUse, ReplyVerdict, Terms } from '../src/core/types.ts';

export const goodDraft: DraftVerdict = {
  allowed: true, refusal: '', issues: [], strictness: 'standard', lawyer: { level: 'none', reasons: [] }, sameAsDealId: '',
};
export const yes: ReplyVerdict = { decision: 'yes', heard: 'haan, theek hai', readbackComplete: true, acknowledgesLawyer: false, ask: '' };

export const udhaar: Terms = {
  title: 'Stock on credit', kind: 'goods on credit',
  payments: [{ from: 'b', to: 'a', rupees: 18000, what: 'stock', dueDate: '2027-01-18', when: '45 din mein' }],
  obligations: [{ who: 'a', what: 'deliver the stock tomorrow' }],
  conditions: [],
};

const use = (task: ModelUse['task']): ModelUse =>
  ({ task, model: 'test', ms: 1, inputTokens: 10, outputTokens: 5, inputAudioTokens: 0, outputAudioTokens: 0, fake: true });

export function testWorld() {
  const script: { draft: DraftVerdict; reply: ReplyVerdict; fail?: Error } = { draft: goodDraft, reply: yes };
  const calls: { task: string; input: unknown }[] = [];
  const answer = <T>(task: ModelUse['task'], input: unknown, value: T) => {
    calls.push({ task, input });
    if (script.fail) return Promise.reject(script.fail);
    return Promise.resolve({ value: structuredClone(value), use: use(task) });
  };
  const ai: Ai = {
    assess: (input) => answer('judge-draft', input, script.draft),
    checkReply: (input) => answer('judge-reply', input, script.reply),
    summarise: (input) => answer('summary', input, input.langs.map((lang) => ({ lang, title: input.terms.title, lines: ['line'], spoken: `spoken ${lang}` }))),
    brief: (input) => answer('brief', input, '# Brief'),
  };
  let tick = 0;
  let ids = 0;
  const deps: Deps = {
    ...createMemoryStore(),
    ai,
    live: { mint: async () => ({ provider: 'fake', token: '', url: '', model: 'test', expiresAt: '', setup: {} }) },
    now: () => new Date(Date.UTC(2026, 11, 4, 10, 0, 0, (tick += 1))),
    newId: (prefix) => `${prefix}_${(ids += 1).toString().padStart(4, '0')}`,
  };
  return { deps, script, calls };
}

export const wav = (text: string): Uint8Array => new TextEncoder().encode(`RIFF ${text}`);

/** Krishna has started a deal, Komal has joined, and both have agreed to be recorded. */
export async function pair() {
  const world = testWorld();
  const { deps } = world;
  const krishna = (await createPerson(deps, 'Krishna', 'hi')).person;
  const komal = (await createPerson(deps, 'Komal', 'te')).person;
  const started = await createDeal(deps, krishna);
  await joinDeal(deps, komal, started.inviteCode);
  await giveConsent(deps, krishna, started.id);
  await giveConsent(deps, komal, started.id);
  const deal = async () => (await deps.deals.get(started.id))!.value;
  const clip = (who: typeof krishna, text: string) => addClip(deps, who, started.id, wav(text), 'audio/wav');
  return { ...world, krishna, komal, dealId: started.id, deal, clip };
}
