// One witnessed conversation. A plain state machine: consent -> listening ->
// (conflict) -> read-back -> filed, with escalation and cancel on the side.
// All decisions here are rules. The only optional model call is the extractor
// that the caller may pass in (see llm.js), and its output is re-validated.

import { extractTerms, parseCorrections, isYes, isNo, isDone, isUndo, isWake, familyOf } from './extract.js';
import { findConflicts, mergeClaims } from './conflict.js';
import { checkEscalation } from './escalate.js';
import { describeTerm, msg, LANGS } from './messages.js';
import { normalizeNumbers } from './numbers.js';
import { bumpFor, diffTerms } from './versioning.js';

export const DEFAULT_POLICY = {
  minConfidence: 0.7, // below this the utterance is not used
  maxRetries: 2, // after this many unclear tries, ask the person to type
  voiceRequiredAbove: 500, // rupees; a tap is not enough above this
  escalateAbove: 500000, // rupees; above this a human reviews
};

const CLOSED = new Set(['filed', 'escalated', 'aborted']);
const FIELDS = ['amount', 'dueInDays', 'daysWorked', 'quantity'];

export class Session {
  constructor({ id, mode = 'one-to-one', parties, deps, policy = {}, now = () => new Date(), extractor = async (t) => extractTerms(t), demo = false, amends = null }) {
    if (!Array.isArray(parties) || parties.length < 2 || parties.length > 8) throw new Error('A session needs 2 to 8 parties.');
    const names = parties.map((p) => String(p.name ?? '').trim());
    if (names.some((n) => !n) || new Set(names).size !== names.length) throw new Error('Party names must be non-empty and unique.');
    if (!['one-to-one', 'one-to-many'].includes(mode)) throw new Error('Unknown mode.');
    if (mode === 'one-to-one' && parties.length !== 2) throw new Error('One-to-one needs exactly 2 parties.');

    this.id = id;
    this.demo = Boolean(demo); // scripted by the page; the record says so
    this.mode = mode;
    this.parties = parties.map((p, i) => ({ name: names[i], lang: LANGS.includes(p.lang) ? p.lang : 'hi' }));
    this.deps = deps;
    this.policy = { ...DEFAULT_POLICY, ...policy };
    this.now = now;
    this.extractor = extractor;

    this.state = 'idle';
    this.consent = {};
    this.claims = Object.fromEntries(names.map((n) => [n, []]));
    this.draft = [];
    this.conflicts = [];
    this.confirms = {};
    this.retries = {};
    this.lastProposal = null;
    this.recordId = null;
    this.caseId = null;
    this.log = [];

    // An amendment starts from the filed terms. Everyone starts out holding those terms,
    // so one person changing a figure meets the other's old figure as a normal conflict,
    // and both have to settle it before the new version is read back.
    this.amends = amends;
    if (amends) {
      const base = (amends.terms ?? []).map(({ claimedBy, ...t }) => t);
      for (const p of this.parties) {
        if (this.mode === 'one-to-many' && p.name !== this.speaker) continue;
        this.claims[p.name] = base.map((t) => ({ ...t }));
      }
      this.draft = mergeClaims(this.claims);
    }
  }

  get speaker() {
    return this.parties[0].name;
  }

  #lang(name) {
    return this.parties.find((p) => p.name === name)?.lang ?? 'hi';
  }

  #reply(out, key, params, extra = {}) {
    const m = { ...msg(key, params), ...extra };
    out.push(m);
    // `to` and `lang` are kept so each person's page can show and speak what was said to them.
    this.log.push({ at: this.now().toISOString(), system: true, key, hi: m.hi, en: m.en, speech: m.speech, ...(m.to ? { to: m.to, lang: m.lang } : {}) });
    return m;
  }

  /** Same as saying the wake phrase. */
  start() {
    const out = [];
    if (this.state === 'idle') {
      this.state = 'consent';
      if (this.amends) this.#reply(out, 'amend_intro', { id: this.amends.id, label: this.amends.semver ?? '1.0.0', terms: this.amends.terms });
      this.#reply(out, 'consent_ask');
    }
    return this.#result(out);
  }

  /** Cancel at any point before filing. */
  undo() {
    const out = [];
    if (!CLOSED.has(this.state)) {
      this.state = 'aborted';
      this.#reply(out, 'aborted');
    }
    return this.#result(out);
  }

  /** One-to-many: whoever has not answered is recorded as silent, never as agreeing. */
  closeRound() {
    const out = [];
    if (this.state === 'readback' && this.mode === 'one-to-many') {
      for (const [name, c] of Object.entries(this.confirms)) if (c.status === 'pending') c.status = 'silent';
      this.#finalize(out);
    }
    return this.#result(out);
  }

  async say(party, text, { confidence = 1, via = 'voice' } = {}) {
    if (!this.parties.some((p) => p.name === party)) throw new Error(`Unknown party: ${party}`);
    const out = [];
    const clean = String(text ?? '').trim();
    this.log.push({ at: this.now().toISOString(), party, text: clean, via, confidence });

    if (CLOSED.has(this.state)) return this.#result(out);

    // Noise gate: a low-confidence utterance is never used.
    if (confidence < this.policy.minConfidence) {
      const n = (this.retries[party] = (this.retries[party] ?? 0) + 1);
      this.#reply(out, n > this.policy.maxRetries ? 'type_instead' : 'unclear');
      return this.#result(out);
    }
    this.retries[party] = 0;
    if (!clean) {
      this.#reply(out, 'unclear');
      return this.#result(out);
    }

    if (this.state === 'idle') {
      if (isWake(clean)) {
        this.state = 'consent';
        this.#reply(out, 'consent_ask');
      } else this.#reply(out, 'not_started');
      return this.#result(out);
    }
    if (isUndo(clean)) {
      this.state = 'aborted';
      this.#reply(out, 'aborted');
      return this.#result(out);
    }

    if (this.state === 'consent') this.#onConsent(out, party, clean);
    else if (this.state === 'listening') await this.#onListening(out, party, clean);
    else if (this.state === 'conflict') await this.#onConflict(out, party, clean);
    else if (this.state === 'readback') await this.#onReadback(out, party, clean, via);
    return this.#result(out);
  }

  // ---- states ----

  #onConsent(out, party, text) {
    if (isNo(text)) {
      this.state = 'aborted';
      this.#reply(out, 'consent_refused');
    } else if (isYes(text)) {
      this.consent[party] = true;
      if (this.parties.every((p) => this.consent[p.name])) {
        this.state = 'listening';
        this.#reply(out, 'listening');
      }
    } else this.#reply(out, 'consent_ask');
  }

  async #onListening(out, party, text) {
    if (this.#escalate(out, text)) return;
    if (isDone(text) && (this.mode === 'one-to-one' || party === this.speaker)) {
      if (!this.draft.length) this.#reply(out, 'need_terms');
      else if (this.amends && !bumpFor(diffTerms(this.amends.terms ?? [], this.draft))) this.#reply(out, 'no_change');
      else this.#enterReadback(out);
      return;
    }
    await this.#takeTerms(out, party, text);
  }

  async #onConflict(out, party, text) {
    if (this.#escalate(out, text)) return;
    if (isYes(text) && this.lastProposal && this.lastProposal.party !== party) {
      // "haan" right after the other person's figure means adopting it.
      for (const c of this.conflicts) {
        const theirs = this.claims[this.lastProposal.party].filter((t) => familyOf(t) === c.family);
        this.claims[party] = [...this.claims[party].filter((t) => familyOf(t) !== c.family), ...theirs.map((t) => ({ ...t }))];
      }
      this.#reevaluate(out);
      return;
    }
    await this.#takeTerms(out, party, text);
  }

  async #onReadback(out, party, text, via) {
    if (isYes(text)) return this.#confirm(out, party, via);
    if (isNo(text) && !/\d/.test(normalizeNumbers(text))) {
      if (this.mode === 'one-to-many' && party !== this.speaker) {
        this.confirms[party] = { status: 'objected', via, at: this.now().toISOString() };
        this.#reply(out, 'objected', { who: party });
        if (!Object.values(this.confirms).some((c) => c.status === 'pending')) this.#finalize(out);
      } else {
        this.state = 'listening';
        this.#reply(out, 'what_wrong');
      }
      return;
    }
    // A correction at read-back: apply it and read back again.
    await this.#takeTerms(out, party, text);
  }

  // ---- steps ----

  async #takeTerms(out, party, text) {
    if (this.mode === 'one-to-many' && party !== this.speaker) return; // members only confirm or object

    const corrections = parseCorrections(text);
    let changed = false;
    for (const c of corrections) changed = this.#applyCorrection(c) || changed;
    if (changed) {
      this.#reply(out, 'correction');
      this.#reevaluate(out, true);
      return;
    }

    const { terms, pendingDue, flags } = await this.extractor(text);
    if (pendingDue != null) terms.push({ kind: 'other', dueInDays: pendingDue, source: text, confidence: 'high' });
    if (!terms.length) {
      if (flags.length) this.#reply(out, 'ambiguous_number', { value: flags[0].value });
      else this.#reply(out, 'nothing_understood');
      return;
    }
    // A party's newer statement replaces their older one for the same family.
    // A newer statement updates the same term: it overrides what it restates and
    // keeps the rest ("chalo 45,000" keeps the earlier "30 din mein").
    // A stub that only carries "30 din" (no amount) is its own slot, never a full term.
    const sameSlot = (a, b) => familyOf(a) === familyOf(b) && (a.amount != null) === (b.amount != null);
    const next = [...this.claims[party]];
    for (const t of terms) {
      const i = next.findIndex((old) => sameSlot(t, old));
      if (i < 0) {
        next.push(t);
        continue;
      }
      const old = next[i];
      const set = Object.fromEntries(Object.entries(t).filter(([, v]) => v != null));
      next[i] = { ...old, ...set, kind: t.kind === 'other' ? old.kind : t.kind };
    }
    this.claims[party] = next;
    this.lastProposal = { party };
    this.draft = mergeClaims(this.claims);
    if (this.#escalate(out, '')) return;
    this.#reevaluate(out, this.state === 'readback');
  }

  #applyCorrection({ from, to }) {
    let changed = false;
    for (const terms of Object.values(this.claims)) {
      for (const t of terms) {
        for (const f of FIELDS) {
          if (t[f] === from) {
            t[f] = to;
            changed = true;
          }
        }
      }
    }
    return changed;
  }

  #reevaluate(out, backToReadback = false) {
    const was = this.state;
    this.conflicts = findConflicts(this.claims);
    this.draft = mergeClaims(this.claims);
    if (this.conflicts.length) {
      this.state = 'conflict';
      this.#reply(out, 'conflict', { conflicts: this.conflicts });
      return;
    }
    this.state = 'listening';
    if (backToReadback && this.amends && !bumpFor(diffTerms(this.amends.terms ?? [], this.draft))) this.#reply(out, 'no_change');
    else if (backToReadback) this.#enterReadback(out);
    else this.#reply(out, was === 'conflict' ? 'settled' : 'noted', { terms: this.draft });
  }

  #enterReadback(out) {
    this.state = 'readback';
    this.confirms = {};
    for (const p of this.parties) {
      const implicit = this.mode === 'one-to-many' && p.name === this.speaker;
      this.confirms[p.name] = { status: implicit ? 'confirmed' : 'pending', via: implicit ? 'speaker' : null, at: implicit ? this.now().toISOString() : null };
    }
    // Each party hears the terms in their own language.
    for (const p of this.parties) {
      if (this.confirms[p.name].status === 'pending' || this.mode === 'one-to-one') {
        this.#reply(out, 'readback', { terms: this.draft }, { to: p.name, lang: p.lang });
      }
    }
  }

  #confirm(out, party, via) {
    if (this.confirms[party]?.status === 'confirmed') return;
    const big = this.draft.some((t) => t.amount != null && t.amount > this.policy.voiceRequiredAbove);
    if (via === 'tap' && big) {
      this.#reply(out, 'need_voice');
      return;
    }
    this.confirms[party] = { status: 'confirmed', via, at: this.now().toISOString() };
    this.#reply(out, 'confirmed_by', { who: party });
    if (!Object.values(this.confirms).some((c) => c.status === 'pending')) this.#finalize(out);
  }

  #transcript() {
    return this.log.filter((l) => !l.system).map((l) => l.text).join(' ');
  }

  #escalate(out, extraText) {
    const verdict = checkEscalation(`${this.#transcript()} ${extraText}`, this.draft, this.policy);
    if (!verdict.escalate) return false;
    const c = this.deps.cases.add({
      id: this.deps.cases.all().length + 1,
      reason: verdict.reason,
      parties: this.parties,
      terms: this.draft,
      transcript: this.log.filter((l) => !l.system).map(({ at, party, text }) => ({ at, party, text })),
      at: this.now().toISOString(),
    });
    this.caseId = c.id;
    this.state = 'escalated';
    this.#reply(out, verdict.reason === 'property' ? 'escalated_property' : 'escalated_high_value');
    return true;
  }

  #finalize(out) {
    if (this.#escalate(out, '')) return;
    const complete = Object.values(this.confirms).every((c) => c.status === 'confirmed');
    const record = this.deps.records.append(
      {
        sessionId: this.id,
        mode: this.mode,
        ...(this.amends ? { supersedes: this.amends.id } : {}),
        ...(this.demo ? { demo: true } : {}),
        status: complete ? 'complete' : 'partial',
        parties: this.parties,
        terms: this.draft.map(({ source, ...t }) => t),
        confirmations: this.confirms,
        transcript: this.log.filter((l) => !l.system).map(({ at, party, text }) => ({ at, party, text })),
      },
      this.now(),
    );
    this.recordId = record.id;
    this.state = 'filed';

    for (const p of this.parties) {
      this.deps.outbox.add({
        at: this.now().toISOString(),
        channel: 'whatsapp (mock)',
        to: p.name,
        lang: p.lang,
        recordId: record.id,
        body: `${this.draft.map((t) => describeTerm(t, p.lang)).join('; ')} · #${record.id} · ${record.hash.slice(0, 8)}`,
      });
    }
    const due = this.draft.find((t) => t.dueInDays != null);
    if (due) {
      const at = new Date(this.now().getTime() + due.dueInDays * 86_400_000);
      this.deps.reminders.add({
        recordId: record.id,
        dueOn: at.toISOString().slice(0, 10),
        to: this.parties.map((p) => p.name),
        note: 'Payer is not detected yet, so the reminder goes to every party.',
        channel: 'voice call (mock)',
      });
    }
    if (complete) this.#reply(out, 'filed');
    else {
      const who = Object.entries(this.confirms).filter(([, c]) => c.status !== 'confirmed').map(([n]) => n).join(', ');
      this.#reply(out, 'filed_partial', { who });
    }
  }

  // ---- output ----

  #result(replies) {
    return { replies, state: this.state, snapshot: this.snapshot() };
  }

  snapshot() {
    return {
      id: this.id,
      mode: this.mode,
      demo: this.demo,
      amends: this.amends ? this.amends.id : null,
      state: this.state,
      parties: this.parties,
      consent: this.consent,
      claims: this.claims,
      draft: this.draft,
      conflicts: this.conflicts,
      confirms: this.confirms,
      recordId: this.recordId,
      caseId: this.caseId,
      log: this.log,
    };
  }
}
