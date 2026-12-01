// Checks a Gawah data folder without trusting the app: every seal in the ledger, and every recording
// against the hash that was sealed with it.   Usage: node scripts/verify.js <data folder>
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { RecordStore } from '../src/records.js';

export function verifyFolder(dir) {
  const store = new RecordStore(dir);
  const chain = store.verify();
  const audio = path.join(dir, 'audio');
  const problems = [];
  let checked = 0;
  let absent = 0;
  for (const r of store.all()) {
    for (const e of r.evidence ?? []) {
      const file = ['wav', 'webm'].map((x) => path.join(audio, `${e.sha256}.${x}`)).find((f) => fs.existsSync(f));
      if (!file) { absent += 1; continue; }
      checked += 1;
      if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== e.sha256) problems.push({ record: r.id, sha256: e.sha256, problem: 'file does not match its hash' });
    }
  }
  return { ledger: chain, recordingsChecked: checked, recordingsNotOnThisMachine: absent, problems, ok: chain.ok && !problems.length };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const dir = process.argv[2];
  if (!dir) { console.error('Usage: node scripts/verify.js <data folder>'); process.exit(2); }
  const out = verifyFolder(dir);
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}
