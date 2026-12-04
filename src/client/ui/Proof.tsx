// What backs the deal up: the sealed record with its chain check, the words and voices, and the
// log of every step with the time, the models and the cost it took.

import { Button } from '@cloudflare/kumo/components/button';
import { DownloadSimple, Play } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { timeText, usageOf } from '../format.ts';
import type { Strings } from '../strings.ts';
import type { ActivityEntry, DealView, SealedRecord } from '../../core/types.ts';
import { nameOf } from './Slip.tsx';

export function Record({ deal, t }: { deal: DealView; t: Strings }) {
  const [found, setFound] = useState<{ record: SealedRecord; chain: { ok: boolean; count: number } } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.record(deal.id).then(setFound, (failure: Error) => setError(failure.message));
  }, [deal.id]);

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(found!.record, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `gawah-record-${found!.record.seq}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="card stack">
      <h2 className="sub">{t.record}</h2>
      {error ? <p className="note bad">{error}</p> : !found ? <p className="quiet">{t.loading}</p> : (
        <>
          <p className={found.chain.ok ? 'note plain' : 'note bad'}>{found.chain.ok ? t.chainOk(found.chain.count) : t.chainBroken}</p>
          <p className="small break">{t.fingerprint}: {found.record.hash}</p>
          <Button variant="secondary" size="lg" className="wide" icon={<DownloadSimple />} onClick={download}>{t.download}</Button>
        </>
      )}
    </section>
  );
}

export function Said({ deal, t }: { deal: DealView; t: Strings }) {
  const lang = deal.parties[deal.me]!.lang;
  const [error, setError] = useState('');

  async function play(sha: string) {
    try {
      const url = URL.createObjectURL(await api.clip(deal.id, sha));
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
      setError('');
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  if (!deal.statements.length) return null;
  return (
    <details className="card">
      <summary>{t.said} ({deal.statements.length})</summary>
      {error ? <p className="note bad" role="alert">{error}</p> : null}
      <ol className="log">
        {deal.statements.map((s) => (
          <li key={s.id} className="stack tight">
            <p className="quiet">
              {nameOf(deal, s.by, t)}, {timeText(s.at, lang)}, {s.via === 'voice' ? t.spoke : t.typed}
            </p>
            <p className="break">{s.text}</p>
            {s.clip ? (
              <div><Button variant="secondary" size="sm" icon={<Play weight="fill" />} onClick={() => play(s.clip!)}>{t.play}</Button></div>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function Work({ deal, activity, t }: { deal: DealView; activity: ActivityEntry[]; t: Strings }) {
  const lang = deal.parties[deal.me]!.lang;
  const usage = usageOf(activity);
  const stats: [string, string][] = [
    [String(usage.human), t.stepsPerson],
    [String(usage.automatic), t.stepsAlone],
    [String(usage.modelCalls), t.modelCalls],
    [new Intl.NumberFormat('en-IN').format(usage.inputTokens + usage.outputTokens), t.tokens],
    ...(usage.replyMs === null ? [] : [[seconds(usage.replyMs), t.replyTime] as [string, string]]),
    ...(usage.usd === null ? [] : [[`$${usage.usd.toFixed(4)}`, t.cost] as [string, string]]),
  ];
  return (
    <details className="card" open>
      <summary>{t.work}</summary>
      {!activity.length ? <p className="quiet">{t.noWork}</p> : (
        <div className="stack">
          <div className="stats">
            {stats.map(([value, label]) => <p key={label}><strong>{value}</strong><span>{label}</span></p>)}
          </div>
          <ol className="log">
            {[...activity].reverse().map((entry) => (
              <li key={entry.id}>
                <p className={entry.ok ? 'break' : 'break failed'}>{entry.summary}</p>
                <p className="quiet small">
                  {[
                    timeText(entry.at, lang),
                    entry.via,
                    // A tap with no model call takes no time worth printing.
                    ...(entry.ms >= 100 ? [seconds(entry.ms)] : []),
                    ...entry.models.filter((m) => !m.fake).map((m) => `${m.model.replace(/^models\//, '')} ${m.inputTokens}+${m.outputTokens}`),
                  ].join(', ')}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </details>
  );
}
