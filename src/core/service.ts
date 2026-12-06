// Things a person does directly: sign up, start or join a deal, consent, audio, reading.
// None of these are offered to a model.

import { AiUnavailable, type Deps } from './ports.ts';
import { appendRecord, verifyChain } from './ledger.ts';
import type { Clip, Deal, DealView, ModelUse, ActivityEntry, Person, PersonRef, SealedRecord, Side, Statement } from './types.ts';
import { Invalid, sha256 } from './util.ts';

export class Fault extends Error {
  code: 'not_found' | 'forbidden' | 'wrong_state' | 'no_consent' | 'conflict';
  constructor(code: Fault['code'], message: string) {
    super(message);
    this.name = 'Fault';
    this.code = code;
  }
}

const MAX_CLIP = 10 * 1024 * 1024;
const MAX_CLIPS = 120;

export const clipKey = (dealId: string, hash: string): string => `deals/${dealId}/${hash}`;

export const refOf = ({ id, name, lang }: PersonRef): PersonRef => ({ id, name, lang });

export function sideOf(deal: Deal, personId: string): Side {
  if (deal.parties.a.id === personId) return 'a';
  if (deal.parties.b?.id === personId) return 'b';
  // The same answer as a missing deal, so ids cannot be probed.
  throw new Fault('not_found', 'No such deal');
}

export function viewFor(deal: Deal, side: Side): DealView {
  const { inviteCode, ...rest } = deal;
  const view: DealView = { ...rest, me: side, inviteCode: side === 'a' && !deal.parties.b ? inviteCode : undefined };
  if (side === 'b') {
    // The pointer to an earlier deal is for the person who drafted. The other one may not be in it.
    if (view.assessment) view.assessment = { ...view.assessment, sameAsDealId: '' };
    if (view.proposed) view.proposed = { ...view.proposed, assessment: { ...view.proposed.assessment, sameAsDealId: '' } };
  }
  return view;
}

export interface Note {
  action: string;
  actor: ActivityEntry['actor'];
  side?: Side;
  via: ActivityEntry['via'];
  ok: boolean;
  code?: string;
  summary: string;
  ms?: number;
  replyMs?: number;
  human: boolean;
  models?: ModelUse[];
}

export async function logActivity(deps: Deps, dealId: string, note: Note): Promise<void> {
  await deps.activity.add({ id: deps.newId('act'), dealId, at: deps.now().toISOString(), ms: 0, models: [], ...note });
}

export async function loadDeal(deps: Deps, dealId: string): Promise<{ value: Deal; rev: string }> {
  const found = await deps.deals.get(dealId);
  if (!found) throw new Fault('not_found', 'No such deal');
  return found;
}

/** Read, change, write. `change` may run again if someone else wrote first, so keep it pure. */
export async function mutate(deps: Deps, dealId: string, change: (deal: Deal) => void): Promise<Deal> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { value, rev } = await loadDeal(deps, dealId);
    const deal = structuredClone(value);
    change(deal);
    deal.updatedAt = deps.now().toISOString();
    if (await deps.deals.replace(deal, rev)) return deal;
  }
  throw new Fault('conflict', 'The deal kept changing. Try again');
}

/** Writes the ledger record for a deal both have approved. Safe to call again after a failure. */
export async function finishSeal(deps: Deps, deal: Deal): Promise<Deal> {
  if (deal.status !== 'sealed' || deal.sealed) return deal;
  const record = await appendRecord(deps, deal);
  const saved = await mutate(deps, deal.id, (d) => {
    d.sealed = { at: record.body.sealedAt, seq: record.seq, hash: record.hash };
  });
  await logActivity(deps, deal.id, { action: 'seal', actor: 'gawah', via: 'server', ok: true, summary: `Sealed as record ${record.seq}`, human: false });
  for (const party of [record.body.parties.a, record.body.parties.b]) await deps.notifier.notify(party.id, { dealId: deal.id, kind: 'sealed' });
  return saved;
}

// 31 letters and digits with no look-alikes, 16 of them: about 79 bits, typed once on a new phone.
// It is a demo convenience: no rate limit and no way to revoke it yet (docs/LEGAL.md says identity is not checked).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function newSignInCode(): string {
  const out: string[] = [];
  while (out.length < 16) {
    for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
      // 248 is 8 times 31, so every letter is equally likely.
      if (byte < 248 && out.length < 16) out.push(CODE_ALPHABET[byte % 31]);
    }
  }
  return [0, 4, 8, 12].map((i) => out.slice(i, i + 4).join('')).join('-');
}

const plainCode = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function createPerson(deps: Deps, name: string, lang: string): Promise<{ person: PersonRef; token: string; signInCode: string }> {
  const clean = name.trim();
  if (!clean || clean.length > 80) throw new Invalid('name must be 1 to 80 characters');
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang)) throw new Invalid('lang must be a language tag such as hi or te');
  const id = deps.newId('p');
  const key = deps.newId('k');
  const signInCode = newSignInCode();
  const person: Person = { id, name: clean, lang, keyHash: await sha256(key), codeHash: await sha256(plainCode(signInCode)), createdAt: deps.now().toISOString() };
  await deps.people.create(person);
  return { person: refOf(person), token: `${id}.${key}`, signInCode };
}

/** Signing back in with the code from sign-up. The code works as a second key for the same person. */
export async function signIn(deps: Deps, code: string): Promise<{ person: PersonRef; token: string } | null> {
  const plain = plainCode(code);
  if (plain.length !== 16) return null;
  const person = await deps.people.findByCode(await sha256(plain));
  return person ? { person: refOf(person), token: `${person.id}.${plain}` } : null;
}

export async function authenticate(deps: Deps, token: string): Promise<PersonRef | null> {
  const dot = token.indexOf('.');
  // Ids become storage keys, so nothing odd is looked up.
  if (dot < 1 || !/^[\w-]{1,80}$/.test(token.slice(0, dot))) return null;
  const person = await deps.people.get(token.slice(0, dot));
  if (!person) return null;
  const hash = await sha256(token.slice(dot + 1));
  return person.keyHash === hash || person.codeHash === hash ? refOf(person) : null;
}

export async function createDeal(deps: Deps, me: PersonRef, withPersonId?: string, amends?: Deal['amends']): Promise<Deal> {
  let other: PersonRef | undefined;
  if (withPersonId) {
    // Only someone you already share a deal with can be added without an invite.
    const shared = (await deps.deals.listFor(me.id)).flatMap((d) => [d.parties.a, d.parties.b]);
    other = shared.find((p) => p?.id === withPersonId && p.id !== me.id);
    if (!other) throw new Fault('forbidden', 'Share the invite link with this person instead');
  }
  const at = deps.now().toISOString();
  const deal: Deal = {
    id: deps.newId('d'), createdAt: at, updatedAt: at, inviteCode: deps.newId('i'),
    parties: { a: refOf(me), b: other }, status: 'drafting', consent: {}, statements: [], clips: [], version: 0, approvals: {}, amends,
  };
  await deps.deals.create(deal);
  await logActivity(deps, deal.id, { action: 'create', actor: 'person', side: 'a', via: 'tap', ok: true, summary: `${me.name} started a deal`, human: true });
  return deal;
}

/**
 * Someone who joins by invite after the deal was sent has no summary in their language yet.
 * Writing it changes no term, so a Writer that is away only delays it: consent and approval try again.
 */
async function summarised(deps: Deps, deal: Deal, side: Side): Promise<Deal> {
  const lang = deal.parties[side]!.lang;
  if (deal.status !== 'sent' || deal.summaries?.[lang]) return deal;
  const note = { action: 'summary', actor: 'gawah', side, via: 'server', human: false } as const;
  try {
    const { value, use } = await deps.ai.summarise({ terms: deal.terms!, parties: deal.parties, langs: [lang] });
    const next = await mutate(deps, deal.id, (d) => {
      if (d.status === 'sent' && d.termsHash === deal.termsHash) d.summaries = { ...d.summaries, [lang]: value[0]! };
    });
    await logActivity(deps, deal.id, { ...note, ok: true, summary: `Wrote the deal in ${next.parties[side]!.name}'s language`, models: [use] });
    return next;
  } catch (error) {
    if (!(error instanceof AiUnavailable)) throw error;
    await logActivity(deps, deal.id, { ...note, ok: false, code: 'ai_unavailable', summary: 'Could not write the deal in their language yet' });
    return deal;
  }
}

export async function joinDeal(deps: Deps, me: PersonRef, code: string): Promise<Deal> {
  const found = await deps.deals.findByInvite(code);
  if (!found) throw new Fault('not_found', 'This invite is not valid');
  if (found.parties.a.id === me.id) throw new Fault('wrong_state', 'This is your own invite. Send it to the other person');
  if (found.parties.b?.id === me.id) return summarised(deps, found, 'b');
  const deal = await mutate(deps, found.id, (d) => {
    if (d.parties.b && d.parties.b.id !== me.id) throw new Fault('forbidden', 'Someone else already joined this deal');
    d.parties.b = refOf(me);
  });
  await logActivity(deps, deal.id, { action: 'join', actor: 'person', side: 'b', via: 'tap', ok: true, summary: `${me.name} joined`, human: true });
  return summarised(deps, deal, 'b');
}

export async function giveConsent(deps: Deps, me: PersonRef, dealId: string): Promise<Deal> {
  const { value } = await loadDeal(deps, dealId);
  const side = sideOf(value, me.id);
  if (value.consent[side]) return value;
  const deal = await mutate(deps, dealId, (d) => { d.consent[side] ??= deps.now().toISOString(); });
  await logActivity(deps, dealId, { action: 'consent', actor: 'person', side, via: 'tap', ok: true, summary: `${me.name} agreed to be recorded`, human: true });
  return summarised(deps, deal, side);
}

export async function addClip(deps: Deps, me: PersonRef, dealId: string, bytes: Uint8Array, mime: string): Promise<Clip> {
  const { value } = await loadDeal(deps, dealId);
  const side = sideOf(value, me.id);
  if (!value.consent[side]) throw new Fault('no_consent', 'Agree to recording first');
  if (value.status === 'sealed' || value.status === 'withdrawn') throw new Fault('wrong_state', 'This deal is closed');
  if (!/^audio\/(wav|webm|ogg|mp4|mpeg)$/.test(mime)) throw new Invalid('unsupported audio type');
  if (!bytes.length || bytes.length > MAX_CLIP) throw new Invalid('audio must be between 1 byte and 10 MB');
  const hash = await sha256(bytes);
  await deps.blobs.put(clipKey(dealId, hash), bytes, mime);
  const clip: Clip = { sha256: hash, bytes: bytes.length, mime, by: side, at: deps.now().toISOString() };
  await mutate(deps, dealId, (d) => {
    if (d.status === 'sealed' || d.status === 'withdrawn') throw new Fault('wrong_state', 'This deal is closed');
    if (d.clips.length >= MAX_CLIPS) throw new Fault('wrong_state', 'This deal has too much audio. Start a new one');
    if (!d.clips.some((c) => c.sha256 === hash)) d.clips.push(clip);
  });
  return clip;
}

export async function readClip(deps: Deps, me: PersonRef, dealId: string, hash: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const { value } = await loadDeal(deps, dealId);
  sideOf(value, me.id);
  const blob = value.clips.some((c) => c.sha256 === hash) ? await deps.blobs.get(clipKey(dealId, hash)) : null;
  if (!blob) throw new Fault('not_found', 'No such audio');
  return blob;
}

export async function openDeal(deps: Deps, me: PersonRef, dealId: string): Promise<DealView> {
  const { value } = await loadDeal(deps, dealId);
  const side = sideOf(value, me.id);
  return viewFor(await finishSeal(deps, value), side);
}

export async function listDeals(deps: Deps, me: PersonRef): Promise<DealView[]> {
  const deals = await deps.deals.listFor(me.id);
  return deals.sort((x, y) => (x.updatedAt < y.updatedAt ? 1 : -1)).map((d) => viewFor(d, sideOf(d, me.id)));
}

export async function dealActivity(deps: Deps, me: PersonRef, dealId: string): Promise<ActivityEntry[]> {
  const { value } = await loadDeal(deps, dealId);
  sideOf(value, me.id);
  return deps.activity.list(dealId);
}

export async function dealRecord(deps: Deps, me: PersonRef, dealId: string): Promise<{ record: SealedRecord; chain: Awaited<ReturnType<typeof verifyChain>> }> {
  const { value } = await loadDeal(deps, dealId);
  sideOf(value, me.id);
  const record = await deps.ledger.byDeal(dealId);
  if (!record) throw new Fault('not_found', 'This deal is not sealed');
  return { record, chain: await verifyChain(await deps.ledger.all()) };
}

export const statementOf = (deps: Deps, by: Side, text: string, via: Statement['via'], clip?: string): Statement =>
  ({ id: deps.newId('s'), by, at: deps.now().toISOString(), via, text, clip });
