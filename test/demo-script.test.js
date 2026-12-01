import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { computeExplains } from '../scripts/demo-script.js';

// The demo clips are recordings of these exact sentences. If the app's wording changes, the clips
// no longer match what the screen says: run `node scripts/demo-script.js`, then remake the audio.
const script = JSON.parse(fs.readFileSync(new URL('../web/src/script.json', import.meta.url), 'utf8'));

test('the demo script still matches what the app says to the second person', async () => {
  const got = await computeExplains(script);
  for (const s of script.scenarios) {
    if (s.say.explainClip) assert.equal(s.say.explain, got[s.id].explain, `${s.id}: explanation changed`);
    if (s.amend) assert.equal(s.amend.explain, got[s.id].amendExplain, `${s.id}: amendment explanation changed`);
  }
  assert.equal(got.lawyer.lawyer, 'strong');
  assert.equal(got.lawyer.canSend, false); // until the seller confirms the warning
  assert.match(got.lawyer.explain, /ज़मीन, फ्लैट या वसीयत.*वकील ज़रूरी/); // the buyer hears the warning too
  assert.equal(got.care.open, 0);
});

test('every clip the script names exists next to the page', () => {
  const clips = script.scenarios.flatMap((s) => [s.prior?.clip, s.say.clip, s.say.explainClip, s.amend?.clip, s.amend?.explainClip]).filter(Boolean);
  for (const c of clips) assert.ok(fs.existsSync(new URL(`../public/demo-audio/${c}.wav`, import.meta.url)), `${c}.wav is missing`);
});
