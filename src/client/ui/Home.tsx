// Home: start a deal, or open one. The list refreshes so a deal that came back shows.

import { Button } from '@cloudflare/kumo/components/button';
import { SkeletonLine } from '@cloudflare/kumo/components/loader';
import { DownloadSimple, Hourglass, PencilSimpleLine, Plus, SealCheck, XCircle } from '@phosphor-icons/react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError, api, writeSession, type Session } from '../api.ts';
import { rupees } from '../format.ts';
import { canInstall, install, isStandalone, needsIosHint, snapshot, subscribe } from '../pwa.ts';
import { strings, type Strings } from '../strings.ts';
import { runTour } from '../tour.ts';
import type { DealStatus, DealView, PersonRef } from '../../core/types.ts';
import { CopyButton } from './CopyButton.tsx';
import { Note, Shell } from './Shell.tsx';
import { usePoll } from './usePoll.ts';

const otherOf = (deal: DealView): PersonRef | undefined => (deal.me === 'a' ? deal.parties.b : deal.parties.a);

const MARKS: Record<DealStatus, typeof SealCheck> = {
  drafting: PencilSimpleLine,
  sent: Hourglass,
  sealed: SealCheck,
  withdrawn: XCircle,
};

function Entry({ deal, t }: { deal: DealView; t: Strings }) {
  const other = otherOf(deal);
  const terms = deal.terms ?? (deal.me === 'a' ? deal.proposed?.terms : undefined);
  const total = terms?.payments.reduce((sum, p) => sum + p.rupees, 0) ?? 0;
  const Mark = MARKS[deal.status];
  return (
    <li>
      <Link to="/d/$id" params={{ id: deal.id }} className="entry">
        <span className="mark" data-status={deal.status} aria-hidden><Mark size={24} weight={deal.status === 'sealed' ? 'fill' : 'regular'} /></span>
        <span className="who-line">{other ? other.name : t.untitled}</span>
        <span className="amount">{total ? rupees(total) : ''}</span>
        <span className="what">{terms?.title ?? ''}</span>
        <span className="state" data-status={deal.status}>{t.status[deal.status]}</span>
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
  useSyncExternalStore(subscribe, snapshot, () => 0);

  // Signing out clears the cookie on the server, so it only counts once that worked. A key the server
  // already refuses has no cookie worth keeping, so that path leaves at once.
  const forget = async (rejected = false) => {
    try {
      await api.signOut();
    } catch (failure) {
      if (!rejected) return setError((failure as Error).message);
    }
    writeSession(null);
    onForget();
  };

  const load = usePoll(async () => {
    try {
      setDeals(await api.deals());
      setError('');
    } catch (failure) {
      // A key the server no longer knows (a restarted memory store) cannot be used again.
      if (failure instanceof ApiError && failure.status === 401) void forget(true);
      else setError((failure as Error).message);
    }
  }, 5000);

  useEffect(() => {
    document.documentElement.lang = session.person.lang;
  }, [session.person.lang]);

  useEffect(() => {
    const timer = setTimeout(() => runTour('home', t, ['.main-action', '.ledger-head', '.your-code']), 600);
    return () => clearTimeout(timer);
  }, []);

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
      <div className="home">
        <section className="start">
          <Button variant="primary" size="lg" className="wide main-action" icon={<Plus size={24} weight="bold" />} loading={busy === 'new'} onClick={() => start()}>
            {t.newDeal}
          </Button>
          {known.size ? (
            <div className="again">
              {[...known.values()].slice(0, 4).map((person) => (
                <Button key={person.id} variant="secondary" size="lg" className="big" loading={busy === person.id} onClick={() => start(person.id)}>
                  {t.againWith(person.name)}
                </Button>
              ))}
            </div>
          ) : null}
          {error ? (
            <Note tone="bad" alert>
              <p>{error}</p>
              <Button variant="ghost" size="lg" className="text-action" onClick={load}>{t.retry}</Button>
            </Note>
          ) : null}
        </section>
        <section>
          <div className="ledger-head">
            <h1 className="sub">{t.yourDeals}</h1>
            {deals?.length ? <span className="quiet">{deals.length}</span> : null}
          </div>
          {!deals ? (
            <div className="ledger empty" aria-busy="true">
              <SkeletonLine />
              <SkeletonLine />
            </div>
          ) : !deals.length ? (
            <div className="ledger empty">
              <PencilSimpleLine size={28} aria-hidden />
              <p>{t.noDeals}</p>
            </div>
          ) : (
            <ul className="ledger">
              {deals.map((deal) => <Entry key={deal.id} deal={deal} t={t} />)}
            </ul>
          )}
          {session.code ? (
            <div className="your-code">
              <small>{t.yourCode}</small>
              <code>{session.code}</code>
              <CopyButton text={session.code} label={t.copyCode} done={t.copied} />
              <p>{t.yourCodeHelp}</p>
            </div>
          ) : null}
          {canInstall() ? (
            <div className="install">
              <Button variant="secondary" size="lg" icon={<DownloadSimple size={20} weight="bold" />} onClick={() => void install()}>{t.installApp}</Button>
            </div>
          ) : needsIosHint() && !isStandalone() ? (
            <div className="install"><p>{t.installIos}</p></div>
          ) : null}
          <Button variant="ghost" size="lg" className="text-action quiet-link" onClick={() => (forgetting ? void forget() : setForgetting(true))}>
            {forgetting ? t.forgetAgain : t.forget}
          </Button>
        </section>
      </div>
    </Shell>
  );
}
