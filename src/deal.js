// One deal between two people, from "I will tell Gawah" to a sealed record.
//
//   draft --send--> sent --approve--> filed          (B approves; A approved by sending)
//     ^               |
//     +--ask change---+        draft/sent --cancel--> cancelled
//
// A speaks (or types) the deal. Rules find the terms (src/extract.js), a checklist asks the
// questions the chosen strictness calls for (src/checklist.js), and fixed rules say whether a lawyer
// should see it (src/lawyer.js). Audio is stored as proof and its SHA-256 goes into the record.
// A model may translate or summarise (src/providers.js), labelled as such. It never decides a term,
// an approval, or what is filed.

import { createHash } from 'node:crypto';
import { familyOf, parseCorrections } from './extract.js';
import { readStatement } from './reader.js';
import { resolveFavours } from './favour.js';
import { escalationFor, higher, reasonText } from './escalation.js';
import { LEVELS, applyAnswer, blocking, buildChecklist, clauseText } from './checklist.js';
import { briefData, briefHtml, briefMarkdown, lawyerCheck, strongWarning, ACK_LABEL } from './lawyer.js';
import { pick, LANGS, isLang } from './langs.js';
import { detectSpoken } from './spoken.js';
import { asStorage } from './storage.js';
import { evidenceData, evidenceMarkdown } from './evidence.js';
import { describeTerm, explainText } from './messages.js';
import { bumpFor, diffTerms, labelFor } from './versioning.js';
import { documentHtml } from './document.js';
import { agreementOf, effectLines, questionResult, GLOSSARY } from './agreement.js';
import { zip } from './zip.js';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const MAX_AUDIO = 25 * 1024 * 1024;

// What a replaced principal keeps: who owes whom, and what was said about the repayment.
const CARRY = ['dir', 'creditor', 'debtor', 'repayFactor', 'givenOn', 'dueInDays', 'dueOn', 'dueSaid', 'dueApprox', 'dueMoonAt'];
const isPrincipal = (t) => familyOf(t) === 'principal' && t.amount != null;
const rupees = (n) => (Number.isInteger(n) && n > 0 ? n : null);
const stripDue = ({ dueOn, dueInDays, dueSaid, dueApprox, dueMoonAt, ...side }) => side;

/**
 * A later statement replaces earlier terms of the same kind. Everything else stays.
 * `refine` is what the statement said about the deal as a whole (src/extract.js): who gave the money, when it
 * is due, "twice what I gave". It lands on the principal term, in this statement or an earlier one.
 */
export function mergeTerms(existing, incoming, pendingDue = null, refine = null) {
  const families = new Set(incoming.map(familyOf));
  const kept = existing.filter((t) => !families.has(familyOf(t)));
  const merged = [...kept, ...incoming.map((t) => {
    const old = existing.find((e) => familyOf(e) === familyOf(t));
    const out = { ...t };
    if (old && familyOf(t) === 'principal') for (const k of CARRY) if (out[k] == null && old[k] != null && !(k.startsWith('due') && out.dueInDays != null)) out[k] = old[k];
    return out;
  })];
  if (pendingDue != null) {
    // A due date with nothing to attach to goes to the first amount that has none. If every amount
    // already has one, the newest due date replaces the last (that is how an amendment changes it).
    const open = merged.find((t) => t.amount != null && t.dueInDays == null && t.kind !== 'advance');
    const target = open ?? [...merged].reverse().find((t) => t.amount != null && t.kind !== 'advance');
    if (target) { target.dueInDays = pendingDue; delete target.dueOn; delete target.dueSaid; delete target.dueApprox; delete target.dueMoonAt; }
  }
  const t = merged.find(isPrincipal);
  // "Sunday instead" with no money in the deal moves the dates of the latest favour.
  const lastFavour = [...merged].reverse().find((x) => x.kind === 'favour');
  if (refine?.due && !t && lastFavour && !incoming.some((x) => x.kind === 'favour')) {
    lastFavour.sides = lastFavour.sides.map((side) => ({ ...stripDue(side), dueOn: refine.due.on, dueInDays: refine.due.days, dueSaid: refine.due.said, ...(refine.due.approx ? { dueApprox: true, dueMoonAt: refine.due.moonAt } : {}) }));
  }
  if (refine && t) {
    // Who owes whom. A weak reading ("he will pay me") is only used when the deal is plainly a loan.
    if (refine.dir && ['credit', 'other'].includes(t.kind) && (refine.strong || t.kind === 'credit' || t.dir || t.creditor)) {
      t.dir = refine.dir;
      delete t.creditor; delete t.debtor;
      if (t.kind === 'other' && refine.strong) t.kind = 'credit';
    }
    if (refine.factor != null) t.repayFactor = refine.factor;
    if (refine.due) {
      t.dueInDays = refine.due.days; t.dueOn = refine.due.on; t.dueSaid = refine.due.said;
      if (refine.due.approx) { t.dueApprox = true; t.dueMoonAt = refine.due.moonAt; } else { delete t.dueApprox; delete t.dueMoonAt; }
    }
    if (refine.givenOn) t.givenOn = refine.givenOn;
  }
  // A repayment worked out from a multiple follows the amount, also when the amount is corrected later.
  for (const x of merged) {
    if (x.repayFactor != null && x.amount != null) {
      const r = rupees(x.amount * x.repayFactor);
      if (r != null) x.repayAmount = r; else delete x.repayAmount;
    }
  }
  return merged;
}

/** "30 nahi, 45 din": change a number that is already in the terms. */
function applyCorrections(terms, text) {
  const out = terms.map((t) => ({ ...t }));
  for (const { from, to } of parseCorrections(text)) {
    for (const t of out) for (const f of ['amount', 'dueInDays', 'daysWorked', 'quantity']) if (t[f] === from) t[f] = to;
  }
  return out;
}

const strongIds = (l) => l.reasons.filter((r) => r.level === 'strong').map((r) => r.id);

export class DealStore {
  /** `dir` is a folder path or a storage (src/storage.js). Deals live under deals/, recordings under audio/. */
  constructor({ dir, records, people, policy, providers, now = () => new Date(), demoOnly = false, defaultStrictness = 'standard' }) {
    this.storage = asStorage(dir);
    Object.assign(this, { records, people, policy, providers, now, demoOnly, defaultStrictness });
    this.cache = new Map();
    for (const f of this.storage.list('deals')) {
      if (f.endsWith('.json')) {
        const d = JSON.parse(this.storage.read(f));
        this.cache.set(d.id, d);
      }
    }
    this.nextId = Math.max(0, ...this.cache.keys()) + 1;
  }

  #save(d) {
    d.updatedAt = this.now().toISOString();
    this.storage.write(`deals/${d.id}.json`, JSON.stringify(d));
    this.cache.set(d.id, d);
    return d;
  }

  get(id, personId) {
    const d = this.cache.get(Number(id));
    if (!d) throw fail('Deal not found.', 404);
    if (personId && !d.parties.some((p) => p.id === personId)) throw fail('This deal is not yours.', 403);
    return d;
  }

  #names(d) { return Object.fromEntries(d.parties.map((p) => [p.id, p.name])); }

  #actor(d, personId) {
    const me = d.parties.find((p) => p.id === personId);
    if (!me) throw fail('This deal is not yours.', 403);
    return { me, other: d.parties.find((p) => p.id !== personId) };
  }

  create({ by, withId, strictness, amends = null, consent, demo = false }) {
    if (this.demoOnly && demo !== true) throw fail('This public copy only plays the labelled demos. To keep real deals, run it yourself with docker compose up.', 403);
    if (!this.people.linked(by, withId)) throw fail('Scan their code first, so you are connected.', 403);
    if (consent !== true) throw fail('Everyone being recorded must agree first. Tick the box to say they have.');
    // The person who showed their code picks the level. The one who scanned follows it (src/people.js).
    const chosen = this.people.levelFor(by, withId);
    let level = chosen ?? this.defaultStrictness;
    if (this.people.hostOf(by, withId) === by && LEVELS.includes(strictness)) {
      level = strictness;
      if (level !== chosen) this.people.setLevel(by, withId, level);
    }
    let terms = [];
    let amendsId = null;
    let earlier = null;
    if (amends != null) {
      const rec = this.records.get(Number(amends));
      if (!rec) throw fail('That record does not exist.', 404);
      const ids = (rec.parties ?? []).map((p) => p.id);
      if (!ids.includes(by) || !ids.includes(withId)) throw fail('You are not part of that record.', 403);
      const newest = this.records.latestOf(rec.id);
      if (newest.id !== rec.id) throw fail(`Record #${rec.id} was already amended by #${newest.id}. Amend the newest version.`, 409);
      if (this.demoOnly && !rec.demo) throw fail('On this public copy only demo records can be amended.', 403);
      terms = rec.terms.filter((t) => t.kind !== 'clause' || t.key).map((t) => ({ ...t }));
      amendsId = rec.id;
      // An amendment is at least as careful as the record it changes.
      if (rec.strictness && LEVELS.includes(rec.strictness)) { const floor = higher(level, rec.strictness); if (floor !== level) { earlier = { from: level, to: floor, reasons: [{ id: 'earlier', level: floor, n: floor }], at: this.now().toISOString() }; level = floor; } }
    }
    const a = this.people.publicOf(by);
    const b = this.people.publicOf(withId);
    const d = {
      id: this.nextId++, createdAt: this.now().toISOString(), by, strictness: level, levelBy: this.people.hostOf(by, withId), demo, amends: amendsId,
      parties: [a, b], consent: { recording: { by, at: this.now().toISOString() } },
      escalations: earlier ? [earlier] : [], status: 'draft', utterances: [], clips: [], terms, flags: [], translation: null, ai: { summary: null, extra: [] },
      checklist: [], lawyer: { level: 'none', reasons: [] }, lawyerAck: null, approvals: {}, note: null, record: null, rev: 1,
    };
    this.#refresh(d);
    return this.#save(d);
  }

  /** "speaker_lent" is about whoever spoke. Turn it into the two people, so the record says who owes whom by name. */
  #resolveDirections(d) {
    const speaker = d.by;
    const other = d.parties.find((p) => p.id !== speaker)?.id;
    for (const t of d.terms) {
      if (!t.dir) continue;
      const lent = t.dir === 'speaker_lent';
      t.creditor = lent ? speaker : other;
      t.debtor = lent ? other : speaker;
      delete t.dir;
    }
  }

  /** Rebuild everything that is computed from the words and the answers. */
  #refresh(d) {
    d.checklist = buildChecklist({ level: d.strictness, terms: d.terms, flags: d.flags, previous: d.checklist, extra: d.ai.extra });
    d.lawyer = lawyerCheck({ text: d.utterances.map((u) => u.text).join(' '), terms: d.terms, policy: this.policy });
    // The details can raise how careful the deal has to be. They never lower it.
    const up = escalationFor({ terms: d.terms, lawyer: d.lawyer, policy: this.policy, current: d.strictness });
    if (up) {
      (d.escalations ??= []).push({ from: d.strictness, to: up.level, reasons: up.reasons, at: this.now().toISOString() });
      d.strictness = up.level;
      d.checklist = buildChecklist({ level: d.strictness, terms: d.terms, flags: d.flags, previous: d.checklist, extra: d.ai.extra });
    }
    // The confirmation covers exactly the reasons it was given for. If the words change and a different
    // reason appears, or the reason goes away, it has to be given again.
    if (d.lawyerAck && d.lawyerAck.reasons.join() !== strongIds(d.lawyer).join()) d.lawyerAck = null;
    d.rev += 1;
  }

  #clip(d, { wav, mime = 'audio/wav', by, kind }) {
    if (!wav?.length) return null;
    if (wav.length > MAX_AUDIO) throw fail('That recording is too long. Keep it under about 6 minutes.', 413);
    const hash = sha256(wav);
    const file = `audio/${hash}.${mime.includes('webm') ? 'webm' : 'wav'}`;
    if (!this.storage.exists(file)) this.storage.write(file, wav);
    d.clips.push({ sha256: hash, bytes: wav.length, mime, by, kind, at: this.now().toISOString() });
    return hash;
  }

  clipFile(d, hash) {
    const c = d.clips.find((x) => x.sha256 === hash);
    if (!c) throw fail('Recording not found.', 404);
    const bytes = this.storage.readBytes(`audio/${hash}.${c.mime.includes('webm') ? 'webm' : 'wav'}`);
    if (!bytes) throw fail('Recording not found.', 404);
    return { bytes, mime: c.mime };
  }

  /** The person who started the deal says (or types) what was agreed. */
  async addStatement(id, personId, { text, via = 'voice', wav, mime, sttLang, demoExtras }) {
    const d = this.get(id, personId);
    if (d.status !== 'draft') throw fail('This deal has already been sent. Ask for a change first.');
    if (personId !== d.by) throw fail('Only the person who started this deal can add to it.', 403);
    const { me } = this.#actor(d, personId);
    if (via === 'demo' && !d.demo) throw fail('Demo lines are only for demo deals.', 403);
    const clip = this.#clip(d, { wav, mime, by: personId, kind: 'statement' });
    let said = String(text ?? '').trim();
    let provider = null;
    if (!said && wav?.length && this.providers.stt.available) {
      try {
        ({ text: said, provider } = await this.providers.stt.transcribe({ wav, lang: sttLang ?? me.lang }));
      } catch (e) {
        throw fail(`Could not turn the recording into words (${e.message}). Type it instead.`, 502);
      }
    }
    if (!said) throw fail('Nothing was heard. Try again, or type it.');
    if (said.length > 4000) throw fail('That is too long for one go. Say it in parts.');
    const before = d.terms.map((t) => ({ ...t }));
    // `lang` is the language the words were spoken in, when the writing settles it. Otherwise it stays the
    // speaker's screen language as a label only, and `detected` is false: nothing here claims to know.
    const heard = detectSpoken(said);
    d.utterances.push({ by: personId, text: said, lang: heard.lang ?? me.lang, detected: Boolean(heard.lang), mixed: heard.mixed, via, at: this.now().toISOString(), clip, ...(provider ? { provider } : {}) });
    // "30 nahi, 45": a correction changes the numbers already there. It is not a new term.
    const corrected = applyCorrections(d.terms, said);
    const isCorrection = JSON.stringify(corrected) !== JSON.stringify(d.terms);
    // Rules read the words in the languages the people use. If no rule covers the language, a labelled machine translation
    // into English is read instead (src/reader.js). Either way the original words are kept as they were said.
    let found = { terms: [], flags: [], pendingDue: null, refine: null };
    if (!isCorrection) {
      const hints = [me.lang, ...d.parties.map((p) => p.lang), sttLang];
      const r = await readStatement(said, { now: this.now(), hints, from: heard.lang, providers: this.providers });
      found = r.found;
      resolveFavours(found.terms, me, this.#actor(d, personId).other);
      if (r.read) d.utterances.at(-1).read = r.read;
    }
    d.terms = mergeTerms(corrected, found.terms, found.pendingDue, found.refine);
    this.#resolveDirections(d);
    d.utterances.at(-1).effect = effectLines(before, d.terms, this.#names(d));
    // Flags are numbers the rules could not place. They stay until the person says what they were.
    d.flags = [...d.flags, ...found.flags.filter((f) => !d.flags.some((x) => x.value === f.value))];
    this.#refresh(d);
    d.translation = null;
    d.ai.summary = null;
    // A demo deal may carry scripted stand-ins for the translation and the AI summary, labelled as such.
    if (d.demo && demoExtras) {
      if (demoExtras.translation) d.translation = { ...demoExtras.translation, provider: 'demo script' };
      if (demoExtras.summary) d.ai.summary = { ...demoExtras.summary, provider: 'demo script' };
    }
    this.#save(d);
    await this.#enrich(d);
    return d;
  }

  /** Translation and AI summary: labelled, best effort, never part of the filed terms. */
  async #enrich(d) {
    if (!this.providers.llm.available || !d.utterances.length) return;
    const joined = d.utterances.map((u) => u.text).join(' ');
    // Translate what the first person said into the other person's language, and into English for the
    // lawyer brief. Summarise in both people's languages. Any language the provider handles will work here.
    // English is the standard form of every statement. The other person also gets it in their own screen
    // language. The source is the spoken language where a rule could tell, else 'auto': any language, or a mix.
    const last = d.utterances[d.utterances.length - 1];
    const from = d.utterances.every((u) => u.detected && u.lang === last.lang) ? last.lang : 'auto';
    const targets = [...new Set(['en', d.parties[1].lang])].filter((l) => l !== from);
    const plain = d.terms.filter((t) => t.kind !== 'clause');
    const made = {};
    const jobs = [
      ...targets.map((to) => this.providers.llm.translate(joined, from, to).then((t) => { made[to] = t.text; made.provider = t.provider; })),
      ...[...new Set(d.parties.map((p) => p.lang))].map((lang) => this.providers.llm.summarize({ transcript: joined, terms: plain, lang }).then((r) => { d.ai.summary = { ...(d.ai.summary ?? {}), [lang]: r.text, provider: r.provider }; })),
    ];
    await Promise.allSettled(jobs);
    d.translation = Object.keys(made).length > 1 ? made : null;
    this.#save(d);
  }

  /** Optional: ask a model for extra questions. Only on an "important" deal or when asked. */
  async suggestQuestions(id, personId) {
    const d = this.get(id, personId);
    if (personId !== d.by || d.status !== 'draft') throw fail('Only the person writing this deal can ask for more questions.', 403);
    if (!this.providers.llm.available) throw fail('No AI provider is set up on this server, so only the built-in questions are available.', 501);
    const known = d.checklist.map((i) => i.q.en);
    const found = await this.providers.llm.extraQuestions({ transcript: d.utterances.map((u) => u.text).join(' '), terms: d.terms.filter((t) => t.kind !== 'clause'), known });
    const have = new Set(d.ai.extra.map((e) => e.en));
    for (const q of found) if (!have.has(q.en)) d.ai.extra.push({ id: `ai:${d.ai.extra.length + 1}`, en: q.en, hi: q.hi });
    this.#refresh(d);
    return this.#save(d);
  }

  answer(id, personId, itemId, answer) {
    const d = this.get(id, personId);
    if (personId !== d.by || d.status !== 'draft') throw fail('Only the person writing this deal can answer the questions.', 403);
    const item = d.checklist.find((i) => i.id === itemId);
    if (!item) throw fail('That question is not on the list.', 404);
    const { terms, status } = applyAnswer(item, answer, d.terms);
    d.terms = terms;
    this.#resolveDirections(d);
    if (item.key === 'flag' || item.ai || item.id === 'amount') d.flags = d.flags.filter((f) => `flag:${f.value}` !== item.id);
    this.#refresh(d);
    const now = d.checklist.find((i) => i.id === itemId);
    if (now) {
      // A skip, or a flag that was settled, is kept as the person's decision.
      if (status === 'waived') now.status = 'waived';
      if (item.key === 'flag' && status === 'fixed') now.status = 'fixed';
      if (status === 'waived') now.waivedBy = personId;
      if (status === 'fixed') now.answeredBy = personId;
    }
    return this.#save(d);
  }

  /** A has read the strong lawyer warning and wants the deal recorded anyway. Needed before send(). */
  acknowledgeLawyer(id, personId) {
    const d = this.get(id, personId);
    if (personId !== d.by || d.status !== 'draft') throw fail('Only the person writing a draft can confirm this.', 403);
    if (d.lawyer.level !== 'strong') throw fail('There is nothing to confirm for this deal.', 422);
    d.lawyerAck = { by: personId, at: this.now().toISOString(), reasons: strongIds(d.lawyer) };
    return this.#save(d);
  }

  /** A sends it to B. Sending is A's approval. */
  send(id, personId) {
    const d = this.get(id, personId);
    if (personId !== d.by || d.status !== 'draft') throw fail('Only the person writing a draft can send it.', 403);
    if (!d.utterances.length && !d.amends) throw fail('Say or type the deal first.');
    if (d.lawyer.level === 'required') throw fail('This is beyond what Gawah should witness. Download the lawyer brief and take it to a lawyer.', 422);
    if (d.lawyer.level === 'strong' && !d.lawyerAck) throw fail('This needs a lawyer for the sale itself. Read the warning and confirm it before you send.', 422);
    const open = blocking(d.checklist);
    if (open.length) throw fail(`Answer or skip these first: ${open.map((i) => i.q.en).join(' | ')}`, 422);
    if (!d.terms.length) throw fail('No terms were found. Add an amount.');
    if (d.amends != null) {
      const old = this.records.get(d.amends);
      if (!bumpFor(diffTerms(old.terms ?? [], d.terms))) throw fail('Nothing has changed yet, so there is nothing to amend. Say what changed.');
    }
    d.approvals = { [personId]: { at: this.now().toISOString(), via: 'send' } };
    d.status = 'sent';
    d.note = null;
    return this.#save(d);
  }

  /** B approves. With A's approval already in, the deal is sealed in the ledger. */
  approve(id, personId, { wav, mime, via = 'tap' } = {}) {
    const d = this.get(id, personId);
    if (d.status !== 'sent') throw fail('There is nothing to approve right now.');
    if (personId === d.by) throw fail('You already approved this by sending it. Waiting for the other person.');
    const clip = this.#clip(d, { wav, mime, by: personId, kind: 'approval' });
    d.approvals[personId] = { at: this.now().toISOString(), via, ...(clip ? { clip } : {}) };
    if (d.parties.every((p) => d.approvals[p.id])) this.#seal(d);
    return this.#save(d);
  }

  #seal(d) {
    const rec = this.records.append({
      status: 'complete', mode: 'one-to-one', source: 'app', dealId: d.id, demo: d.demo || undefined,
      parties: d.parties.map((p) => ({ id: p.id, name: p.name, lang: p.lang })),
      terms: d.terms.map(({ source, ...t }) => t),
      strictness: d.strictness,
      ...(d.escalations?.length ? { escalations: d.escalations.map((e) => ({ from: e.from, to: e.to, at: e.at, reasons: e.reasons.map((r) => r.id) })) } : {}),
      statements: d.utterances.map((u) => ({ by: u.by, lang: u.lang, text: u.text, via: u.via, at: u.at, audio: u.clip, ...(u.read?.how === 'translation' ? { readFrom: { english: u.read.english, provider: u.read.provider, how: 'machine translation' } } : {}) })),
      questions: d.checklist.map((i) => ({ id: i.id, status: i.status })),
      lawyer: d.lawyer.level === 'none' ? undefined : { level: d.lawyer.level, reasons: d.lawyer.reasons.map((r) => r.id), ...(d.lawyerAck ? { acknowledged: { by: d.lawyerAck.by, at: d.lawyerAck.at } } : {}) },
      evidence: d.clips.map((c) => ({ sha256: c.sha256, bytes: c.bytes, mime: c.mime, by: c.by, kind: c.kind })),
      approvals: d.approvals,
      ...(d.amends != null ? { supersedes: d.amends } : {}),
    }, this.now());
    d.record = { id: rec.id, semver: rec.semver, version: rec.version, hash: rec.hash };
    d.status = 'filed';
  }

  /** B does not agree yet. The deal goes back to A with B's note, and A's approval is withdrawn. */
  requestChange(id, personId, note) {
    const d = this.get(id, personId);
    if (d.status !== 'sent') throw fail('There is nothing to change right now.');
    if (personId === d.by) {
      d.approvals = {};
      d.status = 'draft';
      d.note = null;
      return this.#save(d);
    }
    d.status = 'draft';
    d.approvals = {};
    d.note = { by: personId, text: String(note ?? '').trim().slice(0, 300) || null, at: this.now().toISOString() };
    return this.#save(d);
  }

  cancel(id, personId) {
    const d = this.get(id, personId);
    if (['filed', 'cancelled'].includes(d.status)) throw fail('This deal is already closed.');
    d.status = 'cancelled';
    return this.#save(d);
  }

  forPerson(personId) {
    return [...this.cache.values()].filter((d) => d.parties.some((p) => p.id === personId)).sort((x, y) => y.id - x.id);
  }

  // ---- what each person sees ------------------------------------------------------------------

  view(d, personId) {
    const { me, other } = this.#actor(d, personId);
    const lang = me.lang;
    const initiator = personId === d.by;
    const first = d.parties.find((p) => p.id === d.by);
    const plain = d.terms.filter((t) => t.kind !== 'clause');
    const skipped = d.checklist.filter((i) => i.status === 'waived').map((i) => pick(i.q, lang));
    const q = (i) => ({ ...i, q: pick(i.q, lang), choices: i.choices?.map((c) => ({ id: c.id, label: pick(c, lang) })) ?? null });
    const rec = d.record ? this.records.get(d.record.id) : null;
    const names = this.#names(d);
    const show = (t) => describeTerm(t, lang, false, names);
    const needsLawyer = d.lawyer.level;
    return {
      escalations: (d.escalations ?? []).map((e) => ({ from: e.from, to: e.to, at: e.at, reasons: e.reasons.map((r) => reasonText(r, lang)) })),
      id: d.id, rev: d.rev, status: d.status, strictness: d.strictness, levelBy: d.levelBy ? d.parties.find((p) => p.id === d.levelBy)?.name ?? null : null, createdAt: d.createdAt, demo: d.demo, amends: d.amends,
      me, other, initiator, starter: first,
      consent: d.consent,
      terms: d.terms.map((t) => ({ kind: t.kind, text: show(t), en: describeTerm(t, 'en', false, names), ...(lang !== 'en' ? { mine: show(t) } : {}) })),
      termsEn: d.terms.map((t) => describeTerm(t, 'en', false, names)),
      summary: {
        rules: d.terms.map(show),
        rulesEn: d.terms.map((t) => describeTerm(t, 'en', false, names)),
        ai: d.ai.summary ? { mine: d.ai.summary[lang] ?? null, en: d.ai.summary.en ?? null, provider: d.ai.summary.provider } : null,
      },
      statements: d.utterances.map((u) => ({ by: d.parties.find((p) => p.id === u.by)?.name, mine: u.by === personId, lang: u.lang, detected: Boolean(u.detected), mixed: Boolean(u.mixed), text: u.text, via: u.via, at: u.at, clip: u.clip ?? null, provider: u.provider ?? null, read: u.read ?? null })),
      translation: d.translation ? { ...Object.fromEntries(LANGS.map((l) => [l, null])), ...Object.fromEntries(Object.entries(d.translation).filter(([k]) => k !== 'provider')), provider: d.translation.provider } : null,
      checklist: d.checklist.map(q),
      open: blocking(d.checklist).length,
      lawyer: {
        level: d.lawyer.level, reasons: d.lawyer.reasons.map((r) => pick(r, lang)),
        ...(d.lawyer.level === 'strong' ? { warning: strongWarning(strongIds(d.lawyer), lang), ackLabel: pick(ACK_LABEL, lang), acknowledged: !!d.lawyerAck } : {}),
      },
      approvals: Object.fromEntries(Object.entries(d.approvals).map(([id, v]) => [id, { at: v.at, via: v.via, name: d.parties.find((p) => p.id === id)?.name }])),
      note: d.note ? { ...d.note, name: d.parties.find((p) => p.id === d.note.by)?.name } : null,
      record: d.record ? { ...d.record, label: labelFor(rec ?? d.record, 'semver'), createdAt: rec?.createdAt, prevHash: rec?.prevHash } : null,
      clips: d.clips.map((c) => ({ sha256: c.sha256, bytes: c.bytes, by: c.by, kind: c.kind, at: c.at, mine: c.by === personId, byName: d.parties.find((p) => p.id === c.by)?.name })),
      explain: explainText({ lang, from: first.name, terms: plain, clauses: d.terms.filter((t) => t.kind === 'clause').map((t) => clauseText(t, lang)), skipped, amends: d.amends != null, lawyer: needsLawyer, names }),
      canSend: initiator && d.status === 'draft' && d.lawyer.level !== 'required' && (d.lawyer.level !== 'strong' || !!d.lawyerAck),
      canApprove: !initiator && d.status === 'sent',
    };
  }

  /**
   * The English sentences a machine translation starts from, for a person whose language has no fixed wording.
   * Amounts are written as digits here so a rule can check they survive the translation (src/localise.js).
   */
  localisable(d, personId) {
    this.#actor(d, personId);
    const first = d.parties.find((p) => p.id === d.by);
    const plain = d.terms.filter((t) => t.kind !== 'clause');
    const skipped = d.checklist.filter((i) => i.status === 'waived').map((i) => pick(i.q, 'en'));
    return {
      explain: explainText({
        lang: 'en', from: first.name, terms: plain, clauses: d.terms.filter((t) => t.kind === 'clause').map((t) => clauseText(t, 'en')),
        skipped, amends: d.amends != null, lawyer: d.lawyer.level, written: true, names: this.#names(d),
      }),
      ...(d.lawyer.level === 'strong' ? { warning: strongWarning(strongIds(d.lawyer), 'en'), ackLabel: pick(ACK_LABEL, 'en') } : {}),
      questions: d.checklist.map((i) => ({ id: i.id, text: pick(i.q, 'en') })),
    };
  }

  /** Short row for a list. */
  row(d, personId) {
    const { other } = this.#actor(d, personId);
    return {
      id: d.id, status: d.status, other, initiator: personId === d.by, amends: d.amends, updatedAt: d.updatedAt ?? d.createdAt,
      needsMe: (d.status === 'sent' && personId !== d.by) || (d.status === 'draft' && personId === d.by),
      record: d.record,
    };
  }

  /** Filed deals between two people: newest version of each chain, with its history count. */
  history(a, b, lang = 'en', scheme = 'semver') {
    const all = this.records.all();
    const mine = all.filter((r) => (r.parties ?? []).some((p) => p.id === a) && (r.parties ?? []).some((p) => p.id === b));
    const chains = new Map();
    for (const r of mine) chains.set(r.chainId ?? r.id, [...(chains.get(r.chainId ?? r.id) ?? []), r]);
    return [...chains.values()].map((rows) => {
      const latest = rows.sort((x, y) => (x.version ?? 1) - (y.version ?? 1)).at(-1);
      return {
        id: latest.id, chainId: latest.chainId ?? latest.id, label: labelFor(latest, scheme), semver: latest.semver, version: latest.version ?? 1,
        versions: rows.map((r) => ({ id: r.id, label: labelFor(r, scheme), at: r.createdAt, bump: r.bump ?? null, changes: r.changes ?? [] })),
        terms: latest.terms.map((t) => describeTerm(t, lang, false, Object.fromEntries((latest.parties ?? []).map((p) => [p.id, p.name])))), at: latest.createdAt, demo: !!latest.demo, hash: latest.hash,
        audio: (latest.evidence ?? []).length, dealId: latest.dealId ?? null,
      };
    }).sort((x, y) => y.id - x.id);
  }

  /** The evidence pack: hashes, times, approvals and how to check them. Only the two people can have it. */
  evidence(d, personId, format = 'md') {
    this.#actor(d, personId);
    const rec = d.record ? this.records.get(d.record.id) : null;
    const data = evidenceData(d, { record: rec });
    return format === 'json'
      ? { type: 'application/json; charset=utf-8', body: JSON.stringify(data, null, 2) }
      : { type: 'text/markdown; charset=utf-8', body: evidenceMarkdown(data) };
  }

  /** Everything the deal document shows, from stored facts. Fixed wording; each person gets their own language where it is fixed. */
  documentData(d) {
    const name = (id) => d.parties.find((p) => p.id === id)?.name ?? id;
    const rec = d.record ? this.records.get(d.record.id) : null;
    const first = d.parties.find((p) => p.id === d.by);
    const plain = d.terms.filter((t) => t.kind !== 'clause');
    const clauses = (l) => d.terms.filter((t) => t.kind === 'clause').map((t) => clauseText(t, l));
    const skipped = (l) => d.checklist.filter((i) => i.status === 'waived').map((i) => pick(i.q, l));
    const L = (p) => (isLang(p.lang) ? p.lang : 'en');
    return {
      title: `Gawah: ${d.parties.map((p) => p.name).join(' and ')}`,
      prepared: this.now().toISOString(), demo: !!d.demo, amends: d.amends, level: d.strictness,
      levelBy: d.levelBy ? name(d.levelBy) : null,
      parties: d.parties.map((p) => ({
        name: p.name, lang: p.lang,
        terms: d.terms.map((t) => describeTerm(t, L(p), false, this.#names(d))),
        explain: explainText({ lang: L(p), from: first.name, terms: plain, clauses: clauses(L(p)), skipped: skipped(L(p)), amends: d.amends != null, lawyer: d.lawyer.level, names: this.#names(d) }),
      })),
      termsEn: d.terms.map((t) => describeTerm(t, 'en', false, this.#names(d))),
      agreement: agreementOf(d, name).sentences,
      escalations: (d.escalations ?? []).map((e) => ({ at: e.at, from: e.from, to: e.to, because: e.reasons.map((r) => reasonText(r, 'en')) })),
      glossary: GLOSSARY,
      statements: d.utterances.map((u) => ({ by: name(u.by), at: u.at, via: u.via, lang: u.lang, text: u.text, effect: u.effect ?? [], audio: u.clip ?? null, read: u.read ?? null })),
      questions: d.checklist.map((i) => ({ q: pick(i.q, 'en'), status: questionResult(i, this.#names(d)) })),
      approvals: Object.entries(d.approvals).map(([id, a]) => ({ by: name(id), at: a.at, via: a.via, audio: a.clip ?? null })),
      consent: d.consent?.recording ? { by: name(d.consent.recording.by), at: d.consent.recording.at } : null,
      lawyer: d.lawyer.level === 'none' ? null : { level: d.lawyer.level, reasons: d.lawyer.reasons.map((r) => r.en), confirmed: d.lawyerAck ? { by: name(d.lawyerAck.by), at: d.lawyerAck.at } : null },
      clips: d.clips.map((c) => ({ kind: c.kind, by: name(c.by), at: c.at, bytes: c.bytes, mime: c.mime, sha256: c.sha256 })),
      record: rec ? { id: rec.id, version: rec.semver, createdAt: rec.createdAt, hash: rec.hash, prevHash: rec.prevHash } : null,
    };
  }

  /** The readable page. */
  document(d, personId) {
    this.#actor(d, personId);
    return { type: 'text/html; charset=utf-8', body: documentHtml(this.documentData(d)) };
  }

  /** A zip: the page (with players), the evidence pack, every recording, and a list of hashes to check them by. */
  bundle(d, personId) {
    this.#actor(d, personId);
    const data = this.documentData(d);
    const rec = d.record ? this.records.get(d.record.id) : null;
    const ev = evidenceData(d, { record: rec });
    const files = [
      { name: `gawah-deal-${d.id}.html`, data: documentHtml(data, { audioDir: 'audio' }) },
      { name: 'evidence.json', data: JSON.stringify(ev, null, 2) },
      { name: 'evidence.md', data: evidenceMarkdown(ev) },
    ];
    for (const c of d.clips) {
      const bytes = this.storage.readBytes(`audio/${c.sha256}.${c.mime.includes('webm') ? 'webm' : 'wav'}`);
      if (bytes) files.push({ name: `audio/${c.sha256}.${c.mime.includes('webm') ? 'webm' : 'wav'}`, data: bytes });
    }
    files.push({ name: 'SHA256SUMS.txt', data: files.map((f) => `${sha256(Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data))}  ${f.name}`).join('\n') + '\n' });
    files.push({ name: 'READ-ME.txt', data: `Gawah deal ${d.id}.\nOpen gawah-deal-${d.id}.html in a browser to read the deal and play the recordings.\nTo check the files: run "sha256sum -c SHA256SUMS.txt" (Linux, macOS) or compare with "certutil -hashfile <file> SHA256" (Windows).\nThis is a record of what was said and approved. It is not a contract, not legal advice and not an electronic signature.\n` });
    return { type: 'application/zip', body: zip(files, this.now()) };
  }

  brief(d, personId, format = 'html') {
    this.#actor(d, personId);
    const data = briefData(d, { record: d.record });
    return format === 'md' ? { type: 'text/markdown; charset=utf-8', body: briefMarkdown(data) } : { type: 'text/html; charset=utf-8', body: briefHtml(data) };
  }
}
