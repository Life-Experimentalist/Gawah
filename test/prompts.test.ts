import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JUDGE_DRAFT_SYSTEM, liveInstruction } from '../src/ai/prompts.ts';
import type { Deal } from '../src/core/types.ts';

const deal: Deal = {
  id: 'd_1', createdAt: '2026-12-04T09:00:00.000Z', updatedAt: '2026-12-04T09:00:00.000Z', inviteCode: 'INVITE99',
  parties: { a: { id: 'p_a', name: 'Krishna', lang: 'hi' } },
  status: 'drafting', consent: {}, statements: [], clips: [], version: 1, approvals: {},
};

test('the prompts record anything people say, not only money deals', () => {
  assert.match(JUDGE_DRAFT_SYSTEM, /ANYTHING TWO OR MORE PEOPLE SAY/);
  const live = liveInstruction(deal, 'a', '2026-12-07');
  assert.match(live, /whatever two or more people want on record/);
  assert.match(live, /never ask for money, a price or a date that nobody mentioned/);
});
