import express from 'express';
import { isKnownLang, isMachine, LANGUAGES, ALL_LANGUAGES } from './langs.js';
import { makeLocaliser } from './localise.js';
import { fsStorage } from './storage.js';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { extractTerms } from './extract.js';
import { handleMcp } from './tools.js';
import { LIVE_INSTRUCTION, createLiveToken, liveFunctions } from './live.js';
import { withAssist } from './llm.js';
import { JsonlFile, RecordStore } from './records.js';
import { Session } from './session.js';
import { balance } from './ledger.js';
import { SCHEMES, labelFor } from './versioning.js';
import { PeopleStore } from './people.js';
import { DealStore } from './deal.js';
import { makeProviders } from './providers.js';
import { LEVELS } from './checklist.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));

/** `storage` is where files live (src/storage.js). It defaults to plain files in config.dataDir. */
export function createApp({ config, now = () => new Date(), extractor, fetchImpl, storage } = {}) {
  const dir = storage ?? fsStorage(config.dataDir);
  const deps = {
    records: new RecordStore(dir),
    outbox: new JsonlFile(dir, 'outbox.jsonl'),
    reminders: new JsonlFile(dir, 'reminders.jsonl'),
    cases: new JsonlFile(dir, 'cases.jsonl'),
  };
  const extract = extractor ?? withAssist(extractTerms, { mode: config.aiMode, apiKey: config.geminiApiKey, model: config.geminiModel, fetchImpl });

  // On a public demo copy nobody may spend the owner's provider keys.
  const providers = makeProviders(config.demoOnly && !config.providersInDemo ? { ...config, sttProvider: 'off', llmProvider: 'off', ttsProvider: 'off' } : config, fetchImpl);
  // Live voice spends the owner's key, so it is off on a public demo copy and whenever there is no key.
  const liveAvailable = config.geminiKeys.length > 0 && (!config.demoOnly || config.providersInDemo);
  const people = new PeopleStore(dir);
  const deals = new DealStore({ dir, records: deps.records, people, policy: config.policy, providers, now, demoOnly: config.demoOnly, defaultStrictness: config.defaultStrictness });

  const sessions = new Map();
  const seatsOf = new Map(); // session id -> { name: token } for sessions that asked for seats
  let nextId = 1;
  const MAX_SESSIONS = 500;

  const app = express();
  // Recordings arrive as base64 inside JSON, so those routes take a larger body.
  const small = express.json({ limit: '50kb' });
  const big = express.json({ limit: '40mb' });
  app.use((req, res, next) => (/^\/api\/deals\/\d+\/(statement|approve)$/.test(req.path) ? big : small)(req, res, next));
  app.use(express.static(publicDir));
  // Pages of the single-page app. Everything else under /api is JSON.
  for (const route of ['/app', '/j/:id', '/stage', '/ledger']) {
    app.get(route, (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));
  }

  const scheme = (req) => (SCHEMES.includes(req.query.scheme) ? req.query.scheme : config.versioning);
  const wrap = (fn) => async (req, res) => {
    try {
      res.json(await fn(req, res));
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  };
  const find = (id) => {
    const s = sessions.get(Number(id));
    if (!s) throw Object.assign(new Error('Session not found.'), { status: 404 });
    return s;
  };

  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  // The rules as tools for any assistant (MCP over HTTP). Stateless: no deal, person or key is touched.
  app.post('/mcp', (req, res) => {
    const out = Array.isArray(req.body) ? req.body.map(handleMcp).filter(Boolean) : handleMcp(req.body);
    if (out === null || (Array.isArray(out) && !out.length)) return res.status(202).end();
    res.json(out);
  });
  app.get('/mcp', (req, res) => res.status(405).set('allow', 'POST').json({ error: 'POST JSON-RPC to this address. See docs/interop/openapi.yaml.' }));

  app.get('/api/config', wrap(() => ({ languages: LANGUAGES, allLanguages: ALL_LANGUAGES, aiMode: config.aiMode, policy: config.policy, versioning: config.versioning, demoOnly: config.demoOnly, providers: providers.info(), levels: LEVELS, defaultStrictness: config.defaultStrictness, live: { available: liveAvailable, model: config.geminiLiveModel } })));

  // ---- the phone app: people, deals, audio ----------------------------------------------------
  // A phone sends "Authorization: Bearer <id>.<key>". The key is secret to the phone; the id is public.
  const who = (req) => {
    const [id, key] = String(req.get('authorization') ?? '').replace(/^Bearer\s+/i, '').split('.');
    const p = people.auth(id, key);
    if (!p) throw Object.assign(new Error('Open the app again to sign in on this phone.'), { status: 401 });
    return p.id;
  };
  const b64 = (s) => (typeof s === 'string' && s ? Buffer.from(s, 'base64') : null);
  const seen = (req, d) => deals.view(d, who(req));

  app.post('/api/people', wrap((req) => people.register(req.body ?? {})));
  app.get('/api/people/:id', wrap((req) => {
    const p = people.publicOf(req.params.id);
    if (!p) throw Object.assign(new Error('That code is not valid.'), { status: 404 });
    return { id: p.id, name: p.name, lang: p.lang };
  }));
  app.get('/api/me', wrap((req) => {
    const id = who(req);
    return { person: people.publicOf(id), contacts: people.contacts(id), providers: providers.info() };
  }));
  app.patch('/api/me', wrap((req) => ({ person: people.update(who(req), req.body ?? {}) })));
  app.post('/api/connect', wrap((req) => ({ person: people.link(who(req), String(req.body?.to ?? '')) })));
  app.get('/api/contacts/:id', wrap((req) => {
    const me = who(req);
    if (!people.linked(me, req.params.id)) throw Object.assign(new Error('Scan their code to connect first.'), { status: 403 });
    const lang = people.publicOf(me).lang;
    const host = people.hostOf(me, req.params.id);
    return {
      person: people.publicOf(req.params.id),
      level: { value: people.levelFor(me, req.params.id) ?? config.defaultStrictness, chosen: people.levelFor(me, req.params.id) != null, byMe: host === me, by: people.publicOf(host)?.name ?? null },
      history: deals.history(me, req.params.id, lang, scheme(req)),
      deals: deals.forPerson(me).filter((d) => d.parties.some((p) => p.id === req.params.id) && !['filed', 'cancelled'].includes(d.status)).map((d) => deals.row(d, me)),
    };
  }));
  app.put('/api/contacts/:id/level', wrap((req) => {
    const me = who(req);
    if (!people.linked(me, req.params.id)) throw Object.assign(new Error('Scan their code to connect first.'), { status: 403 });
    return { level: people.setLevel(me, req.params.id, String(req.body?.level ?? '')) };
  }));
  app.post('/api/deals', wrap((req) => {
    const me = who(req);
    const b = req.body ?? {};
    return seen(req, deals.create({ by: me, withId: String(b.with ?? ''), strictness: b.strictness, amends: b.amends ?? null, consent: b.consent, demo: b.demo === true }));
  }));
  app.get('/api/deals', wrap((req) => { const me = who(req); return deals.forPerson(me).map((d) => deals.row(d, me)); }));
  app.get('/api/deals/:id', wrap((req) => { const me = who(req); return deals.view(deals.get(req.params.id, me), me); }));
  // Gawah's own sentences for a person whose language has no fixed wording. Machine-made, labelled, and every
  // number checked by a rule; where the check fails the person gets the English (src/localise.js).
  const localise = makeLocaliser({ providers });
  app.get('/api/deals/:id/localised', wrap(async (req) => {
    const me = who(req);
    const d = deals.get(req.params.id, me);
    const lang = people.publicOf(me).lang;
    if (!isMachine(lang)) return { lang, note: 'fixed' };
    const src = deals.localisable(d, me);
    const keys = ['explain', ...(src.warning ? ['warning', 'ackLabel'] : [])];
    const texts = [...keys.map((k) => src[k]), ...src.questions.map((q) => q.text)];
    const r = await localise(texts, lang);
    const take = (i) => ({ text: r.items[i].text, machine: r.items[i].machine });
    return {
      lang, provider: r.provider, note: r.note,
      ...Object.fromEntries(keys.map((k, i) => [k, take(i)])),
      questions: Object.fromEntries(src.questions.map((q, j) => [q.id, take(keys.length + j)])),
    };
  }));
  // A one-use token for the browser's Live voice socket, with the rules as tools. The key never leaves the server.
  app.post('/api/live/token', wrap(async (req) => {
    who(req);
    if (!liveAvailable) throw Object.assign(new Error(config.demoOnly ? 'Live voice is off on the public demo: no keys are spent here.' : 'Live voice needs a Gemini key on this server.'), { status: 501 });
    const t = await createLiveToken({ apiKey: config.geminiKeys[0], model: config.geminiLiveModel, fetchImpl });
    return { ...t, functions: liveFunctions(), instruction: LIVE_INSTRUCTION };
  }));
  app.post('/api/deals/:id/statement', wrap(async (req) => {
    const me = who(req);
    const { text, via, audio, mime, demoExtras } = req.body ?? {};
    const d = await deals.addStatement(req.params.id, me, { text, via: ['voice', 'text', 'demo'].includes(via) ? via : 'voice', wav: b64(audio), mime: typeof mime === 'string' ? mime.slice(0, 40) : undefined, demoExtras });
    return deals.view(d, me);
  }));
  app.post('/api/deals/:id/answer', wrap((req) => { const me = who(req); const { item, ...answer } = req.body ?? {}; return deals.view(deals.answer(req.params.id, me, String(item), answer), me); }));
  app.post('/api/deals/:id/suggest', wrap(async (req) => { const me = who(req); return deals.view(await deals.suggestQuestions(req.params.id, me), me); }));
  app.post('/api/deals/:id/lawyer-ack', wrap((req) => { const me = who(req); return deals.view(deals.acknowledgeLawyer(req.params.id, me), me); }));
  app.post('/api/deals/:id/send', wrap((req) => { const me = who(req); return deals.view(deals.send(req.params.id, me), me); }));
  app.post('/api/deals/:id/approve', wrap((req) => { const me = who(req); return deals.view(deals.approve(req.params.id, me, { wav: b64(req.body?.audio), mime: req.body?.mime, via: req.body?.via === 'voice' ? 'voice' : 'tap' }), me); }));
  app.post('/api/deals/:id/change', wrap((req) => { const me = who(req); return deals.view(deals.requestChange(req.params.id, me, req.body?.note), me); }));
  app.post('/api/deals/:id/cancel', wrap((req) => { const me = who(req); return deals.view(deals.cancel(req.params.id, me), me); }));
  app.get('/api/deals/:id/brief', (req, res) => {
    try {
      const me = who(req);
      const { type, body } = deals.brief(deals.get(req.params.id, me), me, req.query.format === 'md' ? 'md' : 'html');
      res.type(type).send(body);
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  });
  app.get('/api/deals/:id/evidence', (req, res) => {
    try {
      const me = who(req);
      const format = req.query.format === 'json' ? 'json' : 'md';
      const { type, body } = deals.evidence(deals.get(req.params.id, me), me, format);
      res.type(type).attachment(`gawah-evidence-${req.params.id}.${format}`).send(body);
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  });
  app.get('/api/deals/:id/document', (req, res) => {
    try {
      const me = who(req);
      const { type, body } = deals.document(deals.get(req.params.id, me), me);
      res.type(type).attachment(`gawah-deal-${req.params.id}.html`).send(body);
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  });
  app.get('/api/deals/:id/bundle', (req, res) => {
    try {
      const me = who(req);
      const { type, body } = deals.bundle(deals.get(req.params.id, me), me);
      res.type(type).attachment(`gawah-deal-${req.params.id}.zip`).send(body);
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  });
  app.get('/api/deals/:id/clips/:sha', (req, res) => {
    try {
      const me = who(req);
      const { bytes, mime } = deals.clipFile(deals.get(req.params.id, me), req.params.sha);
      res.type(mime).send(bytes);
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  });
  // Server voice, when a provider is set up. The page falls back to the phone's own voice.
  const ttsUse = new Map();
  app.post('/api/tts', async (req, res) => {
    try {
      const me = who(req);
      if (!providers.tts.available) throw Object.assign(new Error('No server voice is set up.'), { status: 501 });
      const minute = Math.floor(Date.now() / 60_000);
      const k = `${me}:${minute}`;
      ttsUse.set(k, (ttsUse.get(k) ?? 0) + 1);
      if (ttsUse.size > 5000) ttsUse.clear();
      if (ttsUse.get(k) > 12) throw Object.assign(new Error('Too many voice requests. Wait a minute.'), { status: 429 });
      const text = String(req.body?.text ?? '').slice(0, 1500);
      if (!text) throw new Error('Nothing to read.');
      const { wav } = await providers.tts.speak({ text, lang: isKnownLang(req.body?.lang) ? req.body.lang : 'en' });
      res.type('audio/wav').send(wav);
    } catch (err) {
      res.status(err.status ?? 502).json({ error: err.message });
    }
  });

  app.post('/api/sessions', wrap((req) => {
    if (config.demoOnly && req.body?.demo !== true) {
      throw Object.assign(new Error('This public copy only plays the scripted demos, so nobody can read or change real records here. To use your own voice, run it yourself with docker compose up.'), { status: 403 });
    }
    if (config.demoOnly && req.body?.amends != null && !deps.records.get(Number(req.body.amends))?.demo) {
      throw Object.assign(new Error('On this public copy only demo records can be amended.'), { status: 403 });
    }
    const id = nextId++;
    // An amendment starts from a filed record: same people, same mode, its terms as the starting point.
    let amends = null;
    let { mode, parties } = req.body ?? {};
    if (req.body?.amends != null) {
      const rec = deps.records.get(Number(req.body.amends));
      if (!rec) throw Object.assign(new Error('That record does not exist.'), { status: 404 });
      const newest = deps.records.latestOf(rec.id);
      if (newest.id !== rec.id) throw Object.assign(new Error(`Record #${rec.id} was already amended by #${newest.id}. Amend the newest version.`), { status: 409 });
      amends = rec;
      mode = rec.mode ?? 'one-to-one';
      parties = rec.parties;
    }
    const s = new Session({ id, mode, parties, deps, policy: config.policy, now, extractor: extract, demo: req.body?.demo === true, amends });
    sessions.set(id, s);
    if (sessions.size > MAX_SESSIONS) {
      const oldest = sessions.keys().next().value;
      sessions.delete(oldest);
      seatsOf.delete(oldest);
    }
    // seats:true gives each person a private token. Their page then sends only their own words.
    let seats;
    if (req.body?.seats === true) {
      seats = Object.fromEntries(s.parties.map((p) => [p.name, randomBytes(9).toString('base64url')]));
      seatsOf.set(id, seats);
    }
    return { id, snapshot: s.snapshot(), ...(seats ? { seats } : {}) };
  }));
  // A session with seats only accepts a person's words from their own token.
  const checkSeat = (id, party, seat) => {
    const seats = seatsOf.get(Number(id));
    if (seats && (!seat || seats[party] !== seat)) throw Object.assign(new Error('This is not your seat in this deal.'), { status: 403 });
  };
  const checkAnySeat = (id, seat) => {
    const seats = seatsOf.get(Number(id));
    if (seats && !Object.values(seats).includes(seat)) throw Object.assign(new Error('This is not your seat in this deal.'), { status: 403 });
  };
  app.get('/api/sessions/:id', wrap((req) => find(req.params.id).snapshot()));
  app.post('/api/sessions/:id/start', wrap((req) => { checkAnySeat(req.params.id, req.body?.seat); return find(req.params.id).start(); }));
  app.post('/api/sessions/:id/undo', wrap((req) => { checkAnySeat(req.params.id, req.body?.seat); return find(req.params.id).undo(); }));
  app.post('/api/sessions/:id/close', wrap((req) => { checkAnySeat(req.params.id, req.body?.seat); return find(req.params.id).closeRound(); }));
  app.post('/api/sessions/:id/say', wrap((req) => {
    const { party, text, confidence, via, seat } = req.body ?? {};
    const s = find(req.params.id);
    checkSeat(req.params.id, party, seat);
    // "demo" is only honest on a session the page started as a demo.
    const channels = s.demo ? ['voice', 'text', 'tap', 'demo'] : ['voice', 'text', 'tap'];
    return s.say(party, text, {
      confidence: typeof confidence === 'number' ? confidence : 1,
      via: channels.includes(via) ? via : 'voice',
    });
  }));

  // Filed records are immutable. `label` is for display only; it is not stored or hashed.
  const show = (rec, sch, all) => ({ ...rec, label: labelFor(rec, sch), latest: !all.some((x) => x.supersedes === rec.id) });
  app.get('/api/records', wrap((req) => {
    const all = deps.records.all();
    return all.map((r) => show(r, scheme(req), all));
  }));
  app.get('/api/records/verify', wrap(() => deps.records.verify()));
  app.get('/api/records/:id', wrap((req) => {
    const rec = deps.records.get(Number(req.params.id));
    if (!rec) throw Object.assign(new Error('Record not found.'), { status: 404 });
    return show(rec, scheme(req), deps.records.all());
  }));
  app.get('/api/records/:id/history', wrap((req) => {
    const all = deps.records.all();
    const chain = deps.records.history(Number(req.params.id));
    if (!chain.length) throw Object.assign(new Error('Record not found.'), { status: 404 });
    return chain.map((r) => show(r, scheme(req), all));
  }));
  app.all('/api/records/:id', (req, res) => {
    // GET is handled above. Nothing else is allowed on a filed record.
    res.set('Allow', 'GET').status(405).json({ error: 'A filed record cannot be changed or deleted. To change it, start an amendment: it becomes a new version and the original stays.' });
  });
  app.get('/api/outbox', wrap(() => deps.outbox.all()));
  app.get('/api/reminders', wrap(() => deps.reminders.all()));
  app.get('/api/cases', wrap(() => deps.cases.all()));
  app.get('/api/balance', wrap((req) => {
    const { a, b } = req.query;
    if (!a || !b) throw new Error('Pass ?a=<name>&b=<name>.');
    return balance(deps.records.all(), String(a), String(b));
  }));

  return app;
}
