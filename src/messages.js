// Everything Gawah says. Fixed text in Hindi (Devanagari) and English, so the
// wording is reviewable and no model is needed to produce a reply.
//
// Each reply carries `speech` as well as `text`: in speech, numbers are read
// digit by digit ("5 0 0 0 0") so a speech engine cannot blur them.
//
// Fixed text exists for English, Hindi and Telugu (see src/langs.js). Hindi and Telugu have not been read by
// a native speaker yet. The older chat-flow messages below (T) are English and Hindi only; anything without
// text in a language falls back to English. Add a language by adding a key to each entry and having a
// native speaker review it.

import { formatINR, speakDigits, speakWords } from './numbers.js';
import { clauseText } from './checklist.js';

export { LANGS } from './langs.js';

// `sp` is false (written), true (digit by digit, for the older chat flow) or { words: lang } (read aloud as words).
const num = (n, sp) => (sp?.words ? speakWords(n, sp.words) : sp ? speakDigits(n) : `₹${formatINR(n)}`);
const plain = (n, sp) => (sp?.words ? speakWords(n, sp.words) : sp ? speakDigits(n) : String(n));

const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  te: ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'],
};
/** "2026-12-24" -> "24 December 2026" in the person's language. */
export function dateText(iso, lang) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return String(iso ?? '');
  return `${Number(m[3])} ${(MONTHS[lang] ?? MONTHS.en)[Number(m[2]) - 1]} ${m[1]}`;
}

/** A favour or swap, with no money. The words each person said are quoted as they said them. */
function favourText(t, lang) {
  const w = (en, hi, te) => (lang === 'hi' ? hi : lang === 'te' ? te : en);
  const by = (s) => (s.dueOn
    ? (s.dueApprox ? w(`, about ${dateText(s.dueOn, lang)}`, `, लगभग ${dateText(s.dueOn, lang)} तक`, `, సుమారు ${dateText(s.dueOn, lang)} లోగా`)
      : w(`, by ${dateText(s.dueOn, lang)}`, `, ${dateText(s.dueOn, lang)} तक`, `, ${dateText(s.dueOn, lang)} లోగా`)) : '');
  const [a, b] = t.sides;
  if (t.iou) {
    return w(`${a.name} owes ${a.to} a favour, nothing paid`, `${a.name} पर ${a.to} का एक एहसान बाकी है, पैसे नहीं`, `${a.name} ${a.to}కి ఒక సహాయం చేయాల్సి ఉంది, డబ్బు లేదు`);
  }
  const say = (s, labelEn, labelHi, labelTe) => `${w(`${s.name} ${labelEn}`, `${s.name} ${labelHi}`, `${s.name} ${labelTe}`)} “${s.what}”${by(s)}`;
  if (!b) {
    return `${w(`${a.name} will do this for ${a.to}, nothing paid:`, `${a.name}, ${a.to} के लिए यह करेंगे, पैसे नहीं:`, `${a.name}, ${a.to} కోసం ఇది చేస్తారు, డబ్బు లేదు:`)} “${a.what}”${by(a)}`;
  }
  return `${w('Each does something for the other, nothing paid:', 'दोनों एक-दूसरे के लिए कुछ करेंगे, पैसे नहीं:', 'ఇద్దరూ ఒకరికొకరు ఏదో చేస్తారు, డబ్బు లేదు:')} ${say(a, 'will', 'करेंगे', 'చేస్తారు')}; ${say(b, 'will', 'करेंगे', 'చేస్తారు')}`;
}

/** `names` maps a person's id to their name, so a term can say who gave the money and who pays it back. */
export function describeTerm(t, lang, sp = false, names = null) {
  const w = (en, hi, te) => (lang === 'hi' ? hi : lang === 'te' ? te : en);
  const a = t.amount != null ? num(t.amount, sp) : null;
  const rs = w(' rupees', ' रुपये', ' రూపాయలు');
  const amt = a && sp ? a + rs : a;
  let s;
  switch (t.kind) {
    case 'daily_rate': s = w(`Daily rate ${amt}`, `रोज़ की मज़दूरी ${amt}`, `రోజువారీ కూలి ${amt}`); break;
    case 'advance': s = w(`Advance ${amt}`, `एडवांस ${amt}`, `అడ్వాన్స్ ${amt}`); break;
    case 'days_worked': s = w(`${plain(t.daysWorked, sp)} days worked`, `${plain(t.daysWorked, sp)} दिन काम`, `${plain(t.daysWorked, sp)} రోజుల పని`); break;
    case 'material': {
      const q = t.quantity != null ? `${plain(t.quantity, sp)} ${t.unit ?? ''}`.trim() : '';
      s = w('Material ', 'सामान ', 'సామగ్రి ') + [q, amt].filter(Boolean).join(', ');
      break;
    }
    case 'deposit': s = w(`Deposit ${amt}`, `डिपॉज़िट ${amt}`, `డిపాజిట్ ${amt}`); break;
    case 'wage': s = w(`Wages ${amt}`, `मज़दूरी ${amt}`, `కూలి ${amt}`); break;
    case 'credit': s = w(`Credit ${amt}`, `उधार ${amt}`, `అప్పు ${amt}`); break;
    case 'other': s = w(`Amount ${amt}`, `रकम ${amt}`, `మొత్తం ${amt}`); break;
    case 'clause': return clauseText(t, lang);
    case 'favour': return favourText(t, lang);
    default: s = amt ?? '';
  }
  const c = names?.[t.creditor];
  const d = names?.[t.debtor];
  if (c && d) s += w(` (${c} gave, ${d} pays back)`, ` (${c} ने दिया, ${d} लौटाएगा)`, ` (${c} ఇచ్చారు, ${d} తిరిగి ఇస్తారు)`);
  if (t.repayAmount != null) {
    const r = num(t.repayAmount, sp) + (sp ? rs : '');
    s += w(`, to be paid back: ${r}`, `, लौटाने हैं: ${r}`, `, తిరిగి ఇవ్వాల్సింది: ${r}`);
  } else if (t.repayFactor != null) {
    s += w(`, to be paid back: ${t.repayFactor} times`, `, लौटाने हैं: ${t.repayFactor} गुना`, `, తిరిగి ఇవ్వాల్సింది: ${t.repayFactor} రెట్లు`);
  }
  if (t.dueOn) {
    const day = dateText(t.dueOn, lang);
    s += t.dueApprox ? w(`, due about ${day}`, `, लगभग ${day} तक`, `, సుమారు ${day} లోగా`) : w(`, due ${day}`, `, ${day} तक`, `, ${day} లోగా`);
  } else if (t.dueInDays != null) {
    s += w(`, due in ${plain(t.dueInDays, sp)} days`, `, ${plain(t.dueInDays, sp)} दिन में`, `, ${plain(t.dueInDays, sp)} రోజుల్లో`);
  }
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
 * `lawyer` is a level ('none' | 'recommend' | 'strong' | 'required') or, for older callers, a boolean.
 */
export function explainText({ lang, from, terms, clauses = [], skipped = [], amends = false, lawyer = 'none', written = false, names = null }) {
  const level = lawyer === true ? 'recommend' : lawyer || 'none';
  // `written` keeps amounts as digits (₹5,000). Used as the source for a machine translation, where a rule
  // can then check the digits survived. Read-aloud text keeps numbers as words.
  const sp = (t) => describeTerm(t, lang, written ? false : { words: lang }, names);
  const moon = terms.some((t) => t.dueApprox);
  const list = terms.map(sp).join('. ');
  // A skipped question already ends in a question mark; the sentence around it should not add a second stop.
  skipped = skipped.map((q) => String(q).replace(/[?.!।]+\s*$/, ''));
  const strong = level === 'strong' || level === 'required';
  if (lang === 'hi') {
    return [
      `${from} ने आपके साथ यह सौदा दर्ज किया है।`,
      amends ? 'यह पहले के सौदे में बदलाव है।' : '',
      list ? `उनके अनुसार: ${list}।` : 'अभी कोई शर्त दर्ज नहीं हुई है।',
      moon ? 'पूर्णिमा या अमावस्या की तारीख़ खगोल के हिसाब से निकाली गई है। पंचांग से एक दिन का फ़र्क़ हो सकता है।' : '',
      clauses.length ? `इन बातों पर भी सहमति बनी: ${clauses.join('; ')}।` : '',
      skipped.length ? `इन बातों को उन्होंने जानबूझकर छोड़ा है: ${skipped.join('; ')}।` : '',
      strong ? 'यह ज़मीन, फ्लैट या वसीयत जैसा सौदा है। इसके लिए वकील ज़रूरी है। गवाह सिर्फ़ कही गई बात दर्ज करता है; इससे सौदा वैध नहीं होता।'
        : level === 'recommend' ? 'इस सौदे के लिए वकील से पूछना अच्छा रहेगा।' : '',
      'अगर यह सही है तो अप्रूव दबाएँ। नहीं तो बदलाव माँगें।',
    ].filter(Boolean).join(' ');
  }
  if (lang === 'te') {
    return [
      `${from} మీతో ఈ ఒప్పందాన్ని నమోదు చేశారు.`,
      amends ? 'ఇది ఇంతకు ముందు ఒప్పందానికి మార్పు.' : '',
      list ? `వారి ప్రకారం: ${list}.` : 'ఇంకా ఏ షరతూ నమోదు కాలేదు.',
      moon ? 'పౌర్ణమి లేదా అమావాస్య తేదీని ఖగోళ లెక్కతో తీశారు. పంచాంగంతో ఒక రోజు తేడా ఉండవచ్చు.' : '',
      clauses.length ? `వీటిపై కూడా అంగీకారం కుదిరింది: ${clauses.join('; ')}.` : '',
      skipped.length ? `వీటిని వారు ఉద్దేశపూర్వకంగా వదిలేశారు: ${skipped.join('; ')}.` : '',
      strong ? 'ఇది భూమి, ఫ్లాట్ లేదా వీలునామా వంటి ఒప్పందం. దీనికి న్యాయవాది అవసరం. గవాహ్ చెప్పిన మాటలను మాత్రమే నమోదు చేస్తుంది; దానివల్ల ఒప్పందం చెల్లుబాటు కాదు.'
        : level === 'recommend' ? 'ఈ ఒప్పందం గురించి న్యాయవాదిని అడగడం మంచిది.' : '',
      'ఇది సరైనదైతే ఆమోదించు నొక్కండి. లేకపోతే మార్పు అడగండి.',
    ].filter(Boolean).join(' ');
  }
  return [
    `${from} recorded this deal with you.`,
    amends ? 'This changes an earlier deal.' : '',
    list ? `Here is what they said it comes to. ${list}.` : 'No terms have been recorded yet.',
    moon ? 'A full-moon or new-moon date is worked out from astronomy. It can differ by a day from a calendar.' : '',
    clauses.length ? `Also agreed: ${clauses.join('; ')}.` : '',
    skipped.length ? `They chose not to cover: ${skipped.join('; ')}.` : '',
    strong ? 'This is a land, flat or will deal. It needs a lawyer. Gawah only records what was said; it does not make the sale valid.'
      : level === 'recommend' ? 'It would be wise to ask a lawyer about this deal.' : '',
    'If this is right, press Approve. If not, ask for a change.',
  ].filter(Boolean).join(' ');
}
