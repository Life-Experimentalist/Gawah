// The sealed records form one hash chain. Records are only ever appended.

import type { Deps } from './ports.ts';
import type { Deal, RecordBody, SealedRecord } from './types.ts';
import { canonical, sha256 } from './util.ts';

export const GENESIS = '0'.repeat(64);

export const hashRecord = (prevHash: string, body: RecordBody): Promise<string> => sha256(`${prevHash}\n${canonical(body)}`);

function bodyFor(deal: Deal, sealedAt: string): RecordBody {
  const { a, b } = deal.approvals;
  const second = deal.parties.b;
  if (!deal.terms || !deal.termsHash || !deal.assessment || !second || !a || !b) throw new Error('deal is not ready to seal');
  if (a.termsHash !== deal.termsHash || b.termsHash !== deal.termsHash) throw new Error('approvals are for different terms');
  return {
    schema: 'gawah.record/2',
    note: 'A witness record of what two people said and approved. It is not a legal contract.',
    dealId: deal.id,
    amends: deal.amends,
    parties: { a: deal.parties.a, b: second },
    terms: deal.terms,
    termsHash: deal.termsHash,
    strictness: deal.assessment.strictness,
    lawyer: deal.assessment.lawyer,
    consent: deal.consent,
    statements: deal.statements,
    clips: deal.clips,
    approvals: { a, b },
    summaries: deal.summaries ?? {},
    judgeModel: deal.assessment.model,
    sealedAt,
  };
}

/** Appends the record for a deal, or returns the one already there. Safe to repeat. */
export async function appendRecord(deps: Deps, deal: Deal): Promise<SealedRecord> {
  const body = bodyFor(deal, deps.now().toISOString());
  // A busy ledger means someone else took the sequence number: read the new head and try again.
  for (let attempt = 0; attempt < 8; attempt++) {
    const existing = await deps.ledger.byDeal(deal.id);
    if (existing) return existing;
    const head = await deps.ledger.head();
    const prevHash = head?.hash ?? GENESIS;
    const record: SealedRecord = { seq: (head?.seq ?? 0) + 1, prevHash, hash: await hashRecord(prevHash, body), body };
    if ((await deps.ledger.append(record)) === 'appended') return record;
  }
  throw new Error('the ledger stayed busy');
}

export async function verifyChain(records: SealedRecord[]): Promise<{ ok: true; count: number } | { ok: false; seq: number; why: string }> {
  let prevHash = GENESIS;
  let seq = 0;
  for (const record of records) {
    seq += 1;
    if (record.seq !== seq) return { ok: false, seq, why: 'a record is missing or out of order' };
    if (record.prevHash !== prevHash) return { ok: false, seq, why: 'the link to the record before is broken' };
    if ((await hashRecord(record.prevHash, record.body)) !== record.hash) return { ok: false, seq, why: 'the record was changed after sealing' };
    prevHash = record.hash;
  }
  return { ok: true, count: records.length };
}
