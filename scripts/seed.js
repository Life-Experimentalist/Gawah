// Fills the data folder with one worked example so the page is not empty for a demo.
// Usage: npm run seed   (add DATA_DIR=... to write elsewhere)

import { loadConfig } from '../src/config.js';
import { JsonlFile, RecordStore } from '../src/records.js';
import { Session } from '../src/session.js';
import path from 'node:path';

const config = loadConfig();
const deps = {
  records: new RecordStore(config.dataDir),
  outbox: new JsonlFile(path.join(config.dataDir, 'outbox.jsonl')),
  reminders: new JsonlFile(path.join(config.dataDir, 'reminders.jsonl')),
  cases: new JsonlFile(path.join(config.dataDir, 'cases.jsonl')),
};

const s = new Session({
  id: 0,
  parties: [{ name: 'Ramesh', lang: 'hi' }, { name: 'Meera', lang: 'en' }],
  deps,
  policy: config.policy,
});

const script = [
  ['Ramesh', 'Gawah, note karo'],
  ['Ramesh', 'haan'],
  ['Meera', 'yes'],
  ['Ramesh', 'dedh sau rupaye roz, do hazaar advance mila'],
  ['Ramesh', '10 din kaam kiya'],
  ['Ramesh', 'bas'],
  ['Ramesh', 'haan'],
  ['Meera', 'haan'],
];
for (const [who, text] of script) await s.say(who, text);

console.log(`State: ${s.state}. Record #${s.recordId} written to ${config.dataDir}`);
console.log('Chain:', JSON.stringify(deps.records.verify()));
