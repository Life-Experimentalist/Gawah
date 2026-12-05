// What the deal page shows and which buttons it offers, worked out from the server's deal alone.
// The page never judges what a person said; each button here is one action on the server.

import type { Assessment, DealView, Lang, Terms } from '../core/types.ts';
import { strings, type Strings } from './strings.ts';

export interface Shown {
  terms: Terms;
  assessment: Assessment;
  /** proposed: checked, waiting for A's yes. saved: A said yes, not sent. sent: with B. */
  stage: 'proposed' | 'saved' | 'sent' | 'sealed' | 'earlier';
}

export interface Offer {
  needsConsent: boolean;
  shown: Shown | null;
  talk: boolean;
  confirmDraft: boolean;
  send: boolean;
  approve: boolean;
  askChange: boolean;
  withdraw: boolean;
  amend: boolean;
  waiting: 'join' | 'a' | 'b' | null;
}

function shownOf(deal: DealView): Shown | null {
  const saved = deal.terms && deal.assessment ? { terms: deal.terms, assessment: deal.assessment } : null;
  if (deal.status === 'sealed') return saved && { ...saved, stage: 'sealed' };
  if (deal.status === 'sent') return saved && { ...saved, stage: 'sent' };
  const approved = Boolean(saved && deal.approvals.a?.termsHash === deal.termsHash);
  const fresh = deal.proposed && !(approved && deal.proposed.assessment.termsHash === deal.termsHash);
  // A draft that is not yet approved belongs to the person drafting it.
  if (deal.me === 'a' && fresh) return { ...deal.proposed!, stage: 'proposed' };
  return saved && { ...saved, stage: approved ? 'saved' : 'earlier' };
}

export function offerFor(deal: DealView): Offer {
  const open = deal.status === 'drafting' || deal.status === 'sent';
  const needsConsent = open && !deal.consent[deal.me];
  const shown = shownOf(deal);
  const a = deal.me === 'a';
  const ready = !needsConsent;
  const stage = shown?.stage;
  return {
    needsConsent,
    shown,
    talk: ready && (a ? open : deal.status === 'sent'),
    confirmDraft: ready && a && stage === 'proposed',
    send: ready && a && deal.status === 'drafting' && stage === 'saved',
    approve: ready && !a && deal.status === 'sent',
    askChange: ready && (a ? deal.status === 'drafting' && Boolean(shown) : deal.status === 'sent'),
    withdraw: a && open,
    amend: deal.status === 'sealed',
    waiting:
      !open ? null
      : a && !deal.parties.b && deal.status === 'sent' ? 'join'
      : a && deal.status === 'sent' ? 'b'
      : !a && deal.status === 'drafting' ? 'a'
      : null,
  };
}

/** The one line at the top of the deal: what this person does next. */
export function guideFor(deal: DealView, t: Strings): string {
  const offer = offerFor(deal);
  const a = deal.parties.a.name;
  const b = deal.parties.b?.name ?? t.otherPerson;
  if (offer.needsConsent) return t.consentTitle;
  if (deal.status === 'sealed') return t.next.sealed;
  if (deal.status === 'withdrawn') return t.next.withdrawn;
  if (offer.waiting === 'join') return t.next.share;
  if (offer.waiting === 'b') return t.next.waitFor(b);
  if (offer.waiting === 'a') return t.next.waitDraft(a);
  if (deal.status === 'sent') return t.next.answer;
  const stage = offer.shown?.stage;
  if (stage === 'proposed') return t.next.check;
  if (stage === 'saved') return t.next.send(b);
  if (deal.changeRequest?.by === 'b') return t.next.changed(b);
  return stage === 'earlier' ? t.next.revise : t.next.say;
}

/** A sealed deal's summary as a plain message in one of its languages, for any chat app or SMS. */
export function shareText(deal: DealView, lang: Lang): string | null {
  const summary = deal.summaries?.[lang];
  if (!deal.sealed || !summary) return null;
  const t = strings(lang);
  const day = new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(deal.sealed.at));
  return [
    summary.title,
    ...summary.lines,
    '',
    `${t.record}: ${day}`,
    `${t.fingerprint}: ${deal.sealed.hash.slice(0, 16)}`,
    t.notContract,
  ].join('\n');
}

/** Where the deal is on the way from first words to the seal, for the step track. */
export type Step = 'say' | 'check' | 'answer' | 'sealed';
export const STEPS: Step[] = ['say', 'check', 'answer', 'sealed'];

export function stepOf(deal: DealView): Step | null {
  if (deal.status === 'withdrawn') return null;
  if (deal.status === 'sealed') return 'sealed';
  if (deal.status === 'sent') return 'answer';
  const stage = offerFor(deal).shown?.stage;
  return stage === 'proposed' || stage === 'saved' ? 'check' : 'say';
}
