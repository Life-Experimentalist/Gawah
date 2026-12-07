// The sealed record as a printed page. It is hidden on screen and is the only thing printed, so
// "Save as PDF" in the print window gives a proper document, in any script the browser can show.
// Labels are English; what the people said and the summaries stay in their own languages.

import { createPortal } from 'react-dom';
import { dateText, rupees } from '../format.ts';
import type { Obligation, Payment, SealedRecord, Side } from '../../core/types.ts';

const at = (iso: string): string =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(iso)) + ' IST';

const ways = { voice: 'by voice', type: 'by typing', tap: 'by a tap' } as const;

export function RecordSheet({ record, chain }: { record: SealedRecord; chain: { ok: boolean; count: number } }) {
  const { body } = record;
  const name = (side: Side | 'both'): string => (side === 'both' ? 'Both' : body.parties[side].name);
  const due = (term: Payment | Obligation): string => [term.when, term.dueDate ? dateText(term.dueDate, 'en') : ''].filter(Boolean).join(', ');
  const shortHash = (hash: string): string => hash.match(/.{1,8}/g)?.join(' ') ?? hash;

  return createPortal(
    <article className="record-sheet">
      <header>
        <h1>Gawah witness record</h1>
        <p>
          A record of what two people said and agreed, kept by Gawah. It is not a legal contract and it is not legal advice.
          Gawah does not check who a person is: a person is whoever held that phone.
        </p>
      </header>

      <section>
        <h2>{body.terms.title}</h2>
        <p className="sheet-meta">
          {body.terms.kind}. Record number {record.seq}. Sealed {at(body.sealedAt)}.
        </p>
        <table>
          <tbody>
            <tr><th>First person</th><td>{body.parties.a.name}</td></tr>
            <tr><th>Other person</th><td>{body.parties.b.name}</td></tr>
            <tr><th>Deal reference</th><td>{body.dealId}</td></tr>
            {body.amends ? <tr><th>Replaces</th><td>{body.amends.dealId}</td></tr> : null}
          </tbody>
        </table>
      </section>

      <section>
        <h2>What was agreed</h2>
        {body.terms.payments.length ? (
          <>
            <h3>Payments</h3>
            <ul>
              {body.terms.payments.map((p, i) => (
                <li key={i}>{name(p.from)} pays {name(p.to)} {rupees(p.rupees)}, {p.what}{due(p) ? `, ${due(p)}` : ''}.</li>
              ))}
            </ul>
          </>
        ) : null}
        {body.terms.obligations.length ? (
          <>
            <h3>Promises and plans</h3>
            <ul>
              {body.terms.obligations.map((o, i) => <li key={i}>{name(o.who)}: {o.what}{due(o) ? `, ${due(o)}` : ''}.</li>)}
            </ul>
          </>
        ) : null}
        {body.terms.conditions.length ? (
          <>
            <h3>Conditions</h3>
            <ul>{body.terms.conditions.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </>
        ) : null}
        {Object.values(body.summaries).map((s) => (
          <div key={s.lang} className="sheet-summary" lang={s.lang}>
            <h3>{s.title}</h3>
            <ul>{s.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
          </div>
        ))}
        <p className="sheet-meta">
          Care level: {body.strictness}. Lawyer advice: {body.lawyer.level}.
          {body.lawyer.reasons.length ? ` ${body.lawyer.reasons.join(' ')}` : ''}
        </p>
      </section>

      <section>
        <h2>Attestation</h2>
        {(['a', 'b'] as const).map((side) => {
          const approval = body.approvals[side];
          return (
            <p key={side}>
              {body.parties[side].name} agreed to be recorded on {body.consent[side] ? at(body.consent[side]!) : 'a time not kept'}.
              On {at(approval.at)} they approved these terms {ways[approval.via]}
              {approval.heard ? <>, saying: <q lang={body.parties[side].lang}>{approval.heard}</q></> : null}
              {approval.lawyerAcknowledged ? ', and said they had heard the suggestion to talk to a lawyer' : ''}.
              {approval.clip ? ` Their spoken answer is kept as audio, SHA-256 ${approval.clip}.` : ''}
            </p>
          );
        })}
        <p>
          The record was sealed because both people approved the same terms. Terms fingerprint (SHA-256):
        </p>
        <p className="sheet-hash">{shortHash(body.termsHash)}</p>
      </section>

      <section>
        <h2>What was said</h2>
        <ol>
          {body.statements.map((s) => (
            <li key={s.id}>
              <strong>{name(s.by)}</strong>, {at(s.at)}, {s.via === 'voice' ? 'spoke' : 'typed'}:
              {' '}<q lang={body.parties[s.by].lang}>{s.text}</q>
              {s.clip ? <span className="sheet-meta"> Audio SHA-256 {s.clip}</span> : null}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>Checking this record</h2>
        <table>
          <tbody>
            <tr><th>Record fingerprint</th><td className="sheet-hash">{shortHash(record.hash)}</td></tr>
            <tr><th>Previous record</th><td className="sheet-hash">{shortHash(record.prevHash)}</td></tr>
            <tr><th>Chain check when printed</th><td>{chain.ok ? `Unbroken, ${chain.count} records` : 'Broken. Do not rely on this page.'}</td></tr>
            <tr><th>Deal checked by</th><td>{body.judgeModel}</td></tr>
          </tbody>
        </table>
        <p className="sheet-meta">
          Each record&apos;s fingerprint covers the one before it, so a change to a stored record shows up. The chain is not kept outside
          the Gawah project, so it is not proof to an outsider by itself. An AI model can mishear or misjudge: check the words and the audio.
        </p>
      </section>
    </article>,
    document.body,
  );
}
