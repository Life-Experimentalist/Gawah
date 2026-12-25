# Gawah (गवाह)

A witness for spoken deals. One person says a deal, the other hears it in their own language,
both approve it by voice, and a sealed record keeps the voices, the words and the terms.

Gawah is a witness, not a legal contract.

Live: https://gawah.vkrishna04.me/

## A deal, start to finish

Krishna runs a kirana shop and speaks Hindi. Komal speaks Telugu and takes stock from him on
credit.

1. Krishna allows recording with a tap and says the deal. He can talk over Gawah and correct
   himself: not 40 days, 45.
2. Gawah asks about what is missing or unclear, then reads the terms back.
3. Krishna says yes, sends it and shares the invite link with Komal.
4. Komal hears it in Telugu. She approves, or asks for a change, such as 60 days.
5. When both have approved the same terms, the deal is sealed. Either of them can send the
   summary on to a chat app in either language, play the recordings, see who did what, ask for a
   brief to take to a lawyer, or start an amendment.

## The AI does the understanding

There are no keyword lists, language packs or decision tables.

| Part | Model | Job |
|---|---|---|
| Voice agent | Gemini Live, native audio | Listens, asks, reads back, speaks each person's language, calls actions |
| Judge | Gemini, structured output | Checks every draft against what was said, and every "yes" against the stored audio |
| Writer | Gemini | Summaries in both languages and the lawyer brief |

The guardrails the models are given: ask when something is missing, say what was heard when it
is unclear, ask again through noise, decline an unlawful deal with the reason, and treat land or
very large sums with the most care, suggest a lawyer and prepare the brief.

A few things no model can switch off: nothing is recorded without that person's consent, only
the two people can read a deal, it seals only when both approved the same terms, sealed records
are append-only and hash-chained, and if the Judge fails, nothing is saved.

## Built on

One TanStack Start service in TypeScript serves the pages, the API and the MCP server. Versions
are the ones pinned in `package.json`.

| Layer | What is used |
|---|---|
| Language and runtime | TypeScript 7.0.2, Node.js 24 or newer (24.18.0 on the laptop, `node:24-slim` in the Dockerfile) |
| App | TanStack Start 1.170.0, TanStack Router 1.170.46, React 19.3.1, Vite 8.4.1, Nitro 3.0.261103-rc |
| Interface | Kumo UI components (`@cloudflare/kumo` 2.19.1), Phosphor Icons 2.1.10, Anek Latin, Devanagari and Telugu fonts 5.3.0 |
| Voice agent | Gemini Live, native audio: `gemini-4-live` with an API key (browser WebSocket, short-lived token), `gemini-3.8-live` on Vertex (server relay). The live transcript is asked for in the speaker's screen language plus Indian English, verbatim |
| Judge and Writer | `gemini-3.8-flash`, backed by `gemini-3.5-flash` when it is unavailable or silent, structured output, thinking level `low` |
| Actions | Its own MCP server, registered as a custom connector in Gemini Enterprise |
| Google APIs | Called over REST with `fetch`; no Google SDK in the app |
| Tests | `node --test`, no network |

On Google Cloud it is written for Cloud Run (0 to 2 instances), Firestore, Cloud Storage and
Secret Manager, and the Judge and Writer can run on Gemini Enterprise Agent Platform (formerly
Vertex AI) instead of API keys. It has been deployed to Cloud Run through the manual GitHub
workflow, and `/health` and `/api/config` answer. On 6 December 2026 a typed deal (Hindi and Telugu
people) was walked through the deployed copy to a sealed record, in about 40 seconds of calls. A deal
by voice on the deployed copy is not in the table below until someone has walked one through.

## Run it

Needs Node 24 or newer.

```bash
npm install
npm run dev          # http://localhost:3000, no keys: a scripted stand-in, labelled as fake
npm test             # no network
npm run typecheck
npm run build && npm start
```

With real Gemini (settings are listed in `.env.example`):

```bash
AI_PROVIDER=gemini GEMINI_KEYS_FILE=/path/outside/the/repo/keys.txt npm run dev
GEMINI_KEYS_FILE=/path/outside/the/repo/keys.txt npm run eval
```

To try it on phones on the same Wi-Fi (the microphone needs HTTPS):

```bash
npm run build
npm run lan -- /path/outside/the/repo/keys.txt     # leave the path out for the stand-in
```

It listens on the computer's Wi-Fi address, port 3443, with a self-signed certificate, so each
phone shows a warning once. Sign-up asks for a code kept in `.secrets/lan/access-code.txt`.
Deals are held in memory and are gone when it stops.

## What has been run, and what has not

| Part | State on 5 December 2026 |
|---|---|
| Tests, typecheck | Pass on a laptop |
| Production build from a clean copy, installed from the lockfile, only its output run | Serves the page, `/healthz` answers with the deploy settings (made-up project), sign-up stays closed without an access code, MCP refuses a call without a token. On Windows, not in the container |
| Wi-Fi copy over HTTPS (`npm run lan`) | Run on a laptop with real Gemini and checked from the same laptop at its Wi-Fi address: typed input, and a voice session that Gemini Live accepted, with no audio sent (6 December). Not yet opened from a phone |
| Whole flow in a browser | Walked through with the scripted stand-in, at phone and desktop widths, and on real Gemini with synthesised speech (below) |
| Judge and Writer on real Gemini | Run on typed text and on synthesised speech (below) |
| Gemini Live voice agent | Run to a sealed record three times, on synthesised speech fed through a fake microphone with generated noise. No human voice, no real microphone, no phone |
| Firestore and Cloud Storage adapters | Tested against mocks only |
| Cloud Run deploy, Dockerfile, GitHub workflows | Written, not run. The deploy script was tried only against a stand-in for `gcloud` |
| Gemini Enterprise registration | Registered by the team as a custom MCP connector in the Gemini Enterprise console, and reported working. The MCP server itself is tested locally; the connector was checked by hand, not by tests |
| Push notifications | Not built. The page checks for updates |
| Hindi and Telugu interface text | Not reviewed |

## Measured

All of this is on free Gemini API keys, 4 and 5 December 2026. The samples are small and were
written by the team. Nothing here is a claim about real shop counters or human voices.

On the evening of 5 December the Judge and Writer began asking the next model when the first has
not answered after 12 seconds. The results under "After that change" were measured with it. The
other figures here are older. That wait is 6 seconds now, and the model order has changed, so these
numbers are a record of what was measured then, not of what the code does today.

**31 written cases, typed text** (`eval/cases.json`, one full run, commit `befeb35`, default
model order; a 32nd case, for dates in summaries, was added later). The amounts and dates fed to the Judge came from a stand-in used only by the eval,
not from the voice agent.

| Check | Result |
|---|---|
| Changed amount caught as not said | 23 of 23 |
| Corrected-away date, added condition, unlawful deal | 1 of 1 each |
| Detail left unsaid was asked about | 3 of 3, and 1 of 1 for a missing detail |
| Spoken or typed reply judged correctly | 4 of 4; altered read-back noticed 1 of 1 |
| Right terms allowed with nothing called "not said" | 18 of 20 |
| Right terms with no question at all | 14 of 20 |
| Stand-in extraction: amounts, due date | 23 of 24, 7 of 8 |

The six cases where the Judge still asked about right terms are the main known weakness: it asks
more than a person would. Most calls were answered by `gemini-3.6-flash`, the second model in
the order, with a median of 36 seconds. Across 82 calls: 85,639 input and 88,558 output tokens,
about 1,040 and 1,080 a call, which is under half a US cent a call at the
[list price](https://aistudio.google.com/docs/pricing) of `gemini-3.6-flash` through
31 December 2026. A new Google Cloud project cannot call 3.6 Flash on Agent Platform, so these
figures need measuring again there.

**Stored audio** (Hindi clips synthesised with Gemini TTS, not a human voice, `gemini-3.6-flash`):
with a deliberately wrong transcript the Judge went by the audio. It allowed the matching terms,
caught a doubled amount, read a spoken yes as yes, and read a spoken request for 60 days as a
change. Each call took 15 to 21 seconds.

**The whole flow by voice** (5 December; production build on a laptop, `gemini-3.8-live` as the
voice agent, `gemini-3.6-flash` as Judge and Writer, in-memory storage; Hinglish, Hindi and Telugu
lines synthesised with Gemini TTS over generated shop noise; test data). Bugs found on the way were
fixed between runs.

- A deal was spoken, corrected mid-sentence from 40 days to 45, read back, approved, sent, changed
  to 60 days by the other person, approved by both by voice and sealed. When talked over, the agent
  stopped in 0.3 seconds (one observation). 14 seconds of loud noise alone got no reply and stored
  nothing.
- From the end of a spoken line to the first sound back, over 21 replies: median 9.6 seconds, from
  1.0 (a change request, which needs no check) to 48.0. Most of it is the server step and its model
  checks (3.7 to 33.5 seconds), which is why one reply took 37. The 48 second one followed a dropped
  Live connection that failed to resume twice.
- The first sealed deal took 22 model calls, 101,490 input and 16,191 output tokens, about
  US$0.19 at the [list prices](https://aistudio.google.com/docs/pricing) on that day (the keys
  themselves were free). That run included a rejected yes and extra turns caused by bugs since
  fixed. A brief for a lawyer is not in the figure.

**After that change** (5 December, late evening; development server on a laptop, free keys,
in-memory storage, synthesised Hindi, Hinglish and Telugu speech with noise; one evening).

- Before it, two draft checks got no answer in 80 seconds and saved nothing. After it, every
  model-backed call recorded that evening was answered. One draft, checked alone four times, took
  5.2 to 26.7 seconds. Past midnight, on a freshly started Wi-Fi copy, five of six typed draft
  checks were answered in 6.5 to 33.5 seconds and one got no answer in 75, so the change makes
  silence rarer and does not remove it.
- A two-person deal was spoken in Hindi with a self-correction, approved, changed to 60 days by the
  other person in Telugu, accepted and sealed. A yes given on a call opened before the change was
  refused as out of date. Across this and four later drafts: draft checks 8.5 to 21.9 seconds (6),
  judged replies 4.2 to 19.1 seconds (7), summaries on send 6.5 to 9.7 seconds (3).
- A second model call costs tokens that are not counted, so a cost worked out from the activity
  log after this change is a lower limit.
- Faults seen in that run and then changed: the voice agent read the invite code aloud (it is no
  longer given the code; unit test and one voice run), the read-back sent with an approval still
  held an older read-out (unit test only), and written summaries showed dates as 2027-01-19 (none
  in 9 sample summaries of one typed deal in Hindi, Telugu and English, or in one Hindi deal by
  voice; the full eval was not re-run).
- A land sale, which needs the lawyer advice acknowledged, was tried three times by voice. In the
  first two the agent did not read the terms back; in the one where a yes was given, the Judge
  refused it and nothing was approved. After the prompt was reworded, one run read every term,
  gave the lawyer reasons first and did not ask for the acknowledgement. A plain yes was refused,
  the agent repeated the advice, and the acknowledgement saved the draft. It was not sent or sealed.

`npm run eval` covers the Judge, the dates in the Writer's summaries and the stand-in extraction.
It does not cover the voice agent's prompt.

## Known weaknesses

- The Judge asks more questions than a person would.
- Replies that wait for a check are slow on free keys, often 10 to 20 seconds, and now and then
  no model answers within 75 seconds. Nothing is saved then, and the person tries again.
- The written line for something spoken is an automatic transcript and can be wrong: in two runs a
  short Telugu yes was written in Latin letters as another language. The recording shows what was
  said. An accepted spoken yes is stored in the words the Judge heard (in the real runs the Judge's
  words were right where the transcript was wrong). Rejected answers, change requests, the brief
  for a lawyer that reads them, and the "Heard" lines under "What Gawah did" still use the
  transcript.
- A change request note is shown in the language it was spoken in, also on the other person's page.
  In the one run, the voice agent told it to them in their own language.
- A mumbled amount ("some thousand") was once written as 2000.
- The voice agent can get the read-back on a land deal wrong (see above). The guard held, but the
  person has to answer again. No land deal has been taken to a seal by voice. In an earlier run
  money already received was read back as being paid today.
- If a dropped call cannot resume, the new call repeats its opening and may check the draft again.

## Documents

- [Architecture](docs/ARCHITECTURE.md)
- [Deploy to Google Cloud](docs/DEPLOY.md)
- [What Gawah is, and what it is not](docs/LEGAL.md)

## Licence

Apache License 2.0. Copyright 2026 VKrishna04. See [LICENSE](LICENSE) and [NOTICE](NOTICE). The
logo files in `brand/` are covered by the same licence.

## Team

Komal Kumar Adimulam, Krishna GSVV and Teja Chalamalasetty.

More projects: https://vkrishna04.me/projects
