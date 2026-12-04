// The account book: start a deal, or open one. The list refreshes so a deal that came back shows.

import { Button } from '@cloudflare/kumo/components/button';
import { Plus } from '@phosphor-icons/react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { ApiError, api, writeSession, type Session } from '../api.ts';
import { rupees } from '../format.ts';
import { strings, type Strings } from '../strings.ts';
import type { DealView, PersonRef } from '../../core/types.ts';
import { Shell } from './Shell.tsx';
import { usePoll } from './usePoll.ts';

const otherOf = (deal: DealView): PersonRef | undefined => (deal.me === 'a' ? deal.parties.b : deal.parties.a);

function Entry({ deal, t }: { deal: DealView; t: Strings }) {
  const other = otherOf(deal);
  const terms = deal.terms ?? (deal.me === 'a' ? deal.proposed?.terms : undefined);
  const total = terms?.payments.reduce((sum, p) => sum + p.rupees, 0) ?? 0;
  return (
    <li>
      <Link to="/d/$id" params={{ id: deal.id }} className="entry">
        <strong>{other ? t.dealWith(other.name) : t.untitled}</strong>
        <span className="amount">{total ? rupees(total) : ''}</span>
        <span className="quiet">{terms?.title ?? ''}</span>
        <span className={`tag ${deal.status}`}>{t.status[deal.status]}</span>
      </Link>
    </li>
  );
}

export function Home({ session, onForget }: { session: Session; onForget(): void }) {
  const t = strings(session.person.lang);
  const navigate = useNavigate();
  const [deals, setDeals] = useState<DealView[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [forgetting, setForgetting] = useState(false);

  const forget = () => {
    writeSession(null);
    onForget();
  };

  const load = usePoll(async () => {
    try {
      setDeals(await api.deals());
      setError('');
    } catch (failure) {
      // A key the server no longer knows (a restarted memory store) cannot be used again.
      if (failure instanceof ApiError && failure.status === 401) forget();
      else setError((failure as Error).message);
    }
  }, 5000);

  useEffect(() => {
    document.documentElement.lang = session.person.lang;
  }, [session.person.lang]);

  async function start(withPersonId?: string) {
    setBusy(withPersonId ?? 'new');
    setError('');
    try {
      const deal = await api.createDeal(withPersonId);
      await navigate({ to: '/d/$id', params: { id: deal.id } });
    } catch (failure) {
      setError((failure as Error).message);
      setBusy('');
    }
  }

  const known = new Map<string, PersonRef>();
  for (const deal of deals ?? []) {
    const other = otherOf(deal);
    if (other) known.set(other.id, other);
  }

  return (
    <Shell t={t} who={session.person.name}>
      <Button variant="primary" size="lg" className="wide" icon={<Plus weight="bold" />} loading={busy === 'new'} onClick={() => start()}>
        {t.newDeal}
      </Button>
      {known.size ? (
        <div className="row">
          {[...known.values()].slice(0, 4).map((person) => (
            <Button key={person.id} variant="secondary" size="lg" loading={busy === person.id} onClick={() => start(person.id)}>
              {t.againWith(person.name)}
            </Button>
          ))}
        </div>
      ) : null}
      {error ? (
        <div className="note bad stack tight" role="alert">
          <p>{error}</p>
          <button type="button" className="link" onClick={load}>{t.retry}</button>
        </div>
      ) : null}
      <section className="stack">
        <h2 className="sub">{t.yourDeals}</h2>
        {!deals ? <p className="quiet">{t.loading}</p> : !deals.length ? <p className="quiet">{t.noDeals}</p> : (
          <ul className="ledger">
            {deals.map((deal) => <Entry key={deal.id} deal={deal} t={t} />)}
          </ul>
        )}
      </section>
      <button type="button" className="link" onClick={() => (forgetting ? forget() : setForgetting(true))}>
        {forgetting ? t.forgetAgain : t.forget}
      </button>
    </Shell>
  );
}
