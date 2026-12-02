// Language packs. Every word Gawah's rules read to understand a spoken sentence (dates, who gave the money,
// "twice of what I paid") lives in one data file per language in this folder, not in the code. The code
// in src/when.js and src/infer.js is the same for every language.
//
// To add a language: copy en.js, change the words, add it to PACKS below, run `npm test`. The completeness test
// says which keys are missing. A pack can leave out `direction` or `multipliers`: Gawah then asks the person
// instead of guessing. A language with no pack at all is handled in src/deal.js by a labelled machine translation
// into English, which the same rules then read. Nothing here ever asks a model to decide anything.

import en from './en.js';
import hiLatn from './hi-latn.js';
import hi from './hi.js';
import te from './te.js';
import es from './es.js';
import fr from './fr.js';
import ta from './ta.js';
import bn from './bn.js';
import mr from './mr.js';

export const PACKS = [en, hiLatn, hi, te, es, fr, ta, bn, mr];

/** Keys every pack must have. `direction`, `favour`, `multipliers`, `numbers`, `ambiguous`, `blockers` are optional. */
export const REQUIRED = {
  top: ['id', 'lang', 'name', 'scripts', 'status', 'days', 'words', 'weekdays', 'months', 'dayWord', 'past', 'future'],
  days: ['today', 'tomorrow', 'dayAfter'],
  words: ['nextWeek', 'nextMonth', 'monthEnd', 'fullMoon', 'newMoon', 'next'],
};
const DIRECTION_SETS = ['lentStrong', 'borrowedStrong', 'lentSoft', 'borrowedSoft'];

/** A list of what is wrong with a pack. Empty means it is complete. */
export function checkPack(p) {
  const bad = [];
  for (const k of REQUIRED.top) if (p[k] == null) bad.push(`missing ${k}`);
  for (const k of REQUIRED.days) if (!Array.isArray(p.days?.[k]) || !p.days[k].length) bad.push(`days.${k} is empty`);
  for (const k of REQUIRED.words) if (!Array.isArray(p.words?.[k]) || !p.words[k].length) bad.push(`words.${k} is empty`);
  if (p.weekdays?.length !== 7 || p.weekdays.some((w) => !Array.isArray(w) || !w.length)) bad.push('weekdays needs 7 lists, Sunday first');
  if (p.months?.length !== 12 || p.months.some((w) => !Array.isArray(w) || !w.length)) bad.push('months needs 12 lists, January first');
  if (!Array.isArray(p.scripts) || !p.scripts.length) bad.push('scripts is empty');
  if (!['in use', 'draft'].includes(p.status)) bad.push("status must be 'in use' or 'draft'");
  if (!p.past?.length || !p.future?.length) bad.push('past and future need words');
  if (p.favour) {
    const f = p.favour;
    if (!['SVO', 'SOV'].includes(f.order)) bad.push("favour.order must be 'SVO' or 'SOV'");
    for (const k of ['iDo', 'youDo', 'money']) if (!Array.isArray(f[k]) || !f[k].length) bad.push(`favour.${k} is empty`);
    if (!f.iouMe?.length && !f.iouYou?.length && !f.cue?.length) bad.push('favour needs iouMe, iouYou or cue words');
  }
  if (p.direction) {
    const sets = DIRECTION_SETS.filter((s) => p.direction[s]?.length || p.direction.phrases?.[s]?.length);
    if (!sets.length) bad.push('direction has no patterns');
    const tokens = Object.keys(p.direction.tokens ?? {});
    for (const s of DIRECTION_SETS) for (const t of p.direction[s] ?? []) {
      for (const [, name] of t.matchAll(/\{(\w+)\}/g)) if (!tokens.includes(name)) bad.push(`direction.${s} uses {${name}} which tokens does not list`);
      try { new RegExp(t.replace(/\{\w+\}/g, 'x'), 'iu'); } catch (e) { bad.push(`direction.${s} is not a valid pattern: ${t}`); }
    }
  }
  return bad;
}

// Scripts the rules can tell apart by the letters alone.
const SCRIPT_RES = {
  Latin: /[A-Za-zÀ-ɏ]/, Devanagari: /[ऀ-ॿ]/, Telugu: /[ఀ-౿]/, Tamil: /[஀-௿]/,
  Bengali: /[ঀ-৿]/, Kannada: /[ಀ-೿]/, Malayalam: /[ഀ-ൿ]/, Gujarati: /[઀-૿]/,
  Gurmukhi: /[਀-੿]/, Odia: /[଀-୿]/, Arabic: /[؀-ۿ]/, Cyrillic: /[Ѐ-ӿ]/,
  Greek: /[Ͱ-Ͽ]/, Hangul: /[가-힯]/, Han: /[一-鿿]/, Kana: /[぀-ヿ]/, Thai: /[฀-๿]/, Hebrew: /[֐-׿]/,
};

/**
 * Which packs read this text. A pack applies when its script is in the text. Packs marked `always` read all Latin text
 * (English and Latin-letter Hindi). Other Latin packs (Spanish, French) apply only when a language hint names them.
 * `uncovered` lists the scripts in the text that no pack reads: those statements go to the machine-translation fallback.
 * @param {string} text
 * @param {{hints?: string[], only?: string[]}} opts  hints: language ids the people said they use; only: force these pack ids
 */
export function packsFor(text, { hints = [], only = null } = {}) {
  if (only) return { packs: PACKS.filter((p) => only.includes(p.id)), present: [], uncovered: [] };
  const s = String(text ?? '');
  const present = Object.entries(SCRIPT_RES).filter(([, re]) => re.test(s)).map(([k]) => k);
  const want = new Set(hints.filter(Boolean).map((h) => String(h).toLowerCase().split('-')[0]));
  const packs = PACKS.filter((p) => p.scripts.some((sc) => present.includes(sc))
    && (!p.scripts.includes('Latin') || p.always || want.has(p.lang) || markerRe(p)?.test(s)));
  // No letters at all ("5 tarikh"): read it as English and Hindi in Latin letters.
  if (!present.length) packs.push(...PACKS.filter((p) => p.always));
  const uncovered = present.filter((sc) => !PACKS.some((p) => p.scripts.includes(sc)));
  // Latin text whose speaker named a language with no Latin pack and no always-pack of its own is not covered either.
  return { packs: [...new Set(packs)], present, uncovered };
}

// A Latin-letter pack that is not `always` also applies when the text itself contains one of its own date words or
// direction phrases ("mañana", "hier", "le presté"). That is how Spanish typed on an English screen is still read.
const markers = new Map();
function markerRe(p) {
  if (!markers.has(p.id)) {
    const list = [
      ...Object.values(p.days ?? {}).flat(), ...['nextWeek', 'nextMonth', 'monthEnd', 'fullMoon', 'newMoon'].flatMap((k) => p.words?.[k] ?? []),
      ...(p.weekdays ?? []).flat(), ...(p.months ?? []).flat(),
      ...Object.values(p.direction?.phrases ?? {}).flat(), ...(p.blockers ?? []),
    ];
    markers.set(p.id, wordsRe(list));
  }
  return markers.get(p.id);
}

/** True when a language id has a pack of its own (so no translation is needed to read it). */
export const hasPack = (lang) => PACKS.some((p) => p.lang === String(lang ?? '').toLowerCase().split('-')[0]);

// ---- building matchers from the lists ----------------------------------------------------------------------------
const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
/** One alternation of phrases, longest first so a short word never hides a longer phrase. */
export const alternation = (list) => [...new Set(list.map((x) => String(x).trim()).filter(Boolean))]
  .sort((a, b) => b.length - a.length).map(escape).join('|');
export const LEFT = '(?<![\\p{L}\\p{M}])';
export const RIGHT = '(?![\\p{L}\\p{M}])';
/** A regular expression for whole words or phrases from a list, or null when the list is empty. */
export function wordsRe(list, flags = 'iu') {
  const a = alternation(list);
  return a ? new RegExp(`${LEFT}(?:${a})${RIGHT}`, flags) : null;
}
const clean = (t) => String(t ?? '').replace(/[‘’]/g, "'");
export { clean };

const cache = new Map();
/** The words of several packs put together, built once per set of packs. */
export function lexicon(packs) {
  const key = packs.map((p) => p.id).join('+');
  if (cache.has(key)) return cache.get(key);
  const cat = (f) => packs.flatMap(f);
  const lex = {
    key, packs,
    days: Object.fromEntries(['today', 'tomorrow', 'dayAfter', 'in3', 'yesterday', 'dayBefore'].map((k) => [k, cat((p) => p.days?.[k] ?? [])])),
    words: Object.fromEntries(['nextWeek', 'nextMonth', 'monthEnd', 'fullMoon', 'newMoon', 'next', 'this'].map((k) => [k, cat((p) => p.words?.[k] ?? [])])),
    weekdays: Array.from({ length: 7 }, (_, i) => cat((p) => p.weekdays?.[i] ?? [])),
    months: Array.from({ length: 12 }, (_, i) => cat((p) => p.months?.[i] ?? [])),
    dayWord: cat((p) => p.dayWord ?? []), ordinal: cat((p) => p.ordinal ?? []), dateOf: cat((p) => p.dateOf ?? []),
    past: cat((p) => p.past ?? []), future: cat((p) => p.future ?? []),
    ambiguous: new Set(cat((p) => p.ambiguous ?? []).map((w) => w.toLowerCase())),
    blockers: cat((p) => p.blockers ?? []),
    tokens: {}, patterns: { lentStrong: [], borrowedStrong: [], lentSoft: [], borrowedSoft: [] },
    mult: {}, numbers: { small: [], mult: [], frac: [] },
    favours: [], // one entry per pack that has favour words
  };
  for (const p of packs) {
    for (const [name, list] of Object.entries(p.direction?.tokens ?? {})) (lex.tokens[name] ??= []).push(...list);
    for (const k of Object.keys(lex.patterns)) {
      for (const t of p.direction?.[k] ?? []) lex.patterns[k].push({ template: t, pack: p.id });
      for (const ph of p.direction?.phrases?.[k] ?? []) lex.patterns[k].push({ phrase: ph, pack: p.id });
    }
    if (p.favour) lex.favours.push({ pack: p.id, ...p.favour });
    for (const [k, list] of Object.entries(p.multipliers ?? {})) (lex.mult[k] ??= []).push(...list);
    for (const k of ['small', 'mult', 'frac']) lex.numbers[k].push(...(p.numbers?.[k] ?? []));
  }
  lex.directionRes = Object.fromEntries(Object.keys(lex.patterns).map((k) => [k, compilePatterns(lex, lex.patterns[k])]));
  cache.set(key, lex);
  return lex;
}

function compilePatterns(lex, list) {
  const out = [];
  for (const item of list) {
    if (item.phrase) { const re = wordsRe([item.phrase]); if (re) out.push(re); continue; }
    let ok = true;
    const src = item.template.replace(/\{(\w+)\}/g, (_, name) => {
      const words = lex.tokens[name];
      if (!words?.length) { ok = false; return ''; }
      return `${LEFT}(?:${alternation(words)})${RIGHT}`;
    });
    if (ok) out.push(new RegExp(src, 'iu'));
  }
  return out;
}
