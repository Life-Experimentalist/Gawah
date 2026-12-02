// Favours, IOUs and swaps with no money in them, read with rules. "I owe you one." "I'll fix your bike and you drive me
// to the station." "Help me move on Saturday as a favour."
//
// Gawah keeps what each person said they would do in their own words, quoted. It does not rewrite it, judge it or
// guess what a vague favour is: if the words do not say, the term says "a favour" and a question asks what it is.
// The words that start and join what people will do are data, in the language packs (src/locales, the `favour` key).
// A clause with a number or a money word in it is not a favour: it is a deal for money and goes the other way.

import { LEFT, RIGHT, alternation, clean, lexicon, packsFor, wordsRe } from './locales/index.js';

const MAX_WORDS = 24;
const MONEYISH = /\d|[₹$€£]|\b(?:rs|inr)\b/iu;

function compiled(lex) {
  if (lex.fav) return lex.fav;
  const all = (k) => lex.favours.flatMap((f) => f[k] ?? []);
  const markers = lex.favours.flatMap((f) => [['iDo', 'speaker'], ['youDo', 'other']].map(([key, by]) => ({
    re: wordsRe(f[key] ?? [], 'giu'), by, order: f.order,
  }))).filter((m) => m.re);
  const strip = alternation([...all('join'), ...all('swap')]);
  lex.fav = {
    markers,
    iouMe: wordsRe(all('iouMe')), iouYou: wordsRe(all('iouYou')),
    cue: wordsRe(all('cue')),
    money: wordsRe(all('money')),
    // join and swap words at the edge of a clause, and the speaker's own pronoun at the start of one
    edgeStart: new RegExp(`^(?:[\\s,;:–—-]|${LEFT}(?:${strip || '(?!)'})${RIGHT})+`, 'iu'),
    edgeEnd: new RegExp(`(?:[\\s,;:–—-]|${LEFT}(?:${strip || '(?!)'})${RIGHT})+$`, 'iu'),
    subject: wordsRe(all('subjects')),
  };
  return lex.fav;
}

const squash = (s) => s.replace(/\s+/g, ' ').trim();
const norm = (s) => squash(String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ''));

/** Tidy a clause for display without changing a word: trim joiners, a leading pronoun, quotes, and cap its length. */
function tidy(raw, fav, { dropSubject }) {
  let s = squash(raw.replace(/^["'“”‘’]+|["'“”‘’]+$/g, ''));
  for (let i = 0; i < 4; i++) {
    const before = s;
    s = s.replace(fav.edgeStart, '').replace(fav.edgeEnd, '');
    if (dropSubject && fav.subject) {
      const m = fav.subject.exec(s);
      if (m && m.index === 0) s = s.slice(m[0].length);
    }
    if (s === before) break;
  }
  s = squash(s);
  const parts = s.split(' ');
  if (parts.length > MAX_WORDS) s = `${parts.slice(0, MAX_WORDS).join(' ')}…`;
  return s;
}

const hasMoney = (s, fav) => MONEYISH.test(s) || Boolean(fav.money?.test(s));
const letters = (s) => (s.match(/\p{L}/gu) ?? []).length;

/**
 * Read the favours in a text.
 * @param {string} text
 * @param {{packs?: object[], whens?: object[]}} opts  whens: the dates found in the whole text (src/when.js), so each side can have its own
 * @returns {{terms: object[], masked: string}} masked is the text with each sentence that became a favour blanked out, so the money rules do not read it
 */
export function readFavours(text, { packs, whens = [] } = {}) {
  const raw = clean(text);
  const lex = lexicon(packs ?? packsFor(raw).packs);
  if (!lex.favours.length) return { terms: [], masked: String(text ?? '') };
  const fav = compiled(lex);
  const terms = [];
  let masked = String(text ?? '');
  for (const m of raw.matchAll(/[^.!?।\n]+/g)) {
    const found = readSentence(m[0], m.index, fav, whens, raw);
    if (!found) continue;
    terms.push(found);
    masked = `${masked.slice(0, m.index)}${' '.repeat(m[0].length)}${masked.slice(m.index + m[0].length)}`;
  }
  return { terms, masked };
}

function dueFor(whens, from, to) {
  const w = whens.find((x) => x.role === 'due' && x.index >= from && x.index < to);
  return w ? due(w) : null;
}
const due = (w) => ({ dueOn: w.on, dueInDays: w.days, dueSaid: w.phrase, ...(w.approx ? { dueApprox: true, ...(w.moonAt ? { dueMoonAt: w.moonAt } : {}) } : {}) });

function readSentence(s, offset, fav, whens, whole) {
  const end = offset + s.length;
  // An IOU with no number: "I owe you one". It owes a favour, and nothing says what it is.
  if (!MONEYISH.test(s)) {
    const me = fav.iouMe?.exec(s);
    const you = fav.iouYou?.exec(s);
    // "I owe you one, I'll pay you back" talks about money: not a favour. The IOU phrase itself is not what is checked.
    if ((me || you) && hasMoney(s.replace(me?.[0] ?? you[0], ' '), fav)) return null;
    if (me && !you) return { kind: 'favour', iou: true, sides: [{ by: 'speaker', what: null }], confidence: 'high', source: squash(s) };
    if (you && !me) return { kind: 'favour', iou: true, sides: [{ by: 'other', what: null }], confidence: 'high', source: squash(s) };
  }
  // Who says they will do what.
  const marks = [];
  for (const mk of fav.markers) for (const hit of s.matchAll(new RegExp(mk.re.source, mk.re.flags.includes('g') ? mk.re.flags : `${mk.re.flags}g`))) {
    marks.push({ by: mk.by, order: mk.order, start: hit.index, end: hit.index + hit[0].length });
  }
  marks.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const m of marks) if (!kept.some((k) => m.start < k.end && k.start < m.end)) kept.push(m);
  if (!kept.length) return null;
  const clauses = kept.map((m, i) => {
    // Verb-first languages: what follows the marker. Verb-last languages: what leads up to it, with the verb.
    const from = m.order === 'SOV' ? (kept[i - 1]?.end ?? 0) : m.end;
    const to = m.order === 'SOV' ? m.end : (kept[i + 1]?.start ?? s.length);
    return { by: m.by, from, to, what: tidy(s.slice(from, to), fav, { dropSubject: true }) };
  });
  const sides = [];
  for (const by of ['speaker', 'other']) {
    const mine = clauses.filter((c) => c.by === by && letters(c.what) >= 2);
    if (!mine.length) continue;
    if (mine.some((c) => hasMoney(c.what, fav))) return null; // a deal for money, not a favour
    const span = { from: Math.min(...mine.map((c) => c.from)), to: Math.max(...mine.map((c) => c.to)) };
    sides.push({ by, what: mine.map((c) => c.what).join('; '), span });
  }
  if (!sides.length || clauses.some((c) => hasMoney(c.what, fav) && letters(c.what) >= 2)) return null;
  const both = sides.length === 2;
  // One side alone needs a word that says it is a favour. Without it, "I will come tomorrow" is just talk.
  if (!both && !fav.cue?.test(s)) return null;
  // Each side gets the date that was said inside its own words. A date said outside both goes to every side.
  const spare = dueFor(whens, offset, end);
  const out = sides.map(({ span, ...side }) => {
    const own = dueFor(whens, offset + span.from, offset + span.to) ?? (both ? null : spare);
    return { ...side, ...(own ?? {}) };
  });
  if (both) {
    const loose = whens.find((x) => x.role === 'due' && x.index >= offset && x.index < end && !sides.some(({ span }) => x.index >= offset + span.from && x.index < offset + span.to));
    if (loose) for (const o of out) if (!o.dueOn) Object.assign(o, due(loose));
  }
  void whole;
  return { kind: 'favour', iou: false, sides: out, confidence: 'high', source: squash(s) };
}

/** The same favour said twice is one favour. Two sides in either order are the same. */
export const favourKey = (t) => (t.iou ? `iou:${t.sides[0].by}` : [...new Set(t.sides.map((x) => x.by))].sort().join('+'));
export const sameWords = (a, b) => norm(a) === norm(b);

/**
 * Put real people on the relative sides ("speaker" and "other"), and keep their names with the term so it reads
 * the same everywhere (the screen, the document, the evidence pack, a sealed record).
 */
export function resolveFavours(terms, me, other) {
  for (const t of terms) {
    if (t.kind !== 'favour') continue;
    t.sides = t.sides.map((s) => {
      if (s.by !== 'speaker' && s.by !== 'other') return s;
      const who = s.by === 'speaker' ? me : other;
      const to = s.by === 'speaker' ? other : me;
      return { ...s, by: who.id, name: who.name, to: to.name };
    });
  }
  return terms;
}
