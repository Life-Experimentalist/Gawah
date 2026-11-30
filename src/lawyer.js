// When Gawah should say "see a lawyer", and the document it prepares for one. Fixed rules, no AI.
//
//   required   Gawah will not witness this. It prepares the brief instead.
//   recommend  Gawah can witness it, but a lawyer would likely want to read it first.
//
// The word lists and limits are a starting point. Have counsel set the real ones before any pilot.
// This is not legal advice and the brief says so.

import { describeTerm } from './messages.js';

const R = (id, level, en, hi, test) => ({ id, level, en, hi, test });

const RULES = [
  R('property', 'required', 'It involves land, a flat, a registry or a will.', 'इसमें ज़मीन, फ्लैट, रजिस्ट्री या वसीयत है।',
    (c) => /\b(flat|plot|zameen|jamin|registry|registered|sale deed|property|vasiyat|testament|will)\b|ज़मीन|जमीन|रजिस्ट्री|फ्लैट|प्लॉट|वसीयत/i.test(c.text) && !/\b(kiraya|kiraye|rent|tenant)\b|किराया|किराए/i.test(c.text)),
  R('high_value', 'required', 'The amount is above the limit Gawah will witness.', 'रकम उस सीमा से ऊपर है जिसे गवाह दर्ज करता है।',
    (c) => c.terms.some((t) => t.amount != null && t.amount > c.policy.escalateAbove)),
  R('court', 'required', 'A court, police or a legal case is mentioned.', 'कोर्ट, पुलिस या कानूनी मामले का ज़िक्र है।',
    (c) => /\b(court|police|fir|case|notice|lawsuit|kachehri)\b|कोर्ट|पुलिस|मुकदमा|नोटिस|कचहरी/i.test(c.text)),
  R('minor', 'required', 'A child or a minor is involved.', 'इसमें बच्चा या नाबालिग शामिल है।',
    (c) => /\b(minor|child|bachcha|bachche|underage)\b|नाबालिग|बच्चा|बच्चे/i.test(c.text)),
  R('guarantee', 'recommend', 'Someone is guaranteeing the money or the work.', 'कोई पैसे या काम की ज़मानत दे रहा है।',
    (c) => /\b(guarantee|guarantor|zamanat|zamin|surety)\b|ज़मानत|जमानत|गारंटी/i.test(c.text)),
  R('interest', 'recommend', 'Interest is mentioned on a sum of ₹50,000 or more.', '₹50,000 या उससे ज़्यादा पर ब्याज का ज़िक्र है।',
    (c) => /\b(interest|byaj|vyaj|%|percent|sood)\b|ब्याज|सूद|प्रतिशत/i.test(c.text) && c.terms.some((t) => (t.amount ?? 0) >= 50_000)),
  R('large', 'recommend', 'The amount is ₹1,00,000 or more.', 'रकम ₹1,00,000 या उससे ज़्यादा है।',
    (c) => c.terms.some((t) => (t.amount ?? 0) >= 100_000)),
  R('long', 'recommend', 'The deal runs for a year or longer.', 'यह सौदा एक साल या उससे लंबा है।',
    (c) => c.terms.some((t) => (t.dueInDays ?? 0) >= 365 || (t.daysWorked ?? 0) >= 365)),
  R('partnership', 'recommend', 'A business share or partnership is mentioned.', 'किसी कारोबार में हिस्सेदारी या साझेदारी का ज़िक्र है।',
    (c) => /\b(partner|partnership|hissa|share|sajhedari|equity)\b|साझेदारी|हिस्सा|हिस्सेदारी/i.test(c.text)),
  R('employment', 'recommend', 'It sounds like an employment or termination matter.', 'यह नौकरी या निकाले जाने का मामला लगता है।',
    (c) => /\b(terminate|terminated|fired|dismiss|resign|notice period|naukri se)\b|नौकरी से|निकाल|इस्तीफ़ा|इस्तीफा/i.test(c.text)),
];

/** @returns {{level:'none'|'recommend'|'required', reasons:{id:string,level:string,en:string,hi:string}[]}} */
export function lawyerCheck({ text, terms, policy }) {
  const ctx = { text: String(text ?? ''), terms, policy };
  const reasons = RULES.filter((r) => r.test(ctx)).map(({ id, level, en, hi }) => ({ id, level, en, hi }));
  const level = reasons.some((r) => r.level === 'required') ? 'required' : reasons.length ? 'recommend' : 'none';
  return { level, reasons };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Plain-English facts for a lawyer. Built only from what the deal holds; nothing is invented. */
export function briefData(deal, { record = null } = {}) {
  const [a, b] = deal.parties;
  const open = deal.checklist.filter((i) => i.status === 'open');
  const skipped = deal.checklist.filter((i) => i.status === 'waived');
  const answered = deal.checklist.filter((i) => i.status === 'fixed' && !i.auto);
  return {
    title: `Gawah matter brief: ${a.name} and ${b.name}`,
    prepared: new Date().toISOString(),
    parties: deal.parties.map((p) => ({ name: p.name, language: p.lang === 'hi' ? 'Hindi' : 'English' })),
    strictness: deal.strictness,
    reasons: deal.lawyer.reasons,
    terms: deal.terms.map((t) => (t.kind === 'clause' ? describeTerm(t, 'en') : describeTerm(t, 'en'))),
    statements: deal.utterances.map((u) => ({ by: deal.parties.find((p) => p.id === u.by)?.name ?? u.by, lang: u.lang, text: u.text, via: u.via, at: u.at, audioSha256: u.clip ?? null })),
    translation: deal.translation?.en ?? null,
    open: open.map((i) => i.q.en),
    skipped: skipped.map((i) => i.q.en),
    answered: answered.map((i) => i.q.en),
    approvals: Object.entries(deal.approvals).map(([id, v]) => ({ name: deal.parties.find((p) => p.id === id)?.name ?? id, at: v.at })),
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
  L.push('## Why this is going to a lawyer', ...(d.reasons.length ? d.reasons.map((r) => `- ${r.en} (${r.level === 'required' ? 'Gawah will not witness this' : 'recommended'})`) : ['- The people asked for a lawyer to look at it.']), '');
  L.push('## The people', ...d.parties.map((p) => `- ${p.name} (speaks ${p.language})`), '', `Level of care chosen: **${d.strictness}**.`, '');
  L.push('## What was agreed, as Gawah understood it', ...(d.terms.length ? d.terms.map((t) => `- ${t}`) : ['- No terms were found.']), '');
  if (d.amendsRecord) L.push(`This changes an earlier filed record (#${d.amendsRecord}).`, '');
  L.push('## What was said, in their own words');
  for (const s of d.statements) L.push(`- **${s.by}** (${s.lang === 'hi' ? 'Hindi' : 'English'}, ${s.via}): "${s.text}"${s.audioSha256 ? ` [audio sha256 ${s.audioSha256.slice(0, 16)}…]` : ''}`);
  if (d.translation) L.push('', `English translation (machine-made, check it): "${d.translation}"`);
  L.push('', '## Gaps to look at');
  const gaps = [...d.open.map((q) => `- Not settled: ${q}`), ...d.skipped.map((q) => `- Skipped on purpose: ${q}`)];
  L.push(...(gaps.length ? gaps : ['- Every question Gawah asked at this level was answered.']));
  if (d.answered.length) L.push('', 'Answered:', ...d.answered.map((q) => `- ${q}`));
  L.push('', '## Questions to ask the lawyer', ...(d.reasons.flatMap((r) => QUESTIONS_FOR_LAWYER[r.id] ?? []).map((q) => `- ${q}`)), '- What is missing from this summary that the lawyer needs to ask the people?');
  L.push('', '## Evidence kept');
  L.push(...(d.statements.filter((s) => s.audioSha256).length ? ['- Audio of the statements is stored by Gawah and identified by the hashes above.'] : ['- No audio is attached.']));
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
