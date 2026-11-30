import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNumbers, formatINR, speakDigits } from '../src/numbers.js';

const cases = [
  ['dedh sau rupaye roz', '150 rupaye roz'],
  ['dhai hazaar', '2500'],
  ['pachas hazaar', '50000'],
  ['do hazaar paanch sau', '2500'],
  ['teen sau pachas', '350'],
  ['ek lakh pachas hazaar', '150000'],
  ['sava lakh', '125000'],
  ['1.5 lakh', '150000'],
  ['50,000', '50000'],
  ['1,50,000', '150000'],
  ['50k', '50000'],
  ['डेढ़ सौ रुपये', '150 रुपये'],
  ['१५० रुपये', '150 रुपये'],
  ['do teen din', '2 3 din'], // two numbers, not five
  ['dedh', 'dedh'], // a fraction word alone is not a number
  ['uske saath', 'uske saath'], // "saath" means "with", never 60
];

for (const [input, expected] of cases) {
  test(`numbers: ${input}`, () => assert.equal(normalizeNumbers(input), expected));
}

test('formatINR uses Indian grouping', () => assert.equal(formatINR(150000), '1,50,000'));
test('speakDigits reads digit by digit', () => assert.equal(speakDigits(50000), '5 0 0 0 0'));

import { speakWords } from '../src/numbers.js';
test('speakWords says amounts as words, in Indian places', () => {
  assert.equal(speakWords(2000), 'two thousand');
  assert.equal(speakWords(50000), 'fifty thousand');
  assert.equal(speakWords(500000), 'five lakh');
  assert.equal(speakWords(125000), 'one lakh twenty five thousand');
  assert.equal(speakWords(15), 'fifteen');
  assert.equal(speakWords(2000, 'hi'), 'दो हज़ार');
  assert.equal(speakWords(50000, 'hi'), 'पचास हज़ार');
  assert.equal(speakWords(120000, 'hi'), 'एक लाख बीस हज़ार');
  assert.equal(speakWords(99, 'hi'), 'निन्यानवे');
});
