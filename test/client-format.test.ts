import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefBlocks, dateText, rupees, usageOf } from '../src/client/format.ts';
import type { ActivityEntry, ModelUse } from '../src/core/types.ts';

const use = (model: string, fake = false): ModelUse =>
  ({ task: 'judge-draft', model, ms: 1, inputTokens: 1_000_000, outputTokens: 1_000_000, inputAudioTokens: 0, outputAudioTokens: 0, fake });

const entry = (models: ModelUse[], extra: Partial<ActivityEntry> = {}): ActivityEntry =>
  ({ id: 'e', dealId: 'd', at: '2026-12-04T10:00:00Z', actor: 'gawah', via: 'server', action: 'x', ok: true, summary: '', ms: 1, human: false, models, ...extra });

test('rupees use Indian grouping and dates keep their day', () => {
  assert.equal(rupees(1800000), '₹18,00,000');
  assert.equal(dateText('2027-01-18', 'en'), '18 January 2027');
  assert.equal(dateText('soon', 'en'), 'soon');
});

test('cost is estimated only when every model call is real and priced', () => {
  assert.equal(usageOf([entry([use('gemini-3.8-flash')])]).usd, 4.5);
  const live = { ...use('models/gemini-3.8-live'), inputAudioTokens: 1_000_000, outputAudioTokens: 1_000_000 };
  assert.equal(usageOf([entry([live])]).usd, 15);
  assert.equal(usageOf([entry([use('gemini-3.8-flash')], { at: '2027-02-01T00:00:00Z' })]).usd, 9);
  assert.equal(usageOf([entry([use('gemini-3.8-flash'), use('fake', true)])]).usd, null);
  assert.equal(usageOf([entry([use('something-else')])]).usd, null);
  assert.equal(usageOf([]).usd, null);
});

test('steps and reply times are totalled', () => {
  const usage = usageOf([entry([], { human: true }), entry([], { replyMs: 900 }), entry([], { replyMs: 400 }), entry([], { replyMs: 700 })]);
  assert.deepEqual([usage.human, usage.automatic, usage.replyMs, usage.modelCalls], [1, 3, 700, 0]);
});

test('a scripted stand-in is not counted as a model call', () => {
  const usage = usageOf([entry([use('gemini-3.8-flash'), use('fake', true)])]);
  assert.deepEqual([usage.modelCalls, usage.inputTokens, usage.outputTokens], [1, 1_000_000, 1_000_000]);
});

test('the lawyer brief is shown as headings, lists and text, without Markdown marks', () => {
  assert.deepEqual(briefBlocks('# Land sale\n\n## Terms\n\n- **25,00,000** rupees\n- 2 months\n\n> "zameen bech raha hoon"\n1. Is it registered?'), [
    { kind: 'title', text: 'Land sale' },
    { kind: 'heading', text: 'Terms' },
    { kind: 'list', items: ['25,00,000 rupees', '2 months'] },
    { kind: 'text', text: '"zameen bech raha hoon"' },
    { kind: 'text', text: '1. Is it registered?' },
  ]);
});
