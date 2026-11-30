// Compare what each party said and build one draft of the deal. No AI.

import { familyOf } from './extract.js';

const FIELDS = ['amount', 'dueInDays', 'daysWorked', 'quantity'];

/** claims: { [party]: term[] }  ->  [{family, field, values: {party: n}}] */
export function findConflicts(claims) {
  const byFamily = new Map();
  for (const [party, terms] of Object.entries(claims)) {
    for (const t of terms) {
      const fam = familyOf(t);
      if (!byFamily.has(fam)) byFamily.set(fam, []);
      byFamily.get(fam).push({ party, term: t });
    }
  }
  const conflicts = [];
  for (const [family, entries] of byFamily) {
    for (const field of FIELDS) {
      const values = {};
      for (const { party, term } of entries) if (term[field] != null) values[party] = term[field];
      const distinct = new Set(Object.values(values));
      if (Object.keys(values).length > 1 && distinct.size > 1) conflicts.push({ family, field, values });
    }
  }
  return conflicts;
}

/** One term per family. Fields come from whoever said them; `claimedBy` lists who. */
export function mergeClaims(claims) {
  const out = new Map();
  for (const [party, terms] of Object.entries(claims)) {
    for (const t of terms) {
      const fam = familyOf(t);
      const prev = out.get(fam);
      if (!prev) {
        out.set(fam, { ...t, claimedBy: [party] });
      } else {
        for (const f of FIELDS) if (prev[f] == null && t[f] != null) prev[f] = t[f];
        if (prev.kind === 'other' && t.kind !== 'other') prev.kind = t.kind;
        if (!prev.claimedBy.includes(party)) prev.claimedBy.push(party);
      }
    }
  }
  return [...out.values()];
}
