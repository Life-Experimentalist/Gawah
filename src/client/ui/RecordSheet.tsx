// The sealed record as a printed page. It is hidden on screen and is the only thing printed, so
// "Save as PDF" in the print window gives a proper document, in any script the browser can show.
// Labels are English; what the people said and the summaries stay in their own languages.

import { createPortal } from 'react-dom';
import { Wordmark } from './Wordmark.tsx';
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

  const initial = (side: Side): string => [...body.parties[side].name][0]?.toUpperCase() ?? '?';
  const titleCase = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

  return createPortal(
    <article className="record-sheet">
      <div className="sheet-watermark" aria-hidden><Wordmark /></div>
      <footer className="sheet-foot">
        Gawah witness record, reference {body.dealId}. Not a legal contract and not legal advice.
      </footer>

      <header className="sheet-head">
        <div className="sheet-brand">
          <Wordmark />
          <span>Witness record</span>
        </div>
        <svg className="sheet-seal" viewBox="0 0 120 120" role="img" aria-label={`Sealed, record number ${record.seq}`}>
          <defs><path id="seal-ring" d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1-86 0" /></defs>
          <circle cx="60" cy="60" r="57" fill="none" stroke="currentColor" strokeWidth="3" />
          <circle cx="60" cy="60" r="31" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <text fontSize="9" fontWeight="700" fill="currentColor">
            <textPath href="#seal-ring" startOffset="0" textLength="262" lengthAdjust="spacing">GAWAH WITNESS RECORD * SEALED * </textPath>
          </text>
          <path d="M45 56l10 10 20-22" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <text x="60" y="84" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="currentColor">No. {record.seq}</text>
        </svg>
      </header>

      <p className="sheet-disclaimer">
        A record of what two people said and agreed, kept by Gawah. It is not a legal contract and it is not legal advice.
        Gawah does not check who a person is: a person is whoever held that phone.
      </p>

      <section className="sheet-title">
        <h1>{body.terms.title}</h1>
        <p className="sheet-meta">{titleCase(body.terms.kind)}. Sealed {at(body.sealedAt)}.</p>
        {body.amends ? <p className="sheet-meta">Replaces the record for deal {body.amends.dealId}.</p> : null}
      </section>

      <section className="sheet-parties" aria-label="The two people">
        {(['a', 'b'] as const).map((side) => (
          <div key={side} className="sheet-party">
            <span className="sheet-initial" aria-hidden>{initial(side)}</span>
            <span>
              <strong>{body.parties[side].name}</strong>
              <small>{side === 'a' ? 'First person' : 'Other person'}</small>
            </span>
          </div>
        ))}
      </section>

      <section>
        <h2><span className="sheet-no">1</span>What was agreed</h2>
        {body.terms.payments.length ? (
          <>
            <h3>Payments</h3>
            <ul className="sheet-cards">
              {body.terms.payments.map((p, i) => (
                <li key={i}>
                  <span className="sheet-amount">{rupees(p.rupees)}</span>
                  <span>{name(p.from)} pays {name(p.to)}, {p.what}{due(p) ? `, ${due(p)}` : ''}.</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {body.terms.obligations.length ? (
          <>
            <h3>Promises and plans</h3>
            <ul className="sheet-cards">
              {body.terms.obligations.map((o, i) => (
                <li key={i}><span className="sheet-amount">{name(o.who)}</span><span>{o.what}{due(o) ? `, ${due(o)}` : ''}.</span></li>
              ))}
            </ul>
          </>
        ) : null}
        {body.terms.conditions.length ? (
          <>
            <h3>Conditions</h3>
            <ul className="sheet-cards">{body.terms.conditions.map((c, i) => <li key={i}><span>{c}</span></li>)}</ul>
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
        <h2><span className="sheet-no">2</span>Attestation</h2>
        {(['a', 'b'] as const).map((side) => {
          const approval = body.approvals[side];
          return (
            <div key={side} className="sheet-attest">
              <p className="sheet-attest-head"><span className="sheet-tick" aria-hidden>&#10003;</span><strong>{body.parties[side].name}</strong></p>
              <p>
                Agreed to be recorded on {body.consent[side] ? at(body.consent[side]!) : 'a time not kept'}.
                On {at(approval.at)} they approved these terms {ways[approval.via]}
                {approval.heard ? <>, saying: <q lang={body.parties[side].lang}>{approval.heard}</q></> : null}
                {approval.lawyerAcknowledged ? ', and said they had heard the suggestion to talk to a lawyer' : ''}.
                {approval.clip ? ` Their spoken answer is kept as audio, SHA-256 ${approval.clip}.` : ''}
              </p>
            </div>
          );
        })}
        <p>The record was sealed because both people approved the same terms. Terms fingerprint (SHA-256):</p>
        <p className="sheet-hash">{shortHash(body.termsHash)}</p>
      </section>

      <section>
        <h2><span className="sheet-no">3</span>What was said</h2>
        <ol className="sheet-said">
          {body.statements.map((s) => (
            <li key={s.id} className={s.by === 'b' ? 'right' : undefined}>
              <span className="sheet-who">{name(s.by)}, {at(s.at)}, {s.via === 'voice' ? 'spoke' : 'typed'}</span>
              <q lang={body.parties[s.by].lang}>{s.text}</q>
              {s.clip ? <span className="sheet-meta">Audio SHA-256 {s.clip}</span> : null}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2><span className="sheet-no">4</span>Checking this record</h2>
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
