// Reading between the lines, with rules. Who gave the money, and who pays it back. "Twice of what I paid".
// Each reading says how sure it is. A weak reading is only used where it cannot do harm, and anything the
// rules cannot settle is left empty and turned into a question for the person. No model is involved.
// The words of each language are data, in src/locales/. Nothing in this file is specific to one language.

import { RIGHT, alternation, clean, lexicon, packsFor } from './locales/index.js';

const lexFor = (text, packs) => lexicon(packs ?? packsFor(text).packs);

/**
 * @returns {{dir:'speaker_lent'|'speaker_borrowed', strong:boolean}|null}
 *   speaker_lent: the speaker gave the money, the other person owes it.
 *   Returns null when nothing is said, or when the words point both ways.
 */
export function readDirection(text, { packs } = {}) {
  const t = clean(text);
  const { directionRes: r } = lexFor(t, packs);
  const any = (list) => list.some((re) => re.test(t));
  const lent = any(r.lentStrong) ? 2 : any(r.lentSoft) ? 1 : 0;
  const borrowed = any(r.borrowedStrong) ? 2 : any(r.borrowedSoft) ? 1 : 0;
  if (lent && borrowed) return null;
  if (lent) return { dir: 'speaker_lent', strong: lent === 2 };
  if (borrowed) return { dir: 'speaker_borrowed', strong: borrowed === 2 };
  return null;
}

// ---- "twice of what I paid" -----------------------------------------------------------------------------
const group = (list) => alternation(list);

function referenceRes(lex) {
  if (lex.reference) return lex.reference;
  const m = lex.mult;
  const g = (k) => group(m[k] ?? []);
  const times = g('times');
  const notCount = g('notCount');
  const notA = notCount ? `(?!\\s*(?:${notCount}))` : '';
  const ofWord = g('of'); const what = g('what');
  // "of what I gave", "ka jitna": the words that point back at the amount already given.
  const ofWhat = what ? `(?:\\s+(?:${ofWord ? `(?:${ofWord})` : '(?!)'})?\\s*(?:${what})(?![\\p{L}\\p{M}])[^\\d.!?।,;]*)?` : '';
  const items = [];
  const push = (list, factor, source) => { const a = group(list); if (a) items.push([a, factor, source]); };
  if (times) {
    push(m.oneAndHalf ?? [], 1.5, `(?:${g('oneAndHalf')})\\s+(?:${times})`);
    push(m.twoAndHalf ?? [], 2.5, `(?:${g('twoAndHalf')})\\s+(?:${times})`);
  }
  // "one and a half of what" (no "times" word) is read only when it points back at an amount.
  if (g('oneAndHalf') && what) items.push([null, 1.5, `(?:${g('oneAndHalf')})(?=\\s+(?:${ofWord || '(?!)'})\\s+(?:${what}))`]);
  if (g('two')) items.push([null, 2, `(?:${g('two')})`]);
  if (g('three')) items.push([null, 3, `(?:${g('three')})`]);
  if (g('half') && ofWord) items.push([null, 0.5, `(?:${g('half')})(?=\\s+(?:${ofWord}))`]);
  lex.reference = {
    words: items.map(([, factor, src]) => [new RegExp(`(?<![\\p{L}\\p{M}\\d.])(?:${src})${RIGHT}${notA}(${ofWhat})`, 'iu'), factor]),
    times: times ? new RegExp(`(?<![\\p{L}\\p{M}\\d.])(\\d+(?:\\.\\d+)?)\\s*(?:${times})${RIGHT}`, 'iu') : null,
  };
  return lex.reference;
}

/** @returns {{factor:number, index:number, length:number}|null} */
export function readReference(text, { packs } = {}) {
  const t = clean(text);
  const ref = referenceRes(lexFor(t, packs));
  for (const [re, factor] of ref.words) {
    const m = re.exec(t);
    if (m) return { factor, index: m.index, length: m[0].length };
  }
  // "3 times what I gave" (digits, or words turned into digits)
  const m = ref.times?.exec(t);
  if (m && Number(m[1]) > 0 && Number(m[1]) <= 20) return { factor: Number(m[1]), index: m.index, length: m[0].length };
  return null;
}

/** Remove a span from a sentence, so its words do not get read as an amount. */
export const without = (text, span) => (span ? `${text.slice(0, span.index)} ${text.slice(span.index + span.length)}` : text);
