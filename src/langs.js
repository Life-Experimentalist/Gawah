// The languages Gawah has fixed wording for, and where each one stands.
//
// This is a registry, not a claim about what a speech model can do. Gemini and other providers hear and
// speak many more languages than these. Gawah's own words (questions, read-backs, warnings) are fixed text
// that a person must be able to check, so a language is only listed here once that text exists for it.
// Any language a provider supports can be heard and translated into these; adding one to Gawah itself
// means adding its fixed text, its number words and a native reviewer.
//
// `reviewed` is true only after a native speaker has read the fixed text. Until then the interface says so.

export const LANGUAGES = {
  en: { name: 'English', native: 'English', bcp47: 'en-IN', script: 'Latin', digits: null, reviewed: true },
  hi: { name: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN', script: 'Devanagari', digits: '०१२३४५६७८९', reviewed: false },
  te: { name: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN', script: 'Telugu', digits: '౦౧౨౩౪౫౬౭౮౯', reviewed: false },
};

export const LANGS = Object.keys(LANGUAGES);
export const DEFAULT_LANG = 'hi';
export const isLang = (l) => Object.hasOwn(LANGUAGES, l);

/** The text for a language, or English when that language has none yet. Never undefined for `en`. */
export const pick = (obj, lang) => obj?.[lang] ?? obj?.en;

/** For a model prompt: "Telugu (Telugu script)". */
export const promptName = (lang) => {
  const l = LANGUAGES[lang];
  return l ? (l.script === 'Latin' ? l.name : `${l.name} (${l.script} script)`) : String(lang);
};
