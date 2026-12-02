// Version numbers for filed records. Plain rules, no AI.
//
// A filed record never changes. A change is a new record that points at the old one,
// and gets the next version number. Two ways to write that number:
//
//   semver  1.0.0 -> 1.1.0 -> 2.0.0   (default: says how big the change was)
//   legal   Original -> Amendment 1 -> Amendment 2   (the style a lawyer expects)
//
// Both are always stored, so a person can switch the display without touching a record.
//
// What the semver parts mean for a deal between two people:
//   MAJOR  what someone owes changed: an amount, what is paid back, who owes whom, a day count or a quantity moved, what a favour is, or a term was removed
//   MINOR  a new term was added (say, a material that was not in the first deal)
//   PATCH  only a due date moved
//   A favour (no money) is a term like any other: who does what is part of what makes it that term, so a different
//   favour is one term removed (major) and one added; moving its dates is a patch.

import { familyOf } from './extract.js';

export const SCHEMES = ['semver', 'legal'];
export const FIRST = '1.0.0';
const MONEY_FIELDS = ['amount', 'daysWorked', 'quantity', 'repayAmount', 'creditor'];

// A favour keeps its dates inside each side. For comparing, they are lifted into one field.
const flat = (t) => (t.kind === 'favour' ? { ...t, favourWhat: t.sides.map((s) => s.what ?? '').join('|'), favourDue: t.sides.map((s) => s.dueOn ?? '').join('|') } : t);
const byFamily = (terms) => new Map(terms.map((t) => [familyOf(t), flat(t)]));

/** What changed between two term lists: [{family, field, from, to}] (from or to is null for add or remove). */
export function diffTerms(before, after) {
  const a = byFamily(before);
  const b = byFamily(after);
  const changes = [];
  for (const [family, old] of a) {
    const now = b.get(family);
    if (!now) {
      changes.push({ family, field: 'term', from: old.kind, to: null });
      continue;
    }
    // When both sides have a real date, compare the dates. Days-from-now depends on the day it was said.
    const dates = old.dueOn && now.dueOn;
    for (const field of [...MONEY_FIELDS, dates ? 'dueOn' : 'dueInDays', 'choice', 'text', 'favourWhat', 'favourDue']) {
      if ((old[field] ?? null) !== (now[field] ?? null)) changes.push({ family, field, from: old[field] ?? null, to: now[field] ?? null });
    }
  }
  for (const [family, now] of b) if (!a.has(family)) changes.push({ family, field: 'term', from: null, to: now.kind });
  return changes;
}

/** 'major' | 'minor' | 'patch' | null (nothing changed). */
export function bumpFor(changes) {
  if (!changes.length) return null;
  if (changes.some((c) => c.field === 'term' && c.to === null)) return 'major';
  if (changes.some((c) => MONEY_FIELDS.includes(c.field) || c.field === 'favourWhat')) return 'major';
  if (changes.some((c) => c.field === 'term' && c.from === null)) return 'minor';
  return 'patch';
}

export function nextSemver(current, bump) {
  const [maj, min, pat] = String(current ?? FIRST).split('.').map(Number);
  if (bump === 'major') return `${maj + 1}.0.0`;
  if (bump === 'minor') return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}

/** The text to show for a record. `version` is the plain count (1 = original). */
export function labelFor(record, scheme = 'semver') {
  if (scheme === 'legal') return (record.version ?? 1) <= 1 ? 'Original' : `Amendment ${record.version - 1}`;
  return record.semver ?? FIRST;
}
