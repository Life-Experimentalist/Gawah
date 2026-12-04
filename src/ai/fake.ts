// Scripted stand-ins for the Judge, the Writer and the Live tokens, for tests and for running
// without keys. No model is involved: every ModelUse says fake: true, and the page must never
// present any of this as a model's judgement.
//
// Defaults:
//   assess      allowed, no issues, strictness "standard", lawyer "none"
//   checkReply  "yes" only when the text is exactly one of FAKE_YES, otherwise "unclear"
//   summarise   plain lines built from the terms, marked as not translated
//   brief       a short marked note

import type { Ai, AiResult, AssessInput, BriefInput, CheckReplyInput, LiveRequest, LiveTokens, SummariseInput } from '../core/ports.ts';
import type { DraftVerdict, ModelUse, ReplyVerdict, Summary, Terms, PersonRef } from '../core/types.ts';
import { buildLiveSetup } from './live.ts';
import { indiaDate } from '../core/util.ts';

/** The only texts the fake accepts as a yes (case and a trailing "." or "!" are ignored). */
export const FAKE_YES = ['yes', 'haan', 'avunu', 'ok'];

export interface FakeOverrides {
  /** Fields given here replace the default verdict. Throw AiUnavailable to simulate an outage. */
  assess?: (input: AssessInput) => Partial<DraftVerdict> | Promise<Partial<DraftVerdict>>;
  checkReply?: (input: CheckReplyInput) => Partial<ReplyVerdict> | Promise<Partial<ReplyVerdict>>;
  summarise?: (input: SummariseInput) => Summary[] | Promise<Summary[]>;
  brief?: (input: BriefInput) => string | Promise<string>;
}

const used = (task: ModelUse['task']): ModelUse => ({
  task, model: 'fake', ms: 0, inputTokens: 0, outputTokens: 0, inputAudioTokens: 0, outputAudioTokens: 0, fake: true,
});

const result = <T>(task: ModelUse['task'], value: T): AiResult<T> => ({ value, use: used(task) });

function plainLines(terms: Terms, parties: { a: PersonRef; b?: PersonRef }): string[] {
  const name = (side: 'a' | 'b' | 'both') =>
    side === 'a' ? parties.a.name : side === 'b' ? (parties.b?.name ?? 'the other person') : 'both';
  const timing = (item: { dueDate?: string; when?: string }) => {
    const said = [item.dueDate, item.when].filter(Boolean).join(', ');
    return said ? ` (${said})` : '';
  };
  return [
    ...terms.payments.map((p) => `${name(p.from)} pays ${name(p.to)} Rs ${p.rupees} for ${p.what}${timing(p)}`),
    ...terms.obligations.map((o) => `${name(o.who)}: ${o.what}${timing(o)}`),
    ...terms.conditions.map((c) => `Condition: ${c}`),
  ].map((line) => `[not translated] ${line}`);
}

export function createFakeAi(overrides: FakeOverrides = {}): Ai {
  return {
    async assess(input) {
      const base: DraftVerdict = {
        allowed: true, refusal: '', issues: [], strictness: 'standard', lawyer: { level: 'none', reasons: [] }, sameAsDealId: '',
      };
      return result('judge-draft', { ...base, ...(await overrides.assess?.(input)) });
    },
    async checkReply(input) {
      const said = input.text.trim().toLowerCase().replace(/[.!]+$/, '');
      const yes = FAKE_YES.includes(said);
      const base: ReplyVerdict = {
        decision: yes ? 'yes' : 'unclear', heard: input.text, readbackComplete: true, acknowledgesLawyer: false,
        ask: yes ? '' : 'Please say yes if this is right, or say what to change.',
      };
      return result('judge-reply', { ...base, ...(await overrides.checkReply?.(input)) });
    },
    async summarise(input) {
      if (overrides.summarise) return result('summary', await overrides.summarise(input));
      const lines = plainLines(input.terms, input.parties);
      return result('summary', input.langs.map((lang) => ({
        lang, title: `[not translated] ${input.terms.title}`, lines: [...lines], spoken: lines.join('. '),
      })));
    },
    async brief(input) {
      if (overrides.brief) return result('brief', await overrides.brief(input));
      const lines = plainLines(input.terms, input.parties);
      return result('brief', [`# [fake brief, no model] ${input.terms.title}`, '', ...lines.map((l) => `- ${l}`)].join('\n'));
    },
  };
}

export interface FakeLiveOptions {
  now?: () => Date;
  mint?: LiveTokens['mint'];
}

export function createFakeLiveTokens(options: FakeLiveOptions = {}): LiveTokens {
  const now = options.now ?? (() => new Date());
  return {
    async mint(request: LiveRequest) {
      if (options.mint) return options.mint(request);
      const at = now();
      return {
        provider: 'fake', token: '', url: '', model: 'fake-live',
        expiresAt: new Date(at.getTime() + 15 * 60_000).toISOString(),
        setup: buildLiveSetup({ ...request, model: 'fake-live', voice: 'Kore', today: indiaDate(at) }),
      };
    },
  };
}
