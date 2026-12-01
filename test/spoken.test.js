import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSpoken } from '../src/spoken.js';

test('a script that belongs to one language settles the language', () => {
  assert.equal(detectSpoken('నేను మీరాకు 5000 ఇస్తాను').lang, 'te');
  assert.equal(detectSpoken('நான் மீராவுக்கு 5000 தருவேன்').lang, 'ta');
  assert.equal(detectSpoken('আমি মীরাকে 5000 দেব').lang, 'bn');
});

test('Devanagari and Latin do not settle a language; the rule does not guess', () => {
  assert.deepEqual(detectSpoken('मैं मीरा को 5000 दूँगा'), { lang: null, script: 'Devanagari', mixed: false });
  const roman = detectSpoken('Main Meera ko 5000 dunga');
  assert.equal(roman.lang, null);
  assert.equal(roman.script, 'Latin');
});

test('two scripts in one sentence are reported as mixed', () => {
  const m = detectSpoken('मैं Meera को five thousand दूँगा');
  assert.equal(m.mixed, true);
});

test('no letters gives nothing', () => {
  assert.deepEqual(detectSpoken('5000'), { lang: null, script: null, mixed: false });
  assert.deepEqual(detectSpoken(''), { lang: null, script: null, mixed: false });
});
