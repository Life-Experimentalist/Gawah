# Reading a statement in any language

Gawah reads a spoken sentence with rules: which number is the amount, which phrase is a date, who gave the money, what "twice of what I paid" points at. A model never decides any of these. Two things make that work for more than one language.

## 1. One data file per language

Everything language-specific is a pack in `src/locales/`:

| Pack | Letters | Status | Reads |
| --- | --- | --- | --- |
| `en.js` | Latin | in use | dates, direction, multipliers |
| `hi-latn.js` | Latin | in use | the same, for Hindi and Hinglish written in Latin letters |
| `hi.js` | Devanagari | in use | the same, in Devanagari |
| `te.js` | Telugu | draft | the same |
| `es.js`, `fr.js` | Latin | draft | dates, who gave the money, "double" |
| `ta.js`, `bn.js`, `mr.js` | Tamil, Bengali, Devanagari | draft | dates only. Who gave the money is asked. |

"In use" means the words are covered by tests with real sentences. "Draft" means they come from general knowledge and a native speaker has not read them. Say so wherever a draft pack is used.

The engine (`when.js`, `infer.js`, `numbers.js`) has no language words in it. It picks packs from the letters in the sentence, so no setting is needed. A Latin-letter pack that is not `always` (Spanish, French) joins when the sentence has one of its own date words ("mañana", "hier"). Several packs can read one sentence, which is how "kal 500 rupees dunga" works.

### Adding a language

1. Copy `src/locales/en.js` to `src/locales/<id>.js`. Change `id`, `lang` (an id from `src/langs.js`), `name`, `scripts` and the words. Keep `status: 'draft'`.
2. List every spelling you want read. Phrases are plain text, and a space matches any run of spaces. Longest phrases win. For a language that changes word endings, list the forms you want.
3. `days.*`, `words.*`, `weekdays` (Sunday first) and `months` (January first) are required. `direction`, `multipliers`, `numbers`, `ambiguous` and `blockers` are optional. A pack that leaves out `direction` is fine: Gawah asks who gave the money.
4. `ambiguous` lists words that can point forward or back ("kal", "পরশু"). A past verb in the sentence says back, a promise says forward. `blockers` lists phrases that look like a date but are not ("por la mañana").
5. Add the pack to `PACKS` in `src/locales/index.js`, and a row to `SAME` in `test/locales.test.js` with the same six phrases said in the new language. `npm test` says what is missing.

`direction` has word lists in `tokens` and patterns that use them as `{name}`. `phrases` lists whole phrases, which is enough for most European languages. Look at `en.js` for the patterns.

## 2. A language with no pack

For a sentence in a script no pack covers (Kannada, say), the model translates it into English (`src/reader.js`). Then:

- the original words are kept exactly as said and are what is filed;
- the English is shown next to them with the model's name and a note that it is machine-made, in the app, the document and the evidence pack;
- the same rules read the English, and terms read that way are marked medium confidence, so the read-back checks them;
- if the sentence had numbers in digits and the translation changes any of them, the translation is thrown away and nothing is taken from it;
- if the numbers were spoken as words, they cannot be checked against digits, and the page says so;
- with no model (a public demo copy has none), the words are kept and the person is asked.

The same fallback runs for Latin letters from someone whose language has no Latin-letter pack (romanised Telugu), but a translation is used only if it adds a direction, a date or a term the rules missed. It never runs on a sentence the rules already read.

## What is not covered

- Term extraction itself (`src/extract.js`: currency words, units like "din" and "week", materials, "per day") still has English, Hindi and Telugu word lists. Other languages get them through the translation. Moving those lists into packs is the next step.
- Number words in other languages (a pack can add them with `numbers`, none do yet). Speech to text usually gives digits.
- No draft pack has been read by a native speaker, and nothing here has been tried on a real phone.
