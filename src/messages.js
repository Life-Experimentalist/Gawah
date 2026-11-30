// Everything Gawah says. Fixed text in Hindi (Devanagari) and English, so the
// wording is reviewable and no model is needed to produce a reply.
//
// Each reply carries `speech` as well as `text`: in speech, numbers are read
// digit by digit ("5 0 0 0 0") so a speech engine cannot blur them.
//
// Tamil, Marathi and others are not here yet. Add a language by adding a key to
// each entry below and having a native speaker review it.

import { formatINR, speakDigits, speakWords } from './numbers.js';
import { clauseText } from './checklist.js';

export const LANGS = ['hi', 'en'];

// `sp` is false (written), true (digit by digit, for the older chat flow) or { words: lang } (read aloud as words).
const num = (n, sp) => (sp?.words ? speakWords(n, sp.words) : sp ? speakDigits(n) : `₹${formatINR(n)}`);
const plain = (n, sp) => (sp?.words ? speakWords(n, sp.words) : sp ? speakDigits(n) : String(n));

export function describeTerm(t, lang, sp = false) {
  const hi = lang === 'hi';
  const a = t.amount != null ? num(t.amount, sp) : null;
  const rs = hi ? ' रुपये' : ' rupees';
  const amt = a && sp ? a + rs : a;
  let s;
  switch (t.kind) {
    case 'daily_rate': s = hi ? `रोज़ की मज़दूरी ${amt}` : `Daily rate ${amt}`; break;
    case 'advance': s = hi ? `एडवांस ${amt}` : `Advance ${amt}`; break;
    case 'days_worked': s = hi ? `${plain(t.daysWorked, sp)} दिन काम` : `${plain(t.daysWorked, sp)} days worked`; break;
    case 'material': {
      const q = t.quantity != null ? `${plain(t.quantity, sp)} ${t.unit ?? ''}`.trim() : '';
      s = (hi ? 'सामान ' : 'Material ') + [q, amt].filter(Boolean).join(', ');
      break;
    }
    case 'deposit': s = hi ? `डिपॉज़िट ${amt}` : `Deposit ${amt}`; break;
    case 'wage': s = hi ? `मज़दूरी ${amt}` : `Wages ${amt}`; break;
    case 'credit': s = hi ? `उधार ${amt}` : `Credit ${amt}`; break;
    case 'other': s = hi ? `रकम ${amt}` : `Amount ${amt}`; break;
    case 'clause': return clauseText(t, lang);
    default: s = amt ?? '';
  }
  if (t.dueInDays != null) s += hi ? `, ${plain(t.dueInDays, sp)} दिन में` : `, due in ${plain(t.dueInDays, sp)} days`;
  return s;
}

const termsLine = (terms, lang, sp) => terms.map((t) => describeTerm(t, lang, sp)).join('; ');
const hi = (lang) => lang === 'hi';
const fieldName = (f, lang) => ({
  amount: hi(lang) ? 'रकम' : 'amount',
  dueInDays: hi(lang) ? 'दिन' : 'days',
  daysWorked: hi(lang) ? 'काम के दिन' : 'days worked',
  quantity: hi(lang) ? 'मात्रा' : 'quantity',
})[f] ?? f;
const valueText = (field, v, lang, sp) => (field === 'amount' ? num(v, sp) + (sp ? (hi(lang) ? ' रुपये' : ' rupees') : '') : plain(v, sp));

const T = {
  consent_ask: {
    hi: () => 'शुरू करने से पहले: क्या आप सब रिकॉर्डिंग के लिए हाँ कहते हैं?',
    en: () => 'Before we start: do all of you agree to be recorded? Please say yes.',
  },
  consent_refused: {
    hi: () => 'रिकॉर्डिंग के लिए हाँ नहीं मिली, इसलिए मैं कुछ नोट नहीं कर रहा।',
    en: () => 'Recording was not agreed, so I am not noting anything.',
  },
  amend_intro: {
    hi: (p, sp) => `रिकॉर्ड #${plain(p.id, sp)} (वर्ज़न ${p.label}) में बदलाव। पुरानी शर्तें: ${termsLine(p.terms, 'hi', sp)}। पुराना रिकॉर्ड जैसा है वैसा ही रहेगा; बदलाव नया वर्ज़न बनेगा।`,
    en: (p, sp) => `Changing record #${plain(p.id, sp)} (version ${p.label}). Current terms: ${termsLine(p.terms, 'en', sp)}. The old record stays as it is; your change becomes a new version.`,
  },
  no_change: {
    hi: () => 'कुछ बदला नहीं है, इसलिए नया वर्ज़न नहीं बनेगा। जो बदलना है वह बोलिए, या रद्द करें।',
    en: () => 'Nothing has changed, so there is no new version. Say what changes, or cancel.',
  },
  listening: { hi: () => 'ठीक है, बताइए।', en: () => 'Go ahead, I am listening.' },
  unclear: {
    hi: () => 'आवाज़ साफ़ नहीं आई। फ़ोन को मुँह के पास रखें और फिर बोलें।',
    en: () => 'I could not hear that clearly. Hold the phone closer and say it again.',
  },
  type_instead: {
    hi: () => 'आवाज़ अब भी साफ़ नहीं है। कृपया लिखकर बताइए।',
    en: () => 'Still not clear. Please type it instead.',
  },
  nothing_understood: {
    hi: () => 'मैं कोई शर्त नहीं पकड़ पाया। रकम या दिन फिर से बताइए।',
    en: () => 'I could not pick out a term. Please say the amount or days again.',
  },
  ambiguous_number: {
    hi: (p, sp) => `${plain(p.value, sp)} किस चीज़ की रकम या दिन है? कृपया साफ़ बताइए।`,
    en: (p, sp) => `What is ${plain(p.value, sp)} for: an amount or days? Please say it clearly.`,
  },
  conflict: {
    hi: (p, sp) => `${p.conflicts.map((c) => `${fieldName(c.field, 'hi')}: ${Object.entries(c.values).map(([who, v]) => `${who} ने ${valueText(c.field, v, 'hi', sp)} कहा`).join(', ')}`).join('। ')}। कृपया मिलकर एक आँकड़ा तय करें।`,
    en: (p, sp) => `${p.conflicts.map((c) => `${fieldName(c.field, 'en')}: ${Object.entries(c.values).map(([who, v]) => `${who} said ${valueText(c.field, v, 'en', sp)}`).join(', ')}`).join('. ')}. Please settle one figure together.`,
  },
  settled: {
    hi: (p, sp) => `ठीक है, ${termsLine(p.terms, 'hi', sp)} तय हुआ। और कुछ जोड़ना हो तो बोलें, वरना "बस" कहें।`,
    en: (p, sp) => `Settled: ${termsLine(p.terms, 'en', sp)}. Add more, or say "done".`,
  },
  noted: {
    hi: (p, sp) => `नोट किया: ${termsLine(p.terms, 'hi', sp)}। और कुछ जोड़ना हो तो बोलें, वरना "बस" कहें।`,
    en: (p, sp) => `Noted: ${termsLine(p.terms, 'en', sp)}. Add more, or say "done".`,
  },
  need_terms: {
    hi: () => 'अभी कुछ नोट नहीं हुआ। पहले शर्तें बोलिए।',
    en: () => 'Nothing is noted yet. Please state the terms first.',
  },
  readback: {
    hi: (p, sp) => `मैंने सुना: ${termsLine(p.terms, 'hi', sp)}। क्या यह सही है?`,
    en: (p, sp) => `I heard: ${termsLine(p.terms, 'en', sp)}. Is that right?`,
  },
  confirmed_by: {
    hi: (p) => `${p.who} ने हाँ कहा।`,
    en: (p) => `${p.who} confirmed.`,
  },
  need_voice: {
    hi: () => '₹500 से ज़्यादा की रकम है। कृपया बोलकर हाँ कहें।',
    en: () => 'This is above ₹500. Please say yes out loud.',
  },
  correction: { hi: () => 'ठीक है, बदल दिया।', en: () => 'Updated.' },
  what_wrong: {
    hi: () => 'क्या गलत था? फिर से बोलिए।',
    en: () => 'What was wrong? Please say it again.',
  },
  objected: {
    hi: (p) => `${p.who} ने असहमति जताई। फ़ॉलो-अप के लिए चिह्नित।`,
    en: (p) => `${p.who} objected. Flagged for follow-up.`,
  },
  filed: {
    hi: () => 'दर्ज हो गया। सबके पास कॉपी भेज दी गई है।',
    en: () => 'Filed. A copy has been sent to everyone.',
  },
  filed_partial: {
    hi: (p) => `दर्ज हुआ, लेकिन इन्होंने हाँ नहीं कहा: ${p.who}। फ़ॉलो-अप के लिए चिह्नित।`,
    en: (p) => `Filed, but these people did not confirm: ${p.who}. Flagged for follow-up.`,
  },
  escalated_property: {
    hi: () => 'यह सौदा लिखित रजिस्ट्री का है। मैं गवाह नहीं बन सकता। इसे इंसानी समीक्षक के पास भेज रहा हूँ।',
    en: () => 'This kind of deal needs registered writing. I cannot witness it. Sending it to a human reviewer.',
  },
  escalated_high_value: {
    hi: () => 'रकम मेरी सीमा से ज़्यादा है। मैं गवाह नहीं बन सकता। इसे इंसानी समीक्षक के पास भेज रहा हूँ।',
    en: () => 'This amount is above my limit. I cannot witness it. Sending it to a human reviewer.',
  },
  aborted: { hi: () => 'रद्द कर दिया। कुछ दर्ज नहीं हुआ।', en: () => 'Cancelled. Nothing was filed.' },
  not_started: {
    hi: () => 'शुरू करने के लिए कहें: "गवाह, नोट करो"।',
    en: () => 'Say "Gawah, note karo" to begin.',
  },
};

export function msg(key, params = {}) {
  const t = T[key];
  if (!t) throw new Error(`Unknown message key: ${key}`);
  return {
    key,
    hi: t.hi(params, false),
    en: t.en(params, false),
    speech: { hi: t.hi(params, true), en: t.en(params, true) },
  };
}

/**
 * What the second person hears and reads before approving. Fixed wording, no model.
 * Numbers are written as words ("two thousand") so a speech engine says what the screen shows.
 */
export function explainText({ lang, from, terms, clauses = [], skipped = [], amends = false, lawyer = false }) {
  const sp = (t) => describeTerm(t, lang, { words: lang === 'hi' ? 'hi' : 'en' });
  const list = terms.map(sp).join('. ');
  if (lang === 'hi') {
    return [
      `${from} ने आपके साथ यह सौदा दर्ज किया है।`,
      amends ? 'यह पहले के सौदे में बदलाव है।' : '',
      list ? `उनके अनुसार: ${list}।` : 'अभी कोई शर्त दर्ज नहीं हुई है।',
      clauses.length ? `इन बातों पर भी सहमति बनी: ${clauses.join('; ')}।` : '',
      skipped.length ? `इन बातों को उन्होंने जानबूझकर छोड़ा है: ${skipped.join('; ')}।` : '',
      lawyer ? 'इस सौदे के लिए वकील से पूछना अच्छा रहेगा।' : '',
      'अगर यह सही है तो अप्रूव दबाएँ। नहीं तो बदलाव माँगें।',
    ].filter(Boolean).join(' ');
  }
  return [
    `${from} recorded this deal with you.`,
    amends ? 'This changes an earlier deal.' : '',
    list ? `Here is what they said it comes to. ${list}.` : 'No terms have been recorded yet.',
    clauses.length ? `Also agreed: ${clauses.join('; ')}.` : '',
    skipped.length ? `They chose not to cover: ${skipped.join('; ')}.` : '',
    lawyer ? 'It would be wise to ask a lawyer about this deal.' : '',
    'If this is right, press Approve. If not, ask for a change.',
  ].filter(Boolean).join(' ');
}
