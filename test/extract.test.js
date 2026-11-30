import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTerms, parseCorrections, isWake, isYes, isNo, isDone } from '../src/extract.js';
import { findConflicts, mergeClaims } from '../src/conflict.js';
import { checkEscalation } from '../src/escalate.js';

test('trader deal: amount and days from one sentence', () => {
  const { terms } = extractTerms('Main Ramesh ko 50,000 dunga, 30 din mein.');
  assert.equal(terms.length, 1);
  assert.equal(terms[0].kind, 'credit');
  assert.equal(terms[0].amount, 50000);
  assert.equal(terms[0].dueInDays, 30);
});

test('worker line: daily rate plus advance, Hindi number words', () => {
  const { terms } = extractTerms('Meera madam ke ghar ka kaam, dedh sau rupaye roz, do hazaar advance mila');
  assert.deepEqual(
    terms.map((t) => [t.kind, t.amount]),
    [['daily_rate', 150], ['advance', 2000]],
  );
});

test('days worked is not a due date', () => {
  const { terms } = extractTerms('10 din kaam kiya');
  assert.deepEqual(terms.map((t) => [t.kind, t.daysWorked]), [['days_worked', 10]]);
});

test('material with a quantity', () => {
  const { terms } = extractTerms('20 bori cement aaya');
  assert.equal(terms[0].kind, 'material');
  assert.equal(terms[0].quantity, 20);
});

test('a bare small number is flagged, never guessed', () => {
  const { terms, flags } = extractTerms('paanch');
  assert.equal(terms.length, 0);
  assert.equal(flags[0].value, 5);
});

test('"30 din mein" alone is returned as a pending due date', () => {
  const r = extractTerms('30 din mein');
  assert.equal(r.terms.length, 0);
  assert.equal(r.pendingDue, 30);
});

test('corrections: "30 nahi, 45 din"', () => {
  assert.deepEqual(parseCorrections('30 nahi, 45 din'), [{ from: 30, to: 45 }]);
});

test('yes, no, done, wake words', () => {
  assert.ok(isWake('Gawah, note karo'));
  assert.ok(!isWake('mujhe note chahiye'));
  assert.ok(isYes('haan theek hai') && isYes('हाँ'));
  assert.ok(isNo('nahi, 600 tha') && isNo('गलत'));
  assert.ok(isDone('bas') && isDone('ho gaya'));
});

test('conflicts: different amounts for the same deal', () => {
  const claims = {
    A: extractTerms('50,000 dunga').terms,
    B: extractTerms('nahi, 45,000 baat hui thi').terms,
  };
  const c = findConflicts(claims);
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].values, { A: 50000, B: 45000 });
});

test('no conflict when only one side gives a figure', () => {
  const claims = { A: extractTerms('50,000 dunga, 30 din mein').terms, B: extractTerms('haan').terms };
  assert.equal(findConflicts(claims).length, 0);
  assert.equal(mergeClaims(claims)[0].dueInDays, 30);
});

test('escalation: property goes to a human, rent deposit does not', () => {
  const policy = { escalateAbove: 500000 };
  assert.equal(checkEscalation('mera flat bechna hai', [], policy).reason, 'property');
  assert.equal(checkEscalation('flat ka kiraya aur deposit 20000', [], policy).escalate, false);
  assert.equal(checkEscalation('udhar', [{ kind: 'credit', amount: 600000 }], policy).reason, 'high_value');
});
