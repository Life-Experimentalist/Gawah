# Handoff: continuing Gawah in Claude Code

Read this after `CLAUDE.md` (the rules) and `README.md`. It says where the project stands, what is proven and what is not, and gives prompts you can paste to start each next piece of work. It was written on 2026-12-03 from commit `e15519c`.

## What Gawah is

Two phones. Person A shows a QR code, person B scans it. A says a deal out loud. Gawah keeps the recording, writes down what was said with fixed rules, explains it in B's language, asks for both people's approval, and only then seals it in a hash-chained ledger. Nothing is a legal contract. A model may transcribe, translate, summarise or speak, labelled as such. A model never decides a number, a term, an approval, a lawyer flag or what is filed.

A deal can be about money (a loan, a wage, a deposit, materials) or about no money at all: an IOU ("I owe you one"), a swap ("I'll drive you, you water my plants"), or a one-way favour.

## State at `e15519c`

- 252 tests pass (`npm test`, no network). Node 24 or newer (Node 26 is used day to day). One runtime dependency: Express 5.
- Page: React 19, Kumo, Tailwind 4, Vite 8 in `web/`. `public/` is the committed build. Never hand-edit it.
- Public demo: Cloudflare Worker `gawah-demo` at https://gawah.vkrishna04.me (free plan, `DEMO_ONLY=true`, plays labelled demo stories, spends no keys). The Worker keeps data in memory in one Durable Object, so it forgets on redeploy. It is not for real deals.
- Languages: fixed text in English, Hindi (Devanagari) and Telugu (`src/langs.js`); about 70 more languages through a labelled machine tier (`src/localise.js`). Reading a spoken sentence is done by language packs in `src/locales/` (en, hi-Latn, hi are in use; te, es, fr, ta, bn, mr are drafts). A language with no pack is translated to English by a model, labelled, and the same rules read the English (`src/reader.js`).

## Run it

```bash
npm install
npm test                       # all must pass before anything is called done
npm start                      # http://localhost:3000 (rules only, no keys)
docker compose up              # same, no keys
node scripts/check-keys.js keys.txt          # masked key states; never commit the file
docker compose -f docker-compose.yml -f docker-compose.keys.yml up   # with a keys file
node scripts/demo-script.js    # after changing the spoken explanation wording
python3 scripts/make-demo-audio.py           # remake demo audio (Piper + ffmpeg)
cd web && npm install && npm run build       # after changing web/
cd worker && npx wrangler dev                # demo Worker locally
```

Keys go in the environment or a keys file (`GEMINI_API_KEYS`, `GEMINI_KEYS_FILE`, `WISPR_API_KEY`, `ANTHROPIC_API_KEY`). They are never printed, committed, or copied into an output folder. See `.env.example` and `src/config.js` for every setting.

## Map

| Piece | File | Role |
|---|---|---|
| Numbers | `src/numbers.js` | "dedh sau", "1.5 lakh", Telugu and Hindi digits and words, `speakWords` |
| Reading a sentence | `src/extract.js`, `src/when.js`, `src/moon.js`, `src/infer.js`, `src/favour.js` | amounts, dates, full and new moons, who gave money, "twice what I paid", favours and IOUs. No language words here. |
| Language data | `src/locales/*.js`, `src/locales/index.js` | one data file per language; `checkPack` validates; `packsFor` picks packs from the letters |
| Fallback | `src/reader.js` | rules first; a labelled translation only when no pack covers it |
| Questions | `src/checklist.js` | by strictness (casual, standard, important); favour deals skip the amount question |
| Lawyer | `src/lawyer.js` | `none`, `recommend`, `required` with reasons; `required` blocks sending |
| Deal | `src/deal.js` | draft, send, approve, amend, seal; merges later statements into earlier terms |
| Escalation | `src/escalation.js` | strictness only ever goes up |
| Records | `src/records.js`, `src/versioning.js` | append-only hash chain; semver (a different term is major, a new term minor, a moved date patch) |
| Wording | `src/messages.js` | fixed English, Hindi, Telugu text; `describeTerm` |
| Evidence | `src/agreement.js`, `src/evidence.js`, `src/document.js` | plain-words agreement, evidence pack, printable document |
| Providers | `src/providers.js`, `src/llm.js`, `src/live.js`, `src/live-agent.js` | speech to text, text to speech, translation, Gemini Live; all take an injected `fetch` |
| API | `src/app.js`, `src/people.js` | Express routes; identities and QR links |
| Storage | `src/storage.js` | `fsStorage` on a laptop, `sqlStorage` in a Durable Object; synchronous |
| Worker | `worker/` | the demo-only Cloudflare copy |
| Older engine | `session.js`, `conflict.js`, `escalate.js`, `ledger.js` | conversational engine, still tested |

## Rules that must not break

1. Sealed records are immutable. No update or delete on `RecordStore`; a change is a new record with `supersedes`.
2. A model never decides or suggests a number, term, approval, lawyer flag or favour (`MONEY_KINDS` in `extract.js` excludes `favour`).
3. No language words in `when.js`, `infer.js`, `favour.js` or `reader.js`.
4. Money is whole rupees. A favour has no amount, and the page says nothing is paid.
5. Quote what a person said they will do; never rewrite it.
6. Never commit keys, `.env`, `.env.public`, `data/`, `public/offline/`, `.secrets/`, `.dev.vars`.
7. A public copy runs `DEMO_ONLY=true`. Audio is recorded only after both consent; only the two people can fetch it.
8. Do not call Gawah a legal contract. Do not claim accuracy, savings or legal validity that was not measured or reviewed.
9. `web/src` imports `src/messages.js`; keep it free of Node-only imports.
10. Paths use `fileURLToPath(new URL(..., import.meta.url))`, never `URL.pathname`.
11. Add a test with every behaviour change. Say plainly in any report when a provider was not run against the real service.

## What is proven and what is not

Proven by tests (mocked providers): the rules, the checklist, escalation, versioning, the ledger and its chain check, the evidence pack, the document, the language packs, the translation fallback, favours.

Run once against the real Gemini service on 2026-12-01 (from Node, not a phone): a Hinglish sentence heard correctly by `gemini-3.5-transcribe`, a Live session with `read_terms`, `lawyer_check` and `save_statement` tool calls, a spoken Hindi read-back, a spoken yes, a handoff on a court-and-police sentence. Reply time was 1.2 to 2.8 seconds in three runs. See `docs/PS02_FIT.md` and `docs/GEMINI.md`.

Not done:

- The Live microphone and speaker path on a real phone, and anything in noise.
- A Claude text check with a real key (the request shape is mocked only).
- Wispr against the real service.
- Offline browser models on a real phone, and their speed.
- Speech to text accuracy on real Hindi and Hinglish recordings. No accuracy figure is claimed anywhere.
- Native-speaker review of Hindi and Telugu wording, number words and favour phrases. Not a blocker; "not reviewed" labels stay until done.
- Favours were checked locally and in tests, not on the live demo (which only plays scripted stories).
- No login or share link: the real app must not be hosted publicly beyond the demo.
- Erasure requests versus sealed records, and an audio retention period.
- Real persistence on Cloudflare (D1 for the ledger, R2 for audio is the likely shape). Not built.

## Known edges

- A date change ("make it Monday instead") moves every side of a favour. A quoted phrase such as "on Sunday" stays as said, so a record can show "on Sunday" beside a Monday date.
- A favour sentence with any money word or digit is read by the money rules, not as a favour.
- Hindi favour wording uses the plural "karenge" for both people because gender is unknown. It is a draft.
- `extract.js` still holds some word lists (currency, units, materials) that belong in packs.

## Starter prompts

Paste one at a time. Each assumes Claude Code has read `CLAUDE.md` and this file.

**1. Check the repo is healthy**
> Run `npm install` and `npm test`. Report the count. Then read `CLAUDE.md`, `docs/HANDOFF.md` and `docs/ARCHITECTURE.md` and tell me in ten lines what you understood and what you would check first. Change nothing.

**2. Real-service check of the providers**
> I will put Gemini keys in a keys file outside the repo. Run `node scripts/check-keys.js` on it, then do a text-to-speech then speech-to-text round trip on one Hindi and one English sentence, and one translation call. Compare the request shapes to the mocks in `test/llm.test.js`, `test/tts.test.js` and `test/transcribe.test.js`. Fix any shape that differs and add a test. Never print a key. Report which providers were run against the real service and which were not.

**3. Live microphone on a phone**
> Start the app with Docker and the https override so a phone can open it. Walk me through testing "Talk live" on a real phone: what to say, what to look for in the Live panel, what latency numbers mean. Record what fails. Fix only what I confirm is broken, with a test where a test is possible.

**4. Measure speech to text on real recordings**
> I will give you Hindi and Hinglish recordings with the text I meant. Extend `scripts/eval.js` to run them through the speech provider and the rules, and report amount, days and condition accuracy per recording and in total, with the failures listed. Claim nothing beyond what is measured.

**5. Native review of wording**
> List every fixed Hindi and Telugu string (`src/messages.js`, `src/checklist.js`, `src/lawyer.js`, `web/src/i18n.js`) and every draft locale pack phrase in one table with the English beside it, in a form a native reader can mark up. Do not change any wording.

**6. A login or share link**
> Design (do not build yet) the smallest safe way to let the real app run publicly: login or a private share link, what it protects, and what it does not. Check it against the rules above. Ask me before building.

**7. Real persistence on Cloudflare**
> Design a Worker backend that keeps the ledger in D1 and audio in R2 on the free plan, keeping `RecordStore` append-only and the hash chain identical (`test/storage.test.js` has the cross-storage check). List the migration steps and what the free limits allow. Ask me before building.

**8. Move word lists out of `extract.js`**
> Move the currency, unit and material word lists from `src/extract.js` into the language packs, with `checkPack` validation and tests, without changing any existing test's expected result.

**9. Add a language**
> Add a pack for `<language>` following `docs/LANGUAGES.md`. Keep `status: 'draft'`. Add its row to `SAME` in `test/locales.test.js`. Run `npm test`.

**10. Ship a change**
> Run `npm test`, rebuild `web/` if it changed, commit with a plain message, push, and tell me what changed. If the Worker should be redeployed, say so and wait for me.

## Deploying the demo Worker

```bash
cd worker && npm install
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npx wrangler deploy
```

Wait about 20 seconds, then check https://gawah.vkrishna04.me. The token comes from the environment only. It is never committed or printed. Secrets the Worker reads: `LIVE_ROOMS` (room codes, see `scripts/make-room.js`) and optionally `GEMINI_API_KEYS`. `LIVE_ROOMS` is not set yet.
