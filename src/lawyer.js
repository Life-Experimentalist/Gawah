// When Gawah should say "see a lawyer", and the document it prepares for one. Fixed rules, no AI.
//
//   required   Gawah will not witness this (a court, police or legal case). It prepares the brief instead.
//   strong     Gawah records what was said, but only after the person sending it has read a strong warning
//              and confirmed it. A lawyer is needed for the sale itself (land, a flat, a registry, a will).
//   recommend  Gawah can witness it, but a lawyer would likely want to read it first.
//
// The word lists and limits are a starting point. Have counsel set the real ones before any pilot.
// This is not legal advice and the brief says so.

import { describeTerm } from './messages.js';
import { LANGUAGES } from './langs.js';

const R = (id, level, en, hi, te, test) => ({ id, level, en, hi, te, test });

const RULES = [
  R('property', 'strong', 'It involves land, a flat, a registry or a will.', 'इसमें ज़मीन, फ्लैट, रजिस्ट्री या वसीयत है।', 'ఇందులో భూమి, ఫ్లాట్, రిజిస్ట్రేషన్ లేదా వీలునామా ఉంది.',
    (c) => /\b(flat|plot|zameen|jamin|registry|registered|sale deed|property|vasiyat|testament|last will|my will|a will|will deed)\b|ज़मीन|जमीन|रजिस्ट्री|फ्लैट|प्लॉट|वसीयत|భూమి|స్థలం|ప్లాట్|ఫ్లాట్|రిజిస్ట్రేషన్|వీలునామా|bhoomi/i.test(c.text) && !/\b(kiraya|kiraye|rent|tenant)\b|किराया|किराए|అద్దె/i.test(c.text)),
  R('high_value', 'strong', 'The amount is a very large sum.', 'रकम बहुत बड़ी है।', 'మొత్తం చాలా పెద్దది.',
    (c) => c.terms.some((t) => t.amount != null && t.amount > c.policy.escalateAbove)),
  R('court', 'required', 'A court, police or a legal case is mentioned.', 'कोर्ट, पुलिस या कानूनी मामले का ज़िक्र है।', 'కోర్టు, పోలీసులు లేదా న్యాయపరమైన కేసు ప్రస్తావన ఉంది.',
    (c) => /\b(court|police|fir|lawsuit|kachehri|(legal|court|police) case|(legal|court) notice)\b|कोर्ट|पुलिस|मुकदमा|कानूनी नोटिस|कचहरी|కోర్టు|పోలీస్|పోలీసు|కేసు|లీగల్ నోటీసు|చట్టపరమైన నోటీసు/i.test(c.text)),
  R('minor', 'strong', 'A child is mentioned.', 'इसमें बच्चे का ज़िक्र है।', 'ఇందులో పిల్లల ప్రస్తావన ఉంది.',
    (c) => /\b((is|am|are|was) a minor|minor (child|boy|girl|son|daughter)|child|children|kid|kids|bachcha|bachche|underage)\b|नाबालिग|बच्चा|बच्चे|మైనర్|పిల్లవాడు|పిల్లలు|బాలుడు/i.test(c.text)),
  R('guarantee', 'recommend', 'Someone is guaranteeing the money or the work.', 'कोई पैसे या काम की ज़मानत दे रहा है।', 'ఎవరో డబ్బుకు లేదా పనికి హామీ ఇస్తున్నారు.',
    (c) => /\b(guarantee|guarantor|zamanat|zamin|surety)\b|ज़मानत|जमानत|गारंटी|హామీ|జామీను/i.test(c.text)),
  R('interest', 'recommend', 'Interest is mentioned on a sum of ₹50,000 or more.', '₹50,000 या उससे ज़्यादा पर ब्याज का ज़िक्र है।', '₹50,000 లేదా అంతకంటే ఎక్కువ మొత్తంపై వడ్డీ ప్రస్తావన ఉంది.',
    (c) => /\b(interest|byaj|vyaj|%|percent|sood)\b|ब्याज|सूद|प्रतिशत|వడ్డీ|శాతం/i.test(c.text) && c.terms.some((t) => (t.amount ?? 0) >= 50_000)),
  R('large', 'recommend', 'The amount is ₹1,00,000 or more.', 'रकम ₹1,00,000 या उससे ज़्यादा है।', 'మొత్తం ₹1,00,000 లేదా అంతకంటే ఎక్కువ.',
    (c) => c.terms.some((t) => (t.amount ?? 0) >= 100_000)),
  R('long', 'recommend', 'The deal runs for a year or longer.', 'यह सौदा एक साल या उससे लंबा है।', 'ఈ ఒప్పందం ఒక సంవత్సరం లేదా అంతకంటే ఎక్కువ కాలం ఉంటుంది.',
    (c) => c.terms.some((t) => (t.dueInDays ?? 0) >= 365 || (t.daysWorked ?? 0) >= 365)),
  R('partnership', 'recommend', 'A business share or partnership is mentioned.', 'किसी कारोबार में हिस्सेदारी या साझेदारी का ज़िक्र है।', 'వ్యాపారంలో వాటా లేదా భాగస్వామ్యం ప్రస్తావన ఉంది.',
    (c) => /\b(partner|partnership|hissa|share|sajhedari|equity)\b|साझेदारी|हिस्सा|हिस्सेदारी|భాగస్వామ్యం|వాటా/i.test(c.text)),
  R('employment', 'recommend', 'It sounds like an employment or termination matter.', 'यह नौकरी या निकाले जाने का मामला लगता है।', 'ఇది ఉద్యోగం లేదా తొలగింపుకు సంబంధించిన విషయంలా ఉంది.',
    (c) => /\b(terminate|terminated|fired|dismiss|resign|notice period|naukri se)\b|नौकरी से|निकाल|इस्तीफ़ा|इस्तीफा|ఉద్యోగం నుండి|తొలగ|రాజీనామా/i.test(c.text)),
];

/** @returns {{level:'none'|'recommend'|'required', reasons:{id:string,level:string,en:string,hi:string}[]}} */
export function lawyerCheck({ text, terms, policy }) {
  const ctx = { text: String(text ?? ''), terms, policy };
  const reasons = RULES.filter((r) => r.test(ctx)).map(({ id, level, en, hi, te }) => ({ id, level, en, hi, te }));
  const level = ['required', 'strong', 'recommend'].find((l) => reasons.some((r) => r.level === l)) ?? 'none';
  return { level, reasons };
}

/** Shown to the person sending a deal that needs a lawyer, and kept in the sealed record. One text per reason. */
const PROPERTY_WARNING = {
  en: 'Gawah can keep a record of what you both said. It cannot make the sale of land, a flat or a will valid. That usually needs a written, registered document, stamp duty and a check of who owns it. Please see a lawyer before you pay anything. Download the lawyer brief and take it with you.',
  hi: 'गवाह आप दोनों की कही बात का रिकॉर्ड रख सकता है। यह ज़मीन, फ्लैट या वसीयत के सौदे को वैध नहीं बना सकता। इसके लिए आमतौर पर लिखित, रजिस्टर्ड दस्तावेज़, स्टैम्प ड्यूटी और मालिकाना हक़ की जाँच चाहिए। कोई भी पैसा देने से पहले कृपया वकील से मिलें। वकील का ब्रीफ़ डाउनलोड करके साथ ले जाएँ।',
  te: 'మీరిద్దరూ చెప్పిన మాటల రికార్డును గవాహ్ ఉంచగలదు. భూమి, ఫ్లాట్ లేదా వీలునామా అమ్మకాన్ని అది చెల్లుబాటు చేయలేదు. దానికి సాధారణంగా రాతపూర్వక, రిజిస్టర్ అయిన పత్రం, స్టాంప్ డ్యూటీ, యజమాని ఎవరో తనిఖీ అవసరం. ఏ డబ్బు ఇచ్చే ముందైనా దయచేసి న్యాయవాదిని కలవండి. న్యాయవాది బ్రీఫ్ డౌన్‌లోడ్ చేసి వెంట తీసుకెళ్లండి.',
};
const LARGE_WARNING = {
  en: 'This is a large sum. Gawah can keep a record of what you both said, but a record alone may not be enough if the money is not repaid. For an amount this size, please see a lawyer, and pay by bank transfer so there is proof. Download the lawyer brief and take it with you.',
  hi: 'यह बड़ी रकम है। गवाह आप दोनों की कही बात का रिकॉर्ड रख सकता है, लेकिन पैसा न लौटे तो अकेला रिकॉर्ड काफ़ी नहीं हो सकता। इतनी रकम के लिए कृपया वकील से मिलें, और पैसा बैंक ट्रांसफ़र से दें ताकि सबूत रहे। वकील का ब्रीफ़ डाउनलोड करके साथ ले जाएँ।',
  te: 'ఇది పెద్ద మొత్తం. మీరిద్దరూ చెప్పిన మాటల రికార్డును గవాహ్ ఉంచగలదు, కానీ డబ్బు తిరిగి రాకపోతే ఆ రికార్డు ఒక్కటే సరిపోకపోవచ్చు. ఇంత మొత్తానికి దయచేసి న్యాయవాదిని కలవండి, మరియు రుజువు ఉండేలా బ్యాంక్ బదిలీ ద్వారా చెల్లించండి. లాయర్ బ్రీఫ్ డౌన్‌లోడ్ చేసి వెంట తీసుకెళ్లండి.',
};
const MINOR_WARNING = {
  en: 'A child is mentioned. If one of you is under 18, a promise made by that person usually cannot be enforced against them, and rules on child work and on children\'s information may apply. If the child is only the reason for the money, such as school fees, you can go on. If you are unsure, please see a lawyer. Download the lawyer brief and take it with you.',
  hi: 'इसमें बच्चे का ज़िक्र है। अगर आप दोनों में से कोई 18 साल से कम का है, तो उसके किए वादे को आमतौर पर उसके ख़िलाफ़ लागू नहीं कराया जा सकता, और बच्चों से काम और बच्चों की जानकारी के नियम भी लग सकते हैं। अगर बच्चा सिर्फ़ पैसे की वजह है, जैसे स्कूल की फ़ीस, तो आप आगे बढ़ सकते हैं। पक्का न हो तो कृपया वकील से मिलें। वकील का ब्रीफ़ डाउनलोड करके साथ ले जाएँ।',
  te: 'ఇందులో పిల్లల ప్రస్తావన ఉంది. మీలో ఎవరైనా 18 ఏళ్ల లోపు వారైతే, వారు ఇచ్చిన మాటను వారిపై సాధారణంగా అమలు చేయించలేరు, మరియు పిల్లల పని, పిల్లల సమాచారానికి సంబంధించిన నియమాలు కూడా వర్తించవచ్చు. పిల్లవాడు కేవలం డబ్బు అవసరానికి కారణం అయితే, ఉదాహరణకు స్కూల్ ఫీజు, మీరు ముందుకు వెళ్లవచ్చు. సందేహం ఉంటే దయచేసి న్యాయవాదిని కలవండి. లాయర్ బ్రీఫ్ డౌన్‌లోడ్ చేసి వెంట తీసుకెళ్లండి.',
};
const WARNING_BY_REASON = { property: PROPERTY_WARNING, high_value: LARGE_WARNING, minor: MINOR_WARNING };
export const STRONG_WARNING = PROPERTY_WARNING;

/** The warning for a deal: the text for each strong reason it has, in one block. */
export function strongWarning(reasonIds, lang) {
  const ids = reasonIds.filter((id) => WARNING_BY_REASON[id]);
  return (ids.length ? ids : ['property']).map((id) => WARNING_BY_REASON[id][lang] ?? WARNING_BY_REASON[id].en).join('\n\n');
}
export const ACK_LABEL = {
  en: 'I have read this. I want it recorded anyway.',
  hi: 'मैंने यह पढ़ लिया है। फिर भी इसे दर्ज करें।',
  te: 'నేను ఇది చదివాను. అయినా దీన్ని నమోదు చేయండి.',
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Plain-English facts for a lawyer. Built only from what the deal holds; nothing is invented. */
export function briefData(deal, { record = null } = {}) {
  const [a, b] = deal.parties;
  const open = deal.checklist.filter((i) => i.status === 'open');
  const skipped = deal.checklist.filter((i) => i.status === 'waived');
  const answered = deal.checklist.filter((i) => i.status === 'fixed' && i.answeredBy);
  return {
    title: `Gawah matter brief: ${a.name} and ${b.name}`,
    prepared: new Date().toISOString(),
    parties: deal.parties.map((p) => ({ name: p.name, language: LANGUAGES[p.lang]?.name ?? p.lang })),
    strictness: deal.strictness,
    reasons: deal.lawyer.reasons,
    terms: deal.terms.map((t) => (t.kind === 'clause' ? describeTerm(t, 'en') : describeTerm(t, 'en'))),
    statements: deal.utterances.map((u) => ({ by: deal.parties.find((p) => p.id === u.by)?.name ?? u.by, lang: u.lang, text: u.text, via: u.via, at: u.at, audioSha256: u.clip ?? null })),
    translation: deal.translation?.en ?? null,
    open: open.map((i) => i.q.en),
    skipped: skipped.map((i) => i.q.en),
    answered: answered.map((i) => i.q.en),
    approvals: Object.entries(deal.approvals).map(([id, v]) => ({ name: deal.parties.find((p) => p.id === id)?.name ?? id, at: v.at })),
    lawyerAck: deal.lawyerAck ? { by: deal.parties.find((p) => p.id === deal.lawyerAck.by)?.name ?? deal.lawyerAck.by, at: deal.lawyerAck.at } : null,
    amendsRecord: deal.amends ?? null,
    record: record ? { id: record.id, semver: record.semver, hash: record.hash } : null,
    demo: !!deal.demo,
  };
}

const QUESTIONS_FOR_LAWYER = {
  property: ['Does this need a registered document or stamp duty?', 'Who holds title today, and is it free of other claims?'],
  high_value: ['What written form should this take at this value?'],
  court: ['What are the deadlines in the matter described, and what should we preserve?'],
  minor: ['Which rules about minors apply to this arrangement?'],
  guarantee: ['What does the guarantor become liable for, and for how long?'],
  interest: ['Is the interest lawful and how should it be stated?'],
  large: ['What written form would protect both sides at this value?'],
  long: ['What should happen to the terms over a long period (price change, ending, renewal)?'],
  partnership: ['Is this a partnership, and what should the share terms say?'],
  employment: ['What notice and payments apply?'],
};

export function briefMarkdown(d) {
  const L = [];
  L.push(`# ${d.title}`, '', `Prepared ${d.prepared.slice(0, 10)} by Gawah. ${d.demo ? '**Demo data.** ' : ''}This is a summary of what two people said. It is not legal advice and it is not a contract.`, '');
  L.push('## Why this is going to a lawyer', ...(d.reasons.length ? d.reasons.map((r) => `- ${r.en} (${r.level === 'required' ? 'Gawah will not witness this' : r.level === 'strong' ? 'Gawah recorded it, with a strong warning to see a lawyer' : 'recommended'})`) : ['- The people asked for a lawyer to look at it.']), '');
  L.push('## The people', ...d.parties.map((p) => `- ${p.name} (speaks ${p.language})`), '', `Level of care chosen: **${d.strictness}**.`, '');
  L.push('## What was agreed, as Gawah understood it', ...(d.terms.length ? d.terms.map((t) => `- ${t}`) : ['- No terms were found.']), '');
  if (d.amendsRecord) L.push(`This changes an earlier filed record (#${d.amendsRecord}).`, '');
  L.push('## What was said, in their own words');
  for (const s of d.statements) L.push(`- **${s.by}** (${LANGUAGES[s.lang]?.name ?? s.lang}, ${s.via}): "${s.text}"${s.audioSha256 ? ` [audio sha256 ${s.audioSha256.slice(0, 16)}…]` : ''}`);
  if (d.translation) L.push('', `English translation (machine-made, check it): "${d.translation}"`);
  L.push('', '## Gaps to look at');
  const gaps = [...d.open.map((q) => `- Not settled: ${q}`), ...d.skipped.map((q) => `- Skipped on purpose: ${q}`)];
  L.push(...(gaps.length ? gaps : ['- Every question Gawah asked at this level was answered.']));
  if (d.answered.length) L.push('', 'Answered:', ...d.answered.map((q) => `- ${q}`));
  L.push('', '## Questions to ask the lawyer', ...(d.reasons.flatMap((r) => QUESTIONS_FOR_LAWYER[r.id] ?? []).map((q) => `- ${q}`)), '- What is missing from this summary that the lawyer needs to ask the people?');
  L.push('', '## Evidence kept');
  L.push(...(d.statements.filter((s) => s.audioSha256).length ? ['- Audio of the statements is stored by Gawah and identified by the hashes above.'] : ['- No audio is attached.']));
  if (d.lawyerAck) L.push(`- ${d.lawyerAck.by} read the strong lawyer warning and confirmed on ${d.lawyerAck.at} that the deal should still be recorded.`);
  if (d.approvals.length) L.push(...d.approvals.map((a) => `- ${a.name} approved on ${a.at}`));
  if (d.record) L.push(`- Filed as record #${d.record.id} (version ${d.record.semver}), seal ${d.record.hash}`);
  return L.join('\n');
}

export function briefHtml(d) {
  const md = briefMarkdown(d);
  const body = md.split('\n').map((l) => {
    if (l.startsWith('# ')) return `<h1>${esc(l.slice(2))}</h1>`;
    if (l.startsWith('## ')) return `<h2>${esc(l.slice(3))}</h2>`;
    if (l.startsWith('- ')) return `<li>${esc(l.slice(2)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`;
    return l ? `<p>${esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>` : '';
  }).join('\n').replace(/(<li>.*?<\/li>\n?)+/gs, (m) => `<ul>${m}</ul>`);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(d.title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#111}h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:1.6rem;border-bottom:1px solid #ddd;padding-bottom:.2rem}li{margin:.25rem 0}@media print{body{margin:0}}</style><body>${body}</body></html>`;
}
