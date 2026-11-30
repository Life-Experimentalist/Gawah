// Extraction accuracy on the scripted deals in test/fixtures/deals.json.
// Runs the 20 scripted deals through the extraction rules and reports accuracy. Run: npm run eval
// Caveat: these fixtures were written by hand and the rules were adjusted after the
// first run, so 100% here is a regression guard, not an independent accuracy figure.
// A deal passes only if every expected term is found with the expected fields and
// there are no extra terms. The fixtures are written by hand; add real recordings'
// transcripts here as they come in, and report the number as measured.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractTerms } from '../src/extract.js';

export const deals = JSON.parse(fs.readFileSync(new URL('../test/fixtures/deals.json', import.meta.url), 'utf8'));

const matches = (term, want) => Object.entries(want).every(([k, v]) => term[k] === v);

export function judge(deal) {
  const got = extractTerms(deal.say).terms;
  const left = [...got];
  for (const want of deal.expect) {
    const i = left.findIndex((t) => matches(t, want));
    if (i < 0) return { ok: false, got };
    left.splice(i, 1);
  }
  return { ok: left.length === 0, got };
}

function main() {
let pass = 0;
for (const d of deals) {
  const r = judge(d);
  if (r.ok) pass++;
  else console.log(`FAIL  "${d.say}"\n      expected ${JSON.stringify(d.expect)}\n      got      ${JSON.stringify(r.got.map(({ source, confidence, ...t }) => t))}`);
}
console.log(`${pass}/${deals.length} scripted deals extracted exactly (${Math.round((100 * pass) / deals.length)}%).`);
process.exitCode = pass === deals.length ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
