// How careful a deal has to be can go up on its own, from what was said. It never goes down.
// A person picks the starting level (the one who showed their code picks it for the pair). If the details
// show more is at stake, Gawah asks the questions for the higher level, and says so to both people, with the
// reason. The thresholds are in `policy` (src/config.js) and are my own starting values, not law or advice.
// Fixed rules, no model.

import { LEVELS } from './checklist.js';
import { pick } from './langs.js';
import { formatINR } from './numbers.js';

export const rank = (l) => Math.max(0, LEVELS.indexOf(l));
export const higher = (a, b) => (rank(b) > rank(a) ? b : a);

const money = (n) => `₹${formatINR(n)}`;

/** The reasons, as the person reads them. `n` is the number the reason is about. */
const WORDS = {
  amount_standard: (n) => ({ en: `The amount is ${money(n)} or more.`, hi: `रकम ${money(n)} या उससे ज़्यादा है।`, te: `మొత్తం ${money(n)} లేదా అంతకంటే ఎక్కువ.` }),
  amount_important: (n) => ({ en: `The amount is ${money(n)} or more.`, hi: `रकम ${money(n)} या उससे ज़्यादा है।`, te: `మొత్తం ${money(n)} లేదా అంతకంటే ఎక్కువ.` }),
  due_standard: (n) => ({ en: `It is due more than ${n} days away.`, hi: `भुगतान ${n} दिन से ज़्यादा दूर है।`, te: `చెల్లింపు ${n} రోజుల కంటే ఎక్కువ దూరంలో ఉంది.` }),
  due_important: (n) => ({ en: `It is due more than ${n} days away.`, hi: `भुगतान ${n} दिन से ज़्यादा दूर है।`, te: `చెల్లింపు ${n} రోజుల కంటే ఎక్కువ దూరంలో ఉంది.` }),
  repay_more: () => ({ en: 'More is to be paid back than was given.', hi: 'जितना दिया गया उससे ज़्यादा लौटाना है।', te: 'ఇచ్చిన దానికంటే ఎక్కువ తిరిగి ఇవ్వాలి.' }),
  material: () => ({ en: 'It covers material or a deposit, which can be disputed later.', hi: 'इसमें सामान या डिपॉज़िट है, जिस पर बाद में विवाद हो सकता है।', te: 'ఇందులో సామగ్రి లేదా డిపాజిట్ ఉంది, దీనిపై తర్వాత వివాదం రావచ్చు.' }),
  lawyer_recommend: () => ({ en: 'A lawyer is recommended for this deal.', hi: 'इस सौदे के लिए वकील की सलाह दी जाती है।', te: 'ఈ ఒప్పందానికి న్యాయవాది సలహా మంచిది.' }),
  lawyer_strong: () => ({ en: 'This deal needs a lawyer.', hi: 'इस सौदे के लिए वकील ज़रूरी है।', te: 'ఈ ఒప్పందానికి న్యాయవాది అవసరం.' }),
  earlier: (n) => ({ en: `The earlier record was at the ${n} level.`, hi: `पहले का रिकॉर्ड ${n} स्तर पर था।`, te: `ముందు రికార్డు ${n} స్థాయిలో ఉంది.` }),
};
export const reasonText = (r, lang) => pick(WORDS[r.id]?.(r.n) ?? { en: r.id }, lang);

/**
 * What the details call for. Returns the level they point to and why, or null if they point to no more than `current`.
 * @param {{terms:object[], lawyer:{level:string}, policy:object, current:string}} x
 */
export function escalationFor({ terms, lawyer, policy, current }) {
  const std = policy.escalateStandardFrom ?? 10000;
  const imp = policy.escalateImportantFrom ?? 100000;
  const dueStd = policy.escalateDueDays ?? 30;
  const dueImp = policy.escalateDueDaysImportant ?? 180;
  const found = [];
  const add = (id, level, n) => found.push({ id, level, ...(n != null ? { n } : {}) });
  const top = (key) => Math.max(0, ...terms.map((t) => (Number.isFinite(t[key]) ? t[key] : 0)));
  const biggest = Math.max(top('amount'), top('repayAmount'));
  if (biggest >= imp) add('amount_important', 'important', imp);
  else if (biggest >= std) add('amount_standard', 'standard', std);
  const far = top('dueInDays');
  if (far > dueImp) add('due_important', 'important', dueImp);
  else if (far > dueStd) add('due_standard', 'standard', dueStd);
  if (terms.some((t) => t.repayAmount != null && t.amount != null && t.repayAmount > t.amount)) add('repay_more', 'standard');
  if (terms.some((t) => t.kind === 'material' || t.kind === 'deposit')) add('material', 'standard');
  if (lawyer?.level === 'recommend') add('lawyer_recommend', 'standard');
  if (lawyer?.level === 'strong' || lawyer?.level === 'required') add('lawyer_strong', 'important');
  const target = found.reduce((l, r) => higher(l, r.level), current);
  if (target === current) return null;
  return { level: target, reasons: found.filter((r) => rank(r.level) > rank(current)).map(({ id, level, n }) => ({ id, level, ...(n != null ? { n } : {}) })) };
}
