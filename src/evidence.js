// The evidence pack: what Gawah kept about one deal, and how anyone can check it without trusting Gawah.
// Built only from stored facts. It does not describe a person's device, because Gawah does not know it, and
// it makes no claim that a court will accept anything. Not legal advice; a lawyer decides how to use it.

import { LANGUAGES } from './langs.js';

const lang = (l) => LANGUAGES[l]?.name ?? l;

export function evidenceData(deal, { record = null } = {}) {
  const name = (id) => deal.parties.find((p) => p.id === id)?.name ?? id;
  return {
    // Versioned so another program (a lawyer's tool, an Android wrapper, a different assistant) can read it.
    schema: 'gawah.evidence/1',
    title: `Gawah evidence pack: ${deal.parties.map((p) => p.name).join(' and ')}`,
    prepared: new Date().toISOString(),
    demo: !!deal.demo,
    parties: deal.parties.map((p) => ({ name: p.name, language: lang(p.lang) })),
    consent: deal.consent?.recording ? { by: name(deal.consent.recording.by), at: deal.consent.recording.at } : null,
    record: record ? { id: record.id, version: record.semver, createdAt: record.createdAt, hash: record.hash, prevHash: record.prevHash } : null,
    recordings: deal.clips.map((c) => ({ kind: c.kind, by: name(c.by), at: c.at, bytes: c.bytes, mime: c.mime, sha256: c.sha256, file: `${c.sha256}.${c.mime.includes('webm') ? 'webm' : 'wav'}` })),
    statements: deal.utterances.map((u) => ({ by: name(u.by), at: u.at, via: u.via, language: lang(u.lang), text: u.text, audioSha256: u.clip ?? null })),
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
  L.push(`# ${d.title}`, '', `Prepared ${d.prepared.slice(0, 10)} by Gawah. ${d.demo ? '**Demo data.** ' : ''}This pack lists what Gawah kept and how to check it. It is **not** a certificate under section 63(4) of the Bharatiya Sakshya Adhiniyam, 2023, it is not legal advice, and Gawah is not an expert. A lawyer decides how to use it.`, '');
  L.push('## The people', ...d.parties.map((p) => `- ${p.name} (speaks ${p.language})`));
  L.push('', 'Gawah tells people apart by a key held on each phone. That is not an identity check and it does not prove who was speaking. Who spoke is a separate question for the court (for example, by someone who knows the voices).', '');
  if (d.consent) L.push(`Recording was agreed by ${d.consent.by} on ${d.consent.at}, for everyone in the deal.`, '');
  L.push('## The deal', d.record ? `- Sealed as record #${d.record.id}, version ${d.record.version}, at ${d.record.createdAt}\n- Seal (SHA-256): \`${d.record.hash}\`\n- Previous seal in the ledger: \`${d.record.prevHash}\`` : '- Not sealed yet. Both people have not approved.', '');
  L.push('## What was said');
  for (const s of d.statements) L.push(`- ${s.at}: **${s.by}** (${s.language}, ${s.via}): "${s.text}"${s.audioSha256 ? ` [audio \`${s.audioSha256}\`]` : ''}`);
  if (!d.statements.length) L.push('- Nothing was said.');
  L.push('', '## Approvals', ...(d.approvals.length ? d.approvals.map((a) => `- ${a.by} approved on ${a.at} (${a.via})${a.audioSha256 ? ` [audio \`${a.audioSha256}\`]` : ''}`) : ['- None yet.']));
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
  return L.join('\n');
}
