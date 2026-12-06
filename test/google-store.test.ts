// The Google adapters against a small in-memory imitation of the Firestore and Cloud Storage REST
// endpoints. The imitation follows the documentation; it is not the real service.

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { CHUNK_BYTES } from '../src/adapters/google/firestore.ts';
import { createGoogleStore } from '../src/adapters/google/index.ts';
import type { ActivityEntry, Deal, Person, SealedRecord } from '../src/core/types.ts';

interface Doc { name: string; fields: Record<string, any>; updateTime: string }

function imitation() {
  const docs = new Map<string, Doc>();
  const objects = new Map<string, { bytes: Uint8Array; mime: string }>();
  const calls: { url: string; auth: string }[] = [];
  /** Errors for the next commits or uploads, used up in order. */
  const failures: { http: number; status: string }[] = [];
  let clock = 0;

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const error = (http: number, status: string) => json({ error: { code: http, status, message: status } }, http);
  const plain = (value: any): string | number => (value.integerValue !== undefined ? Number(value.integerValue) : value.stringValue);

  function commit(writes: any[]): Response {
    // All preconditions first: a commit is atomic.
    for (const write of writes) {
      const stored = docs.get(write.update.name);
      const wanted = write.currentDocument;
      if (wanted?.exists === false && stored) return error(409, 'ALREADY_EXISTS');
      if (wanted?.updateTime && !stored) return error(404, 'NOT_FOUND');
      if (wanted?.updateTime && stored!.updateTime !== wanted.updateTime) return error(400, 'FAILED_PRECONDITION');
    }
    clock += 1;
    const updateTime = `2026-12-04T10:00:00.${String(clock).padStart(6, '0')}Z`;
    for (const { update } of writes) {
      assert.ok(JSON.stringify(update.fields.data ?? '').length < 1_400_000, 'a document would pass the 1 MiB limit');
      docs.set(update.name, { name: update.name, fields: update.fields, updateTime });
    }
    return json({ commitTime: updateTime });
  }

  function runQuery(parent: string, query: any): Response {
    const prefix = `${parent}/${query.from[0].collectionId}/`;
    let found = [...docs.values()].filter((d) => d.name.startsWith(prefix) && !d.name.slice(prefix.length).includes('/'));
    const filter = query.where?.fieldFilter;
    if (filter) {
      found = found.filter((d) => {
        const stored = d.fields[filter.field.fieldPath];
        return filter.op === 'EQUAL'
          ? stored?.stringValue === filter.value.stringValue
          : stored?.arrayValue.values.some((v: any) => v.stringValue === filter.value.stringValue);
      });
    }
    const order = query.orderBy?.[0];
    if (order) {
      const of = (d: Doc) => plain(d.fields[order.field.fieldPath]);
      found.sort((x, y) => (of(x) < of(y) ? -1 : 1) * (order.direction === 'ASCENDING' ? 1 : -1));
    }
    if (query.limit) found = found.slice(0, query.limit);
    return json(found.length ? found.map((document) => ({ document })) : [{ readTime: 'now' }]);
  }

  const send = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    calls.push({ url: input, auth: (init.headers as Record<string, string>).authorization! });
    const writing = init.method === 'POST' && !url.pathname.endsWith(':runQuery');
    const fault = writing ? failures.shift() : undefined;
    if (fault) return error(fault.http, fault.status);

    if (url.hostname === 'storage.googleapis.com') {
      if (init.method === 'POST') {
        const name = url.searchParams.get('name')!;
        assert.equal(url.searchParams.get('ifGenerationMatch'), '0');
        if (objects.has(name)) return error(412, 'conditionNotMet');
        objects.set(name, { bytes: init.body as Uint8Array, mime: (init.headers as Record<string, string>)['content-type']! });
        return json({ name });
      }
      const object = objects.get(decodeURIComponent(url.pathname.split('/o/')[1]!));
      return object
        ? new Response(object.bytes as Uint8Array<ArrayBuffer>, { headers: { 'content-type': object.mime } })
        : error(404, 'notFound');
    }

    const path = decodeURIComponent(url.pathname.slice('/v1/'.length));
    if (path.endsWith(':commit')) return commit(JSON.parse(init.body as string).writes);
    if (path.endsWith(':runQuery')) return runQuery(path.slice(0, -':runQuery'.length), JSON.parse(init.body as string).structuredQuery);
    const doc = docs.get(path);
    return doc ? json(doc) : error(404, 'NOT_FOUND');
  }) as typeof fetch;

  const store = createGoogleStore({ project: 'proj', bucket: 'audio', fetch: send, getAccessToken: async () => 'tok' });
  return { store, docs, objects, calls, failures, send };
}

const person: Person = { id: 'p_1', name: 'Krishna', lang: 'hi', keyHash: 'h', createdAt: '2026-12-04T09:00:00.000Z' };

const deal = (id: string, over: Partial<Deal> = {}): Deal => ({
  id, createdAt: '2026-12-04T09:00:00.000Z', updatedAt: '2026-12-04T09:00:00.000Z', inviteCode: `code-${id}`,
  parties: { a: { id: 'p_1', name: 'Krishna', lang: 'hi' } }, status: 'drafting', consent: {}, statements: [], clips: [],
  version: 0, approvals: {}, ...over,
});

const sealed = (seq: number, dealId: string) => ({ seq, prevHash: 'p', hash: `hash-${seq}`, body: { dealId } }) as unknown as SealedRecord;

test('people are stored once and read back', async () => {
  const { store, calls } = imitation();
  await store.people.create(person);
  assert.deepEqual(await store.people.get('p_1'), person);
  assert.equal(await store.people.get('p_none'), null);
  await assert.rejects(store.people.create(person), /ALREADY_EXISTS/);
  assert.ok(calls.every((c) => c.auth === 'Bearer tok'));
  assert.ok(calls[0]!.url.startsWith('https://firestore.googleapis.com/v1/projects/proj/databases/(default)/documents:commit'));
});

test('an id that could name another path never reaches Firestore', async () => {
  const { store, calls } = imitation();
  for (const id of ['', 'a/b', '..', '__x__']) {
    assert.equal(await store.people.get(id), null);
    assert.equal(await store.deals.get(id), null);
    assert.equal(await store.ledger.byDeal(id), null);
    assert.deepEqual(await store.activity.list(id), []);
    await assert.rejects(store.deals.create(deal(id)), /cannot be stored/);
  }
  assert.equal(calls.length, 0);
});

test('replace writes only over the revision that was read', async () => {
  const { store, failures } = imitation();
  await store.deals.create(deal('d_1'));
  const first = (await store.deals.get('d_1'))!;
  assert.equal(await store.deals.replace({ ...first.value, version: 1 }, first.rev), true);
  assert.equal(await store.deals.replace({ ...first.value, version: 9 }, first.rev), false);
  assert.equal((await store.deals.get('d_1'))!.value.version, 1);
  assert.equal(await store.deals.replace(deal('d_gone'), first.rev), false);

  const current = (await store.deals.get('d_1'))!;
  failures.push({ http: 409, status: 'ABORTED' });
  assert.equal(await store.deals.replace(current.value, current.rev), false);
  failures.push({ http: 403, status: 'PERMISSION_DENIED' });
  await assert.rejects(store.deals.replace(current.value, current.rev), /PERMISSION_DENIED/);
});

test('deals are found by either person and by invite code', async () => {
  const { store } = imitation();
  const komal = { id: 'p_2', name: 'Komal', lang: 'te' };
  await store.deals.create(deal('d_z', { createdAt: '2026-12-04T09:00:00.000Z' }));
  await store.deals.create(deal('d_a', { createdAt: '2026-12-04T11:00:00.000Z' }));
  const joined = (await store.deals.get('d_a'))!;
  await store.deals.replace({ ...joined.value, parties: { ...joined.value.parties, b: komal } }, joined.rev);

  assert.deepEqual((await store.deals.listFor('p_1')).map((d) => d.id), ['d_z', 'd_a']);
  assert.deepEqual((await store.deals.listFor('p_2')).map((d) => d.id), ['d_a']);
  assert.deepEqual(await store.deals.listFor('p_3'), []);
  assert.equal((await store.deals.findByInvite('code-d_z'))!.id, 'd_z');
  assert.equal(await store.deals.findByInvite('nope'), null);
});

test('activity comes back oldest first, per deal', async () => {
  const { store } = imitation();
  const entry = (id: string, dealId: string, at: string) => ({ id, dealId, at }) as ActivityEntry;
  await store.activity.add(entry('e_2', 'd_1', '2026-12-04T10:00:02.000Z'));
  await store.activity.add(entry('e_1', 'd_1', '2026-12-04T10:00:01.000Z'));
  await store.activity.add(entry('e_3', 'd_2', '2026-12-04T10:00:00.000Z'));
  assert.deepEqual((await store.activity.list('d_1')).map((e) => e.id), ['e_1', 'e_2']);
});

test('the ledger takes each sequence number and each deal once, in one commit', async () => {
  const { store, docs } = imitation();
  assert.equal(await store.ledger.head(), null);
  assert.deepEqual(await store.ledger.all(), []);
  assert.equal(await store.ledger.append(sealed(1, 'd_1')), 'appended');
  const size = docs.size;
  assert.equal(await store.ledger.append(sealed(1, 'd_2')), 'seq_taken');
  assert.equal(await store.ledger.append(sealed(2, 'd_1')), 'already_sealed');
  assert.equal(await store.ledger.append(sealed(1, 'd_1')), 'already_sealed');
  assert.equal(docs.size, size, 'a refused append writes nothing');
  assert.equal(await store.ledger.byDeal('d_2'), null);

  for (let seq = 2; seq <= 11; seq += 1) assert.equal(await store.ledger.append(sealed(seq, `d_${seq}x`)), 'appended');
  assert.deepEqual(await store.ledger.head(), { seq: 11, hash: 'hash-11' });
  assert.deepEqual((await store.ledger.all()).map((r) => r.seq), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(await store.ledger.byDeal('d_1'), sealed(1, 'd_1'));
  assert.deepEqual(Object.keys(store.ledger).sort(), ['all', 'append', 'byDeal', 'head'], 'append only');
});

test('a contended append is retried, and other failures are never reported as a result', async () => {
  const { store, failures, docs } = imitation();
  const aborted = { http: 409, status: 'ABORTED' };
  failures.push(aborted);
  assert.equal(await store.ledger.append(sealed(1, 'd_1')), 'appended');
  failures.push(aborted, aborted, aborted);
  await assert.rejects(store.ledger.append(sealed(2, 'd_2')), /ABORTED/);
  failures.push({ http: 403, status: 'PERMISSION_DENIED' });
  await assert.rejects(store.ledger.append(sealed(2, 'd_2')), /PERMISSION_DENIED/);
  failures.push({ http: 500, status: 'INTERNAL' });
  await assert.rejects(store.ledger.append(sealed(2, 'd_2')), /INTERNAL/);
  assert.equal([...docs.keys()].filter((name) => name.includes('/ledger_')).length, 2);
});

test('a deal too large for one document is cut into chunks and read back whole', async () => {
  const { store, docs } = imitation();
  // Random text hardly compresses, so this stays above the chunk size after gzip.
  const statements = Array.from({ length: 400 }, (_, i) => ({
    id: `s_${i}`, by: 'a' as const, at: '2026-12-04T09:00:00.000Z', via: 'type' as const, text: randomBytes(3000).toString('base64'),
  }));
  await store.deals.create(deal('d_big', { statements }));
  const main = docs.get('projects/proj/databases/(default)/documents/deals/d_big')!;
  assert.ok(main.fields.chunks.arrayValue.values.length > 1);
  assert.equal(main.fields.data, undefined);
  for (const doc of docs.values()) {
    if (doc.fields.data) assert.ok(Buffer.from(doc.fields.data.bytesValue, 'base64').length <= CHUNK_BYTES);
  }
  const read = (await store.deals.get('d_big'))!;
  assert.deepEqual(read.value.statements, statements);
  assert.equal((await store.deals.findByInvite('code-d_big'))!.id, 'd_big');
  assert.equal(await store.deals.replace({ ...read.value, version: 1 }, read.rev), true);
  assert.equal((await store.deals.get('d_big'))!.value.version, 1);
  assert.deepEqual(await store.activity.list('d_big'), [], 'chunks are not taken for activity');
});

test('audio is written once and read with its type', async () => {
  const { store, objects, failures } = imitation();
  const bytes = new Uint8Array([1, 2, 3, 250]);
  await store.blobs.put('clips/abc', bytes, 'audio/webm');
  await store.blobs.put('clips/abc', bytes, 'audio/webm');
  assert.equal(objects.size, 1);
  assert.deepEqual(await store.blobs.get('clips/abc'), { bytes, mime: 'audio/webm' });
  assert.equal(await store.blobs.get('clips/none'), null);
  failures.push({ http: 403, status: 'forbidden' });
  await assert.rejects(store.blobs.put('clips/def', bytes, 'audio/webm'), /Storing audio failed: HTTP 403/);
});

test('the emulator address is used for Firestore only, without a Google token', async () => {
  const { send, calls } = imitation();
  const store = createGoogleStore({ project: 'proj', bucket: 'audio', fetch: send, getAccessToken: async () => 'tok', emulatorHost: 'localhost:8080' });
  await store.people.create(person);
  await store.blobs.put('k', new Uint8Array([1]), 'audio/wav');
  assert.ok(calls[0]!.url.startsWith('http://localhost:8080/v1/'));
  assert.equal(calls[0]!.auth, 'Bearer owner');
  assert.equal(calls[1]!.auth, 'Bearer tok');
  assert.throws(() => createGoogleStore({ project: '', bucket: 'audio' }), /project and a bucket/);
});
