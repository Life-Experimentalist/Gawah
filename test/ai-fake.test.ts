// The scripted stand-ins, and the scoring of scripts/eval.ts run against them.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { report, runEval } from '../scripts/eval.ts';
import type { EvalCase } from '../scripts/eval.ts';
import { createFakeAi, createFakeLiveTokens, FAKE_YES } from '../src/ai/fake.ts';
import { AiUnavailable } from '../src/core/ports.ts';
import type { CheckReplyInput } from '../src/core/ports.ts';
import type { Terms } from '../src/core/types.ts';

const terms: Terms = {
  title: 'Loan', kind: 'loan', payments: [{ from: 'b', to: 'a', rupees: 500, what: 'loan' }], obligations: [], conditions: [],
};
const parties = { a: { id: 'p_a', name: 'Asha', lang: 'hi' } };
const replyInput: CheckReplyInput = { terms, parties, side: 'b', lawyer: { level: 'none', reasons: [] }, readback: '', text: '' };

test('the fake accepts only its listed words as a yes', async () => {
  const ai = createFakeAi();
  for (const text of [...FAKE_YES, ' Yes. ', 'OK!']) {
    assert.equal((await ai.checkReply({ ...replyInput, text })).value.decision, 'yes', text);
  }
  for (const text of ['', 'yes but later', 'no', 'haan lekin']) {
    assert.equal((await ai.checkReply({ ...replyInput, text })).value.decision, 'unclear', text);
  }
});

test('every fake result says it is fake, and untranslated text says so', async () => {
  const ai = createFakeAi();
  const draft = await ai.assess({ terms, parties, statements: [], audio: [], earlier: [], today: '2026-12-04' });
  const summaries = await ai.summarise({ terms, parties, langs: ['hi', 'te'] });
  const brief = await ai.brief({ terms, parties, statements: [], lawyer: { level: 'none', reasons: [] }, lang: 'hi' });
  for (const result of [draft, summaries, brief]) assert.equal(result.use.fake, true);
  assert.deepEqual(summaries.value.map((s) => s.lang), ['hi', 'te']);
  assert.match(summaries.value[0]!.lines[0]!, /^\[not translated\].*500/);
  assert.match(brief.value, /fake brief/);
});

test('fake answers can be overridden, including an outage', async () => {
  const ai = createFakeAi({
    assess: () => ({ strictness: 'important' }),
    checkReply: () => { throw new AiUnavailable('down'); },
  });
  const draft = await ai.assess({ terms, parties, statements: [], audio: [], earlier: [], today: '2026-12-04' });
  assert.equal(draft.value.strictness, 'important');
  assert.equal(draft.value.allowed, true);
  await assert.rejects(ai.checkReply(replyInput), AiUnavailable);
});

test('the fake Live session holds no token', async () => {
  const session = await createFakeLiveTokens({ now: () => new Date('2026-12-04T10:00:00.000Z') }).mint({
    side: 'a',
    deal: {
      id: 'd_1', createdAt: '', updatedAt: '', inviteCode: 'x', parties, status: 'drafting',
      consent: {}, statements: [], clips: [], version: 0, approvals: {},
    },
  });
  assert.deepEqual([session.provider, session.token, session.url], ['fake', '', '']);
  assert.equal(session.expiresAt, '2026-12-04T10:15:00.000Z');
});

const use = { task: 'judge-draft' as const, model: 'stub', ms: 0, inputTokens: 3, outputTokens: 2, inputAudioTokens: 0, outputAudioTokens: 0, fake: true };

test('the eval counts false alarms, caught changes, skipped and unanswered cases apart', async () => {
  const ai = createFakeAi({
    assess: ({ terms }) => (terms.payments[0]?.rupees === 500 ? {} : { issues: [{ kind: 'not_said', field: 'x', why: 'y', ask: 'z' }] }),
    checkReply: ({ readback }) => ({ readbackComplete: readback.includes('12000') }),
  });
  const cases: EvalCase[] = [
    { id: 'right', say: 'a', expect: { rupees: [500] } },
    { id: 'mismatch', say: 'a', expect: { rupees: [700] } },
    { id: 'broken', say: 'boom', expect: { rupees: [500] } },
    { id: 'gap', say: 'a', expect: { rupees: [500], asks: true } },
    { id: 'reply', readback: true, reply: 'haan', expect: { decision: 'yes' } },
  ];
  const lines: string[] = [];
  const tally = await runEval(cases, {
    ai,
    today: '2026-12-04',
    log: (line) => lines.push(line),
    extract: async (say) => {
      if (say === 'boom') throw new AiUnavailable('no answer');
      return { value: terms, use };
    },
  });
  const score = (metric: string) => tally.scores.get(metric);
  assert.deepEqual(score('extraction (eval stand-in): amounts'), { pass: 2, total: 3 });
  assert.deepEqual(score('judge, right terms: no question at all'), { pass: 1, total: 1 });
  // The Judge asked nothing about a talk that left something out.
  assert.deepEqual(score('judge: unsaid detail asked about'), { pass: 0, total: 1 });
  assert.deepEqual(score('judge, changed amount: caught as not said'), { pass: 2, total: 2 });
  assert.deepEqual(score('reply: decision'), { pass: 1, total: 1 });
  assert.deepEqual(score('reply: altered read-back noticed'), { pass: 1, total: 1 });
  assert.equal(tally.skipped, 1);
  assert.equal(tally.noAnswer, 1);
  assert.ok(lines.some((line) => line.startsWith('FAIL mismatch')));
  // A line per finished case, passed or not, so a slow run shows where it is.
  assert.deepEqual(
    lines.filter((line) => line.startsWith('done ')).map((line) => line.replace(/, \d+ s\)$/, ')')),
    ['done right (1/5)', 'done mismatch (2/5)', 'done broken (3/5)', 'done gap (4/5)', 'done reply (5/5)'],
  );
  assert.ok(report(tally).some((line) => line.includes('No audio')));
  assert.ok(report(tally).some((line) => line.startsWith('answered by stub: ')));
});

test('the eval can walk every case in eval/cases.json', async () => {
  const cases = JSON.parse(readFileSync(new URL('../eval/cases.json', import.meta.url), 'utf8')) as EvalCase[];
  const tally = await runEval(cases, { ai: createFakeAi(), today: '2026-12-04', log: () => {}, extract: async () => ({ value: terms, use }) });
  assert.equal(tally.noAnswer, 0);
  assert.ok(tally.scores.has('judge: unlawful deal refused'));
  assert.ok(tally.scores.has('judge: missing detail asked for'));
  assert.ok(tally.scores.has('judge: added condition caught as not said'));
  assert.ok(tally.scores.has('judge: lawyer level'));
});
