// Reading one statement for its terms. Rules do the reading, in whichever language packs apply (src/locales).
// When a statement is in a language no pack covers, the model may TRANSLATE it into English, and the same rules
// then read the English. That is the only thing a model does here, and it is shown: the person sees the English,
// the provider's name and a note that it is machine-made, and the original words are kept as they were said.
// A model never decides a number, a date, who gave the money or any other term.

import { extractTerms } from './extract.js';
import { sameNumbers } from './localise.js';
import { PACKS, hasPack, packsFor } from './locales/index.js';
import { isKnownLang } from './langs.js';

const ENGLISH = PACKS.filter((p) => p.always);
const letters = (s) => (String(s).match(/\p{L}/gu) ?? []).length;
const hasLatinPack = (lang) => PACKS.some((p) => p.lang === String(lang).toLowerCase().split('-')[0] && p.scripts.includes('Latin'));
const nothing = (f) => !f.terms.length && !f.refine && !f.pendingDue;

/**
 * @param {string} said
 * @param {{now: Date, hints?: string[], from?: string|null, providers?: object}} opts
 *   hints: the languages the people use (screen languages, the speech language). from: the spoken language when the writing settles it.
 * @returns {Promise<{found: object, read: null | {how:'translation', english:string, provider:string|null, numbers:'same'|'from-words'}|{how:'none', why:string}}>}
 */
export async function readStatement(said, { now, hints = [], from = null, providers = null } = {}) {
  const cover = packsFor(said, { hints });
  const found = extractTerms(said, { now, packs: cover.packs });
  const llm = providers?.llm;
  // Translate only when the rules cannot read the words: a script no pack covers, or nothing found in the text.
  const unreadable = cover.uncovered.length > 0;
  // Latin letters from someone whose language has no Latin-letter pack (romanised Telugu, say): the rules read the digits,
  // but not "who gave" or "when". A translation is tried, and used only if it adds something.
  const latinHint = cover.present.includes('Latin') && hints.some((h) => h && isKnownLang(h) && h !== 'en' && !hasLatinPack(h));
  const worth = unreadable || (nothing(found) && letters(said) >= 6) || (latinHint && !found.refine && letters(said) >= 6);
  if (!worth) return { found, read: null };
  if (!llm?.available) return { found, read: unreadable ? { how: 'none', why: 'no-model' } : null };
  let english;
  try {
    const r = await llm.translate(said, from ?? 'auto', 'en');
    english = { text: String(r.text ?? '').trim(), provider: r.provider ?? null };
  } catch {
    return { found, read: unreadable ? { how: 'none', why: 'no-answer' } : null };
  }
  if (!english.text) return { found, read: unreadable ? { how: 'none', why: 'no-answer' } : null };
  // The translation may not change a number that was written as digits. If it does, it is not used at all.
  const hasDigits = /\d/.test(said);
  if (hasDigits && !sameNumbers(said, english.text)) return { found, read: { how: 'none', why: 'numbers-differ' } };
  // Same words back (the text was already English): nothing was translated, so nothing is labelled.
  const plain = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (plain(english.text) === plain(said)) return { found, read: null };
  const again = extractTerms(english.text, { now, packs: ENGLISH });
  if (nothing(again)) return { found, read: unreadable ? { how: 'none', why: 'nothing-read' } : null };
  // Without a script that no pack covers, the rules already read something. The translation replaces it only if it adds
  // a direction or a date, or a term the first reading missed.
  if (!unreadable && !again.refine && again.terms.length <= found.terms.length) return { found, read: null };
  // Terms read from a translation are never "high" confidence: the read-back is how they get checked.
  for (const t of again.terms) t.confidence = 'medium';
  return { found: again, read: { how: 'translation', english: english.text, provider: english.provider, numbers: hasDigits ? 'same' : 'from-words' } };
}
