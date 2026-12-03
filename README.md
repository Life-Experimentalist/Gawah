# Gawah (गवाह)

A witness for spoken deals. Two people meet, one speaks the deal, the other hears it explained in their own language and approves, and a sealed record is kept with the recording as proof.

It is a shared record, not a legal contract.

**Try it:** https://gawah.vkrishna04.me (or a private demo-only copy of your own at https://gawah.vkrishna04.me/playground, which makes a small random link that expires after three days). This is a demo-only copy: it plays scripted conversations, nothing real is stored, and it may restart and forget them. The code for it is in [`worker/`](worker/).

## How it works

Each person has Gawah on their own phone. The first screen of this repo shows two phones side by side so you can watch both at once.

1. **Scan.** Party A shows a QR code. Party B scans it. They are now connected, and each phone lists the other person with every earlier gawah between them.
2. **New gawah.** A picks how careful to be (casual, standard, important) and everyone agrees to be recorded.
3. **Speak.** A says the deal. Gawah keeps the recording and writes down the words in the language they were said. If that is not English, an English translation comes below it. A short AI summary follows, in each person's language.
4. **Close the gaps.** The stricter the choice, the more questions Gawah asks (when, how paid, what if late, how to settle a disagreement, cancelling, a witness). Each can be answered there and then, or skipped on purpose. A skip is shown to B.
5. **Lawyer, when needed.** Land, a will, a guarantee, very large sums and a few other cases are flagged. Land, a flat, a registry or a will get a strong warning that the seller must read and confirm before sending; the buyer sees it too, and the seal records both. A very large sum, or a child being mentioned, gets the same kind of warning and confirm box with its own wording. Only a court, police or legal case is not recorded at all. In every case Gawah prepares a brief for a lawyer: people, terms, exact words, open gaps, evidence hashes, questions to ask.
6. **Send.** Sending is A's approval.
7. **Hear and approve.** B sees it in their own language, can switch language, and can hear it explained as a voice. B approves or asks for a change.
8. **Seal.** When both have approved, the deal is sealed in a hash-chained ledger together with the SHA-256 of each recording.
9. **Amend.** A sealed deal is never edited. A change is a new version that points at the old one; both stay.

| Scan | Speak | Approve | Sealed |
|---|---|---|---|
| ![scan](docs/screenshots/1-scan.png) | ![speak](docs/screenshots/2-speak.png) | ![approve](docs/screenshots/3-approve.png) | ![sealed](docs/screenshots/4-sealed.png) |

## Pitch deck

12 slides: the problem, the flow, what is built and measured, the providers, and the known limits.

More: [the story and what is different](docs/STORY.md), [why it exists](docs/WHY.md), [what a court may make of it](docs/COURT.md), [legal research with sources and doubts](docs/LEGAL_RESEARCH.md), [questions for a lawyer](docs/QUESTIONS.md) ([short list](docs/ASK_A_LAWYER.md)), [hackathon fit](docs/PS02_FIT.md), [how it could earn](docs/MONETISATION.md), [who else is near this](docs/COMPETITORS.md), [supply chain and provenance](docs/SUPPLY_CHAIN.md), [phones, apps and basic phones](docs/PLATFORMS.md), [API and evidence format](docs/interop/openapi.yaml).

**[Open the deck (PDF)](docs/Gawah_Pitch_Deck.pdf)**. GitHub shows it in the browser.

| | | |
|---|---|---|
| [![Title](docs/deck/slide-01.png)](docs/Gawah_Pitch_Deck.pdf) | [![The prototype](docs/deck/slide-05.png)](docs/Gawah_Pitch_Deck.pdf) | [![Failing safely](docs/deck/slide-07.png)](docs/Gawah_Pitch_Deck.pdf) |
| [![Go to market](docs/deck/slide-09.png)](docs/Gawah_Pitch_Deck.pdf) | [![Built and measured](docs/deck/slide-11.png)](docs/Gawah_Pitch_Deck.pdf) | [![Next steps](docs/deck/slide-12.png)](docs/Gawah_Pitch_Deck.pdf) |

## Less AI, on purpose

Everything that decides something is a fixed rule you can read and test. A model is used only for speech and wording, is always labelled, and never changes what is filed.

| Job | How it is done |
|---|---|
| Spoken numbers ("dedh sau", "dhai hazaar", "1.5 lakh") | rules, `src/numbers.js` |
| Amount, days, conditions from a sentence | rules, `src/extract.js` |
| Which questions to ask at each level | rules, `src/checklist.js` |
| Is a lawyer needed? The lawyer brief | rules, `src/lawyer.js` |
| What B is told (the spoken explanation) | fixed English, Hindi and Telugu text, `src/messages.js`; in any other language Gemini translates it, labelled, and a rule falls back to English if a number changed (`src/localise.js`) |
| Approvals, sealing, amendments, versions | code, `src/deal.js`, `src/records.js`, `src/versioning.js` |
| Tamper evidence | SHA-256 hash chain |
| Speech to text | Wispr Flow API, then Gemini; or an offline Whisper model; or the browser |
| Translation and AI summary | Claude, then Gemini; labelled "AI"; off when no key is set |
| Voice for B | Gemini voice, an offline Kokoro voice (English), or the phone's own voice |

Claude has no speech input, so it is used for text only.

## Run it

### With Docker (no keys, no setup)

```bash
docker compose up
```

Open http://localhost:3000. Records and recordings are kept in a Docker volume.

### With Docker and your own Gemini keys (Talk live, real voices)

Put your keys in `.secrets/gemini-keys.txt`, one per line (the folder is git-ignored and docker-ignored), then:

```bash
docker compose -f docker-compose.yml -f docker-compose.keys.yml up --build
```

Open http://localhost:3000/app. The microphone works on `localhost` or over https only. Use earphones for Talk live, or the phone's speaker will be heard as the person speaking. Set `GEMINI_KEYS_PATH` to read the keys from another file. Keys are mounted read-only and are never printed. Do not use this for a public copy: it turns `DEMO_ONLY` off.

To try Talk live on a phone **without a tunnel**, see [docs/PHONE-TEST.md](docs/PHONE-TEST.md): on the laptop itself, or on an Android phone over a USB cable with `adb reverse`. Neither needs https or an outside link.

For a phone with a web address instead, add https (the phone's microphone needs it):

```bash
docker compose -f docker-compose.yml -f docker-compose.keys.yml -f docker-compose.https.yml up --build
docker compose -f docker-compose.yml -f docker-compose.keys.yml -f docker-compose.https.yml logs tunnel
```

The second command shows a `https://….trycloudflare.com` address (Cloudflare quick tunnel; no account; it changes every run; anyone with it can spend your keys). For the same Wi-Fi only, add `--profile lan` and open `https://<this-pc-ip>:3443`. The app is also on `http://<this-pc-ip>:3000` for other devices on the network. These two https options have not been run end to end yet.

### Without Docker

```bash
npm install
npm start            # http://localhost:3000
npm test             # all suites, no network
```

Node 26 (the current LTS) or newer. Node 24 also works.

### What you see

- `/` the two-phone stage. Pick a story and press **Play this story**: a loan with scan, history, amendment; a large loan where every question is closed; a land sale that needs a lawyer. The spoken lines are prepared voice clips (made with Piper, MIT licence) and are marked `demo` on the deal. The recording, rules, approvals, sealing and ledger are the real code. You can also tap either phone yourself.
- `/app` the app. On a phone it is one screen at a time. In a window 1024 px wide or more it is a desktop layout: people and your code on the left, the deal on the right with its details (parties, approvals, recordings, seal). Register, show your QR or scan someone's, speak with the real microphone (needs https or localhost).
- **How careful** (casual, standard, important) is picked by the person who showed their code, and the person who scanned sees it and follows it. This is only so one person sets it and the flow stays simple. It gives neither side any say over the terms.
- **It reads between the sentences.** "Tomorrow", "day after tomorrow", "next Monday", "15 December", "5 tarikh" and "next full moon" become real dates in India time, counted from when they were said. Who gave the money and who pays it back is worked out from words like "I gave him" or "he will pay me" (and asked once if the words do not say). "Twice of what I paid" takes the amount from the earlier sentence and works out the repayment. A later sentence can change an earlier date ("instead of tomorrow, day after"). All of it is fixed rules, shown to both people, and a full-moon date is marked as astronomical, which can differ by a day from a calendar.
- **It reads in any language.** The words each language uses for dates, who gave the money and "twice" are data files, one per language (`src/locales/`), read by one engine. English, Hindi (Latin letters and Devanagari) and Telugu are there, and draft packs for Spanish, French, Tamil, Bengali and Marathi. A pack is chosen from the letters in the sentence. For a language with no pack, the model translates the sentence into English, the page shows that translation with the model's name and says it is machine-made, the same rules read it, and the original words stay as said. If the translation changes a number, it is thrown away. Anything not read becomes a question. See [`docs/LANGUAGES.md`](docs/LANGUAGES.md).
- **Not everything is money.** "I owe you one", "I'll drive you to the airport and you water my plants" and "I'll help you move on Saturday" are kept as favours: who will do what for whom, in their own words, with each person's date if one was said, and no amount. An IOU with no words about what it is gets one question. Nothing is paid, counted or converted into rupees, and the page says so. The wording of what each person will do is theirs; Gawah only quotes it. The favour phrases for Hindi and Telugu are drafts until a native reader has been through them.
- **How careful only goes up.** If the amount is ₹10,000 or more, the date is more than 30 days away, more is to be paid back than was given, material or a deposit is involved, or a lawyer warning applies, the deal rises to standard or important on its own, and both people are told why. The limits are starting values in `src/config.js`, not advice. It never goes down, and an amendment is at least as careful as the record it changes.
- **Deal document.** Each deal has a page you can read and print (terms in each person's language, what each was told, what was said, approvals, seal) and a zip with that page, the recordings, the evidence pack and a hash list (`sha256sum -c SHA256SUMS.txt`). Only the two people can download them. It is a record of what was said, not a contract.
- `/ledger` every sealed record, its versions, a chain check and a balance.

### Keys (all optional)

Copy `.env.example` to `.env`. With nothing set, Gawah runs on rules only and speech goes through the browser.

| Variable | Used for |
|---|---|
| `WISPR_API_KEY` | speech to text (first choice) |
| `GEMINI_API_KEYS` | speech to text (second), voice, translation (second); comma separated, rotated on quota errors |
| `ANTHROPIC_API_KEY` | translation, summary, extra questions (first choice) |
| `AI_PROVIDER` | `gemini` runs hearing, translating, summarising and speaking on Gemini alone. Default `auto` |
| `STT_PROVIDER`, `LLM_PROVIDER`, `TTS_PROVIDER` | `auto` (default), a name, or `off`. Each overrides `AI_PROVIDER` |

`node scripts/check-keys.js keys.txt` reports each Gemini key as working, out of quota, invalid or blocked, shown masked. Never commit that file.

### Offline models

`node scripts/fetch-offline.js` downloads Whisper (MIT) and Kokoro-82M (Apache-2.0) into `public/offline/`, which is git-ignored. In the phone's settings choose **Offline model**; after the first load it needs no network. Offline text to speech is English only; Hindi falls back to the phone's own voice.

### Rebuilding the page

React with Cloudflare's [Kumo](https://github.com/cloudflare/kumo), built with Vite. The built page is committed in `public/`.

```bash
cd web && npm install && npm run build   # writes ../public
```

### Remaking the demo audio

```bash
node scripts/demo-script.js           # refreshes the spoken explanations in web/src/script.json
python3 scripts/make-demo-audio.py    # needs piper-tts, ffmpeg and two Piper voices
```

`test/demo-script.test.js` fails if the app's wording moves away from the recorded clips.

## API

All calls except `POST /api/people`, `GET /api/people/:id`, `/api/config` and the ledger need `Authorization: Bearer <id>.<key>`, the identity a phone created for itself.

| Method and path | Purpose |
|---|---|
| `POST /api/people` | `{name, lang}` -> `{person, key}`. The id goes in the QR code; the key never leaves the phone |
| `POST /api/connect` | `{to}`: what scanning does. Links the two people |
| `GET /api/contacts/:id` | the other person, deals in progress, and earlier sealed deals with versions |
| `POST /api/deals` | `{with, strictness, consent: true, amends?}` |
| `POST /api/deals/:id/statement` | `{text?, audio?, mime?, via}`; with audio and no text the server transcribes |
| `POST /api/deals/:id/answer` | `{item, choice?, value?, text?, skip?}` |
| `POST /api/deals/:id/send`, `/approve`, `/change`, `/cancel` | the approval steps |
| `GET /api/deals/:id/brief?format=html\|md` | the lawyer brief |
| `GET /api/deals/:id/clips/:sha` | a recording, to its two people only |
| `POST /api/tts` | `{text, lang}` -> WAV, when a voice provider is set |
| `GET /api/records`, `/api/records/verify` | the ledger and a chain check |
| `PUT` / `PATCH` / `DELETE /api/records/:id` | always `405` |

The earlier conversational engine (`/api/sessions`, a wake phrase and a spoken read-back) is still in the repo and tested, but has no screen.

## Sealed records and versions

A sealed record is never changed: the store has no update or delete, the API answers `405`, and the hash chain shows a hand edit. A change is an amendment. It must change something, both people approve it again, and it is sealed as a new record that points at the old one. Versions are numbered like software (`2.0.0` an amount or days moved, `1.1.0` a term added, `1.0.1` only a due date moved). `VERSIONING=legal` shows *Original*, *Amendment 1* instead; both are stored.

## Recordings and privacy

Gawah records audio only after everyone in the deal has agreed on screen. The recording is stored on the server and its SHA-256 goes into the sealed record, so a clip can be checked against the record later. Only the two people in a deal can play it. Sealed records cannot be edited, which sits awkwardly with a person's right to have data erased; how to reconcile the two, how long to keep audio, and the consent wording all need review under the Digital Personal Data Protection Act 2023 before real use.

## Known limits

- The Wispr, Gemini and Claude calls are tested against mocks only. Request shapes (especially Gemini voice) have not yet been run with real keys.
- The offline models are not yet tested here, and the download script has not been run against the real servers.
- Gawah's own fixed wording exists in English, Hindi and Telugu (`src/langs.js`). The Hindi and Telugu wording, including number words, has not been read by a native speaker.
- About 70 more languages (the Gemini speech list, `MACHINE` in `src/langs.js`) are machine-made: Gemini translates the English wording, the page says so, and if any number differs from the English the English is shown. None of these has been checked by a speaker or measured. They need a Gemini key; without one the page shows English and says why.
- A phone's key stops one person acting as the other, but there is no login or identity check. Do not host a public copy without `DEMO_ONLY=true`, which plays the labelled demos only and never spends keys.
- Lawyer triggers are a starting list; have counsel set them before any pilot.
- Messaging, reminders and the review queue are mocks.

## Team

Krishna GSVV, Komal Kumar Adimulam and Teja Chalamalasetty.
