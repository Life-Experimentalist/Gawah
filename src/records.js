// Append-only, hash-chained record store. Each record's hash covers the previous
// hash, so editing or deleting any earlier line is visible. No AI, no database.

import { createHash } from 'node:crypto';
import path from 'node:path';
import { asStorage, fsStorage } from './storage.js';
import { FIRST, bumpFor, diffTerms, nextSemver } from './versioning.js';

export const GENESIS = '0'.repeat(64);

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export const hashRecord = (prevHash, body) =>
  createHash('sha256').update(prevHash).update(canonical(body)).digest('hex');

/**
 * A JSONL file that is created on first write. `new JsonlFile('/path/to/file.jsonl')` for a plain file, or
 * `new JsonlFile(storage, 'records.jsonl')` for any storage (src/storage.js).
 */
export class JsonlFile {
  constructor(fileOrStorage, name) {
    if (typeof fileOrStorage === 'string') {
      this.storage = fsStorage(path.dirname(fileOrStorage));
      this.name = path.basename(fileOrStorage);
    } else {
      this.storage = fileOrStorage;
      this.name = name;
    }
  }
  all() {
    return (this.storage.read(this.name) ?? '')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  }
  add(obj) {
    this.storage.append(this.name, `${JSON.stringify(obj)}\n`);
    return obj;
  }
}

export class RecordStore {
  /** `where` is a folder path or a storage (src/storage.js). */
  constructor(where) {
    this.file = new JsonlFile(asStorage(where), 'records.jsonl');
  }

  all() {
    return this.file.all();
  }

  get(id) {
    return this.all().find((r) => r.id === id) ?? null;
  }

  /** The newest record in the same chain as this one (follows `supersedes` forward). */
  latestOf(id) {
    const rows = this.all();
    let cur = rows.find((r) => r.id === id);
    while (cur) {
      const next = rows.find((r) => r.supersedes === cur.id);
      if (!next) return cur;
      cur = next;
    }
    return null;
  }

  /** Every version of one deal, oldest first. */
  history(id) {
    const rows = this.all();
    const me = rows.find((r) => r.id === id);
    if (!me) return [];
    return rows.filter((r) => (r.chainId ?? r.id) === (me.chainId ?? me.id)).sort((x, y) => x.version - y.version);
  }

  /**
   * body: everything except id, version, chainId, semver, prevHash, hash.
   * There is no update and no delete here, by design. A change is a new record whose
   * `supersedes` names the one it replaces. Only the newest version of a deal can be
   * replaced, and a change that changes nothing is refused.
   */
  append(body, now = new Date()) {
    const rows = this.all();
    const last = rows.at(-1);
    const prevHash = last ? last.hash : GENESIS;
    const id = rows.length + 1;
    let extra = { version: 1, chainId: id, semver: FIRST };
    if (body.supersedes != null) {
      const old = rows.find((r) => r.id === body.supersedes);
      if (!old) throw new Error(`Record #${body.supersedes} does not exist.`);
      const newest = this.latestOf(old.id);
      if (newest.id !== old.id) throw new Error(`Record #${old.id} was already amended by #${newest.id}. Amend the newest version.`);
      const changes = diffTerms(old.terms ?? [], body.terms ?? []);
      const bump = bumpFor(changes);
      if (!bump) throw new Error('Nothing changed, so there is nothing to amend.');
      extra = {
        version: (old.version ?? 1) + 1,
        chainId: old.chainId ?? old.id,
        semver: nextSemver(old.semver, bump),
        bump,
        changes,
      };
    }
    const core = { ...body, id, ...extra, createdAt: now.toISOString() };
    const hash = hashRecord(prevHash, core);
    return this.file.add({ ...core, prevHash, hash });
  }

  /** Recompute every hash. Returns {ok, checked, brokenAt}. */
  verify() {
    let prev = GENESIS;
    const rows = this.all();
    for (const r of rows) {
      const { prevHash, hash, ...core } = r;
      if (prevHash !== prev || hashRecord(prevHash, core) !== hash) {
        return { ok: false, checked: rows.length, brokenAt: r.id };
      }
      prev = hash;
    }
    return { ok: true, checked: rows.length, brokenAt: null };
  }
}
