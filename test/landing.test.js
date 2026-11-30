import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LEVELS, buildChecklist } from '../src/checklist.js';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
const landing = read('web/src/Landing.jsx');

test('the front page takes its sample sentence from the demo script instead of copying it', () => {
  assert.match(landing, /from '\.\/script\.json'/);
  // The only Devanagari written by hand is the wordmark.
  assert.doesNotMatch(landing.replaceAll('गवाह', ''), /[ऀ-ॿ]/);
});

test('the front page never claims legal standing and says it is not a contract', () => {
  assert.match(landing, /not a legal contract/);
  assert.doesNotMatch(landing, /legally binding|court[- ]ready|guarantee|100%|accurate/i);
});

test('the sample on the front page is labelled as a sample', () => {
  assert.match(landing, /Sample record/);
  assert.match(landing, /made-up example/i);
});

// A deal that has an amount, material and wages, so every conditional question applies.
const every = [{ amount: 2000 }, { kind: 'material' }, { kind: 'wage' }];

test('the question table on the front page matches the checklist levels', () => {
  const m = [...landing.matchAll(/\['([A-Z][^']+)', '(casual|standard|important)'(?:, '[^']+')?\]/g)];
  assert.ok(m.length >= 9);
  for (const level of LEVELS) {
    const onPage = m.filter(([, , from]) => LEVELS.indexOf(from) <= LEVELS.indexOf(level)).length;
    assert.equal(onPage, buildChecklist({ level, terms: every }).length, `${level}: page lists ${onPage}`);
  }
});

test('the router sends / to the front page and /stage (or old story links) to the stage', () => {
  const main = read('web/src/main.jsx');
  assert.match(main, /path === '\/stage' \|\| legacyStage/);
  assert.match(main, /\['s', 'auto', 'pace'\]/);
  assert.match(main, /return <Landing \/>/);
});
