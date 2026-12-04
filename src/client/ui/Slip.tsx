// The deal as a receipt torn from the account book: who pays whom, who does what, the summary in
// the reader's language, and a stamp for each person who has said yes to exactly these terms.

import { CalendarBlank, CheckCircle, CurrencyInr, Handshake, Info, SealCheck } from '@phosphor-icons/react';
import { dateText, rupees } from '../format.ts';
import type { Strings } from '../strings.ts';
import type { Shown } from '../view.ts';
import type { DealView, Side } from '../../core/types.ts';

export const nameOf = (deal: DealView, side: Side | 'both', t: Strings): string =>
  side === 'both' ? t.both : side === 'a' ? deal.parties.a.name : (deal.parties.b?.name ?? t.otherPerson);

export function Slip({ deal, shown, t, sealing }: { deal: DealView; shown: Shown; t: Strings; sealing: boolean }) {
  const lang = deal.parties[deal.me]!.lang;
  const { terms, assessment, stage } = shown;
  // The summaries belong to the version that was sent, not to a newer draft.
  const summary = stage === 'sent' || stage === 'sealed' ? deal.summaries?.[lang] : undefined;
  const hash = assessment.termsHash;
  const sides: Side[] = ['a', 'b'];

  /** The date stands out; the words that were actually said about timing stay beside it. */
  const timing = (item: { dueDate?: string; when?: string }) => (
    <>
      {item.dueDate ? (
        <span className="due"><CalendarBlank size={20} weight="bold" aria-hidden />{t.due(dateText(item.dueDate, lang))}</span>
      ) : null}
      {item.when ? <span className="spoken">“{item.when}”</span> : null}
    </>
  );

  return (
    <article className={sealing ? 'slip sealing' : 'slip'}>
      <span className="slip-top" aria-hidden />
      <header className="slip-head">
        <h2 className="slip-title">{summary?.title ?? terms.title}</h2>
        <p className="check-level" data-level={assessment.strictness}>
          <CheckCircle size={18} weight="bold" aria-hidden />
          {t.strictness[assessment.strictness]}
        </p>
      </header>
      <section>
        <ul className="lines">
          {terms.payments.map((p, i) => (
            <li key={`p${i}`}>
              <span className="kind" aria-hidden><CurrencyInr size={22} weight="bold" /></span>
              <span className="party">{t.pays(nameOf(deal, p.from, t), nameOf(deal, p.to, t))}</span>
              <span className="amount">{rupees(p.rupees)}</span>
              {p.what ? <span>{p.what}</span> : null}
              {timing(p)}
            </li>
          ))}
          {terms.obligations.map((o, i) => (
            <li key={`o${i}`}>
              <span className="kind" aria-hidden><Handshake size={22} weight="bold" /></span>
              <span className="party">{nameOf(deal, o.who, t)}</span>
              <span>{o.what}</span>
              {timing(o)}
            </li>
          ))}
          {terms.conditions.map((c, i) => (
            <li key={`c${i}`}>
              <span className="kind" aria-hidden><Info size={22} weight="bold" /></span>
              <span className="party">{t.condition}</span>
              <span>{c}</span>
            </li>
          ))}
        </ul>
      </section>
      {summary ? (
        <section className="stack tight">
          <h3 className="sub">{t.plain}</h3>
          <ul className="plain-words" lang={lang}>
            {summary.lines.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </section>
      ) : null}
      <section className="stamp-row">
        <ul className="stamps">
          {sides.map((side) => {
            const said = deal.approvals[side]?.termsHash === hash;
            return (
              <li key={side}>
                <div className={said ? 'stamp on' : 'stamp'}>
                  {said ? <SealCheck size={26} weight="fill" aria-hidden /> : null}
                  <span className="name">{nameOf(deal, side, t)}</span>
                  <span className="said">{said ? t.saidYes : t.notYet}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </article>
  );
}
