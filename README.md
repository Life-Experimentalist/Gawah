# Gawah (गवाह)

A witness for spoken deals. One person says a deal, the other hears it in their own language,
both approve it by voice, and a sealed record keeps the voices, the words and the terms.

Gawah is a witness, not a legal contract.

## A deal, start to finish

Ramesh runs a kirana shop and speaks Hindi. Meera speaks Telugu and takes stock from him on
credit.

1. Ramesh allows recording with a tap and says the deal. He can talk over Gawah and correct
   himself: not 40 days, 45.
2. Gawah asks about what is missing or unclear, then reads the terms back.
3. Ramesh says yes, sends it and shares the invite link with Meera.
4. Meera hears it in Telugu. She approves, or asks for a change, such as 60 days.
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

Gemini Live and Gemini Flash. Cloud Run, Firestore, Cloud Storage and Secret Manager. The Judge
and Writer can also run on Gemini Enterprise Agent Platform (formerly Vertex AI), and the actions
are an MCP server that Gemini Enterprise can register. The app is one TanStack Start service in
TypeScript with Kumo UI components.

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

## What has been run, and what has not

| Part | State on 5 December 2026 |
|---|---|
| Tests, typecheck | Pass on a laptop |
| Production build from a clean copy, installed from the lockfile, only its output run | Serves the page, `/healthz` answers with the deploy settings (made-up project), sign-up stays closed without an access code, MCP refuses a call without a token. On Windows, not in the container |
| Whole flow in a browser | Walked through with the scripted stand-in, at phone and desktop widths |
| Judge and Writer on real Gemini | Run on typed text, and once on synthesised speech (below) |
| Gemini Live voice agent | Run with typed input through the app's own server and voice client. Not yet with a real microphone |
| Firestore and Cloud Storage adapters | Tested against mocks only |
| Cloud Run deploy, Dockerfile, GitHub workflows | Written, not run. The deploy script was tried only against a stand-in for `gcloud` |
| Gemini Enterprise registration | Not done. The MCP server is tested locally |
| Push notifications | Not built. The page checks for updates |
| Hindi and Telugu interface text | Not reviewed |

## Measured

All of this is on free Gemini API keys, 4 and 5 December 2026. The samples are small and were
written by the team. Nothing here is a claim about real shop counters or human voices.

**31 written cases, typed text** (`eval/cases.json`, one full run, commit `befeb35`, default
model order). The amounts and dates fed to the Judge came from a stand-in used only by the eval,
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

**Gemini Live** (typed lines instead of speech): the session was listening 3 to 4.4 seconds after
opening, and the agent called `save_draft` about 1 second after the line. The Judge's check that
followed took 15 to 19 seconds, which is the slowest part of the flow today.

## Documents

- [Architecture](docs/ARCHITECTURE.md)
- [Deploy to Google Cloud](docs/DEPLOY.md)
- [What Gawah is, and what it is not](docs/LEGAL.md)

## Team

Komal Kumar Adimulam, Krishna GSVV and Teja Chalamalasetty.
