// Balance for one worker and one household, from filed records only.
// days x rate + materials - advances, and every line says which records it came from.

const sameParties = (r, a, b) => {
  const names = r.parties.map((p) => p.name).sort().join('|');
  return names === [a, b].sort().join('|');
};

export function balance(records, a, b) {
  const replaced = new Set(records.map((r) => r.supersedes).filter((x) => x != null));
  const rows = records.filter((r) => r.status === 'complete' && !replaced.has(r.id) && sameParties(r, a, b));

  const pick = (kind) => rows.flatMap((r) => r.terms.filter((t) => t.kind === kind).map((t) => ({ t, id: r.id })));
  const sum = (items, f) => items.reduce((n, { t }) => n + (t[f] ?? 0), 0);
  const ids = (items) => [...new Set(items.map((x) => x.id))];

  const rates = pick('daily_rate');
  const days = pick('days_worked');
  const advances = pick('advance');
  const materials = pick('material');

  const rate = rates.length ? rates.at(-1).t.amount : 0; // the latest agreed rate
  const daysTotal = sum(days, 'daysWorked');
  const wages = rate * daysTotal;
  const materialsTotal = sum(materials, 'amount');
  const advancesTotal = sum(advances, 'amount');

  return {
    parties: [a, b],
    rate,
    days: daysTotal,
    wages,
    materials: materialsTotal,
    advances: advancesTotal,
    due: wages + materialsTotal - advancesTotal,
    lines: [
      { label: 'rate', amount: rate, records: ids(rates.slice(-1)) },
      { label: 'days', amount: daysTotal, records: ids(days) },
      { label: 'materials', amount: materialsTotal, records: ids(materials) },
      { label: 'advances', amount: -advancesTotal, records: ids(advances) },
    ],
  };
}
