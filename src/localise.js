// Gawah's own sentences in a language that has no fixed wording yet.
//
// English, Hindi and Telugu have fixed text. For any other language the model (Gemini first) translates
// the English sentence. That output is labelled as machine-made wherever it is shown, and it is never
// trusted with a number: a rule compares every number in the English with every number in the translation
// and, if they differ at all, the person gets the English sentence instead. Nothing here decides a term,
// an approval or what is filed.

import { createHash } from 'node:crypto';
import { isMachine } from './langs.js';

/** Every number in a text as a string of ASCII digits, with separators removed, in order. */
export function numbersIn(text) {
  const ascii = String(text ?? '').replace(/\p{Nd}/gu, (d) => String(d.normalize('NFKD').codePointAt(0) - zeroOf(d)));
  // 5,000 / 5.000 / 5 000 / 5'000 / 5,00,000 -> 5000 / 500000 ; a lone separator not followed by a digit group stays a break.
  return (ascii.match(/\d+(?:[,.'   ]\d{2,3})*/g) ?? []).map((n) => n.replace(/\D/g, ''));
}
function zeroOf(d) {
  // The code point of the zero in the same Unicode block as d (digits are 10 consecutive code points).
  const cp = d.codePointAt(0);
  let z = cp;
  while (/\p{Nd}/u.test(String.fromCodePoint(z - 1)) && cp - z < 9) z--;
  return z;
}

/** True only when the translation carries exactly the same numbers as the source. */
export function sameNumbers(source, translated) {
  const a = numbersIn(source).sort();
  const b = numbersIn(translated).sort();
  return a.length === b.length && a.every((n, i) => n === b[i]);
}

const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24);

/**
 * Translate several English sentences into `to`.
 * Returns { lang, provider, items: [{ en, text, machine, checked }], note }. `machine` is true when `text` was
 * written by the model and passed the number check; otherwise `text` is the English and `checked` says why.
 */
export function makeLocaliser({ providers, cache = new Map() }) {
  return async function localise(texts, to) {
    const list = texts.map((t) => String(t ?? ''));
    if (!isMachine(to)) return { lang: to, provider: null, items: list.map((en) => ({ en, text: en, machine: false })), note: 'fixed' };
    if (!providers?.llm?.available) {
      return { lang: to, provider: null, items: list.map((en) => ({ en, text: en, machine: false, why: 'no-model' })), note: 'no-model' };
    }
    let provider = null;
    const items = await Promise.all(list.map(async (en) => {
      if (!en.trim()) return { en, text: en, machine: false };
      const key = `${to}:${sha(en)}`;
      let hit = cache.get(key);
      if (!hit) {
        try {
          const r = await providers.llm.translate(en, 'en', to);
          hit = { text: String(r.text ?? '').trim(), provider: r.provider };
        } catch {
          hit = { text: '', provider: null };
        }
        cache.set(key, hit);
      }
      if (hit.provider) provider = hit.provider;
      if (!hit.text) return { en, text: en, machine: false, why: 'no-answer' };
      if (!sameNumbers(en, hit.text)) return { en, text: en, machine: false, why: 'numbers-differ' };
      return { en, text: hit.text, machine: true };
    }));
    return { lang: to, provider, items, note: items.every((i) => i.machine) ? 'machine' : items.some((i) => i.machine) ? 'partly' : 'english' };
  };
}
