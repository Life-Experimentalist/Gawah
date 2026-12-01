// The languages Gawah has fixed wording for, and where each one stands.
//
// This is a registry, not a claim about what a speech model can do. Gemini and other providers hear and
// speak many more languages than these. Gawah's own words (questions, read-backs, warnings) are fixed text
// that a person must be able to check, so a language is only listed here once that text exists for it.
// Any language a provider supports can be heard and translated into these; adding one to Gawah itself
// means adding its fixed text, its number words and a native reviewer.
//
// `reviewed` is true only after a native speaker has read the fixed text. Until then the interface says so.
//
// Two tiers:
//   fixed   : en, hi, te. Every sentence Gawah says is written text that a person can read and check.
//   machine : every other language in MACHINE below. Gawah's own sentences are translated by the model
//             (Gemini first) from the English text, shown labelled as machine-made, and checked by a rule:
//             if a number in the English is missing or changed in the translation, the person gets the
//             English instead (src/localise.js). The recording, not the translation, is the record.

export const LANGUAGES = {
  en: { name: 'English', native: 'English', bcp47: 'en-IN', script: 'Latin', digits: null, reviewed: true },
  hi: { name: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN', script: 'Devanagari', digits: '०१२३४५६७८९', reviewed: false },
  te: { name: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN', script: 'Telugu', digits: '౦౧౨౩౪౫౬౭౮౯', reviewed: false },
};


// Languages Gemini can speak, from Google's Gemini-TTS language table (87 locales, read 1 December 2026), plus the
// languages its transcription model can hear that the speech table does not list (the transcribe page, read the same day).
// Regional variants are folded into one id. `speech` is Google's launch label for that locale: 'ga' or
// 'preview'. 'hear' means the transcription model lists the language but the speech table does not: Gemini can
// listen and translate, and the explanation is spoken by the phone's own voice if it has one. This says a voice exists. It says nothing about how well Gawah's deal wording survives
// translation into the language; that has not been measured for any language here.
// [id, English name, native name or null, Gemini's BCP-47 code, 'ga' | 'preview' | 'hear', script or null]
const MACHINE = [
  ['ar', 'Arabic', 'العربية', 'ar-EG', 'ga', 'Arabic'],
  ['bn', 'Bangla', 'বাংলা', 'bn-IN', 'ga', 'Bengali'],
  ['nl', 'Dutch', 'Nederlands', 'nl-NL', 'ga', null],
  ['fr', 'French', 'Français', 'fr-FR', 'ga', null],
  ['de', 'German', 'Deutsch', 'de-DE', 'ga', null],
  ['id', 'Indonesian', 'Bahasa Indonesia', 'id-ID', 'ga', null],
  ['it', 'Italian', 'Italiano', 'it-IT', 'ga', null],
  ['ja', 'Japanese', '日本語', 'ja-JP', 'ga', 'Japanese'],
  ['ko', 'Korean', '한국어', 'ko-KR', 'ga', 'Hangul'],
  ['mr', 'Marathi', 'मराठी', 'mr-IN', 'ga', 'Devanagari'],
  ['pl', 'Polish', 'Polski', 'pl-PL', 'ga', null],
  ['pt', 'Portuguese', 'Português', 'pt-BR', 'ga', null],
  ['ro', 'Romanian', 'Română', 'ro-RO', 'ga', null],
  ['ru', 'Russian', 'Русский', 'ru-RU', 'ga', 'Cyrillic'],
  ['es', 'Spanish', 'Español', 'es-ES', 'ga', null],
  ['ta', 'Tamil', 'தமிழ்', 'ta-IN', 'ga', 'Tamil'],
  ['th', 'Thai', 'ไทย', 'th-TH', 'ga', 'Thai'],
  ['tr', 'Turkish', 'Türkçe', 'tr-TR', 'ga', null],
  ['uk', 'Ukrainian', 'Українська', 'uk-UA', 'ga', 'Cyrillic'],
  ['vi', 'Vietnamese', 'Tiếng Việt', 'vi-VN', 'ga', null],
  ['af', 'Afrikaans', 'Afrikaans', 'af-ZA', 'preview', null],
  ['sq', 'Albanian', 'Shqip', 'sq-AL', 'preview', null],
  ['am', 'Amharic', 'አማርኛ', 'am-ET', 'preview', 'Ethiopic'],
  ['hy', 'Armenian', 'Հայերեն', 'hy-AM', 'preview', 'Armenian'],
  ['az', 'Azerbaijani', 'Azərbaycanca', 'az-AZ', 'preview', null],
  ['eu', 'Basque', 'Euskara', 'eu-ES', 'preview', null],
  ['be', 'Belarusian', 'Беларуская', 'be-BY', 'preview', 'Cyrillic'],
  ['bg', 'Bulgarian', 'Български', 'bg-BG', 'preview', 'Cyrillic'],
  ['my', 'Burmese', 'မြန်မာ', 'my-MM', 'preview', 'Myanmar'],
  ['ca', 'Catalan', 'Català', 'ca-ES', 'preview', null],
  ['ceb', 'Cebuano', 'Cebuano', 'ceb-PH', 'preview', null],
  ['zh', 'Chinese (Mandarin)', '中文', 'cmn-Hans-CN', 'preview', 'Simplified Chinese'],
  ['hr', 'Croatian', 'Hrvatski', 'hr-HR', 'preview', null],
  ['cs', 'Czech', 'Čeština', 'cs-CZ', 'preview', null],
  ['da', 'Danish', 'Dansk', 'da-DK', 'preview', null],
  ['et', 'Estonian', 'Eesti', 'et-EE', 'preview', null],
  ['fil', 'Filipino', 'Filipino', 'fil-PH', 'preview', null],
  ['fi', 'Finnish', 'Suomi', 'fi-FI', 'preview', null],
  ['gl', 'Galician', 'Galego', 'gl-ES', 'preview', null],
  ['ka', 'Georgian', 'ქართული', 'ka-GE', 'preview', 'Georgian'],
  ['el', 'Greek', 'Ελληνικά', 'el-GR', 'preview', 'Greek'],
  ['gu', 'Gujarati', 'ગુજરાતી', 'gu-IN', 'preview', 'Gujarati'],
  ['ht', 'Haitian Creole', 'Kreyòl ayisyen', 'ht-HT', 'preview', null],
  ['he', 'Hebrew', 'עברית', 'he-IL', 'preview', 'Hebrew'],
  ['hu', 'Hungarian', 'Magyar', 'hu-HU', 'preview', null],
  ['is', 'Icelandic', 'Íslenska', 'is-IS', 'preview', null],
  ['jv', 'Javanese', 'Basa Jawa', 'jv-JV', 'preview', null],
  ['kn', 'Kannada', 'ಕನ್ನಡ', 'kn-IN', 'preview', 'Kannada'],
  ['kok', 'Konkani', 'कोंकणी', 'kok-IN', 'preview', 'Devanagari'],
  ['lo', 'Lao', 'ລາວ', 'lo-LA', 'preview', 'Lao'],
  ['lv', 'Latvian', 'Latviešu', 'lv-LV', 'preview', null],
  ['lt', 'Lithuanian', 'Lietuvių', 'lt-LT', 'preview', null],
  ['lb', 'Luxembourgish', 'Lëtzebuergesch', 'lb-LU', 'preview', null],
  ['mk', 'Macedonian', 'Македонски', 'mk-MK', 'preview', 'Cyrillic'],
  ['mai', 'Maithili', 'मैथिली', 'mai-IN', 'preview', 'Devanagari'],
  ['mg', 'Malagasy', 'Malagasy', 'mg-MG', 'preview', null],
  ['ms', 'Malay', 'Bahasa Melayu', 'ms-MY', 'preview', null],
  ['ml', 'Malayalam', 'മലയാളം', 'ml-IN', 'preview', 'Malayalam'],
  ['mn', 'Mongolian', 'Монгол', 'mn-MN', 'preview', 'Cyrillic'],
  ['ne', 'Nepali', 'नेपाली', 'ne-NP', 'preview', 'Devanagari'],
  ['nb', 'Norwegian (Bokmål)', 'Norsk bokmål', 'nb-NO', 'preview', null],
  ['or', 'Odia', 'ଓଡ଼ିଆ', 'or-IN', 'preview', 'Odia'],
  ['ps', 'Pashto', 'پښتو', 'ps-AF', 'preview', 'Arabic'],
  ['fa', 'Persian', 'فارسی', 'fa-IR', 'preview', 'Arabic'],
  ['pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'pa-IN', 'preview', 'Gurmukhi'],
  ['sr', 'Serbian', 'Српски', 'sr-RS', 'preview', 'Cyrillic'],
  ['sd', 'Sindhi', 'سنڌي', 'sd-IN', 'preview', 'Arabic'],
  ['si', 'Sinhala', 'සිංහල', 'si-LK', 'preview', 'Sinhala'],
  ['sk', 'Slovak', 'Slovenčina', 'sk-SK', 'preview', null],
  ['sl', 'Slovenian', 'Slovenščina', 'sl-SI', 'preview', null],
  ['sw', 'Swahili', 'Kiswahili', 'sw-KE', 'preview', null],
  ['sv', 'Swedish', 'Svenska', 'sv-SE', 'preview', null],
  ['ur', 'Urdu', 'اردو', 'ur-PK', 'preview', 'Arabic'],
  ['as', 'Assamese', 'অসমীয়া', 'as-IN', 'hear', 'Bengali'],
  ['bs', 'Bosnian', 'Bosanski', 'bs-BA', 'hear', null],
  ['yue', 'Cantonese', '粵語', 'yue-Hant-HK', 'hear', 'Traditional Chinese'],
  ['km', 'Khmer', 'ខ្មែរ', 'km-KH', 'hear', 'Khmer'],
  ['ha', 'Hausa', 'Hausa', 'ha-NG', 'hear', null],
  ['kea', 'Kabuverdianu', 'Kabuverdianu', 'kea-CV', 'hear', null],
  ['kk', 'Kazakh', 'Қазақша', 'kk-KZ', 'hear', 'Cyrillic'],
  ['ky', 'Kyrgyz', 'Кыргызча', 'ky-KG', 'hear', 'Cyrillic'],
  ['ln', 'Lingala', 'Lingála', 'ln-CD', 'hear', null],
  ['mt', 'Maltese', 'Malti', 'mt-MT', 'hear', null],
  ['rup', 'Aromanian', 'Armãneashti', 'rup-BG', 'hear', null],
  ['tg', 'Tajik', 'Тоҷикӣ', 'tg-TJ', 'hear', 'Cyrillic'],
  ['uz', 'Uzbek', 'Oʻzbekcha', 'uz-UZ', 'hear', null],
];

/** Machine-tier languages, keyed by id. Same shape as LANGUAGES plus `tier`, `speech`. */
export const MACHINE_LANGUAGES = Object.fromEntries(MACHINE.map(([id, name, native, bcp47, speech, script]) => [
  id, { name, native: native ?? name, bcp47, script: script ?? 'Latin', digits: null, reviewed: false, tier: 'machine', speech },
]));
for (const l of Object.values(LANGUAGES)) l.tier = 'fixed';

/** Everything a person can pick: the three with fixed wording first, then the machine tier by name. */
export const ALL_LANGUAGES = { ...LANGUAGES, ...Object.fromEntries(Object.entries(MACHINE_LANGUAGES).sort((a, b) => a[1].name.localeCompare(b[1].name))) };
export const ALL_LANGS = Object.keys(ALL_LANGUAGES);
/** True for any language Gawah can hold a person in: fixed wording or machine-translated wording. */
export const isKnownLang = (l) => Object.hasOwn(ALL_LANGUAGES, l);
/** True when Gawah's own sentences for this language are model-made rather than fixed text. */
export const isMachine = (l) => Object.hasOwn(MACHINE_LANGUAGES, l);

export const LANGS = Object.keys(LANGUAGES);
export const DEFAULT_LANG = 'hi';
export const isLang = (l) => Object.hasOwn(LANGUAGES, l);

/** The text for a language, or English when that language has none yet. Never undefined for `en`. */
export const pick = (obj, lang) => obj?.[lang] ?? obj?.en;

/** For a model prompt: "Telugu (Telugu script)". */
export const promptName = (lang) => {
  const l = ALL_LANGUAGES[lang];
  return l ? (l.script === 'Latin' ? l.name : `${l.name} (${l.script} script)`) : String(lang);
};
