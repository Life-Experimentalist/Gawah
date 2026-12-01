// Which language was spoken? A rule, not a model, and only where the writing itself tells us.
// The language a person picks in the app is for the words on their screen. They can speak any language.
// The transcription is kept as heard. English is the standard form every statement is also put into.
import { isKnownLang } from './langs.js';

// One script, one language: only these can be told apart by the letters alone.
// Devanagari is also used by Marathi, Nepali and others, so it is reported as the script, not a language.
const SCRIPTS = [
  ['te', /[ఀ-౿]/g],
  ['ta', /[஀-௿]/g],
  ['kn', /[ಀ-೿]/g],
  ['ml', /[ഀ-ൿ]/g],
  ['bn', /[ঀ-৿]/g],
  ['gu', /[઀-૿]/g],
  ['pa', /[਀-੿]/g],
  ['or', /[଀-୿]/g],
];
const DEVANAGARI = /[ऀ-ॿ]/g;
const LATIN = /[A-Za-z]/g;
const count = (s, re) => (s.match(re) ?? []).length;

/**
 * Returns { lang, script, mixed }.
 *  lang  — a language id when the script settles it, else null (Devanagari, Latin, or no letters).
 *  script — the dominant script name, or null.
 *  mixed — true when two scripts are both clearly present (Hindi and English in one sentence).
 * Romanised Hindi ("Main Meera ko 5000 dunga") is Latin script, so it gives lang null: the rule does not guess.
 */
export function detectSpoken(text) {
  const s = String(text ?? '');
  const found = [
    ...SCRIPTS.map(([lang, re]) => ({ lang, script: lang, n: count(s, re) })),
    { lang: null, script: 'Devanagari', n: count(s, DEVANAGARI) },
    { lang: null, script: 'Latin', n: count(s, LATIN) },
  ].filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  if (!found.length) return { lang: null, script: null, mixed: false };
  const [top, second] = found;
  const lang = top.lang && isKnownLang(top.lang) ? top.lang : null;
  return { lang, script: top.script, mixed: Boolean(second && second.n >= 3) };
}
