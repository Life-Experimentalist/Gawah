import test from 'node:test';
import assert from 'node:assert/strict';
import { deals, judge } from '../scripts/eval.js';

for (const d of deals) {
  test(`scripted deal: ${d.say}`, () => assert.ok(judge(d).ok));
}
