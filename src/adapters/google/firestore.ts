// People, deals, activity and the ledger in Firestore (Native mode) over REST.
//
// Each value is stored as gzipped JSON in a bytes field, next to the few fields that are queried.
// That keeps Firestore's value types out of the way (nested lists, missing fields). A value too
// large for one document (the limit is 1 MiB) is cut into chunk documents under it, written in
// the same commit. Chunks are named by the hash of the whole value and never rewritten with other
// content, so a reader holding an older main document still finds its chunks.

import { gunzipSync, gzipSync } from 'node:zlib';
import type { ActivityRepo, DealRepo, LedgerRepo, PeopleRepo } from '../../core/ports.ts';
import type { ActivityEntry, Deal, Person, SealedRecord } from '../../core/types.ts';
import { sha256 } from '../../core/util.ts';
import { GoogleError, googleError } from './rest.ts';
import type { Call } from './rest.ts';

export const CHUNK_BYTES = 900_000;

type Value =
  | { stringValue: string }
  | { integerValue: string }
  | { bytesValue: string }
  | { arrayValue: { values?: Value[] } };
type Fields = Record<string, Value>;

interface Doc {
  name: string;
  fields: Fields;
  updateTime: string;
}

interface Write {
  update: { name: string; fields: Fields };
  currentDocument?: { exists: boolean } | { updateTime: string };
}

export interface FirestoreOptions {
  project: string;
  database: string;
  call: Call;
  /** "host:port" of a local emulator. */
  emulatorHost?: string;
}

export interface FirestoreRepos {
  people: PeopleRepo;
  deals: DealRepo;
  activity: ActivityRepo;
  ledger: LedgerRepo;
}

const string = (value: string): Value => ({ stringValue: value });
const integer = (value: number): Value => ({ integerValue: String(value) });
const strings = (values: string[]): Value => ({ arrayValue: { values: values.map(string) } });

/** Ids reach document paths from requests, so one that could name another path is never used. */
const usable = (id: string): boolean => Boolean(id) && !id.includes('/') && id !== '.' && id !== '..' && !/^__.*__$/.test(id) && id.length <= 500;

function segment(id: string): string {
  if (!usable(id)) throw new Error('That id cannot be stored');
  return id;
}

const sequenceId = (seq: number): string => String(seq).padStart(12, '0');

export function createFirestore({ project, database, call, emulatorHost }: FirestoreOptions): FirestoreRepos {
  const root = `projects/${project}/databases/${database}/documents`;
  const base = emulatorHost ? `http://${emulatorHost}/v1/` : 'https://firestore.googleapis.com/v1/';
  const urlOf = (name: string) => base + name.split('/').map(encodeURIComponent).join('/');
  const json = { 'content-type': 'application/json' };

  async function read(name: string): Promise<Doc | null> {
    const response = await call(urlOf(name));
    if (response.status === 404) return null;
    if (!response.ok) throw await googleError('Reading from Firestore', response);
    return (await response.json()) as Doc;
  }

  async function commit(writes: Write[]): Promise<void> {
    const response = await call(`${urlOf(root)}:commit`, { method: 'POST', headers: json, body: JSON.stringify({ writes }) });
    if (!response.ok) throw await googleError('Writing to Firestore', response);
  }

  async function query(parent: string, structuredQuery: Record<string, unknown>): Promise<Doc[]> {
    const response = await call(`${urlOf(parent)}:runQuery`, { method: 'POST', headers: json, body: JSON.stringify({ structuredQuery }) });
    if (!response.ok) throw await googleError('Querying Firestore', response);
    return ((await response.json()) as { document?: Doc }[]).flatMap((row) => (row.document ? [row.document] : []));
  }

  /** The writes that store a value: the main document first, then any chunks. */
  async function pack(name: string, value: unknown, index: Fields, currentDocument: Write['currentDocument']): Promise<Write[]> {
    const data = gzipSync(JSON.stringify(value));
    if (data.length <= CHUNK_BYTES) {
      return [{ update: { name, fields: { ...index, data: { bytesValue: data.toString('base64') } } }, currentDocument }];
    }
    const hash = await sha256(data);
    const ids: string[] = [];
    const chunks: Write[] = [];
    for (let at = 0; at < data.length; at += CHUNK_BYTES) {
      const id = `${hash}-${ids.length}`;
      ids.push(id);
      chunks.push({ update: { name: `${name}/chunks/${id}`, fields: { data: { bytesValue: data.subarray(at, at + CHUNK_BYTES).toString('base64') } } } });
    }
    return [{ update: { name, fields: { ...index, chunks: strings(ids) } }, currentDocument }, ...chunks];
  }

  const bytesOf = (doc: Doc): Buffer => Buffer.from((doc.fields.data as { bytesValue: string }).bytesValue, 'base64');

  async function unpack<T>(doc: Doc): Promise<T> {
    let data: Buffer;
    if (doc.fields.data) {
      data = bytesOf(doc);
    } else {
      const ids = (doc.fields.chunks as { arrayValue: { values: { stringValue: string }[] } }).arrayValue.values;
      data = Buffer.concat(await Promise.all(ids.map(async ({ stringValue }) => {
        const chunk = await read(`${doc.name}/chunks/${stringValue}`);
        if (!chunk) throw new Error('A stored value is missing a chunk');
        return bytesOf(chunk);
      })));
    }
    return JSON.parse(gunzipSync(data).toString('utf8')) as T;
  }

  const personName = (id: string) => `${root}/people/${segment(id)}`;
  const dealName = (id: string) => `${root}/deals/${segment(id)}`;
  const sealName = (seq: number) => `${root}/ledger_seq/${sequenceId(seq)}`;
  const sealedDealName = (dealId: string) => `${root}/ledger_deals/${segment(dealId)}`;

  const dealWrites = (deal: Deal, currentDocument: Write['currentDocument']) => pack(dealName(deal.id), deal, {
    inviteCode: string(deal.inviteCode),
    partyIds: strings([deal.parties.a.id, ...(deal.parties.b ? [deal.parties.b.id] : [])]),
  }, currentDocument);

  const where = (field: string, op: 'EQUAL' | 'ARRAY_CONTAINS', value: string) => ({ fieldFilter: { field: { fieldPath: field }, op, value: string(value) } });
  const ordered = (field: string, direction: 'ASCENDING' | 'DESCENDING') => [{ field: { fieldPath: field }, direction }];

  return {
    people: {
      async create(person) {
        await commit(await pack(personName(person.id), person, person.codeHash ? { codeHash: string(person.codeHash) } : {}, { exists: false }));
      },
      async get(id) {
        const doc = usable(id) ? await read(personName(id)) : null;
        return doc ? unpack<Person>(doc) : null;
      },
      async findByCode(codeHash) {
        const [doc] = await query(root, { from: [{ collectionId: 'people' }], where: where('codeHash', 'EQUAL', codeHash), limit: 1 });
        return doc ? unpack<Person>(doc) : null;
      },
    },

    deals: {
      async create(deal) {
        await commit(await dealWrites(deal, { exists: false }));
      },
      async get(id) {
        const doc = usable(id) ? await read(dealName(id)) : null;
        return doc ? { value: await unpack<Deal>(doc), rev: doc.updateTime } : null;
      },
      async replace(deal, rev) {
        try {
          await commit(await dealWrites(deal, { updateTime: rev }));
          return true;
        } catch (error) {
          // The stored document moved on, is gone, or another write held it just then.
          if (error instanceof GoogleError && ['FAILED_PRECONDITION', 'ABORTED', 'NOT_FOUND'].includes(error.status)) return false;
          throw error;
        }
      },
      async listFor(personId) {
        const docs = await query(root, { from: [{ collectionId: 'deals' }], where: where('partyIds', 'ARRAY_CONTAINS', personId) });
        const deals = await Promise.all(docs.map((doc) => unpack<Deal>(doc)));
        // Oldest first, sorted here so that no composite index is needed.
        return deals.sort((x, y) => x.createdAt.localeCompare(y.createdAt));
      },
      async findByInvite(code) {
        const [doc] = await query(root, { from: [{ collectionId: 'deals' }], where: where('inviteCode', 'EQUAL', code), limit: 1 });
        return doc ? unpack<Deal>(doc) : null;
      },
    },

    activity: {
      async add(entry) {
        await commit(await pack(`${dealName(entry.dealId)}/activity/${segment(entry.id)}`, entry, { at: string(entry.at) }, { exists: false }));
      },
      async list(dealId) {
        if (!usable(dealId)) return [];
        const docs = await query(dealName(dealId), { from: [{ collectionId: 'activity' }], orderBy: ordered('at', 'ASCENDING') });
        return Promise.all(docs.map((doc) => unpack<ActivityEntry>(doc)));
      },
    },

    // Append only: every write here requires that the document does not exist yet.
    ledger: {
      async head() {
        const [doc] = await query(root, { from: [{ collectionId: 'ledger_seq' }], orderBy: ordered('seq', 'DESCENDING'), limit: 1 });
        if (!doc) return null;
        return { seq: Number((doc.fields.seq as { integerValue: string }).integerValue), hash: (doc.fields.hash as { stringValue: string }).stringValue };
      },
      async append(record) {
        const writes = [
          ...await pack(sealName(record.seq), record, { seq: integer(record.seq), hash: string(record.hash) }, { exists: false }),
          { update: { name: sealedDealName(record.body.dealId), fields: { seq: integer(record.seq) } }, currentDocument: { exists: false } },
        ];
        for (let attempt = 1; ; attempt += 1) {
          try {
            await commit(writes);
            return 'appended';
          } catch (error) {
            if (!(error instanceof GoogleError)) throw error;
            // A refused commit does not say which of its writes was in the way, so look.
            if (error.status === 'ALREADY_EXISTS') return (await read(sealedDealName(record.body.dealId))) ? 'already_sealed' : 'seq_taken';
            // Two appends at the same moment: nothing was written, so try again.
            if (error.status !== 'ABORTED' || attempt >= 3) throw error;
          }
        }
      },
      async byDeal(dealId) {
        const pointer = usable(dealId) ? await read(sealedDealName(dealId)) : null;
        if (!pointer) return null;
        const doc = await read(sealName(Number((pointer.fields.seq as { integerValue: string }).integerValue)));
        if (!doc) throw new Error('The ledger points at a record that is not there');
        return unpack<SealedRecord>(doc);
      },
      async all() {
        const docs = await query(root, { from: [{ collectionId: 'ledger_seq' }], orderBy: ordered('seq', 'ASCENDING') });
        const records: SealedRecord[] = [];
        for (const doc of docs) records.push(await unpack<SealedRecord>(doc));
        return records;
      },
    },
  };
}
