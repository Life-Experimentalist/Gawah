// Rule-based extraction of deal terms from one spoken utterance. No AI.
//
// An utterance becomes zero or more terms. Anything the rules cannot place is
// returned as a flag, never guessed. The read-back step is the safety net.

import { normalizeNumbers } from './numbers.js';
import { dueOf, findWhens, withoutWhens } from './when.js';
import { readDirection, readReference, without } from './infer.js';
import { favourKey, readFavours } from './favour.js';

export const KINDS = ['credit', 'daily_rate', 'advance', 'material', 'days_worked', 'deposit', 'wage', 'other', 'favour'];
/** The kinds that are about money or work paid for. A model may suggest these; it never suggests a favour. */
export const MONEY_KINDS = KINDS.filter((k) => k !== 'favour');

const CURRENCY = new Set(['₹', 'rs', 'rupees', 'rupee', 'rupaye', 'rupay', 'rupaiye', 'रुपये', 'रुपए', 'रुपया', 'रु']);
const TIME_UNITS = new Map([
  ['din', 1], ['dino', 1], ['day', 1], ['days', 1], ['दिन', 1],
  ['hafta', 7], ['hafte', 7], ['haftey', 7], ['week', 7], ['weeks', 7], ['हफ्ते', 7], ['हफ़्ते', 7],
  ['mahina', 30], ['mahine', 30], ['month', 30], ['months', 30], ['महीने', 30], ['महीना', 30],
  ['saal', 365], ['sal', 365], ['year', 365], ['years', 365], ['साल', 365], ['वर्ष', 365],
]);
// Telugu joins the unit, the case ending and "within" into one word (రోజుల్లో = "within days").
const isCurrency = (w) => CURRENCY.has(w) || /^రూపా|^రూ$/.test(w ?? '');
const TE_UNITS = [[/^రోజు/, 1], [/^వార/, 7], [/^నెల/, 30], [/^(సంవత్సర|ఏడాది|ఏళ్|ఏండ్)/, 365]];
const teUnit = (w) => (w && /[\u0C00-\u0C7F]/.test(w) ? TE_UNITS.find(([re]) => re.test(w))?.[1] : undefined);
const teWithin = (w) => /(ల్లో|లోపు|లోగా|తర్వాత)$/.test(w ?? '');
const DUE_MARK = new Set(['mein', 'me', 'baad', 'tak', 'within', 'in', 'later', 'में', 'बाद', 'तक']);
const DUE_BEFORE = new Set(['in', 'within']); // English puts it before: "in 30 days"
const WORK_MARK = new Set(['kaam', 'kiya', 'kiye', 'worked', 'work', 'aaya', 'aaye', 'hazir', 'काम', 'किया', 'పని']);
const QTY_UNITS = new Set(['bori', 'bag', 'bags', 'kg', 'ton', 'tons', 'trolley', 'truck', 'eent', 'bricks', 'brick', 'ट्रॉली', 'बोरी', 'బస్తా', 'బస్తాలు', 'కిలో', 'టన్ను', 'ట్రాక్టర్']);

// ASCII words use \b; Devanagari has no \b in JS, so those are plain substrings.
const KW = {
  advance: /\b(advance|peshgi)\b|एडवांस|पेशगी|అడ్వాన్స్/i,
  material: /\b(material|cement|saman|samagri|ret|sand|eent|bricks?|bori|bags?|steel|saria)\b|सामान|सीमेंट|ईंट|बोरी|సామగ్రి|సిమెంట్|ఇటుక|ఇసుక|స్టీల్/i,
  perDay: /\b(roz|rozana|daily|dihadi|dihaadi|dehadi|per\s+day|a\s+day)\b|\/day|रोज़?|दिहाड़ी|రోజుకు|రోజువారీ/i,
  credit: /\b(udhaar|udhar|loan|credit|karz|qarz|dunga|dungi|lunga|lungi|borrow|lend|lent)\b|उधार|कर्ज़?|दूंगा|दूँगा|दूंगी|लूंगा|लूँगा|అప్పు|రుణం/i,
  deposit: /\b(deposit|security)\b|डिपॉज़िट|जमा|డిపాజిట్/i,
  wage: /\b(payment|mazdoori|majdoori|salary|wages?|tankhwah|tankhah)\b|मज़दूरी|मजदूरी|तनख्वाह|కూలి|జీతం|వేతనం/i,
};

const WORD = /[\p{L}\p{M}₹]+/gu;
const words = (s) => (s.toLowerCase().match(WORD) ?? []);

function splitSegments(norm) {
  return norm
    .split(/[,;।\n]|\s(?:aur|and|phir|lekin|but|और)\s/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function classifyNumbers(seg) {
  const out = [];
  for (const m of seg.matchAll(/\d+(?:\.\d+)?/g)) {
    const value = Number(m[0]);
    const prev = words(seg.slice(0, m.index)).at(-1);
    const after = words(seg.slice(m.index + m[0].length)).slice(0, 3);
    const next = after[0];
    let role;
    // 1000 or more before "mahine" is a rate ("8,000 mahine ka"), not a duration.
    const unit = TIME_UNITS.get(next) ?? teUnit(next);
    if (unit != null && value < 1000) {
      const days = Math.round(value * unit);
      const tail = after.slice(1);
      role = tail.some((w) => DUE_MARK.has(w)) || DUE_BEFORE.has(prev) || teWithin(next) ? 'due' : tail.some((w) => WORK_MARK.has(w)) ? 'worked' : 'duration';
      out.push({ role, value: days });
    } else if (QTY_UNITS.has(next)) {
      out.push({ role: 'qty', value, unit: next });
    } else if (isCurrency(next) || isCurrency(prev)) {
      out.push({ role: 'amount', value, sure: true });
    } else if (value >= 100) {
      out.push({ role: 'amount', value, sure: false });
    } else {
      out.push({ role: 'small', value });
    }
  }
  return out;
}

const PRINCIPAL_KINDS = new Set(['credit', 'wage', 'deposit', 'other']);

/**
 * Read one spoken or typed statement.
 * `packs` are the language packs to read it with (src/locales); by default they follow the letters in the text.
 * `now` (a Date) lets a phrase like "tomorrow" or "next full moon" become a real date; without it dates are left alone.
 * What the statement says about the deal as a whole (who gave the money, the date it is due, "twice what I gave")
 * comes back in `refine`, to be put on the right term by mergeTerms, because it may be said in a different sentence from the amount.
 * @returns {{terms: object[], pendingDue: number|null, flags: object[], normalized: string, refine: object|null}}
 */
export function extractTerms(text, { now = null, packs = null } = {}) {
  let raw = String(text ?? '');
  const refine = {};
  const lang = packs ? { packs } : {};
  // Favours first: "I owe you one" must not be read as a debt, and the dates inside a favour belong to the favour.
  const favours = readFavours(raw, { packs, whens: now ? findWhens(raw, now, lang) : [] });
  raw = favours.masked;
  const direction = readDirection(raw, lang);
  if (direction) Object.assign(refine, { dir: direction.dir, strong: direction.strong });
  if (now) {
    const whens = findWhens(raw, now, lang);
    const due = dueOf(whens);
    if (due) refine.due = { on: due.on, days: due.days, said: due.phrase, approx: Boolean(due.approx), ambiguous: Boolean(due.ambiguous), ...(due.moonAt ? { moonAt: due.moonAt } : {}) };
    const given = whens.find((w) => w.role === 'given');
    if (given) refine.givenOn = given.on;
    raw = withoutWhens(raw, whens);
  }
  const ref = readReference(raw, lang);
  if (ref) { refine.factor = ref.factor; raw = without(raw, ref); }
  const normalized = normalizeNumbers(raw, lang);
  const terms = [...favours.terms];
  const flags = [];
  const extra = [];
  let pendingDue = null;

  for (const seg of splitSegments(normalized)) {
    const nums = classifyNumbers(seg);
    if (!nums.length) continue;
    const amount = nums.find((n) => n.role === 'amount');
    const qty = nums.find((n) => n.role === 'qty');
    const due = nums.find((n) => n.role === 'due');
    const worked = nums.find((n) => n.role === 'worked');
    const hit = (k) => KW[k].test(seg);

    let term = null;
    if (hit('advance') && amount) {
      term = { kind: 'advance', amount: amount.value };
    } else if ((qty || hit('material')) && (qty || amount)) {
      term = { kind: 'material', quantity: qty?.value ?? null, unit: qty?.unit ?? null, amount: qty ? (amount?.value ?? null) : amount.value };
    } else if (hit('perDay') && amount) {
      term = { kind: 'daily_rate', amount: amount.value, perDay: true };
      // "800 rupees a day for 12 days": the days are days worked.
      const days = nums.find((n) => n.role === 'duration');
      if (days) extra.push({ kind: 'days_worked', daysWorked: days.value, confidence: 'medium', source: seg });
    } else if (worked) {
      term = { kind: 'days_worked', daysWorked: worked.value };
    } else if (amount) {
      const kind = hit('credit') ? 'credit' : hit('deposit') ? 'deposit' : hit('wage') ? 'wage' : 'other';
      term = { kind, amount: amount.value };
    } else if (due) {
      // "30 din mein" on its own belongs to the amount said just before it.
      const target = [...terms].reverse().find((t) => PRINCIPAL_KINDS.has(t.kind) && t.amount != null && t.dueInDays == null);
      if (target) target.dueInDays = due.value;
      else pendingDue = due.value;
      continue;
    }

    if (term) {
      if (due && term.kind !== 'days_worked') term.dueInDays = due.value;
      term.confidence = amount?.sure === false ? 'medium' : 'high';
      term.source = seg;
      terms.push(term);
    } else {
      for (const n of nums) if (n.role === 'small' || n.role === 'duration') flags.push({ type: 'ambiguous_number', value: n.value, source: seg });
    }
  }
  terms.push(...extra);
  return { terms, pendingDue, flags, normalized, refine: Object.keys(refine).length ? refine : null };
}

/** "30 nahi, 45 din" -> [{from: 30, to: 45}] */
export function parseCorrections(text) {
  const norm = normalizeNumbers(text);
  return [...norm.matchAll(/(\d+(?:\.\d+)?)\s*(?:nahi|nahin|no|not|नहीं)\s*[,.]?\s*(\d+(?:\.\d+)?)/gi)].map((m) => ({
    from: Number(m[1]),
    to: Number(m[2]),
  }));
}

// Words that answer a question rather than state a term.
// JS \b only knows ASCII letters, so the word end is checked with a lookahead instead.
const END = '(?=$|[\\s,.!?।])';
const YES = new RegExp(`^(?:haan|han|haa|ha|ji|ji haan|theek hai|thik hai|theek|thik|sahi hai|sahi|ok|okay|yes|yeah|yep|correct|right|confirmed?|हाँ|हां|जी|ठीक है|सही है|सही)${END}`, 'i');
const NO = new RegExp(`^(?:nahi|nahin|na|no|nope|galat|wrong|mat|नहीं|ना|गलत)${END}`, 'i');
const DONE = /\b(?:bas|ho gaya|done|that'?s all|that is all|khatam|finish(?:ed)?|read back)\b|बस|हो गया|खत्म/i;
const UNDO = /\b(?:undo|cancel|rehne do|reh ne do|chhodo|stop)\b|रहने दो|कैंसल|छोड़ो/i;
const WAKE = /(?:gawah|gavah|gawaah|gawa|गवाह)[\s,.!]*(?:.*\b(?:note|noted|likh|record|suno)\b|.*नोट)/i;

export const isYes = (t) => YES.test(String(t).trim());
export const isNo = (t) => NO.test(String(t).trim());
export const isDone = (t) => DONE.test(String(t));
export const isUndo = (t) => UNDO.test(String(t));
export const isWake = (t) => WAKE.test(String(t));

/** Which family a term belongs to when two people's claims are compared. */
export function familyOf(term) {
  if (term.kind === 'clause') return `clause:${term.key}`;
  if (term.kind === 'favour') return `favour:${favourKey(term)}`;
  return PRINCIPAL_KINDS.has(term.kind) && term.kind !== 'deposit' ? 'principal' : term.kind;
}
