// Did the person say yes? A rule, not a model. Used only to unlock "save" after a read-back.
// Deliberately strict: anything with a number in it is a correction, not a yes ("30 nahi, 45"), and any
// "no" word cancels a "yes" word. When in doubt the answer is no, and the agent reads it back again.

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFC').replace(/[.,!?।"'“”‘’]/g, ' ').replace(/\s+/g, ' ').trim();

// Whole words only. Latin spellings of Hindi and Telugu are included because speech is often written that way.
const YES = new Set([
  'yes', 'yeah', 'yep', 'yup', 'correct', 'right', 'ok', 'okay', 'sure', 'confirm', 'confirmed', 'agreed', 'sahi', 'theek', 'thik', 'haan', 'haa', 'han', 'ha', 'ji', 'bilkul', 'barabar', 'avunu', 'avnu', 'sare', 'sari', 'correctu',
  'हाँ', 'हां', 'हा', 'जी', 'ठीक', 'सही', 'बिल्कुल', 'बिलकुल', 'अच्छा',
  'అవును', 'ఔను', 'సరే', 'సరి', 'కరెక్ట్',
]);
const NO = new Set([
  'no', 'nope', 'not', 'wrong', 'incorrect', 'stop', 'wait', 'cancel', 'nahi', 'nahin', 'nai', 'galat', 'ruko', 'mat', 'kadu', 'ledu', 'vaddu', 'aagandi',
  'नहीं', 'नही', 'ग़लत', 'गलत', 'रुको', 'मत', 'नहि',
  'కాదు', 'లేదు', 'వద్దు', 'ఆగండి', 'తప్పు',
]);

const words = (text) => norm(text).split(' ').filter(Boolean);

export function isRefusal(text) {
  const w = words(text);
  return w.some((x) => NO.has(x));
}

/** A plain yes: a yes word, no "no" word, no digits, and short. Anything else is not a confirmation. */
export function isConfirmation(text) {
  const w = words(text);
  if (!w.length || w.length > 6) return false;
  if (/\d/.test(norm(text))) return false;
  if (w.some((x) => NO.has(x))) return false;
  return w.some((x) => YES.has(x));
}
