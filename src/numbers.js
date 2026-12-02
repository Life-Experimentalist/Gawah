// Spoken-number parser for Hindi, Hinglish, Telugu and English. Pure rules, no AI.
//
// "dedh sau" -> 150, "dhai hazaar" -> 2500, "pachas hazaar" -> 50000,
// "1.5 lakh" -> 150000, "50,000" -> 50000, "50k" -> 50000, "डेढ़ सौ" -> 150.
//
// Known limit: "do" is both the number 2 and the verb "give" in Hindi, so
// "kaam kar do" reads as 2. The read-back step is what catches this.

const DEVA_DIGITS = '०१२३४५६७८९';
const TELUGU_DIGITS = '౦౧౨౩౪౫౬౭౮౯';

/** Devanagari and Telugu digits to ASCII. */
export function asciiDigits(s) {
  return s.replace(/[०-९౦-౯]/g, (d) => {
    const i = DEVA_DIGITS.indexOf(d);
    return String(i >= 0 ? i : TELUGU_DIGITS.indexOf(d));
  });
}

// [value, ...spellings]. Spellings vary a lot in Roman script, so the common ones
// are listed; speech-to-text for hi-IN usually returns digits or Devanagari anyway.
const SMALL_WORDS = [
  [0, 'zero', 'shunya', 'शून्य'],
  [1, 'ek', 'one', 'एक'],
  [2, 'do', 'two', 'दो'],
  [3, 'teen', 'three', 'तीन'],
  [4, 'char', 'chaar', 'four', 'चार'],
  [5, 'paanch', 'panch', 'five', 'पांच', 'पाँच'],
  [6, 'chhe', 'chhah', 'six', 'छह', 'छः'],
  [7, 'saat', 'seven', 'सात'],
  [8, 'aath', 'eight', 'आठ'],
  [9, 'nau', 'nine', 'नौ'],
  [10, 'das', 'ten', 'दस'],
  [11, 'gyarah', 'eleven', 'ग्यारह'],
  [12, 'barah', 'twelve', 'बारह'],
  [13, 'terah', 'thirteen', 'तेरह'],
  [14, 'chaudah', 'fourteen', 'चौदह'],
  [15, 'pandrah', 'fifteen', 'पंद्रह'],
  [16, 'solah', 'sixteen', 'सोलह'],
  [17, 'satrah', 'seventeen', 'सत्रह'],
  [18, 'atharah', 'eighteen', 'अठारह'],
  [19, 'unnis', 'unnees', 'nineteen', 'उन्नीस'],
  [20, 'bees', 'twenty', 'बीस'],
  [21, 'ikkis'],
  [22, 'baais', 'bais'],
  [23, 'teis'],
  [24, 'chaubis'],
  [25, 'pachchis', 'pachis', 'पच्चीस'],
  [26, 'chhabbis'],
  [27, 'sattais'],
  [28, 'atthais'],
  [29, 'untis'],
  [30, 'tees', 'thirty', 'तीस'],
  [31, 'ikattis'],
  [32, 'battis'],
  [33, 'taintis'],
  [34, 'chauntis'],
  [35, 'paintis'],
  [36, 'chhattis'],
  [37, 'saintis'],
  [38, 'adtis'],
  [39, 'untalis'],
  [40, 'chalis', 'forty', 'चालीस'],
  [41, 'iktalis'],
  [42, 'bayalis'],
  [43, 'taitalis'],
  [44, 'chauvalis'],
  [45, 'paintalis', 'पैंतालीस'],
  [46, 'chhiyalis'],
  [47, 'saintalis'],
  [48, 'adtalis'],
  [49, 'unchas'],
  [50, 'pachas', 'pachaas', 'fifty', 'पचास'],
  [51, 'ikyavan'],
  [52, 'baavan'],
  [53, 'tirpan'],
  [54, 'chauvan'],
  [55, 'pachpan'],
  [56, 'chhappan'],
  [57, 'sattavan'],
  [58, 'atthavan'],
  [59, 'unsath'],
  // Roman "saath" is left out on purpose: it also means "with".
  [60, 'sixty', 'साठ'],
  [61, 'iksath'],
  [62, 'baasath'],
  [63, 'tirsath'],
  [64, 'chausath'],
  [65, 'painsath'],
  [66, 'chhiyasath'],
  [67, 'sadsath'],
  [68, 'adsath'],
  [69, 'unhattar'],
  [70, 'sattar', 'seventy', 'सत्तर'],
  [71, 'ikhattar'],
  [72, 'bahattar'],
  [73, 'tihattar'],
  [74, 'chauhattar'],
  [75, 'pachattar'],
  [76, 'chhihattar'],
  [77, 'satattar'],
  [78, 'athattar'],
  [79, 'unnasi'],
  [80, 'assi', 'eighty', 'अस्सी'],
  [81, 'ikyasi'],
  [82, 'bayasi'],
  [83, 'tirasi'],
  [84, 'chaurasi'],
  [85, 'pachasi'],
  [86, 'chhiyasi'],
  [87, 'sattasi'],
  [88, 'atthasi'],
  [89, 'navasi'],
  [90, 'nabbe', 'ninety', 'नब्बे'],
  [91, 'ikyanve'],
  [92, 'baanve'],
  [93, 'tiranve'],
  [94, 'chauranve'],
  [95, 'pachanve'],
  [96, 'chhiyanve'],
  [97, 'sattanve'],
  [98, 'atthanve'],
  [99, 'ninyanve'],
];

// Telugu (script first, then a few unambiguous Roman spellings). Worth a native reader's eye.
const TE_SMALL_WORDS = [
  [0, 'సున్నా'],
  [1, 'ఒకటి', 'okati'],
  [2, 'రెండు', 'rendu'],
  [3, 'మూడు', 'moodu'],
  [4, 'నాలుగు', 'nalugu'],
  [5, 'ఐదు', 'అయిదు', 'aidu'],
  [6, 'ఆరు'],
  [7, 'ఏడు'],
  [8, 'ఎనిమిది', 'enimidi'],
  [9, 'తొమ్మిది', 'tommidi'],
  [10, 'పది', 'padi'],
  [11, 'పదకొండు'], [12, 'పన్నెండు'], [13, 'పదమూడు'], [14, 'పద్నాలుగు', 'పధ్నాలుగు'],
  [15, 'పదిహేను'], [16, 'పదహారు'], [17, 'పదిహేడు'], [18, 'పద్దెనిమిది'], [19, 'పంతొమ్మిది'],
  [20, 'ఇరవై'], [30, 'ముప్పై'], [40, 'నలభై'], [50, 'యాభై'],
  [60, 'అరవై'], [70, 'డెబ్బై'], [80, 'ఎనభై'], [90, 'తొంభై'],
];

const SMALL = new Map();
for (const [v, ...words] of [...SMALL_WORDS, ...TE_SMALL_WORDS]) for (const w of words) SMALL.set(w, v);

const MULT = new Map([
  ['sau', 100], ['hundred', 100], ['सौ', 100],
  ['hazaar', 1000], ['hazar', 1000], ['hajar', 1000], ['thousand', 1000], ['हज़ार', 1000], ['हजार', 1000],
  ['lakh', 100000], ['lakhs', 100000], ['lac', 100000], ['लाख', 100000],
  ['crore', 10000000], ['karod', 10000000], ['करोड़', 10000000], ['करोड', 10000000],
  ['వంద', 100], ['వందలు', 100], ['vanda', 100], ['vandalu', 100],
  ['వెయ్యి', 1000], ['వేలు', 1000], ['వేల', 1000], ['veyyi', 1000], ['vela', 1000],
  ['లక్ష', 100000], ['లక్షలు', 100000], ['laksha', 100000],
  ['కోటి', 10000000], ['కోట్లు', 10000000], ['koti', 10000000],
]);

// Only count as numbers when a multiplier word follows ("dedh sau", not "dedh").
const FRAC = new Map([
  ['dedh', 1.5], ['derh', 1.5], ['डेढ़', 1.5], ['डेढ', 1.5],
  ['dhai', 2.5], ['dhaai', 2.5], ['adhai', 2.5], ['ढाई', 2.5],
  ['sava', 1.25], ['सवा', 1.25],
  ['ఒక', 1], ['ఒక్క', 1], // "one" as an article: a number only when a multiplier follows (ఒక లక్ష)
  ['ఒకటిన్నర', 1.5], ['రెండున్నర', 2.5], ['మూడున్నర', 3.5],
]);

// Telugu glues case endings onto the last word ("లక్షలకు" = "to lakhs"). Strip one when the rest is a number word.
const TE_ENDINGS = ['లకు', 'లను', 'లతో', 'లలో', 'కు', 'ను', 'ని', 'తో', 'లో', 'కి', 'ల'];
const known = (w) => SMALL.has(w) || MULT.has(w) || FRAC.has(w);
/** Exported for the extractor: the word without a Telugu ending when that makes it a number word. */
export function teBase(word) {
  if (!/[\u0C00-\u0C7F]/.test(word) || known(word)) return word;
  for (const e of TE_ENDINGS) if (word.length > e.length && word.endsWith(e) && known(word.slice(0, -e.length))) return word.slice(0, -e.length);
  return word;
}

// A language pack may add number words of its own (`numbers: { small: [[value, ...words]], mult: [...], frac: [...] }`).
// They are used only when that pack is among the packs reading the statement, so a word in one language
// cannot turn into a number in another.
const tableCache = new Map();
function tablesFor(packs) {
  const extra = (packs ?? []).filter((p) => p.numbers);
  if (!extra.length) return { SMALL, MULT, FRAC };
  const key = extra.map((p) => p.id).join('+');
  if (!tableCache.has(key)) {
    const t = { SMALL: new Map(SMALL), MULT: new Map(MULT), FRAC: new Map(FRAC) };
    for (const p of extra) {
      for (const [v, ...ws] of p.numbers.small ?? []) for (const w of ws) t.SMALL.set(w.toLowerCase(), v);
      for (const [v, ...ws] of p.numbers.mult ?? []) for (const w of ws) t.MULT.set(w.toLowerCase(), v);
      for (const [v, ...ws] of p.numbers.frac ?? []) for (const w of ws) t.FRAC.set(w.toLowerCase(), v);
    }
    tableCache.set(key, t);
  }
  return tableCache.get(key);
}

const TOKEN = /₹|[\p{L}\p{M}\p{N}]+(?:[.,][\p{N}]+)*/gu;

function digitValue(raw) {
  const t = raw.replace(/\s/g, '');
  if (/^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''));
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const k = /^(\d+(?:\.\d+)?)k$/i.exec(t);
  if (k) return Number(k[1]) * 1000;
  return null;
}

function smallValue(low, T = { SMALL }) {
  const d = digitValue(low);
  if (d != null) return d;
  return T.SMALL.has(low) ? T.SMALL.get(low) : null;
}

/** Find number spans in text. Returns [{value, start, end}] in character offsets. */
export function parseNumbers(text, { packs } = {}) {
  const T = tablesFor(packs);
  const src = asciiDigits(String(text ?? ''));
  const toks = [...src.matchAll(TOKEN)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    low: teBase(m[0].toLowerCase()),
  }));
  const spans = [];
  let cur = null;

  const flush = () => {
    if (cur && cur.used) {
      spans.push({
        value: Math.round(cur.total + cur.current),
        start: toks[cur.s].start,
        end: toks[cur.e].end,
      });
    }
    cur = null;
  };
  const begin = (i) => ({ total: 0, current: 0, last: null, s: i, e: i, used: false });

  for (let i = 0; i < toks.length; i++) {
    const low = toks[i].low;
    const small = smallValue(low, T);
    const mult = T.MULT.get(low);
    const frac = T.FRAC.get(low);

    if (small != null) {
      // "twenty five", "ఇరవై ఐదు": a tens word followed by a unit is one number. Hindi has a single word for each.
      const joins = cur && cur.last === 'small' && cur.lastSmall >= 20 && cur.lastSmall % 10 === 0 && small >= 1 && small <= 9 && T.SMALL.has(low);
      if (cur && cur.last === 'small' && !joins) flush();
      if (!cur) cur = begin(i);
      cur.current += small;
      cur.last = 'small';
      cur.lastSmall = small;
      cur.used = true;
      cur.e = i;
    } else if (frac != null && T.MULT.has(toks[i + 1]?.low)) {
      flush();
      cur = begin(i);
      cur.current = frac;
      cur.last = 'frac';
      cur.used = true;
      cur.e = i;
    } else if (mult != null) {
      if (!cur) cur = begin(i);
      if (mult === 100) cur.current = (cur.current || 1) * 100;
      else {
        cur.total += (cur.current || 1) * mult;
        cur.current = 0;
      }
      cur.last = 'mult';
      cur.used = true;
      cur.e = i;
    } else if (low === 'and' && cur && cur.last === 'mult' && smallValue(toks[i + 1]?.low, T) != null) {
      // "two hundred and fifty": the "and" joins the number. It is not a break between two numbers.
    } else {
      flush();
    }
  }
  flush();
  return spans;
}

/** Replace every number span with plain digits: "dedh sau rupaye" -> "150 rupaye". */
export function normalizeNumbers(text, { packs } = {}) {
  const src = asciiDigits(String(text ?? ''));
  let out = src;
  for (const sp of parseNumbers(src, { packs }).reverse()) {
    out = out.slice(0, sp.start) + String(sp.value) + out.slice(sp.end);
  }
  return out;
}

/** 150000 -> "1,50,000" (Indian grouping). */
export function formatINR(n) {
  return Number(n).toLocaleString('en-IN');
}

/** 50000 -> "5 0 0 0 0": read digit by digit so a speech engine cannot blur them. */
export function speakDigits(n) {
  return String(Math.trunc(Number(n))).split('').join(' ');
}

const EN_SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
// Hindi has no pattern for 1 to 99, so every one is listed. Worth a native reader's eye.
const HI_SMALL = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चौवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास', 'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर', 'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सतासी', 'अठासी', 'नवासी', 'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पंचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे'];

// Telugu 1 to 19 are irregular; tens are one word each. Worth a native reader's eye.
const TE_SMALL = ['సున్నా', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది', 'పదకొండు', 'పన్నెండు', 'పదమూడు', 'పద్నాలుగు', 'పదిహేను', 'పదహారు', 'పదిహేడు', 'పద్దెనిమిది', 'పంతొమ్మిది'];
const TE_TENS = ['', '', 'ఇరవై', 'ముప్పై', 'నలభై', 'యాభై', 'అరవై', 'డెబ్బై', 'ఎనభై', 'తొంభై'];

const below100 = (n, lang) => {
  if (lang === 'hi') return HI_SMALL[n];
  if (lang === 'te') return n < 20 ? TE_SMALL[n] : `${TE_TENS[Math.floor(n / 10)]}${n % 10 ? ` ${TE_SMALL[n % 10]}` : ''}`;
  return n < 20 ? EN_SMALL[n] : `${EN_TENS[Math.floor(n / 10)]}${n % 10 ? ` ${EN_SMALL[n % 10]}` : ''}`;
};

// Telugu: one is a bare word (వంద, వెయ్యి, లక్ష, కోటి); two or more takes the plural (రెండు వందలు).
const TE_UNITS = [[1e7, 'కోటి', 'కోట్లు'], [1e5, 'లక్ష', 'లక్షలు'], [1e3, 'వెయ్యి', 'వేలు'], [100, 'వంద', 'వందలు']];

/** 50000 -> "fifty thousand", 250000 -> "two lakh fifty thousand" (Indian places). Hindi: "पचास हज़ार". Telugu: "యాభై వేలు". */
export function speakWords(n, lang = 'en') {
  let v = Math.trunc(Number(n));
  if (!Number.isFinite(v) || v < 0 || v >= 1e9) return String(n);
  if (v === 0) return below100(0, lang);
  const out = [];
  if (lang === 'te') {
    for (const [size, one, many] of TE_UNITS) {
      const k = Math.floor(v / size);
      if (k) { out.push(k === 1 ? one : `${below100(k, lang)} ${many}`); v %= size; }
    }
    if (v) out.push(below100(v, lang));
    return out.join(' ');
  }
  const hi = lang === 'hi';
  const units = [[1e7, hi ? 'करोड़' : 'crore'], [1e5, hi ? 'लाख' : 'lakh'], [1e3, hi ? 'हज़ार' : 'thousand'], [100, hi ? 'सौ' : 'hundred']];
  for (const [size, word] of units) {
    const k = Math.floor(v / size);
    if (k) { out.push(`${below100(k, lang)} ${word}`); v %= size; }
  }
  if (v) out.push(below100(v, lang));
  return out.join(' ');
}
