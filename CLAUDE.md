# CLAUDE.md: Gawah

A witness for spoken deals: two phones, a QR scan, a spoken deal, an explanation in the other person's language, two approvals, a sealed ledger. Read `README.md` and `docs/ARCHITECTURE.md` first. `docs/HANDOFF.md` has the current state, what is proven and not, and starter prompts for the next work.

## Prime directive: less AI

The owner wants the least AI that works. Decisions are rules and are tested. A model may transcribe, translate, summarise or speak, labelled as such, and optionally suggest extra questions. Never let a model decide a number, a term, an approval, a lawyer flag or what is filed. If you are about to add a model call, say why a rule cannot do it.

## Commands

```bash
npm install
npm test          # node:test, no network
docker compose up # no keys, http://localhost:3000
npm start
node scripts/check-keys.js keys.txt   # masked key states, never commit the file
node scripts/demo-script.js           # refresh spoken explanations in web/src/script.json
python3 scripts/make-demo-audio.py    # remake public/demo-audio (Piper + ffmpeg)
```

Tests must pass before any change is called done. Add a test with every behaviour change.

## Conventions

- ESM, Node 26 (LTS), one runtime dependency (express 5). The page is React + Kumo + Vite in `web/`; `public/` is its committed build. After changing `web/`: `cd web && npm install && npm run build`. Do not hand-edit `public/`.
- Money is whole rupees (integers). A deal can have no money at all: a favour, an IOU or a swap (`kind: 'favour'`, read by `src/favour.js` from each language pack). What each person said they will do is quoted, never rewritten, and a model never decides or suggests one.
- What the app says to a person lives in `src/messages.js`, `src/checklist.js` and `src/lawyer.js` as fixed English, Hindi (Devanagari) and Telugu, listed in `src/langs.js` (the fixed tier). About 70 more languages are a machine tier: `src/localise.js` asks the model to translate the English text, labels it, and falls back to English if a number differs. Never present machine text as reviewed. `web/src/i18n.js` holds interface labels. A native speaker must review any new text. Amounts are spoken as words (`speakWords`).
- If the wording of the spoken explanation changes, run `node scripts/demo-script.js` and remake the audio; `test/demo-script.test.js` fails otherwise.
- Paths: `fileURLToPath(new URL(..., import.meta.url))`, never `URL.pathname` (breaks on Windows).
- Provider code takes an injected `fetch` and is tested against mocks. Say plainly in any report when a provider has not been run against the real service.
- Plain, specific, short copy. No "AI-sounding" wording.

## Map

`numbers.js` -> `extract.js` (with `when.js` for spoken dates, `moon.js` for full and new moons, `infer.js` for who gave the money and "twice what I paid", `favour.js` for favours, IOUs and swaps with no money; all three read the words of each language from `locales/`, one data file per language, and `reader.js` falls back to a labelled machine translation into English for a language with no pack) -> `checklist.js` (questions by strictness) -> `lawyer.js` (flags + brief) -> `deal.js` (draft, send, approve, amend, seal) -> `records.js` (hash chain, immutable) with `versioning.js`. `people.js` identities and links (the second one in a link is the host who showed their code, and picks the strictness). `escalation.js` raises how careful a deal is when more is at stake (never down). `agreement.js` writes the agreement in plain words for the evidence pack and the document. `document.js` and `zip.js` build the deal document and its bundle. `providers.js` speech and wording providers. `app.js` the Express API. `session.js`, `conflict.js`, `escalate.js`, `ledger.js` are the older conversational engine, still tested.

## Storage, rooms, CI

- Persistence goes through `src/storage.js` (`fsStorage` on a laptop, `sqlStorage` in a Durable Object). Keep it synchronous and keep `RecordStore` append-only on both.
- A live room is a private Worker instance chosen by the `x-gawah-room` header, listed in the `LIVE_ROOMS` secret (`scripts/make-room.js`), wiped after `ROOM_TTL_DAYS`. Never commit `.secrets/` or `.dev.vars`.
- CI, release (SBOM + provenance), CodeQL and Dependabot are in `.github/`. The deployed Worker bundle is rebuilt by wrangler and is not attested (`docs/SUPPLY_CHAIN.md`).
- Other clients use `docs/interop/openapi.yaml` and `docs/interop/evidence.schema.json`; a test keeps them in step. Roadmap in `docs/PLATFORMS.md`.
- Legal notes: `docs/COURT.md`, `docs/LEGAL_RESEARCH.md` (some points are reported, not verified), `docs/QUESTIONS.md` for counsel.

## Rules that must not break

- No language words in `when.js`, `infer.js` or `reader.js`. A new language is a new file in `src/locales/` (copy `en.js`, see `docs/LANGUAGES.md`); `test/locales.test.js` fails if a pack is incomplete. A pack is `draft` until a native speaker has read it. A model may translate an unreadable statement into English, labelled, and never decides a date, number or direction.

- Sealed records are immutable. Never add an update or delete to `RecordStore`; a change is a new record with `supersedes`.
- Never commit API keys, `.env`, `.env.public`, `data/` or `public/offline/`.
- A public copy runs with `DEMO_ONLY=true` (there is no login) and spends no keys.
- Audio is recorded only after everyone consents, and only the two people in a deal can fetch it.
- Do not describe Gawah as a legal contract, and do not claim accuracy, savings or legal validity that has not been measured or reviewed.
- `web/src` imports `src/messages.js`; keep it free of Node-only imports.

## Next

1. Done 2026-12-01 for Gemini (speech out and back, translate, Live session). Still open: a Claude text check, and the Live microphone path on a real phone.
2. Try the offline models in a real browser and measure speed on a phone.
3. Evaluate speech to text on real Hindi and Hinglish recordings.
4. Optional: a native reader for Hindi and Telugu wording and number words. Not a blocker; the "not reviewed" labels stay until someone does it.
5. Login or a share link before any public use beyond the demo.
6. A way to reconcile erasure requests with sealed records, and a retention period for audio.
