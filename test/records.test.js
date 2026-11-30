import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RecordStore, GENESIS } from '../src/records.js';
import { balance } from '../src/ledger.js';
import { tmpDir } from './helpers.js';

const body = (amount) => ({
  status: 'complete',
  parties: [{ name: 'Ramesh', lang: 'hi' }, { name: 'Meera', lang: 'en' }],
  terms: [{ kind: 'credit', amount }],
});

test('records chain their hashes and verify', () => {
  const store = new RecordStore(tmpDir());
  const a = store.append(body(100));
  const b = store.append(body(200));
  assert.equal(a.prevHash, GENESIS);
  assert.equal(b.prevHash, a.hash);
  assert.deepEqual(store.verify(), { ok: true, checked: 2, brokenAt: null });
});

test('editing an earlier record is detected', () => {
  const dir = tmpDir();
  const store = new RecordStore(dir);
  store.append(body(100));
  store.append(body(200));
  const file = path.join(dir, 'records.jsonl');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"amount":100', '"amount":999'));
  const v = store.verify();
  assert.equal(v.ok, false);
  assert.equal(v.brokenAt, 1);
});

test('deleting a record is detected', () => {
  const dir = tmpDir();
  const store = new RecordStore(dir);
  store.append(body(100));
  store.append(body(200));
  store.append(body(300));
  const file = path.join(dir, 'records.jsonl');
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  fs.writeFileSync(file, `${lines[0]}\n${lines[2]}\n`);
  assert.equal(store.verify().ok, false);
});

test('a correction becomes a new version and the original stays', () => {
  const store = new RecordStore(tmpDir());
  const a = store.append(body(100));
  const b = store.append({ ...body(150), supersedes: a.id });
  assert.equal(b.version, 2);
  assert.equal(store.all().length, 2);
});

test('balance: days x rate + materials - advances, with sources', () => {
  const store = new RecordStore(tmpDir());
  const rec = (terms) => store.append({ status: 'complete', parties: [{ name: 'Ramesh' }, { name: 'Meera' }], terms });
  rec([{ kind: 'daily_rate', amount: 150 }, { kind: 'advance', amount: 2000 }]); // 1
  rec([{ kind: 'days_worked', daysWorked: 10 }]); // 2
  rec([{ kind: 'material', amount: 500, quantity: 5, unit: 'bori' }]); // 3
  store.append({ status: 'partial', parties: [{ name: 'Ramesh' }, { name: 'Meera' }], terms: [{ kind: 'days_worked', daysWorked: 99 }] }); // not counted

  const b = balance(store.all(), 'Meera', 'Ramesh');
  assert.equal(b.wages, 1500);
  assert.equal(b.due, 1500 + 500 - 2000);
  assert.deepEqual(b.lines.find((l) => l.label === 'days').records, [2]);
});
