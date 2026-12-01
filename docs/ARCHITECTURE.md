# Architecture

![architecture](diagrams/architecture.png)

![flow](diagrams/flow.png)

Sources: `diagrams/*.dot` (Graphviz). Re-render with `dot -Tpng -Gdpi=150 flow.dot -o flow.png`.

## People and phones

A phone creates its own identity: `POST /api/people` returns an id and a random key. The id is public and goes in the QR code (`/j/<id>`); the key stays in the phone's storage. Every other call sends `Authorization: Bearer <id>.<key>`; the server keeps only a hash of the key (`src/people.js`). Scanning calls `POST /api/connect`, which links the two people. A deal can only be started with someone you are linked to. This stops one phone acting as another; it is not an identity check.

## A deal

`src/deal.js` holds the state: `draft` -> (A sends) `sent` -> (B approves) `filed`, with `sent` -> `draft` when B asks for a change, and `cancelled`.

1. A starts a deal with a strictness (`casual`, `standard`, `important`) and consent to be recorded. Without consent nothing starts.
2. A speaks or types. Audio is stored under `data/audio/<sha256>.wav` and its hash is attached to the statement. If only audio arrives, the server transcribes it with Wispr or Gemini. A model can add a translation and a summary, labelled with the provider.
3. Rules read the sentence (`src/extract.js`). A later statement replaces earlier terms of the same kind, "30 nahi, 45" corrects a number, and a numeral the rules cannot place becomes a question instead of a guess.
4. `src/checklist.js` lists the questions the strictness calls for. Each is answered, or skipped on purpose; a skip is stored and shown to B. An optional model can suggest extra questions on an important deal.
5. `src/lawyer.js` returns `none`, `recommend` or `required` with reasons. `required` blocks sending. The brief (`/api/deals/:id/brief`) is built from the deal alone.
6. A sends; that is A's approval. B approves or asks for a change (which reopens the draft with a note).
7. When both have approved, the deal is appended to the ledger (see below) with both people's ids, the terms, strictness, every statement with its audio hash, the questions and skips, the lawyer check and the approvals.

`src/messages.js` writes what B is told, in fixed English, Hindi and Telugu (other languages go through `src/localise.js`: the model translates the English text, the page labels it, and a number check falls back to English); amounts are spoken as words (`speakWords` in `src/numbers.js`). A test (`test/demo-script.test.js`) keeps the demo's recorded clips in step with that wording.

## The ledger

Records are append-only: each holds the hash of the one before and a SHA-256 of its own canonical JSON. `RecordStore` has `append` and reads only (a test fails if an edit or delete is added) and `PUT`/`PATCH`/`DELETE` return `405`. `GET /api/records/verify` reports the first broken id.

An amendment is a new deal with `amends: <record id>`: it starts from the sealed terms, must change something, needs both approvals again, and is sealed with `supersedes`, `chainId`, `version`, `semver`, `bump` and `changes`. Only the newest version of a deal can be superseded. `src/versioning.js` holds the rules (MAJOR: an amount, days or quantity changed or a term removed; MINOR: a term added; PATCH: only a due date moved) and the legal labels (Original, Amendment N); both are stored and `VERSIONING` or `?scheme=` only picks the display.

## Where a model fits

| Layer | Who does it | If it is missing |
|---|---|---|
| Speech to text | Wispr, then Gemini (server); offline Whisper or the browser (phone) | the person types, or the browser recogniser is used |
| Translation, summary, extra questions | Claude, then Gemini | none shown; rules still decide |
| Voice for B | Gemini voice, Kokoro offline, or the phone's own voice | the explanation is shown as text |
| Terms, questions, lawyer, approvals, sealing | rules and code | n/a |

`src/providers.js` takes an injected `fetch`, so every provider is tested against a mock. Gemini keys rotate on 401, 403, 429, 500 and 503. A provider error never blocks a deal. On a `DEMO_ONLY` copy providers are off unless `PROVIDERS_IN_DEMO=true`, so a public page cannot spend keys.

## The page

`web/` is React, Cloudflare's Kumo components, Tailwind v4 and Vite; the build output is committed in `public/`.

- `/app` is one phone (`PhoneApp.jsx`). `?dev=<name>` namespaces its storage, so two frames in one browser behave as two phones.
- `/` is the stage (`Stage.jsx`): two frames of `/app` side by side. It taps through each phone by message (`useAction` in `ui.jsx`) while the server does the real work. Stories come from `web/src/script.json`; spoken lines are Piper clips in `public/demo-audio/`, sent as statements with `via: "demo"`, which the server accepts only on a deal created with `demo: true`. Deal text such as the English line and the AI summary is stored as `demo script`.
- `/ledger` lists records, versions, the chain check and balances.

## Storage and live rooms

`src/storage.js` is a small synchronous interface (`read`, `write`, `append`, `list`, `remove`). `fsStorage` keeps files under `data/`; `sqlStorage` keeps the same names in a Durable Object's SQLite (a `parts` table, 1 MB chunks). `RecordStore` stays append-only on both. The public demo is read-only. A live room is a separate Durable Object picked by the `x-gawah-room` header, allowed only if the room name is in the `LIVE_ROOMS` secret. It wipes itself after `ROOM_TTL_DAYS` (default 7) and refuses writes past `ROOM_MAX_MB`. Rooms are for recording a real conversation between people who know about it; they are not accounts.

## Other clients

The page is also an installable web app (`web/public/manifest.webmanifest`, `sw.js`). `docs/interop/openapi.yaml` describes the HTTP API and `docs/interop/evidence.schema.json` the evidence JSON. See `docs/PLATFORMS.md` for phone-app and basic-phone options and what is not built.

## Packaging

`Dockerfile` (node:26-alpine, non-root, healthcheck on `/healthz`) and `docker-compose.yml` start everything with `docker compose up`; every setting has a default, so no `.env` and no key is needed. Data lives in the `/data` volume.

## The older conversational engine

`session.js`, `conflict.js`, `escalate.js`, `ledger.js` and `/api/sessions` implement a wake-phrase conversation with a spoken read-back. It is kept, tested and shares the ledger, but has no screen.
