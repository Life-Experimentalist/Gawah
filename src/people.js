// Who is on the app. No login: each phone registers once and keeps a secret key.
//
// The QR code carries only a person's public id. Scanning it links the two people. The secret key
// never leaves the phone that made it, so knowing someone's id lets you connect to them but not
// act as them. This is a device key, not an identity check: it does not prove who a person is.

import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const sha = (s) => createHash('sha256').update(s).digest('hex');
import { LANGS, DEFAULT_LANG } from './langs.js';

export class PeopleStore {
  constructor(dir) {
    this.file = path.join(dir, 'people.json');
    this.db = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : { people: {}, links: [] };
  }
  #save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.db));
  }
  register({ name, lang }) {
    const n = String(name ?? '').trim().slice(0, 40);
    if (!n) throw new Error('Tell us your name.');
    const id = randomBytes(6).toString('base64url');
    const key = randomBytes(18).toString('base64url');
    this.db.people[id] = { id, name: n, lang: LANGS.includes(lang) ? lang : DEFAULT_LANG, keyHash: sha(key), createdAt: new Date().toISOString() };
    this.#save();
    return { person: this.publicOf(id), key };
  }
  /** The person behind a key, or null. */
  auth(id, key) {
    const p = this.db.people[id];
    return p && key && p.keyHash === sha(String(key)) ? p : null;
  }
  publicOf(id) {
    const p = this.db.people[id];
    return p ? { id: p.id, name: p.name, lang: p.lang } : null;
  }
  update(id, { name, lang }) {
    const p = this.db.people[id];
    if (name != null && String(name).trim()) p.name = String(name).trim().slice(0, 40);
    if (LANGS.includes(lang)) p.lang = lang;
    this.#save();
    return this.publicOf(id);
  }
  linked(a, b) {
    return this.db.links.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  }
  link(a, b) {
    if (a === b) throw new Error('You cannot connect to yourself.');
    if (!this.db.people[b]) throw Object.assign(new Error('That code is not valid.'), { status: 404 });
    if (!this.linked(a, b)) {
      this.db.links.push([a, b]);
      this.#save();
    }
    return this.publicOf(b);
  }
  contacts(id) {
    return this.db.links.filter((l) => l.includes(id)).map(([x, y]) => this.publicOf(x === id ? y : x));
  }
}
