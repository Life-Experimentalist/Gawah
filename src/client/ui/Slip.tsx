// The deal as one page of an account book: who pays whom, who does what, the summary in the
// reader's language, and a stamp for each person who has said yes to exactly these terms.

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
  const timing = (item: { dueDate?: string; when?: string }) =>
    [item.dueDate ? t.due(dateText(item.dueDate, lang)) : '', item.when ? `“${item.when}”` : ''].filter(Boolean).join(', ');
  const hash = assessment.termsHash;
  const sides: Side[] = ['a', 'b'];

  return (
    <article className={sealing ? 'slip sealing' : 'slip'}>
      <header className="stack tight">
        <h2 className="slip-title">{summary?.title ?? terms.title}</h2>
        <p className="quiet">{t.strictness[assessment.strictness]}</p>
      </header>
      <section>
        <ul className="lines">
          {terms.payments.map((p, i) => (
            <li key={`p${i}`}>
              <strong>{t.pays(nameOf(deal, p.from, t), nameOf(deal, p.to, t))}</strong>
              <span className="amount">{rupees(p.rupees)}</span>
              <span className="quiet">{[p.what, timing(p)].filter(Boolean).join(', ')}</span>
            </li>
          ))}
          {terms.obligations.map((o, i) => (
            <li key={`o${i}`}>
              <strong>{nameOf(deal, o.who, t)}</strong>
              <span>{[o.what, timing(o)].filter(Boolean).join(', ')}</span>
            </li>
          ))}
          {terms.conditions.map((c, i) => (
            <li key={`c${i}`}>
              <strong>{t.condition}</strong>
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
      <section>
        <ul className="stamps">
          {sides.map((side) => {
            const said = deal.approvals[side]?.termsHash === hash;
            return (
              <li key={side}>
                <div className={said ? 'stamp on' : 'stamp'}>
                  <span>{nameOf(deal, side, t)}</span>
                  <span>{said ? t.saidYes : t.notYet}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </article>
  );
}
