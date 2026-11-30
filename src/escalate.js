// When Gawah must not act as witness. Fixed rules, no AI.
// The keyword list and the value limit are a starting point: have counsel set
// the real list before any pilot.

const PROPERTY = /\b(flat|plot|zameen|jamin|registry|registered|sale deed|property|vasiyat|testament)\b|ज़मीन|जमीन|रजिस्ट्री|फ्लैट|प्लॉट|वसीयत/i;
const RENTAL = /\b(kiraya|kiraye|rent|deposit|tenant)\b|किराया|किराए/i;

/**
 * @param {string} transcript all spoken text of the session, joined
 * @param {object[]} terms draft terms
 * @param {{escalateAbove:number}} policy rupees; a term above this goes to a human
 * @returns {{escalate:boolean, reason:string|null}}
 */
export function checkEscalation(transcript, terms, policy) {
  if (PROPERTY.test(transcript) && !RENTAL.test(transcript)) return { escalate: true, reason: 'property' };
  const big = terms.find((t) => t.amount != null && t.amount > policy.escalateAbove);
  if (big) return { escalate: true, reason: 'high_value' };
  return { escalate: false, reason: null };
}
