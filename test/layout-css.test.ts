import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');

test('page width and side padding come from variables the size tiers can change', () => {
  assert.match(css, /--measure:\s*68rem/);
  assert.match(css, /--gutter:\s*1rem/);
  assert.equal(/max-width:\s*68rem/.test(css), false);
});

test('there is a tablet tier, a wide screen tier and a short screen tier', () => {
  assert.match(css, /@media \(min-width: 40rem\) and \(max-width: 59\.99rem\)/);
  assert.match(css, /@media \(min-width: 90rem\)/);
  assert.match(css, /@media \(max-height: 32rem\)/);
  assert.match(css, /@media \(max-width: 22\.5rem\)/);
});

test('hinged screens put each column in its own screen', () => {
  assert.match(css, /@media \(horizontal-viewport-segments: 2\)/);
  assert.match(css, /env\(viewport-segment-width 0 0\)/);
  assert.match(css, /env\(viewport-segment-width 1 0\)/);
  assert.match(css, /@media \(vertical-viewport-segments: 2\)/);
  assert.match(css, /env\(viewport-segment-top 0 1\)/);
});
