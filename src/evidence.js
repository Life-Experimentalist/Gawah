// The evidence pack: what Gawah kept about one deal, and how anyone can check it without trusting Gawah.
// Built only from stored facts. It does not describe a person's device, because Gawah does not know it, and
// it makes no claim that a court will accept anything. Not legal advice; a lawyer decides how to use it.

import { LANGUAGES } from './langs.js';
import { agreementOf, GLOSSARY, questionResult, timelineOf } from './agreement.js';
import { reasonText } from './escalation.js';

const lang = (l) => LANGUAGES[l]?.name ?? l;

export function evidenceData(deal, { record = null } = {}) {
  const name = (id) => deal.parties.find((p) => p.id === id)?.name ?? id;
  return {
    // Versioned so another program (a lawyer's tool, an Android wrapper, a different assistant) can read it.
    schema: 'gawah.evidence/1',
    // For a person, a lawyer, or an assistant reading this file: start here.
    readThisFirst: [
      'This is a record of what two people said they agreed, kept by Gawah, an app that listens, writes down what was said, and has both people approve it.',
      'The "agreement" section says in plain words what Gawah understood. The "statements" section has the exact words and, for each, what it changed. Read the statements in order: a later one can change an earlier one (for example a new due date).',
      'Money is in whole rupees. Dates are in India time (UTC+05:30), worked out from words like "tomorrow" or "next full moon" at the moment they were said. A date marked approximate comes from astronomy and may differ by a day from a calendar.',
      'The starter is the person who spoke the deal. Sending it counts as their approval. The other person approves on their own phone.',
      'Nothing here is a contract, legal advice, or an electronic signature. Gawah checks nothing about who was speaking.',
    ],
    starter: name(deal.by),
    agreement: (() => { const a = agreementOf(deal, name); return { sentences: a.sentences, terms: a.details, other: a.extras }; })(),
    howCareful: {
      level: deal.strictness,
      pickedBy: deal.levelBy ? name(deal.levelBy) : null,
      raisedBy: (deal.escalations ?? []).map((e) => ({ at: e.at, from: e.from, to: e.to, because: e.reasons.map((r) => reasonText(r, 'en')) })),
      note: 'The level only goes up. It can rise on its own when more is at stake.',
    },
    timeline: timelineOf(deal, record, name),
    questions: deal.checklist.map((i) => ({ question: i.q.en, result: questionResult(i, Object.fromEntries(deal.parties.map((p) => [p.id, p.name]))) })),
    glossary: GLOSSARY.map(([term, meaning]) => ({ term, meaning })),
    title: `Gawah evidence pack: ${deal.parties.map((p) => p.name).join(' and ')}`,
    prepared: new Date().toISOString(),
    demo: !!deal.demo,
    parties: deal.parties.map((p) => ({ name: p.name, language: lang(p.lang) })),
    consent: deal.consent?.recording ? { by: name(deal.consent.recording.by), at: deal.consent.recording.at } : null,
    record: record ? { id: record.id, version: record.semver, createdAt: record.createdAt, hash: record.hash, prevHash: record.prevHash } : null,
    recordings: deal.clips.map((c) => ({ kind: c.kind, by: name(c.by), at: c.at, bytes: c.bytes, mime: c.mime, sha256: c.sha256, file: `${c.sha256}.${c.mime.includes('webm') ? 'webm' : 'wav'}` })),
    statements: deal.utterances.map((u) => ({ by: name(u.by), at: u.at, via: u.via, language: lang(u.lang), text: u.text, ...(u.read?.how === 'translation' ? { readFrom: { how: 'machine translation', english: u.read.english, provider: u.read.provider, numbers: u.read.numbers } } : {}), changedTheTerms: u.effect ?? [], audioSha256: u.clip ?? null })),
    approvals: Object.entries(deal.approvals).map(([id, a]) => ({ by: name(id), at: a.at, via: a.via, audioSha256: a.clip ?? null })),
    lawyer: deal.lawyer.level === 'none' ? null : {
      level: deal.lawyer.level,
      reasons: deal.lawyer.reasons.map((r) => r.en),
      confirmed: deal.lawyerAck ? { by: name(deal.lawyerAck.by), at: deal.lawyerAck.at } : null,
    },
  };
}

export function evidenceMarkdown(d) {
  const L = [];
  L.push(`# ${d.title}`, '', `Prepared ${d.prepared.slice(0, 10)} by Gawah. ${d.demo ? '**Demo data.** ' : ''}`, '');
  L.push('## Read this first', '', ...d.readThisFirst.map((x) => `- ${x}`), '', 'This pack is **not** a certificate under section 63(4) of the Bharatiya Sakshya Adhiniyam, 2023, it is not legal advice, and Gawah is not an expert. A lawyer decides how to use it.', '');
  L.push('## 1. The agreement, in plain words', '');
  if (d.agreement.sentences.length) L.push(...d.agreement.sentences.map((x) => `- ${x}`));
  else L.push('- No terms were recorded.');
  if (d.agreement.other.length) L.push('', 'Also agreed or skipped:', ...d.agreement.other.map((x) => `- ${x}`));
  L.push('', `Started by **${d.starter}**. ${d.record ? `Sealed as record #${d.record.id}, version ${d.record.version}, at ${d.record.createdAt}.` : 'Not sealed yet: both people have not approved.'}`, '');
  L.push('## 2. The people', ...d.parties.map((p) => `- ${p.name} (speaks ${p.language})`));
  L.push('', 'Gawah tells people apart by a key held on each phone. That is not an identity check and it does not prove who was speaking. Who spoke is a separate question for the court (for example, by someone who knows the voices).', '');
  if (d.consent) L.push(`Recording was agreed by ${d.consent.by} on ${d.consent.at}, for everyone in the deal.`, '');
  L.push('## 3. How careful the deal was', '', `- Level: **${d.howCareful.level}**${d.howCareful.pickedBy ? `, picked by ${d.howCareful.pickedBy} (the person who showed their code first picks it for the pair, so there is one person to set it; it favours no one)` : ''}.`);
  for (const r of d.howCareful.raisedBy) L.push(`- It went up from ${r.from} to ${r.to} on its own at ${r.at}: ${r.because.join(' ')}`);
  L.push('- The level only goes up.', '');
  L.push('## 4. What happened, in order', '');
  for (const e of d.timeline) {
    L.push(`- ${e.at}: ${e.what}${e.audioSha256 ? ` [audio \`${e.audioSha256}\`]` : ''}`);
    for (const x of e.effect ?? []) L.push(`  - ${x}`);
  }
  L.push('', '## 5. What was said, exactly', '');
  for (const s of d.statements) {
    L.push(`- ${s.at}: **${s.by}** (${s.language}, ${s.via}): "${s.text}"${s.audioSha256 ? ` [audio \`${s.audioSha256}\`]` : ''}`);
    if (s.readFrom) L.push(`  - The terms below were read from this machine translation into English${s.readFrom.provider ? ` (${s.readFrom.provider})` : ''}, not from the words above: "${s.readFrom.english}"${s.readFrom.numbers === 'from-words' ? ' The numbers were spoken as words, so the translation could not be checked against digits.' : ''}`);
  }
  if (!d.statements.length) L.push('- Nothing was said.');
  L.push('', '## 6. Questions Gawah asked', '');
  if (d.questions.length) L.push(...d.questions.map((q) => `- ${q.question} **${q.result}.**`)); else L.push('- None at this level.');
  L.push('', '## 7. The seal', d.record ? `- Sealed as record #${d.record.id}, version ${d.record.version}, at ${d.record.createdAt}\n- Seal (SHA-256): \`${d.record.hash}\`\n- Previous seal in the ledger: \`${d.record.prevHash}\`` : '- Not sealed yet. Both people have not approved.', '');
  L.push('## 8. Approvals', ...(d.approvals.length ? d.approvals.map((a) => `- ${a.by} approved on ${a.at} (${a.via})${a.audioSha256 ? ` [audio \`${a.audioSha256}\`]` : ''}`) : ['- None yet.']));
  if (d.lawyer) {
    L.push('', '## Lawyer warning', `- Level: ${d.lawyer.level}`, ...d.lawyer.reasons.map((r) => `- ${r}`));
    if (d.lawyer.confirmed) L.push(`- ${d.lawyer.confirmed.by} read the strong warning and confirmed on ${d.lawyer.confirmed.at} that the deal should still be recorded.`);
  }
  L.push('', '## Recordings kept', '', 'Each file is stored under the SHA-256 of its exact bytes. Gawah does not edit a recording after it is stored.', '');
  if (d.recordings.length) {
    L.push('| Kind | By | Time | Bytes | File | SHA-256 |', '|---|---|---|---|---|---|', ...d.recordings.map((r) => `| ${r.kind} | ${r.by} | ${r.at} | ${r.bytes} | ${r.file} | \`${r.sha256}\` |`));
  } else L.push('No audio was kept for this deal.');
  L.push('', '## Check it yourself', '',
    '1. For each recording, compute the SHA-256 of the file and compare it with the value above. On Linux or macOS: `sha256sum <file>`. On Windows: `certutil -hashfile <file> SHA256`.',
    '2. For the ledger, run `node scripts/verify.js <data folder>` from the Gawah source. It recomputes every seal and every recording hash and says where the first mismatch is.',
    '3. The seal covers the terms, the exact words, the approvals and the recording hashes, and each seal includes the one before it. Changing any of them changes the seal and every later one.',
    '',
    '## What a court may still ask for (for a lawyer to confirm)', '',
    '- A certificate under section 63(4) of the Bharatiya Sakshya Adhiniyam, 2023, in the form in its Schedule: Part A by the person in charge of the device or system, which includes the hash value; Part B by an expert. As of May 2026 the Supreme Court has said that a Part B signer need not be an Examiner notified under section 79A of the IT Act, but check the current position before relying on it.',
    '- Proof of who spoke and that the recording is the real, unaltered one (voice identification, the original device, and the original file).',
    '- For an agreement about land, a flat or a will: a written, registered document. A recording does not replace it.',
    '',
    '## What this pack does not show',
    '',
    '- It does not describe the phone or the browser that made the recording. Only the person who used it can.',
    '- It does not prove the speech is accurate. The words above were written by the app or typed by a person; the audio is the original.',
    '- It is not an electronic signature under the IT Act. A tap or a spoken yes is an approval inside Gawah.',
  );
  L.push('', '## Words used here', '', ...d.glossary.map((g) => `- **${g.term}**: ${g.meaning}`));
  return L.join('\n');
}
