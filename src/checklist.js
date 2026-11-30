// Clarifying questions, chosen by how strict the two people want to be. Fixed rules, no AI.
//
//   casual     only what is needed to record the deal at all (an amount)
//   standard   + when it is paid, how it is paid, and who handles any material
//   important  + what happens if it is late, how a disagreement is settled, cancelling, the work
//              standard, and a witness
//
// Each question can be answered, or skipped on purpose. A skip is recorded and shown to the
// other person, so it is a choice and not a silent gap. An optional model can add more questions
// (src/providers.js), but the base list never depends on one.

import { familyOf } from './extract.js';

export const LEVELS = ['casual', 'standard', 'important'];
const rank = (l) => Math.max(0, LEVELS.indexOf(l));

const pair = (en, hi) => ({ en, hi });

export const CLAUSE_LABEL = {
  payment_mode: pair('Payment', 'भुगतान'),
  handover: pair('Material', 'सामान'),
  late: pair('If payment is late', 'देर होने पर'),
  dispute: pair('If you disagree', 'विवाद होने पर'),
  cancel: pair('Cancelling', 'रद्द करना'),
  quality: pair('Work standard', 'काम का स्तर'),
  witness: pair('Witness', 'गवाह'),
  note: pair('Note', 'नोट'),
  ai: pair('Added point', 'जोड़ा गया बिंदु'),
};

const choice = (id, en, hi) => ({ id, en, hi });

/** The base questions. `when(ctx)` says whether it applies; `done(terms)` says it is already answered. */
const BASE = [
  {
    id: 'amount', level: 'casual', type: 'number', key: 'amount',
    q: pair('I could not find an amount. How much was agreed, in rupees?', 'मुझे कोई रकम नहीं मिली। कितने रुपये तय हुए?'),
    when: () => true,
    done: (terms) => terms.some((t) => t.amount != null),
  },
  {
    id: 'when', level: 'standard', type: 'number', key: 'when',
    q: pair('When will it be paid? In how many days?', 'पैसे कब मिलेंगे? कितने दिन में?'),
    when: (c) => c.terms.some((t) => t.amount != null),
    done: (terms) => terms.some((t) => t.dueInDays != null) || hasClause(terms, 'when'),
  },
  {
    id: 'payment_mode', level: 'standard', type: 'choice', key: 'payment_mode',
    q: pair('How will it be paid?', 'भुगतान कैसे होगा?'),
    choices: [choice('cash', 'Cash', 'नकद'), choice('upi', 'UPI', 'UPI'), choice('bank', 'Bank transfer', 'बैंक ट्रांसफ़र')],
    when: (c) => c.terms.some((t) => t.amount != null),
    done: (terms) => hasClause(terms, 'payment_mode'),
  },
  {
    id: 'handover', level: 'standard', type: 'text', key: 'handover',
    q: pair('Who brings the material, and where will it be kept?', 'सामान कौन लाएगा, और कहाँ रखा जाएगा?'),
    when: (c) => c.terms.some((t) => t.kind === 'material'),
    done: (terms) => hasClause(terms, 'handover'),
  },
  {
    id: 'late', level: 'important', type: 'choice', key: 'late', withText: true,
    q: pair('What happens if payment is late?', 'देर से पैसे मिले तो क्या होगा?'),
    choices: [choice('nothing', 'Nothing extra', 'कुछ अतिरिक्त नहीं'), choice('talk', 'We talk first', 'पहले बात करेंगे'), choice('interest', 'Interest is added (say how much)', 'ब्याज जुड़ेगा (कितना बताएँ)')],
    when: (c) => c.terms.some((t) => t.amount != null),
    done: (terms) => hasClause(terms, 'late'),
  },
  {
    id: 'dispute', level: 'important', type: 'choice', key: 'dispute', withText: true,
    q: pair('If you disagree later, what will you do first?', 'बाद में असहमति हुई तो पहले क्या करेंगे?'),
    choices: [choice('talk', 'Talk together', 'आपस में बात करेंगे'), choice('third', 'Ask a trusted third person (give a name)', 'किसी भरोसेमंद तीसरे से पूछेंगे (नाम बताएँ)'), choice('lawyer', 'Go to a lawyer', 'वकील के पास जाएँगे')],
    when: () => true,
    done: (terms) => hasClause(terms, 'dispute'),
  },
  {
    id: 'cancel', level: 'important', type: 'choice', key: 'cancel', withText: true,
    q: pair('Can either of you cancel this? With how much notice?', 'क्या कोई इसे रद्द कर सकता है? कितनी सूचना के साथ?'),
    choices: [choice('no', 'No, only if both agree', 'नहीं, दोनों की सहमति से ही'), choice('notice', 'Yes, with notice (say how many days)', 'हाँ, सूचना देकर (कितने दिन बताएँ)')],
    when: () => true,
    done: (terms) => hasClause(terms, 'cancel'),
  },
  {
    id: 'quality', level: 'important', type: 'text', key: 'quality',
    q: pair('What counts as the work being done properly?', 'काम ठीक से हुआ कब माना जाएगा?'),
    when: (c) => c.terms.some((t) => ['daily_rate', 'wage', 'days_worked', 'material'].includes(t.kind)),
    done: (terms) => hasClause(terms, 'quality'),
  },
  {
    id: 'witness', level: 'important', type: 'text', key: 'witness',
    q: pair('Is anyone else present who can confirm this? Give a name.', 'क्या कोई और मौजूद है जो इसकी पुष्टि कर सके? नाम बताएँ।'),
    when: () => true,
    done: (terms) => hasClause(terms, 'witness'),
  },
];

const hasClause = (terms, key) => terms.some((t) => t.kind === 'clause' && t.key === key);

export const clauseText = (t, lang) => {
  const base = BASE.find((b) => b.key === t.key);
  const ch = base?.choices?.find((c) => c.id === t.choice);
  const label = (CLAUSE_LABEL[t.key] ?? CLAUSE_LABEL.note)[lang === 'hi' ? 'hi' : 'en'];
  const answer = [ch ? ch[lang === 'hi' ? 'hi' : 'en'] : null, t.text].filter(Boolean).join(': ');
  return `${label}: ${answer || '-'}`;
};

const FLAG_CHOICES = [
  choice('days', 'Days of work', 'काम के दिन'),
  choice('amount', 'An amount in rupees', 'रुपयों की रकम'),
  choice('ignore', 'Ignore it', 'छोड़ दें'),
];

/**
 * The open and answered questions for this deal. Earlier answers and skips are kept by id.
 * @param {{level:string, terms:object[], flags:object[], previous:object[], extra:object[]}} ctx
 */
export function buildChecklist({ level, terms, flags = [], previous = [], extra = [] }) {
  const before = new Map(previous.map((i) => [i.id, i]));
  const ctx = { terms };
  const items = [];
  const push = (item) => {
    const old = before.get(item.id);
    const solved = item.done(terms);
    const status = old?.status === 'waived' && !solved ? 'waived' : solved ? 'fixed' : 'open';
    items.push({ id: item.id, key: item.key, type: item.type, withText: !!item.withText, q: item.q, choices: item.choices ?? null, ai: !!item.ai, status, ...(old?.waivedBy ? { waivedBy: old.waivedBy } : {}) });
  };
  for (const b of BASE) if (rank(level) >= rank(b.level) && b.when(ctx)) push(b);
  for (const f of flags) {
    push({ id: `flag:${f.value}`, key: 'flag', type: 'choice', q: pair(`I heard the number ${f.value} but could not tell what it is. What was it?`, `मैंने ${f.value} सुना पर समझ नहीं आया कि यह क्या है। यह क्या था?`), choices: FLAG_CHOICES, done: () => before.get(`flag:${f.value}`)?.status === 'fixed' });
  }
  for (const e of extra) push({ id: e.id, key: 'ai', type: 'text', ai: true, q: pair(e.en, e.hi ?? e.en), done: (ts) => ts.some((t) => t.kind === 'clause' && t.key === 'ai' && t.questionId === e.id) });
  return items;
}

/** Items that must be settled (answered or skipped) before the deal can be sent. */
export const blocking = (items) => items.filter((i) => i.status === 'open');

/**
 * Apply one answer to the terms. Returns the new terms and the new status of the item.
 * Never guesses: a number is read as a number, and anything else is stored as the person's own words.
 */
export function applyAnswer(item, answer, terms) {
  const out = terms.map((t) => ({ ...t }));
  const text = String(answer?.text ?? '').trim().slice(0, 300);
  const value = answer?.value != null ? Number(answer.value) : null;
  if (answer?.skip) return { terms: out, status: 'waived' };

  if (item.id === 'amount') {
    if (!Number.isFinite(value) || value <= 0) throw new Error('Give an amount in rupees.');
    out.push({ kind: 'other', amount: value, confidence: 'high', source: 'question' });
  } else if (item.id === 'when') {
    if (!Number.isInteger(value) || value < 0 || value > 3650) throw new Error('Give a number of days.');
    const target = out.find((t) => t.amount != null && t.dueInDays == null && t.kind !== 'advance');
    if (target) target.dueInDays = value;
    else out.push({ kind: 'clause', key: 'when', text: `${value} days`, source: 'question' });
  } else if (item.key === 'flag') {
    const pick = answer?.choice;
    if (!item.choices.some((c) => c.id === pick)) throw new Error('Pick one of the choices.');
    const n = Number(item.id.split(':')[1]);
    if (pick === 'days') out.push({ kind: 'days_worked', daysWorked: n, confidence: 'high', source: 'question' });
    if (pick === 'amount') out.push({ kind: 'other', amount: n, confidence: 'high', source: 'question' });
    return { terms: out, status: 'fixed' };
  } else {
    if (item.type === 'choice' && !item.choices.some((c) => c.id === answer?.choice)) throw new Error('Pick one of the choices.');
    if (item.type === 'text' && !text) throw new Error('Write a short answer, or skip this question.');
    out.push({ kind: 'clause', key: item.key, choice: item.type === 'choice' ? answer.choice : undefined, text: text || undefined, ...(item.ai ? { questionId: item.id } : {}), source: 'question' });
  }
  return { terms: out, status: 'fixed' };
}

export { familyOf };
