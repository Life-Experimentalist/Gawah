// What backs the deal up: the sealed record with its chain check, the words and voices, and the
// log of every step with the time, the models and the cost it took.

import { Button } from '@cloudflare/kumo/components/button';
import { Collapsible } from '@cloudflare/kumo/components/collapsible';
import { Loader } from '@cloudflare/kumo/components/loader';
import { CaretRight, DownloadSimple, FilePdf, Keyboard, LinkBreak, Play, SealCheck, ShieldCheck, Stop } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api.ts';
import { timeText, usageOf } from '../format.ts';
import type { Strings } from '../strings.ts';
import type { ActivityEntry, DealView, SealedRecord } from '../../core/types.ts';
import { RecordSheet } from './RecordSheet.tsx';
import { Note } from './Shell.tsx';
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
    <section className="record">
      <div className="record-head">
        <SealCheck size={40} weight="fill" aria-hidden />
        <h2 className="sub">{t.record}</h2>
      </div>
      {error ? <Note tone="bad"><p>{error}</p></Note> : !found ? <p className="busy" role="status"><Loader size="sm" />{t.loading}</p> : (
        <>
          <p className={found.chain.ok ? 'chain' : 'chain bad'}>
            {found.chain.ok ? <ShieldCheck size={22} weight="fill" aria-hidden /> : <LinkBreak size={22} weight="bold" aria-hidden />}
            {found.chain.ok ? t.chainOk(found.chain.count) : t.chainBroken}
          </p>
          <div className="stack tight">
            <span className="quiet small">{t.fingerprint}</span>
            {/* Groups of eight are easier to read aloud and compare. */}
            <p className="hash">{found.record.hash.match(/.{1,8}/g)?.join(' ')}</p>
          </div>
          <Button variant="primary" size="lg" className="wide" icon={<FilePdf size={20} weight="bold" />} onClick={() => window.print()}>{t.savePdf}</Button>
          <Button variant="secondary" size="lg" className="wide" icon={<DownloadSimple size={20} weight="bold" />} onClick={download}>{t.download}</Button>
          <RecordSheet record={found.record} chain={found.chain} />
        </>
      )}
    </section>
  );
}

/** A panel of proof that opens and closes, with how many entries it holds. */
function Fold({ title, count, open, children }: { title: string; count: number; open?: boolean; children: ReactNode }) {
  return (
    <Collapsible.Root className="proof" defaultOpen={open}>
      <Collapsible.Trigger className="proof-head disclose">
        <CaretRight size={18} weight="bold" className="caret" aria-hidden />
        {title}
        <span className="count">{count}</span>
      </Collapsible.Trigger>
      <Collapsible.Panel className="proof-body">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}

export function Said({ deal, t }: { deal: DealView; t: Strings }) {
  const lang = deal.parties[deal.me]!.lang;
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState('');
  const current = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => current.current?.pause(), []);

  async function play(sha: string) {
    current.current?.pause();
    if (playing === sha) {
      setPlaying('');
      return;
    }
    try {
      const url = URL.createObjectURL(await api.clip(deal.id, sha));
      const audio = new Audio(url);
      current.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setPlaying((now) => (now === sha ? '' : now));
      };
      setPlaying(sha);
      await audio.play();
      setError('');
    } catch (failure) {
      setPlaying('');
      setError((failure as Error).message);
    }
  }

  if (!deal.statements.length) return null;
  return (
    <Fold title={t.said} count={deal.statements.length} open>
      {error ? <Note tone="bad" alert><p>{error}</p></Note> : null}
      {deal.statements.some((s) => s.via === 'voice') ? <p className="quiet small">{t.saidNote}</p> : null}
      <ol className="said">
        {deal.statements.map((s) => (
          <li key={s.id}>
            {s.clip ? (
              <button type="button" className="play" data-playing={playing === s.clip} aria-label={`${t.play}: ${nameOf(deal, s.by, t)}`}
                onClick={() => play(s.clip!)}>
                {playing === s.clip ? <Stop size={20} weight="fill" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
              </button>
            ) : <span className="play-none" aria-hidden><Keyboard size={22} /></span>}
            <p className="meta">
              <strong className="party-name">{nameOf(deal, s.by, t)}</strong>, {timeText(s.at, lang)}, {s.via === 'voice' ? t.spoke : t.typed}
            </p>
            <p className="break">{s.text}</p>
          </li>
        ))}
      </ol>
    </Fold>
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
    <Fold title={t.work} count={activity.length}>
      {!activity.length ? <p className="quiet">{t.noWork}</p> : (
        <>
          <div className="stats">
            {stats.map(([value, label]) => <p key={label}><strong>{value}</strong><span>{label}</span></p>)}
          </div>
          <ol className="log">
            {[...activity].reverse().map((entry) => (
              <li key={entry.id}>
                <span className="at">{timeText(entry.at, lang)}</span>
                <p className={entry.ok ? 'break' : 'break failed'}>{entry.summary}</p>
                <p className="detail">
                  {[
                    entry.via,
                    // A tap with no model call takes no time worth printing.
                    ...(entry.ms >= 100 ? [seconds(entry.ms)] : []),
                    ...entry.models.filter((m) => !m.fake).map((m) => `${m.model.replace(/^models\//, '')} ${m.inputTokens}+${m.outputTokens}`),
                  ].join(', ')}
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </Fold>
  );
}
