#!/usr/bin/env node
// Make a private live-room code for the Worker. A room is a separate, short-lived copy of Gawah where real
// voices can be recorded; only people who have the link can use it, and it deletes itself.
//
//   node scripts/make-room.js            print a new code and its link
//   node scripts/make-room.js --list     read .secrets/rooms.txt and print the secret value to set
//
// Codes are kept in .secrets/rooms.txt (one per line, never committed). The Worker only opens a room whose
// code is in its LIVE_ROOMS secret, which you set from that file:
//
//   node scripts/make-room.js --list | npx wrangler secret put LIVE_ROOMS   (run inside worker/)

import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../.secrets/rooms.txt', import.meta.url));
const base = process.env.GAWAH_URL ?? 'https://gawah.vkrishna04.me';
const read = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean) : []);

if (process.argv.includes('--list')) {
  process.stdout.write(read().join(','));
} else {
  const code = randomBytes(18).toString('base64url');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${code}\n`);
  console.log(`Room code saved to .secrets/rooms.txt (never commit it).\n\nLink for both people:\n  ${base}/app?room=${code}\n\nNow update the Worker's secret so it opens this room:\n  cd worker && node ../scripts/make-room.js --list | npx wrangler secret put LIVE_ROOMS\n\nThe room deletes itself after 7 days. Only record people who agree to it.`);
}
