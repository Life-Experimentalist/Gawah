// Who is on the app. No login: each phone registers once and keeps a secret key.
//
// The QR code carries only a person's public id. Scanning it links the two people. The secret key
// never leaves the phone that made it, so knowing someone's id lets you connect to them but not
// act as them. This is a device key, not an identity check: it does not prove who a person is.

import { createHash, randomBytes } from 'node:crypto';

const sha = (s) => createHash('sha256').update(s).digest('hex');
import { isKnownLang, DEFAULT_LANG } from './langs.js';
import { LEVELS } from './checklist.js';
import { asStorage } from './storage.js';

export class PeopleStore {
  /** `where` is a folder path or a storage (src/storage.js). */
  constructor(where) {
    this.storage = asStorage(where);
    const saved = this.storage.read('people.json');
    this.db = saved ? JSON.parse(saved) : { people: {}, links: [] };
    this.db.levels ??= {};
  }
  #save() {
    this.storage.write('people.json', JSON.stringify(this.db));
  }
  register({ name, lang }) {
    const n = String(name ?? '').trim().slice(0, 40);
    if (!n) throw new Error('Tell us your name.');
    const id = randomBytes(6).toString('base64url');
    const key = randomBytes(18).toString('base64url');
    this.db.people[id] = { id, name: n, lang: isKnownLang(lang) ? lang : DEFAULT_LANG, keyHash: sha(key), createdAt: new Date().toISOString() };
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
    if (isKnownLang(lang)) p.lang = lang;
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
  /**
   * Who showed their code. Scanning is `link(scanner, shower)`, so the second one in the pair is the host.
   * The host picks how careful the two of them are (strictness). That is only so one person sets it and the
   * flow stays simple: it does not give the host any say over the terms, and it is not a legal position.
   */
  hostOf(a, b) {
    const l = this.db.links.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
    return l ? l[1] : null;
  }
  /** The level the host chose for this pair, or null if they have not chosen yet. */
  levelFor(a, b) {
    const host = this.hostOf(a, b);
    return host ? this.db.levels[`${host}|${host === a ? b : a}`] ?? null : null;
  }
  setLevel(by, other, level) {
    if (this.hostOf(by, other) !== by) throw Object.assign(new Error('Only the person who showed their code picks how careful to be.'), { status: 403 });
    if (!LEVELS.includes(level)) throw new Error('That level does not exist.');
    this.db.levels[`${by}|${other}`] = level;
    this.#save();
    return level;
  }
  contacts(id) {
    return this.db.links.filter((l) => l.includes(id)).map(([x, y]) => this.publicOf(x === id ? y : x));
  }
}
