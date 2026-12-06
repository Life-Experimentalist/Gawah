// Everything held in memory: for tests and a laptop. A restart forgets it all.

import type { ActivityRepo, BlobStore, DealRepo, LedgerRepo, Notifier, PeopleRepo } from '../core/ports.ts';
import type { ActivityEntry, Deal, Person, SealedRecord } from '../core/types.ts';

export interface Store {
  people: PeopleRepo;
  deals: DealRepo;
  activity: ActivityRepo;
  ledger: LedgerRepo;
  blobs: BlobStore;
  notifier: Notifier;
}

export function createMemoryStore(): Store {
  const people = new Map<string, Person>();
  const deals = new Map<string, { value: Deal; rev: number }>();
  const activity: ActivityEntry[] = [];
  const records: SealedRecord[] = [];
  const blobs = new Map<string, { bytes: Uint8Array; mime: string }>();
  // Callers get copies, so nothing stored changes behind the repository's back.
  const copy = <T>(value: T): T => structuredClone(value);

  return {
    people: {
      async create(person) { people.set(person.id, copy(person)); },
      async get(id) { return copy(people.get(id) ?? null); },
      async findByCode(codeHash) { return copy([...people.values()].find((p) => p.codeHash === codeHash) ?? null); },
    },
    deals: {
      async create(deal) { deals.set(deal.id, { value: copy(deal), rev: 1 }); },
      async get(id) {
        const found = deals.get(id);
        return found ? { value: copy(found.value), rev: String(found.rev) } : null;
      },
      async replace(deal, rev) {
        const found = deals.get(deal.id);
        if (!found || String(found.rev) !== rev) return false;
        deals.set(deal.id, { value: copy(deal), rev: found.rev + 1 });
        return true;
      },
      async listFor(personId) {
        return copy([...deals.values()].map((d) => d.value).filter((d) => d.parties.a.id === personId || d.parties.b?.id === personId));
      },
      async findByInvite(code) {
        return copy([...deals.values()].find((d) => d.value.inviteCode === code)?.value ?? null);
      },
    },
    activity: {
      async add(entry) { activity.push(copy(entry)); },
      async list(dealId) { return copy(activity.filter((e) => e.dealId === dealId)); },
    },
    ledger: {
      async head() {
        const last = records.at(-1);
        return last ? { seq: last.seq, hash: last.hash } : null;
      },
      async append(record) {
        if (records.some((r) => r.body.dealId === record.body.dealId)) return 'already_sealed';
        if (record.seq !== records.length + 1) return 'seq_taken';
        records.push(copy(record));
        return 'appended';
      },
      async byDeal(dealId) { return copy(records.find((r) => r.body.dealId === dealId) ?? null); },
      async all() { return copy(records); },
    },
    blobs: {
      async put(key, bytes, mime) { if (!blobs.has(key)) blobs.set(key, { bytes: bytes.slice(), mime }); },
      async get(key) {
        const found = blobs.get(key);
        return found ? { bytes: found.bytes.slice(), mime: found.mime } : null;
      },
    },
    // Phones poll. Push comes with a real notifier.
    notifier: { async notify() {} },
  };
}
