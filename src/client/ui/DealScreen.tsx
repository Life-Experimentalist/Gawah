// One deal, from consent to the sealed record. The page shows the server's deal and offers only
// what offerFor() allows; the next thing to do is always said at the top.

import { Button } from '@cloudflare/kumo/components/button';
import { Link, useNavigate } from '@tanstack/react-router';
import { Check, PaperPlaneTilt, ShareNetwork } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type Session } from '../api.ts';
import { browserAudio } from '../live/browser.ts';
import { strings, type Strings } from '../strings.ts';
import { guideFor, offerFor, type Offer, type Shown } from '../view.ts';
import type { DealView, Issue, LawyerAdvice, Reply, Terms } from '../../core/types.ts';
import { Elapsed } from './Elapsed.tsx';
import { Record, Said, Work } from './Proof.tsx';
import { Shell, useConfig } from './Shell.tsx';
import { Slip, nameOf } from './Slip.tsx';
import { Talk } from './Talk.tsx';
import { useDeal, type DealHandle, type Failure } from './useDeal.ts';
import { useVoice } from './useVoice.ts';

/** Fixed terms for walking through the screens when no model is connected. */
function sampleTerms(): Terms {
  const due = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
  return {
    title: 'Stock on credit',
    kind: 'goods on credit',
    payments: [{ from: 'b', to: 'a', rupees: 18000, what: 'stock', dueDate: due }],
    obligations: [{ who: 'a', what: 'give the stock' }],
    conditions: [],
  };
}

function Notice({ notice, t }: { notice: Failure; t: Strings }) {
  const extra = notice as Failure & { issues?: Issue[]; heard?: string; ask?: string };
  if (notice.code === 'needs_work' && extra.issues?.length) {
    return (
      <div className="note stack tight" role="alert">
        <strong>{t.needs}</strong>
        {extra.issues.map((issue, i) => (
          <p key={i}>
            {issue.ask} <span className="quiet">{issue.why}</span>
          </p>
        ))}
      </div>
    );
  }
  return (
    <div className="note bad stack tight" role="alert">
      {notice.code === 'refused' ? <strong>{t.declined}</strong> : null}
      {extra.heard ? <p className="quiet">{t.heard}: “{extra.heard}”</p> : null}
      <p>{extra.ask || notice.message}</p>
    </div>
  );
}

function Consent({ handle, t, onAgree }: { handle: DealHandle; t: Strings; onAgree(): void }) {
  return (
    <section className="card stack">
      <p>{t.consentBody}</p>
      <Button variant="primary" size="lg" className="wide" icon={<Check weight="bold" />} loading={handle.busySince !== null} onClick={onAgree}>
        {t.agree}
      </Button>
    </section>
  );
}

function Lawyer({ deal, lawyer, handle, ack, onAck, needsAck, t }: {
  deal: DealView;
  lawyer: LawyerAdvice;
  handle: DealHandle;
  ack: boolean;
  onAck(value: boolean): void;
  needsAck: boolean;
  t: Strings;
}) {
  return (
    <section className={lawyer.level === 'strong' ? 'note bad stack' : 'note stack'}>
      <strong>{lawyer.level === 'strong' ? t.lawyerStrong : t.lawyerSuggest}</strong>
      <ul className="plain-words">
        {lawyer.reasons.map((reason, i) => <li key={i}>{reason}</li>)}
      </ul>
      {needsAck ? (
        <label className="check">
          <input type="checkbox" checked={ack} onChange={(e) => onAck(e.target.checked)} />
          {t.lawyerAck}
        </label>
      ) : null}
      {deal.brief ? (
        <details>
          <summary>{t.brief}</summary>
          <p className="pre">{deal.brief.markdown}</p>
        </details>
      ) : (
        <div>
          <Button variant="secondary" size="lg" disabled={handle.busySince !== null} onClick={() => handle.act('lawyer_brief')}>{t.writeBrief}</Button>
        </div>
      )}
    </section>
  );
}

function Invite({ deal, t }: { deal: DealView; t: Strings }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/join/${deal.inviteCode}`;
  const canShare = typeof navigator.share === 'function';
  return (
    <section className="card stack">
      <p className="small break">{link}</p>
      <div className="row">
        {canShare ? (
          <Button
            variant="primary"
            size="lg"
            icon={<ShareNetwork weight="bold" />}
            // Closing the share sheet rejects; there is nothing to report.
            onClick={() => navigator.share({ text: t.inviteText(deal.parties.a.name), url: link }).catch(() => {})}
          >
            {t.share}
          </Button>
        ) : null}
        <Button
          variant={canShare ? 'secondary' : 'primary'}
          size="lg"
          onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? t.copied : t.copyLink}
        </Button>
      </div>
    </section>
  );
}

function WrittenForm({ label, submit, busy, onSend, onCancel, t }: {
  label: string;
  submit: string;
  busy: boolean;
  onSend(text: string): void;
  onCancel(): void;
  t: Strings;
}) {
  const [text, setText] = useState('');
  function send(event: FormEvent) {
    event.preventDefault();
    if (text.trim()) onSend(text.trim());
  }
  return (
    <form className="card stack" onSubmit={send}>
      <label className="field">
        {label}
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000} required autoFocus />
      </label>
      <div className="row">
        <Button type="submit" variant="primary" size="lg" loading={busy}>{submit}</Button>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>{t.cancel}</Button>
      </div>
    </form>
  );
}

/** Changing a sealed deal, or taking an open one back. Never the next step, so it sits last. */
function Later({ offer, handle, t }: { offer: Offer; handle: DealHandle; t: Strings }) {
  const [withdrawing, setWithdrawing] = useState(false);
  const navigate = useNavigate();
  const busy = handle.busySince !== null;

  async function amend() {
    const result = await handle.act('start_amendment');
    if (result?.ok) await navigate({ to: '/d/$id', params: { id: result.deal_id as string } });
  }

  if (offer.amend) return <Button variant="secondary" size="lg" className="wide" loading={busy} onClick={amend}>{t.amend}</Button>;
  if (!offer.withdraw) return null;
  return (
    <button type="button" className="link danger" disabled={busy}
      onClick={() => (withdrawing ? void handle.act('withdraw') : setWithdrawing(true))}>
      {withdrawing ? t.withdrawAgain : t.withdraw}
    </button>
  );
}

/** The buttons for this person at this moment. */
function Actions({ deal, offer, handle, ack, t }: { deal: DealView; offer: Offer; handle: DealHandle; ack: boolean; t: Strings }) {
  const [open, setOpen] = useState<'change' | 'answer' | null>(null);
  const busy = handle.busySince !== null;
  const shown: Shown | null = offer.shown;
  const other = deal.me === 'a' ? deal.parties.b : deal.parties.a;
  const strong = shown?.assessment.lawyer.level === 'strong';
  const blocked = strong && !ack;
  const answering = offer.confirmDraft || offer.approve;

  /** One answer to the read-back, as a tap or in writing. */
  function answer(reply: Reply, via: 'tap' | 'type') {
    if (!shown) return;
    void handle.run(async () => {
      if (offer.approve) return handle.call('record_approval', { terms_hash: deal.termsHash, reply }, via);
      const saved = await handle.call('save_draft', { terms: shown.terms, terms_hash: shown.assessment.termsHash, reply }, via);
      // With the other person already known, one yes both saves and sends.
      if (saved.ok && saved.stage === 'saved' && deal.parties.b) return handle.call('send_to_other');
      return saved;
    });
  }

  if (!offer.confirmDraft && !offer.approve && !offer.send && !offer.askChange) return null;

  return (
    <div className="stack">
      {offer.confirmDraft ? (
        <Button variant="primary" size="lg" className="wide" icon={<Check weight="bold" />} loading={busy} disabled={blocked}
          onClick={() => answer({ via: 'tap', lawyerAcknowledged: ack }, 'tap')}>
          {other ? t.yesAndSend(other.name) : t.yesMine}
        </Button>
      ) : null}
      {offer.approve ? (
        <Button variant="primary" size="lg" className="wide" icon={<Check weight="bold" />} loading={busy} disabled={blocked}
          onClick={() => answer({ via: 'tap', lawyerAcknowledged: ack }, 'tap')}>
          {t.approve}
        </Button>
      ) : null}
      {offer.send ? (
        <Button variant="primary" size="lg" className="wide" icon={<PaperPlaneTilt weight="bold" />} loading={busy} onClick={() => handle.act('send_to_other')}>
          {t.sendTo(nameOf(deal, 'b', t))}
        </Button>
      ) : null}

      {open === 'change' ? (
        <WrittenForm label={t.changeLabel} submit={t.sendChange} busy={busy} t={t} onCancel={() => setOpen(null)}
          onSend={(note) => handle.act('request_change', { note }, 'type').then((r) => r?.ok && setOpen(null))} />
      ) : null}
      {open === 'answer' ? (
        <WrittenForm label={t.yourAnswer} submit={t.sendAnswer} busy={busy} t={t} onCancel={() => setOpen(null)}
          onSend={(text) => answer({ via: 'type', text }, 'type')} />
      ) : null}
      {!open && (offer.askChange || answering) ? (
        <div className="row">
          {offer.askChange ? <Button variant="secondary" size="lg" disabled={busy} onClick={() => setOpen('change')}>{t.askChange}</Button> : null}
          {answering ? <button type="button" className="link" onClick={() => setOpen('answer')}>{t.typeAnswer}</button> : null}
        </div>
      ) : null}
    </div>
  );
}

export function DealScreen({ id, session }: { id: string; session: Session }) {
  const t = strings(session.person.lang);
  const { config } = useConfig();
  const handle = useDeal(id);
  const voice = useVoice(id, handle.settle);
  const [ack, setAck] = useState(false);
  const [sealing, setSealing] = useState(false);
  const before = useRef<string>(undefined);
  const { deal, notice, busySince, loadError } = handle;

  useEffect(() => {
    document.documentElement.lang = session.person.lang;
  }, [session.person.lang]);

  // The stamps land only when the seal happens in front of the person.
  useEffect(() => {
    if (before.current && before.current !== 'sealed' && deal?.status === 'sealed') setSealing(true);
    before.current = deal?.status;
  }, [deal?.status]);

  // Advice about different terms has to be read again.
  const hash = deal ? offerFor(deal).shown?.assessment.termsHash : undefined;
  useEffect(() => setAck(false), [hash]);

  if (!deal) {
    return (
      <Shell t={t} back who={session.person.name}>
        {loadError ? (
          <div className="note bad stack tight" role="alert">
            <p>{loadError.status === 404 || loadError.status === 403 ? t.missing : loadError.message}</p>
            <button type="button" className="link" onClick={handle.refresh}>{t.retry}</button>
          </div>
        ) : <p className="quiet">{t.loading}</p>}
      </Shell>
    );
  }

  const offer = offerFor(deal);
  const shown = offer.shown;
  const lawyer = shown?.assessment.lawyer;
  const gemini = config?.ai === 'gemini';
  const other = deal.me === 'a' ? deal.parties.b : deal.parties.a;
  const change = deal.changeRequest;
  const canTalk = offer.talk && gemini;

  async function agree() {
    // Audio has to be opened by the tap itself, before anything is awaited.
    const audio = gemini && (deal!.me === 'a' || deal!.status === 'sent') ? browserAudio() : null;
    const agreed = await handle.run(() => api.consent(id));
    if (!agreed) audio?.close();
    else if (audio) voice.start(audio);
  }

  return (
    <Shell t={t} back who={session.person.name}>
      <h1 className="h">{other ? t.dealWith(other.name) : t.untitled}</h1>
      <p className="guide" aria-live="polite">{guideFor(deal, t)}</p>
      {loadError ? <p className="note bad" role="alert">{loadError.message}</p> : null}

      {offer.needsConsent ? <Consent handle={handle} t={t} onAgree={agree} /> : null}

      {change && deal.status === 'drafting' ? (
        <div className="note stack tight">
          <strong>{t.changeAsked(nameOf(deal, change.by, t))}</strong>
          <p>{change.note}</p>
        </div>
      ) : null}

      {notice ? <Notice notice={notice} t={t} /> : null}
      {busySince !== null ? <p className="quiet" role="status"><Elapsed since={busySince} t={t} /></p> : null}

      {shown ? <Slip deal={deal} shown={shown} t={t} sealing={sealing} /> : null}

      {shown?.assessment.sameAsDealId ? (
        <div className="note stack tight">
          <p>{t.sameAs}</p>
          <Link to="/d/$id" params={{ id: shown.assessment.sameAsDealId }} className="link">{t.openEarlier}</Link>
        </div>
      ) : null}

      {shown && lawyer && lawyer.level !== 'none' && !offer.needsConsent ? (
        <Lawyer deal={deal} lawyer={lawyer} handle={handle} ack={ack} onAck={setAck} t={t}
          needsAck={lawyer.level === 'strong' && (offer.confirmDraft || offer.approve)} />
      ) : null}

      {deal.me === 'a' && deal.status === 'sent' && deal.inviteCode ? <Invite deal={deal} t={t} /> : null}

      <Actions key={`${deal.status}-${hash}`} deal={deal} offer={offer} handle={handle} ack={ack} t={t} />

      {config?.ai === 'fake' && deal.me === 'a' && deal.status === 'drafting' && !offer.needsConsent && (!shown || shown.stage === 'earlier') ? (
        <section className="card stack">
          <Button variant="secondary" size="lg" className="wide" loading={busySince !== null} onClick={() => handle.act('save_draft', { terms: sampleTerms() })}>
            {t.sample}
          </Button>
          <p className="quiet small">{t.sampleNote}</p>
        </section>
      ) : null}

      {deal.status === 'sealed' ? <Record deal={deal} t={t} /> : null}
      <Said deal={deal} t={t} />
      {deal.consent[deal.me] ? <Work deal={deal} activity={handle.activity} t={t} /> : null}
      <Later key={deal.status} offer={offer} handle={handle} t={t} />
      <p className="foot">{t.notContract}</p>

      {/* A call that is running stays on screen even after the deal seals. */}
      {canTalk || voice.live || voice.problem || voice.captions.length ? <Talk voice={voice} canStart={canTalk} t={t} /> : null}
    </Shell>
  );
}
