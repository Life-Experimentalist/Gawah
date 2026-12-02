// The agreement in plain words, worked out from the stored terms. It is what the evidence pack and the deal
// document open with, so a person (or an assistant reading the pack) does not have to rebuild it from the
// raw sentences. Fixed English wording; no model.

import { describeTerm, dateText } from './messages.js';
import { formatINR } from './numbers.js';
import { familyOf } from './extract.js';
import { reasonText } from './escalation.js';

const rs = (n) => `₹${formatINR(n)}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** One sentence per term. `names` maps a person's id to a name. */
export function plainTerm(t, names = {}) {
  if (t.kind === 'clause') return `${describeTerm(t, 'en', false, names)}.`;
  if (t.kind === 'favour') return favourSentence(t);
  const c = names[t.creditor];
  const d = names[t.debtor];
  if (!['credit', 'other'].includes(t.kind) || !(c && d)) {
    const note = t.kind === 'credit' ? ' Who gave the money and who pays it back was not stated.' : '';
    return `${describeTerm(t, 'en', false, names)}.${note}`;
  }
  const parts = [`${c} gave ${d} ${rs(t.amount)}${t.givenOn ? ` on ${dateText(t.givenOn, 'en')}` : ''}.`];
  parts.push(`${d} is to pay back ${rs(t.repayAmount ?? t.amount)}${t.repayFactor != null && t.repayAmount != null ? ` (${t.repayFactor} times what was given)` : ''}${t.dueOn ? ` ${t.dueApprox ? 'around' : 'by'} ${dateText(t.dueOn, 'en')}` : t.dueInDays != null ? `, ${t.dueInDays} days from when it was said` : ''}.`);
  if (t.dueSaid) parts.push(`The date comes from the words "${t.dueSaid}"${t.dueApprox ? ', worked out from the astronomical moon, so a calendar may differ by a day' : ''}.`);
  return parts.join(' ');
}

const when = (s) => (s.dueOn ? ` ${s.dueApprox ? 'around' : 'by'} ${dateText(s.dueOn, 'en')}` : '');
const said = (s) => (s.dueSaid ? ` The date comes from the words "${s.dueSaid}"${s.dueApprox ? ', worked out from the astronomical moon, so a calendar may differ by a day' : ''}.` : '');

/** A favour or swap in plain words. What each person said they would do is quoted, not rewritten. */
function favourSentence(t) {
  const [a, b] = t.sides;
  if (t.iou) return `${a.name} owes ${a.to} a favour. No money is involved. ${a.what ? `The favour: "${a.what}".` : 'What the favour is was not said.'}`;
  if (!b) return `${a.name} said they will do something for ${a.to}, with no money: "${a.what}"${when(a)}.${said(a)}`;
  return `${a.name} and ${b.name} each said they will do something for the other, with no money. ${a.name}: "${a.what}"${when(a)}. ${b.name}: "${b.what}"${when(b)}.${said(a)}${b.dueSaid && b.dueSaid !== a.dueSaid ? said(b) : ''}`;
}

/** What a statement did to the terms, in English: Added / Changed / Removed lines. */
export function effectLines(before, after, names = {}) {
  const fam = (t) => (t.kind === 'clause' ? `clause:${t.key}` : t.kind === 'favour' ? familyOf(t) : ['credit', 'wage', 'other'].includes(t.kind) ? 'principal' : t.kind);
  const a = new Map(before.map((t) => [fam(t), t]));
  const b = new Map(after.map((t) => [fam(t), t]));
  const out = [];
  for (const [k, now] of b) {
    const old = a.get(k);
    const line = describeTerm(now, 'en', false, names);
    if (!old) out.push(`Added: ${line}`);
    else if (!same(strip(old), strip(now))) out.push(`Changed: ${describeTerm(old, 'en', false, names)} → ${line}`);
  }
  for (const [k, old] of a) if (!b.has(k)) out.push(`Removed: ${describeTerm(old, 'en', false, names)}`);
  return out;
}
const strip = ({ source, confidence, ...t }) => t;

/** How a question ended, in words that do not claim more than happened. */
export function questionResult(item, names = {}) {
  if (item.status === 'waived') return `skipped on purpose${item.waivedBy ? ` by ${names[item.waivedBy] ?? 'a person'}` : ''}`;
  if (item.status === 'fixed') return item.answeredBy ? `answered by ${names[item.answeredBy] ?? 'a person'}` : 'already covered by what was said';
  return 'not answered';
}

/**
 * The shared picture of a deal. Used by the document and the evidence pack.
 * @param {object} d the stored deal
 * @param {(id:string)=>string} name person id to name
 */
export function agreementOf(d, name) {
  const names = Object.fromEntries(d.parties.map((p) => [p.id, p.name]));
  const terms = d.terms.filter((t) => t.kind !== 'clause');
  return {
    names,
    sentences: terms.map((t) => plainTerm(t, names)),
    details: terms.map((t) => ({
      kind: t.kind,
      amountRupees: t.amount ?? null,
      gave: t.creditor ? name(t.creditor) : null,
      owes: t.debtor ? name(t.debtor) : null,
      repayRupees: t.repayAmount ?? null,
      repayTimes: t.repayFactor ?? null,
      givenOn: t.givenOn ?? null,
      dueOn: t.dueOn ?? null,
      dueSaid: t.dueSaid ?? null,
      dueIsApproximate: Boolean(t.dueApprox),
      dueInDaysWhenSaid: t.dueInDays ?? null,
      ...(t.kind === 'favour' ? { noMoney: true, iou: Boolean(t.iou), favour: t.sides.map((s) => ({ who: s.name, forWhom: s.to, what: s.what ?? null, dueOn: s.dueOn ?? null, dueSaid: s.dueSaid ?? null })) } : {}),
      plain: plainTerm(t, names),
    })),
    extras: d.terms.filter((t) => t.kind === 'clause').map((t) => plainTerm(t, names)),
  };
}

export const GLOSSARY = [
  ['Deal', 'What two people said they agreed, kept by Gawah.'],
  ['Statement', 'One thing the starter said or typed. A later statement can change what an earlier one set.'],
  ['Sealed record', 'The final copy, locked with a SHA-256 seal. It cannot be edited; a change is a new record that points at the old one.'],
  ['Seal (hash)', 'A fingerprint of the record. Any change to the record gives a different fingerprint.'],
  ['Starter', 'The person who spoke the deal into Gawah. Sending it counts as their approval.'],
  ['Level (casual, standard, important)', 'How many questions Gawah asks. The person who showed their code first picks it. It can rise on its own when more is at stake. It never goes down.'],
  ['Skipped on purpose', 'A question the starter chose not to answer. The other person is told.'],
  ['Already covered', 'A question the words already answered, so nobody had to.'],
  ['Favour', 'Something one person said they will do for the other, or both for each other, with no money. What each said is kept in their own words. "I owe you one" is a favour with nothing said about what it is.'],
  ['Dates', 'Spoken days such as "tomorrow" or "next full moon" are turned into real dates in India time (UTC+05:30), counted from the moment they were said.'],
  ['"around" a date', 'Worked out from astronomy (a full or new moon). A calendar or priest may name a different day.'],
];

/** What happened, in order, in plain English. */
export function timelineOf(d, rec, name) {
  const ev = [];
  const names = Object.fromEntries(d.parties.map((p) => [p.id, p.name]));
  if (d.consent?.recording) ev.push({ at: d.consent.recording.at, what: `${name(d.consent.recording.by)} confirmed that everyone in the deal agreed to be recorded.` });
  for (const u of d.utterances) {
    ev.push({ at: u.at, what: `${name(u.by)} ${u.via === 'text' ? 'typed' : u.via === 'demo' ? 'played a demo line' : 'said'}: "${u.text}"`, effect: u.effect ?? [], audioSha256: u.clip ?? null });
  }
  for (const e of d.escalations ?? []) ev.push({ at: e.at, what: `How careful went up from ${e.from} to ${e.to}. ${e.reasons.map((r) => reasonText(r, 'en')).join(' ')}` });
  if (d.lawyerAck) ev.push({ at: d.lawyerAck.at, what: `${name(d.lawyerAck.by)} read the strong lawyer warning and confirmed the deal should still be recorded.` });
  for (const [id, a] of Object.entries(d.approvals)) {
    ev.push({ at: a.at, what: a.via === 'send' ? `${name(id)} sent the deal to ${name(d.parties.find((p) => p.id !== id)?.id)}. Sending counts as their approval.` : `${name(id)} approved (${a.via}).`, audioSha256: a.clip ?? null });
  }
  if (rec) ev.push({ at: rec.createdAt, what: `Sealed as record #${rec.id}, version ${rec.semver}.` });
  void names;
  return ev.sort((x, y) => String(x.at).localeCompare(String(y.at)));
}
