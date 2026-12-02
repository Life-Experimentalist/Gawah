// Spoken dates become real dates. "tomorrow", "day after tomorrow", "parso", "next Monday", "the 5th",
// "next full moon" are worked out against the moment the words were said, in India time. Rules only.
// The words of each language are data, in src/locales/. Nothing in this file is specific to one language.
// What a phrase meant is kept next to the date, so a reader can see both. Nothing here guesses: where a
// phrase can mean two things, it says so (`ambiguous`) and takes the reading that fits a promise to pay.

import { nextPhase } from './moon.js';
import { LEFT, RIGHT, alternation, clean, lexicon, packsFor, wordsRe } from './locales/index.js';

const IST_MS = 5.5 * 3600 * 1000;
const DAY = 86400000;
export const TZ_NOTE = 'India time (UTC+05:30)';

/** The calendar day of an instant in India, as a Date at midnight UTC (so UTC fields are the local date). */
export const istDay = (when) => { const t = new Date(new Date(when).getTime() + IST_MS); return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())); };
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const daysBetween = (a, b) => Math.round((b.getTime() - a.getTime()) / DAY);
const addMonths = (d, n) => {
  const y = d.getUTCFullYear(); const m = d.getUTCMonth() + n; const day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)));
};


const NUM_LEFT = '(?<![\\p{L}\\p{M}\\d])';

/** The rules for one set of language packs, built once. Longer phrases come first so "day after tomorrow" is not "tomorrow". */
function rulesOf(lex) {
  if (lex.when) return lex.when;
  const by = (list) => new Map(list.flatMap((words, i) => words.map((w) => [w.toLowerCase(), i])));
  const wd = by(lex.weekdays);
  const mo = by(lex.months);
  const rules = [];
  const add = (key, list, extra = {}) => { const re = wordsRe(list); if (re) rules.push({ key, re, ...extra }); };
  add('block', lex.blockers, { block: true });
  add('day_before', lex.days.dayBefore, { days: -2, role: 'given' });
  add('day_after', lex.days.dayAfter, { days: 2 });
  add('yesterday', lex.days.yesterday, { days: -1, role: 'given' });
  add('tomorrow', lex.days.tomorrow, { days: 1 });
  add('today', lex.days.today, { days: 0 });
  add('in_3_days', lex.days.in3, { days: 3 });
  add('next_week', lex.words.nextWeek, { days: 7 });
  add('next_month', lex.words.nextMonth, { months: 1 });
  add('month_end', lex.words.monthEnd, { monthEnd: true });
  add('full_moon', lex.words.fullMoon, { moon: 'full' });
  add('new_moon', lex.words.newMoon, { moon: 'new' });
  const prefix = alternation([...lex.words.next, ...lex.words.this]);
  const wdAll = alternation(lex.weekdays.flat());
  if (wdAll) rules.push({ key: 'weekday', re: new RegExp(`${LEFT}(?:(${prefix || '(?!)'})\\s+)?(${wdAll})${RIGHT}`, 'iu') });
  const ord = lex.ordinal.length ? `(?:${alternation(lex.ordinal)})?` : '';
  const dayWord = alternation(lex.dayWord);
  if (dayWord) rules.push({ key: 'day_of_month', re: new RegExp(`${NUM_LEFT}(\\d{1,2})${ord}\\s*(?:${dayWord})${RIGHT}`, 'iu') });
  const moAll = alternation(lex.months.flat());
  const of = lex.dateOf.length ? `(?:${alternation(lex.dateOf)}\\s+)?` : '';
  if (moAll) rules.push({ key: 'date', re: new RegExp(`${NUM_LEFT}(?:(\\d{1,2})${ord}\\s+${of}(${moAll})|(${moAll})\\s+(\\d{1,2})${ord})(?![\\p{L}\\p{M}\\d])`, 'iu') });
  const ordAlone = lex.packs.some((p) => p.ordinalDay) && lex.ordinal.length
    ? new RegExp(`${NUM_LEFT}(\\d{1,2})(?:${alternation(lex.ordinal)})${RIGHT}`, 'iu') : null;
  lex.when = { rules, wd, mo, ordAlone, past: wordsRe(lex.past), future: wordsRe(lex.future) };
  return lex.when;
}

/**
 * Find every date phrase in one sentence and work out the day.
 * `packs` are the language packs to read it with; by default they follow the letters in the sentence.
 * @returns {{phrase:string, key:string, role:'due'|'given', on:string, days:number, ambiguous:boolean, approx:boolean, index:number, length:number}[]}
 */
export function findWhens(sentence, now, { packs } = {}) {
  const text = clean(sentence);
  const { rules, wd, mo, ordAlone, past: PAST, future: FUTURE } = rulesOf(lexicon(packs ?? packsFor(text).packs));
  const isPast = (s) => Boolean(PAST?.test(s));
  const isFuture = (s) => Boolean(FUTURE?.test(s));
  const today = istDay(now);
  const out = [];
  const taken = [];
  const free = (i, n) => !taken.some(([a, b]) => i < b && a < i + n);
  const lex = lexicon(packs ?? packsFor(text).packs);

  const add = (m, key, date, extra = {}) => {
    const before = text.slice(Math.max(0, m.index - 48), m.index);
    const lastWords = before.split(/\s+/).filter(Boolean).slice(-6).join(' ');
    // A phrase right after a past verb ("what I paid him today") says when something happened, not when to pay.
    const role = isPast(lastWords) && !isFuture(lastWords.split(/\s+/).slice(-3).join(' ')) ? 'given' : 'due';
    out.push({ phrase: m[0].trim(), key, role, on: iso(date), days: daysBetween(today, date), ambiguous: false, approx: false, index: m.index, length: m[0].length, ...extra });
    taken.push([m.index, m.index + m[0].length]);
  };
  const nextDay = (dd) => {
    let d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), dd));
    if (d.getUTCDate() !== dd || d <= today) d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, dd));
    return d.getUTCDate() === dd ? d : null;
  };

  for (const rule of rules) {
    const flags = rule.re.flags.includes('g') ? rule.re.flags : `${rule.re.flags}g`;
    for (const m of text.matchAll(new RegExp(rule.re.source, flags))) {
      if (!free(m.index, m[0].length)) continue;
      if (rule.block) {
        taken.push([m.index, m.index + m[0].length]);
      } else if (rule.moon) {
        const when = nextPhase(now, rule.moon);
        add(m, rule.key, istDay(when), { approx: true, moonAt: when.toISOString() });
      } else if (rule.key === 'weekday') {
        const w = wd.get(m[2].toLowerCase());
        if (w == null) continue;
        let delta = (w - today.getUTCDay() + 7) % 7;
        if (delta === 0) delta = 7;
        add(m, rule.key, addDays(today, delta), { ambiguous: false });
      } else if (rule.key === 'day_of_month') {
        const dd = Number(m[1]);
        if (dd < 1 || dd > 31) continue;
        const d = nextDay(dd);
        if (d) add(m, rule.key, d);
      } else if (rule.key === 'date') {
        const dd = Number(m[1] ?? m[4]); const month = mo.get((m[2] ?? m[3]).toLowerCase());
        if (month == null || dd < 1 || dd > 31) continue;
        let d = new Date(Date.UTC(today.getUTCFullYear(), month, dd));
        if (d.getUTCMonth() !== month) continue;
        if (d < today) d = new Date(Date.UTC(today.getUTCFullYear() + 1, month, dd));
        add(m, rule.key, d);
      } else if (rule.monthEnd) {
        add(m, rule.key, new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)));
      } else if (rule.months) {
        add(m, rule.key, addMonths(today, rule.months));
      } else {
        let days = rule.days;
        let ambiguous = false;
        let role = rule.role;
        if (lex.ambiguous.has(m[0].trim().toLowerCase())) {
          // "kal" can point forward or back. A past verb nearby says back; a promise says forward.
          const past = isPast(text) && !isFuture(text);
          const both = isPast(text) && isFuture(text);
          if (past) { days = -days; role = 'given'; }
          ambiguous = both || (!past && !isFuture(text));
        }
        add(m, rule.key, addDays(today, days), { ambiguous, ...(role ? { role } : {}) });
      }
    }
  }
  // "on the 5th" with nothing else to go by (English only; other languages need a day word, so "5e étage" is not a date)
  if (ordAlone) {
    for (const m of text.matchAll(new RegExp(ordAlone.source, 'giu'))) {
      if (!free(m.index, m[0].length)) continue;
      const dd = Number(m[1]);
      if (dd < 1 || dd > 31) continue;
      const d = nextDay(dd);
      if (d) add(m, 'day_of_month', d);
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Of the phrases in one sentence, the date that is being promised. "Instead of tomorrow, day after" is the later one. */
export function dueOf(whens) {
  const due = whens.filter((w) => w.role === 'due');
  return due.length ? due.at(-1) : null;
}

/** Remove the phrases from a sentence, so the number reader does not take "5 tarikh" for an amount. */
export function withoutWhens(sentence, whens) {
  let out = String(sentence ?? '');
  for (const w of [...whens].sort((a, b) => b.index - a.index)) out = `${out.slice(0, w.index)} ${out.slice(w.index + w.length)}`;
  return out;
}
