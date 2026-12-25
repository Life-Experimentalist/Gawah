// One deal, from consent to the sealed record. The page shows the server's deal and offers only
// what offerFor() allows; the next thing to do is always said at the top.

import { Button } from '@cloudflare/kumo/components/button';
import { Checkbox } from '@cloudflare/kumo/components/checkbox';
import { Collapsible } from '@cloudflare/kumo/components/collapsible';
import { InputArea } from '@cloudflare/kumo/components/input';
import { Link as KumoLink } from '@cloudflare/kumo/components/link';
import { Loader } from '@cloudflare/kumo/components/loader';
import { Link, useNavigate } from '@tanstack/react-router';
import { CaretRight, Check, Copy, Microphone, PaperPlaneTilt, Scales, ShareNetwork } from '@phosphor-icons/react';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type Session } from '../api.ts';
import { browserAudio } from '../live/browser.ts';
import { briefBlocks } from '../format.ts';
import { LANGUAGES, strings, type Strings } from '../strings.ts';
import { STEPS, guideFor, offerFor, shareText, stepOf, type Offer, type Shown } from '../view.ts';
import type { DealView, Issue, Lang, LawyerAdvice, Reply, Terms } from '../../core/types.ts';
import { CopyButton } from './CopyButton.tsx';
import { Elapsed } from './Elapsed.tsx';
import { Record, Said, Work } from './Proof.tsx';
import { Note, Shell, useConfig } from './Shell.tsx';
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

/** The four steps, sewn along the bottom of the cover. */
function Track({ deal, t }: { deal: DealView; t: Strings }) {
  const step = stepOf(deal);
  if (!step) return null;
  const at = STEPS.indexOf(step);
  return (
    <ol className="track" aria-label={t.stepCount(at + 1, STEPS.length)}>
      {STEPS.map((s, i) => {
        const state = i < at || step === 'sealed' ? 'done' : i === at ? 'now' : 'next';
        return <li key={s} data-at={state} aria-current={i === at ? 'step' : undefined}>{t.steps[s]}</li>;
      })}
    </ol>
  );
}

function Notice({ notice, t }: { notice: Failure; t: Strings }) {
  const extra = notice as Failure & { issues?: Issue[]; heard?: string; ask?: string };
  if (notice.code === 'needs_work' && extra.issues?.length) {
    return (
      <Note title={t.needs} alert>
        {extra.issues.map((issue, i) => (
          <p key={i}>
            {issue.ask} <span className="quiet">{issue.why}</span>
          </p>
        ))}
      </Note>
    );
  }
  return (
    <Note tone="bad" title={notice.code === 'refused' ? t.declined : undefined} alert>
      {extra.heard ? <p className="quiet">{t.heard}: “{extra.heard}”</p> : null}
      <p>{extra.ask || notice.message}</p>
    </Note>
  );
}

function Consent({ handle, t, onAgree }: { handle: DealHandle; t: Strings; onAgree(): void }) {
  return (
    <section className="consent">
      <span className="consent-icon" aria-hidden><Microphone size={28} weight="fill" /></span>
      <p>{t.consentBody}</p>
      <Button variant="primary" size="lg" className="wide" icon={<Check size={22} weight="bold" />} loading={handle.busySince !== null} onClick={onAgree}>
        {t.agree}
      </Button>
    </section>
  );
}

function Brief({ markdown }: { markdown: string }) {
  return (
    <div className="brief-body">
      {briefBlocks(markdown).map((b, i) =>
        b.kind === 'list' ? <ul key={i}>{b.items.map((item, j) => <li key={j}>{item}</li>)}</ul>
          : b.kind === 'title' ? <h3 key={i}>{b.text}</h3>
            : b.kind === 'heading' ? <h4 key={i}>{b.text}</h4>
              : <p key={i}>{b.text}</p>)}
    </div>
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
  const strong = lawyer.level === 'strong';
  return (
    <section className={strong ? 'advice strong' : 'advice'}>
      <p className="advice-title"><Scales size={24} weight="bold" aria-hidden />{strong ? t.lawyerStrong : t.lawyerSuggest}</p>
      <ul className="plain-words">
        {lawyer.reasons.map((reason, i) => <li key={i}>{reason}</li>)}
      </ul>
      {needsAck ? (
        <div className="check">
          <Checkbox label={t.lawyerAck} checked={ack} onCheckedChange={(value) => onAck(value)} />
        </div>
      ) : null}
      {deal.brief ? (
        <Collapsible.Root>
          <Collapsible.Trigger render={<Button variant="secondary" size="lg" className="wide disclose" />}>
            <CaretRight className="caret" size={18} weight="bold" aria-hidden />
            {t.brief}
          </Collapsible.Trigger>
          <Collapsible.Panel>
            <Brief markdown={deal.brief.markdown} />
          </Collapsible.Panel>
        </Collapsible.Root>
      ) : (
        <Button variant="secondary" size="lg" className="wide" disabled={handle.busySince !== null} onClick={() => handle.act('lawyer_brief')}>{t.writeBrief}</Button>
      )}
    </section>
  );
}

/** The scan code and the link. `early` is the drafting stage: the other person may join before anything is sent. */
function Invite({ deal, t, early = false }: { deal: DealView; t: Strings; early?: boolean }) {
  const link = `${location.origin}/join/${deal.inviteCode}`;
  const canShare = typeof navigator.share === 'function';
  const [qr, setQr] = useState('');
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr, () => setQr(''));
  }, [link]);
  // The button that sent the deal sits at the bottom; the link to share is at the top.
  // A block body: some browsers return a promise from scrollTo, and React would call it as the cleanup.
  useEffect(() => {
    if (!early) window.scrollTo(0, 0);
  }, [early]);
  return (
    <section className="invite">
      {early ? <p className="quiet small">{t.connectNowHelp}</p> : null}
      <div className="invite-row">
        {qr ? <img className="invite-qr" src={qr} alt="QR code for the invite link" width={240} height={240} /> : null}
        <div className="invite-side">
          <a className="invite-link" href={link} target="_blank" rel="noreferrer" aria-label={t.openLink}>{link}</a>
          <CopyButton text={link} label={t.copyLink} done={t.copied} variant={canShare ? 'secondary' : 'primary'} />
        </div>
      </div>
      {canShare ? (
        <Button
          variant="primary"
          size="lg"
          className="wide"
          icon={<ShareNetwork size={22} weight="bold" />}
          // Closing the share sheet rejects; there is nothing to report.
          onClick={() => navigator.share({ text: t.inviteText(deal.parties.a.name), url: link }).catch(() => {})}
        >
          {t.share}
        </Button>
      ) : null}
    </section>
  );
}

/** The sealed summary, passed on as a message in either person's language. */
function PassOn({ deal, t }: { deal: DealView; t: Strings }) {
  const [copied, setCopied] = useState<Lang>('');
  const langs = [...new Set([deal.parties[deal.me]!.lang, deal.parties.a.lang, deal.parties.b?.lang ?? ''])];
  const messages = langs.flatMap((lang) => {
    const text = shareText(deal, lang);
    return text ? [{ lang, text, name: LANGUAGES.find((l) => l.code === lang)?.name ?? lang }] : [];
  });
  if (!messages.length) return null;
  const canShare = typeof navigator.share === 'function';

  function pass(lang: Lang, text: string) {
    // Closing the share sheet rejects; there is nothing to report.
    if (canShare) navigator.share({ text }).catch(() => {});
    else navigator.clipboard.writeText(text).then(() => setCopied(lang), () => setCopied(''));
  }

  return (
    <section className="stack tight">
      <h2 className="sub">{t.passOn}</h2>
      <div className="row">
        {messages.map(({ lang, text, name }) => (
          <Button key={lang} variant="secondary" size="lg" className="big"
            icon={canShare ? <ShareNetwork size={20} weight="bold" /> : copied === lang ? <Check size={20} weight="bold" /> : <Copy size={20} weight="bold" />}
            onClick={() => pass(lang, text)}>
            {copied === lang ? t.copied : <span lang={lang}>{name}</span>}
          </Button>
        ))}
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
    <form className="stack sheet" onSubmit={send}>
      <InputArea size="lg" className="big-input" label={label} value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000} required autoFocus />
      <div className="row">
        <Button type="submit" variant="primary" size="lg" className="big" loading={busy}>{submit}</Button>
        <Button type="button" variant="ghost" size="lg" className="big" onClick={onCancel}>{t.cancel}</Button>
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
    <Button variant="ghost" size="lg" className="text-action warn" disabled={busy}
      onClick={() => (withdrawing ? void handle.act('withdraw') : setWithdrawing(true))}>
      {withdrawing ? t.withdrawAgain : t.withdraw}
    </Button>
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
        <Button variant="primary" size="lg" className="wide main-action" icon={<Check size={24} weight="bold" />} loading={busy} disabled={blocked}
          onClick={() => answer({ via: 'tap', lawyerAcknowledged: ack }, 'tap')}>
          {other ? t.yesAndSend(other.name) : t.yesMine}
        </Button>
      ) : null}
      {offer.approve ? (
        <Button variant="primary" size="lg" className="wide main-action" icon={<Check size={24} weight="bold" />} loading={busy} disabled={blocked}
          onClick={() => answer({ via: 'tap', lawyerAcknowledged: ack }, 'tap')}>
          {t.approve}
        </Button>
      ) : null}
      {offer.send ? (
        <Button variant="primary" size="lg" className="wide main-action" icon={<PaperPlaneTilt size={24} weight="bold" />} loading={busy} onClick={() => handle.act('send_to_other')}>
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
      {!open && offer.askChange ? (
        <Button variant="secondary" size="lg" className="wide" disabled={busy} onClick={() => setOpen('change')}>{t.askChange}</Button>
      ) : null}
      {!open && answering ? <Button variant="ghost" size="lg" className="text-action" onClick={() => setOpen('answer')}>{t.typeAnswer}</Button> : null}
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
      <Shell t={t} back who={session.person.name} narrow>
        {loadError ? (
          <Note tone="bad" alert>
            <p>{loadError.status === 404 || loadError.status === 403 ? t.missing : loadError.message}</p>
            <Button variant="secondary" size="lg" className="big" onClick={handle.refresh}>{t.retry}</Button>
          </Note>
        ) : <p className="busy" role="status"><Loader size="sm" />{t.loading}</p>}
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
  const sealed = deal.status === 'sealed';

  async function agree() {
    // Audio has to be opened by the tap itself, before anything is awaited.
    const audio = gemini && (deal!.me === 'a' || deal!.status === 'sent') ? browserAudio() : null;
    const agreed = await handle.run(() => api.consent(id));
    if (!agreed) audio?.close();
    else if (audio) voice.start(audio);
  }

  // On a wide screen the proof sits beside the deal; on a phone it follows it. Changing or taking
  // the deal back is never the next step, so it comes last of all.
  const hasProof = sealed || deal.statements.length > 0 || deal.consent[deal.me];
  const later = <Later key={deal.status} offer={offer} handle={handle} t={t} />;
  const proof = hasProof ? (
    <>
      {sealed ? <Record deal={deal} t={t} /> : null}
      <Said deal={deal} t={t} />
      {deal.consent[deal.me] ? <Work deal={deal} activity={handle.activity} t={t} /> : null}
      {later}
    </>
  ) : undefined;

  return (
    <Shell
      t={t}
      back
      who={session.person.name}
      band={<Track deal={deal} t={t} />}
      aside={proof}
      narrow={!proof}
      // A call that is running stays on screen even after the deal seals.
      dock={canTalk || voice.live || voice.problem || voice.captions.length ? <Talk voice={voice} canStart={canTalk} t={t} /> : null}
    >
      <header className="stack tight">
        <p className="context">{other ? t.dealWith(other.name) : t.untitled}</p>
        <h1 className="guide" aria-live="polite">{guideFor(deal, t)}</h1>
        {offer.waiting ? <p className="waiting" aria-hidden><span className="dots"><i /><i /><i /></span></p> : null}
      </header>
      {loadError ? <Note tone="bad" alert><p>{loadError.message}</p></Note> : null}

      {offer.needsConsent ? <Consent handle={handle} t={t} onAgree={agree} /> : null}

      {change && deal.status === 'drafting' ? (
        <Note title={t.changeAsked(nameOf(deal, change.by, t))}>
          <p>{change.note}</p>
        </Note>
      ) : null}

      {notice ? <Notice notice={notice} t={t} /> : null}
      {busySince !== null ? <p className="busy" role="status"><Loader size="sm" /><Elapsed since={busySince} t={t} /></p> : null}

      {/* Sharing the link is the next step, so it comes before the deal it carries. */}
      {deal.me === 'a' && deal.status === 'sent' && deal.inviteCode && offer.waiting === 'join' ? <Invite deal={deal} t={t} /> : null}
      {/* Scan first: the other person can join while the deal is still being said, and hears it when it is sent. */}
      {deal.me === 'a' && deal.status === 'drafting' && deal.inviteCode ? (
        <Collapsible.Root>
          <Collapsible.Trigger render={<Button variant="secondary" size="lg" className="wide disclose" />}>
            <CaretRight className="caret" size={18} weight="bold" aria-hidden />
            {t.connectNow}
          </Collapsible.Trigger>
          <Collapsible.Panel>
            <Invite deal={deal} t={t} early />
          </Collapsible.Panel>
        </Collapsible.Root>
      ) : null}

      {shown ? <Slip deal={deal} shown={shown} t={t} sealing={sealing} /> : null}
      {sealed ? <PassOn deal={deal} t={t} /> : null}

      {shown?.assessment.sameAsDealId ? (
        <Note tone="calm">
          <p>{t.sameAs}</p>
          <KumoLink className="link" render={<Link to="/d/$id" params={{ id: shown.assessment.sameAsDealId }} />}>{t.openEarlier}</KumoLink>
        </Note>
      ) : null}

      {shown && lawyer && lawyer.level !== 'none' && !offer.needsConsent ? (
        <Lawyer deal={deal} lawyer={lawyer} handle={handle} ack={ack} onAck={setAck} t={t}
          needsAck={lawyer.level === 'strong' && (offer.confirmDraft || offer.approve)} />
      ) : null}

      <Actions key={`${deal.status}-${hash}`} deal={deal} offer={offer} handle={handle} ack={ack} t={t} />

      {config?.ai === 'fake' && deal.me === 'a' && deal.status === 'drafting' && !offer.needsConsent && (!shown || shown.stage === 'earlier') ? (
        <section className="stack tight">
          <Button variant="secondary" size="lg" className="wide" loading={busySince !== null} onClick={() => handle.act('save_draft', { terms: sampleTerms() })}>
            {t.sample}
          </Button>
          <p className="quiet small">{t.sampleNote}</p>
        </section>
      ) : null}

      {hasProof ? null : later}
    </Shell>
  );
}
