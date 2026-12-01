// Spoken dates become real dates. "tomorrow", "day after tomorrow", "parso", "next Monday", "the 5th",
// "next full moon" are worked out against the moment the words were said, in India time. Rules only.
// What a phrase meant is kept next to the date, so a reader can see both. Nothing here guesses: where a
// phrase can mean two things, it says so (`ambiguous`) and takes the reading that fits a promise to pay.

import { nextPhase } from './moon.js';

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

const WEEKDAYS = [
  ['sunday', 'sun', 'ravivar', 'itvar', 'itwar', 'ravivaar', 'रविवार', 'इतवार'],
  ['monday', 'mon', 'somvar', 'somwar', 'somvaar', 'सोमवार'],
  ['tuesday', 'tue', 'tues', 'mangalvar', 'mangalwar', 'mangalvaar', 'मंगलवार'],
  ['wednesday', 'wed', 'budhvar', 'budhwar', 'budhvaar', 'बुधवार'],
  ['thursday', 'thu', 'thur', 'thurs', 'guruvar', 'guruwar', 'brihaspativar', 'veervar', 'virvar', 'गुरुवार', 'बृहस्पतिवार', 'वीरवार'],
  ['friday', 'fri', 'shukravar', 'shukrawar', 'shukravaar', 'शुक्रवार'],
  ['saturday', 'sat', 'shanivar', 'shaniwar', 'shanivaar', 'शनिवार'],
];
const MONTHS = [
  ['january', 'jan', 'janvari', 'जनवरी'], ['february', 'feb', 'farvari', 'फ़रवरी', 'फरवरी'], ['march', 'mar', 'maarch', 'मार्च'], ['april', 'apr', 'april', 'अप्रैल'],
  ['may', 'mai', 'मई'], ['june', 'jun', 'joon', 'जून'], ['july', 'jul', 'julai', 'जुलाई'], ['august', 'aug', 'agast', 'अगस्त'],
  ['september', 'sep', 'sept', 'sitambar', 'सितंबर', 'सितम्बर'], ['october', 'oct', 'aktubar', 'अक्टूबर'], ['november', 'nov', 'navambar', 'नवंबर', 'नवम्बर'], ['december', 'dec', 'disambar', 'दिसंबर', 'दिसम्बर'],
];
const alt = (xs) => xs.flat().sort((a, b) => b.length - a.length).join('|');
const WD = alt(WEEKDAYS);
const MO = alt(MONTHS);
const wdIndex = (w) => WEEKDAYS.findIndex((l) => l.includes(w.toLowerCase()));
const moIndex = (w) => MONTHS.findIndex((l) => l.includes(w.toLowerCase()));

// Devanagari has no \b in JS regex, so these are tried as plain alternatives with a lookaround for Latin letters.
const L = (s) => new RegExp(`(?<![\\p{L}])(?:${s})(?![\\p{L}])`, 'iu');

// Longer phrases first, so "day after tomorrow" is not read as "tomorrow".
const RULES = [
  { key: 'day_after', re: L('day\\s+after\\s+tomorrow|day\\s+after|परसों|parso|parson|parsoon'), days: 2 },
  { key: 'tomorrow', re: L('tomorrow|kal|कल'), days: 1, hindiKal: true },
  { key: 'today', re: L('today|tonight|aaj|आज'), days: 0 },
  { key: 'in_3_days', re: L('narso|नरसों'), days: 3, hindiKal: true },
  { key: 'next_week', re: L('next\\s+week|agle\\s+(?:hafte|week|haftey)|अगले\\s+(?:हफ्ते|हफ़्ते|सप्ताह)'), days: 7 },
  { key: 'next_month', re: L('next\\s+month|agle\\s+(?:mahine|month)|अगले\\s+महीने'), months: 1 },
  { key: 'month_end', re: L('(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?month|month\\s*end|mahine\\s+(?:ke\\s+)?(?:ant|end|akhir)(?:\\s+tak)?|महीने\\s+(?:के\\s+)?(?:अंत|आख़िर|आखिर)(?:\\s+तक)?'), monthEnd: true },
  { key: 'full_moon', re: L('(?:the\\s+)?next\\s+full\\s+moon|full\\s+moon|(?:agli|agle|next)?\\s*(?:purnima|poornima|pournami)|(?:अगली\\s+)?पूर्णिमा'), moon: 'full' },
  { key: 'new_moon', re: L('(?:the\\s+)?next\\s+new\\s+moon|new\\s+moon|(?:agli|next)?\\s*amavasya|amavas|(?:अगली\\s+)?अमावस्या'), moon: 'new' },
  { key: 'weekday', re: new RegExp(`(?<![\\p{L}])(?:(next|this|agle|agla|अगले|अगला)\\s+)?(${WD})(?![\\p{L}])`, 'iu') },
  { key: 'day_of_month', re: new RegExp(`(?<![\\p{L}\\d])(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:tarikh|tareekh|taarikh|तारीख|तारीख़)(?![\\p{L}])`, 'iu') },
  { key: 'date', re: new RegExp(`(?<![\\p{L}\\d])(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MO})|(${MO})\\s+(\\d{1,2})(?:st|nd|rd|th)?)(?![\\p{L}\\d])`, 'iu') },
];
const ORDINAL_DAY = new RegExp(`(?<![\\p{L}\\d])(?:on\\s+the\\s+)?(\\d{1,2})(?:st|nd|rd|th)(?![\\p{L}])`, 'iu');

const PAST = /\b(gave|given|paid|lent|took|taken|borrowed|got|sent|handed|diya|diye|liya|liye|di\s+thi|le\s+gaya|le\s+liya|de\s+diya|tha|thi|ago)\b|दिया|दिए|लिया|लिए|था|थी/i;
const FUTURE = /\b(will|shall|can|should|must|need|by|before|until|till|tak|dunga|dungi|denge|dega|degi|doge|dena|dene|lunga|lungi|chahiye|wapas|return|repay|pay|due|karunga|karna)\b|दूंगा|दूँगा|देगा|देंगे|चाहिए|वापस|तक/i;

/**
 * Find every date phrase in one sentence and work out the day.
 * @returns {{phrase:string, key:string, role:'due'|'given', on:string, days:number, ambiguous:boolean, approx:boolean, index:number, length:number}[]}
 */
export function findWhens(sentence, now) {
  const today = istDay(now);
  const out = [];
  const taken = [];
  const free = (i, n) => !taken.some(([a, b]) => i < b && a < i + n);
  const text = String(sentence ?? '');

  const add = (m, key, date, extra = {}) => {
    const before = text.slice(Math.max(0, m.index - 48), m.index);
    const lastWords = before.split(/\s+/).filter(Boolean).slice(-6).join(' ');
    // A phrase right after a past-tense verb ("what I paid him today") says when something happened, not when to pay.
    const role = PAST.test(lastWords) && !FUTURE.test(lastWords.split(/\s+/).slice(-3).join(' ')) ? 'given' : 'due';
    out.push({ phrase: m[0].trim(), key, role, on: iso(date), days: daysBetween(today, date), ambiguous: false, approx: false, index: m.index, length: m[0].length, ...extra });
    taken.push([m.index, m.index + m[0].length]);
  };

  for (const rule of RULES) {
    const flags = rule.re.flags.includes('g') ? rule.re.flags : `${rule.re.flags}g`;
    for (const m of text.matchAll(new RegExp(rule.re.source, flags))) {
      if (!free(m.index, m[0].length)) continue;
      if (rule.moon) {
        const when = nextPhase(now, rule.moon);
        add(m, rule.key, istDay(when), { approx: true, moonAt: when.toISOString() });
      } else if (rule.key === 'weekday') {
        const wd = wdIndex(m[2]);
        let delta = (wd - today.getUTCDay() + 7) % 7;
        if (delta === 0) delta = 7;
        add(m, rule.key, addDays(today, delta), { ambiguous: false });
      } else if (rule.key === 'day_of_month') {
        const dd = Number(m[1]);
        if (dd < 1 || dd > 31) continue;
        let d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), dd));
        if (d.getUTCDate() !== dd || d <= today) d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, dd));
        if (d.getUTCDate() !== dd) continue;
        add(m, rule.key, d);
      } else if (rule.key === 'date') {
        const dd = Number(m[1] ?? m[4]); const mo = moIndex(m[2] ?? m[3]);
        if (mo < 0 || dd < 1 || dd > 31) continue;
        let d = new Date(Date.UTC(today.getUTCFullYear(), mo, dd));
        if (d.getUTCMonth() !== mo) continue;
        if (d < today) d = new Date(Date.UTC(today.getUTCFullYear() + 1, mo, dd));
        add(m, rule.key, d);
      } else if (rule.monthEnd) {
        add(m, rule.key, new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)));
      } else if (rule.months) {
        add(m, rule.key, addMonths(today, rule.months));
      } else {
        let days = rule.days;
        let ambiguous = false;
        let role;
        if (/^(?:kal|कल|narso|नरसों|parso|परसों|parson|parsoon)$/i.test(m[0].trim())) {
          // "kal" and "narso" can point forward or back. A past verb nearby says back; a promise says forward.
          const around = text;
          const past = PAST.test(around) && !FUTURE.test(around);
          const both = PAST.test(around) && FUTURE.test(around);
          if (past) { days = -days; role = 'given'; }
          ambiguous = both || (!past && !FUTURE.test(around));
        }
        add(m, rule.key, addDays(today, days), { ambiguous: ambiguous || Boolean(rule.soft?.(m)), ...(role ? { role } : {}) });
      }
    }
  }
  // "on the 5th" with nothing else to go by
  for (const m of text.matchAll(new RegExp(ORDINAL_DAY.source, 'giu'))) {
    if (!free(m.index, m[0].length)) continue;
    const dd = Number(m[1]);
    if (dd < 1 || dd > 31) continue;
    let d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), dd));
    if (d.getUTCDate() !== dd || d <= today) d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, dd));
    if (d.getUTCDate() !== dd) continue;
    add(m, 'day_of_month', d);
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
