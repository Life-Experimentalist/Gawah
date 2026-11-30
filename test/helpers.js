import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JsonlFile, RecordStore } from '../src/records.js';

export function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gawah-'));
}

export function makeDeps(dir = tmpDir()) {
  return {
    dir,
    records: new RecordStore(dir),
    outbox: new JsonlFile(path.join(dir, 'outbox.jsonl')),
    reminders: new JsonlFile(path.join(dir, 'reminders.jsonl')),
    cases: new JsonlFile(path.join(dir, 'cases.jsonl')),
  };
}

export const FIXED = new Date('2026-12-01T10:00:00.000Z');
export const fixedNow = () => FIXED;
