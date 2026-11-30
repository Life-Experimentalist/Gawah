import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, mask, parseKeys } from '../scripts/check-keys.js';

test('check-keys: keys are masked and parsed from any separator', () => {
  assert.equal(mask('KEYEXAMPLE000000001234'), 'KEYE…1234');
  assert.deepEqual(parseKeys('a1\nb2, c3;  a1'), ['a1', 'b2', 'c3']);
});

test('check-keys: responses are sorted into ok / invalid / quota / blocked', () => {
  assert.equal(classify(200, {}).verdict, 'ok');
  assert.equal(classify(400, { error: { message: 'API key not valid. Please pass a valid API key.', details: [{ reason: 'API_KEY_INVALID' }] } }).verdict, 'invalid');
  assert.equal(classify(429, { error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } }).verdict, 'quota');
  assert.equal(classify(403, { error: { status: 'PERMISSION_DENIED', message: 'Generative Language API has not been used in project' } }).verdict, 'blocked');
  assert.equal(classify(500, { error: { message: 'oops' } }).verdict, 'error');
});
