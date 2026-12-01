// Where Gawah keeps its files. Two places, one small interface, all synchronous:
//
//   fsStorage(dir)     plain files in a folder. The default, and what `docker compose up` uses.
//   sqlStorage(sql)    a Durable Object's SQLite database, for the private live rooms on the Worker.
//
// Names are relative paths with "/" ("records.jsonl", "deals/3.json", "audio/<sha>.wav"). Nothing here
// knows what a record or a deal is. Sealed records stay immutable because RecordStore never calls
// anything but `append`; a whole room being wiped when it expires is a different thing from editing a
// record, and only the Worker does it (`wipe`).

import fs from 'node:fs';
import path from 'node:path';

const enc = new TextEncoder();
const dec = new TextDecoder();
const CHUNK = 1_000_000; // a Durable Object row or blob may not exceed 2 MB; stay well under

const safe = (name) => {
  const n = String(name);
  if (!n || n.startsWith('/') || n.split('/').some((p) => p === '..' || p === '')) throw new Error(`Bad storage name: ${n}`);
  return n;
};

export function fsStorage(dir) {
  const full = (name) => path.join(dir, ...safe(name).split('/'));
  return {
    kind: 'fs',
    exists: (name) => fs.existsSync(full(name)),
    read: (name) => (fs.existsSync(full(name)) ? fs.readFileSync(full(name), 'utf8') : null),
    readBytes: (name) => (fs.existsSync(full(name)) ? fs.readFileSync(full(name)) : null),
    write(name, data) { fs.mkdirSync(path.dirname(full(name)), { recursive: true }); fs.writeFileSync(full(name), data); },
    append(name, text) { fs.mkdirSync(path.dirname(full(name)), { recursive: true }); fs.appendFileSync(full(name), text); },
    list(prefix = '') {
      const base = prefix.replace(/\/$/, '');
      const folder = base ? path.join(dir, ...base.split('/')) : dir;
      if (!fs.existsSync(folder)) return [];
      return fs.readdirSync(folder, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => (base ? `${base}/${e.name}` : e.name));
    },
    bytes() {
      let total = 0;
      const walk = (d) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else total += fs.statSync(p).size; } };
      walk(dir);
      return total;
    },
  };
}

/**
 * `sql` is a Durable Object's `ctx.storage.sql`: exec(query, ...bindings) returning a cursor with toArray().
 * A file is a list of parts, so a long recording is several rows and a JSONL file grows by one row per line.
 */
export function sqlStorage(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS parts (name TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (name, part))');
  const rows = (q, ...b) => sql.exec(q, ...b).toArray();
  const asBuf = (v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v instanceof Uint8Array ? v : new Uint8Array(v));
  const join = (name) => {
    const parts = rows('SELECT data FROM parts WHERE name = ? ORDER BY part', safe(name));
    if (!parts.length) return null;
    const bufs = parts.map((r) => asBuf(r.data));
    const out = new Uint8Array(bufs.reduce((n, b) => n + b.length, 0));
    let at = 0;
    for (const b of bufs) { out.set(b, at); at += b.length; }
    return out;
  };
  const toBytes = (data) => (typeof data === 'string' ? enc.encode(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  return {
    kind: 'sql',
    exists: (name) => rows('SELECT 1 AS x FROM parts WHERE name = ? LIMIT 1', safe(name)).length > 0,
    read: (name) => { const b = join(name); return b ? dec.decode(b) : null; },
    readBytes: (name) => { const b = join(name); return b ? Buffer.from(b) : null; },
    write(name, data) {
      safe(name);
      const bytes = toBytes(data);
      sql.exec('DELETE FROM parts WHERE name = ?', name);
      for (let i = 0, p = 0; i < Math.max(bytes.length, 1); i += CHUNK, p++) sql.exec('INSERT INTO parts (name, part, data) VALUES (?, ?, ?)', name, p, bytes.slice(i, i + CHUNK));
    },
    append(name, text) {
      safe(name);
      const next = rows('SELECT COALESCE(MAX(part), -1) + 1 AS n FROM parts WHERE name = ?', name)[0].n;
      sql.exec('INSERT INTO parts (name, part, data) VALUES (?, ?, ?)', name, next, enc.encode(text));
    },
    list(prefix = '') {
      const base = prefix.replace(/\/$/, '');
      const like = base ? `${base.replace(/[%_\\]/g, '\\$&')}/%` : '%';
      return rows("SELECT DISTINCT name FROM parts WHERE name LIKE ? ESCAPE '\\' ORDER BY name", like)
        .map((r) => r.name)
        .filter((n) => !n.slice(base ? base.length + 1 : 0).includes('/'));
    },
    bytes: () => rows('SELECT COALESCE(SUM(LENGTH(data)), 0) AS n FROM parts')[0].n,
    /** Drop everything. Used only when a private room expires. */
    wipe: () => { sql.exec('DELETE FROM parts'); },
  };
}

/** A folder path or a storage object, as one storage. */
export const asStorage = (x) => (typeof x === 'string' ? fsStorage(x) : x);
