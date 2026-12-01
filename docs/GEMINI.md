# Gemini, Gems, and other models

Status: **run against the real service on 2026-12-01** (Node, 17 keys): model names confirmed in Google's model list, text, speech, transcribe and the Live session all worked. Not yet tried: the browser microphone and speaker path on a phone, and noisy rooms.

## What exists

- Gemini is the model Gawah is built on. For languages beyond the three with fixed text, it translates the English wording and speaks it, and the page labels that as machine-made.
- Gemini can already be the only provider: set `AI_PROVIDER=gemini` and `GEMINI_API_KEYS`. It then does speech to text, translation, summaries and spoken explanations. Everything else is rules.
- Providers sit behind one small interface in `src/providers.js` (`stt.transcribe`, `llm.translate`, `llm.summarize`, `llm.extraQuestions`, `tts.speak`). Another model is a new entry that returns the same shapes. Tests use stand-ins.

## Models in use

Chosen for the job, not for the brand. Prices are per the sources in `docs/MONETISATION.md`; third-party ones are marked there.

| Job | Model | Why | Status |
|---|---|---|---|
| Live voice with tools | `gemini-3.8-live` | Google's default low-latency voice model; calls functions | Run for real: tools, spoken read-back, save, handoff. First audio 1.2 to 2.8 s in three runs |
| Hear a recorded statement (auto language, code-switching) | `gemini-3.5-transcribe` (about $0.005 a minute) | Made for transcription; the `-live` variant only if we stream | Run for real through the Interactions API; the request shape we guessed was right. Hinglish speech came back correct |
| Speak the explanation | `gemini-3.8-flash-tts` (default today); `gemini-3.8-flash-lite-tts` is the cheaper option | Quality first for Hindi and Telugu; switch to Lite with `GEMINI_TTS_MODEL` if a listen test says it is as clear. Both price double on 1 Jan 2027 | Run for real. Instructions placed before the text are spoken aloud, so only the text is sent. Free tier: 10 requests per key per day, so keys rotate |
| Translate wording for languages without fixed text | `gemini-3.5-flash-lite` | Cheap; a rule rejects any translation that changes a number. `gemini-flash-latest` answered 503 "high demand" in real use | Run for real; kept the number |
| Speech to speech translation | `gemini-3.5-live-translate-preview` | Optional extra; it translates, it does not call tools | Not built |

`src/config.js` holds the model names; change them there. 13 of the machine-tier languages are listen-only: the transcribe model lists them but the speech table does not.

## Tools for any assistant (MCP)

`POST /mcp` serves Gawah's fixed rules as three tools: `read_terms`, `lawyer_check` and `say_amount` (`src/tools.js`). It holds no deals, people or keys, so it is safe to leave open. Gemini's SDKs can call a remote MCP server (an experimental feature, tools only), and so can other assistants, which is how a person on one assistant and a person on another can use the same rules. The same three tool definitions are what a Gemini Live session would be given as function declarations. Tested against a stand-in client only; not yet called by Gemini.

WebMCP (a page offering tools to the browser's own assistant) is a draft from the W3C Web Machine Learning group in a Chrome trial, and only Gemini in Chrome reads it so far. The API name has already changed between drafts. Worth adding later as an extra, not something to depend on.

## Gemini Live

Status: built (`src/live.js`, `src/live-agent.js`, `web/src/live.js`), covered by tests, and run against the real service from Node (see `docs/PS02_FIT.md` for what that showed). The browser microphone path is untried on a phone. What follows is the original plan.

Gemini's Live API takes a continuous audio stream over a WebSocket, speaks back, and can call functions. The plan, in order:

1. A small endpoint hands the browser a short-lived token, so no key reaches the page.
2. The page opens a Live session. Its system prompt says: read the `replies` returned by the tools exactly; never state an amount, a term or an approval yourself.
3. The model gets tools such as `say(text)`, `answer(item, value)`, `read_back()` and `approve()`. Each calls the same rules code the app already uses (`src/deal.js`). The tool result carries the fixed wording from `src/messages.js` and the model speaks it.
4. The rules still decide what is recorded. If the model mishears, the read-back catches it, as it does today.

Not decided: how a call with two people on one device identifies who is speaking, and the cost of long sessions.

## A Gem

A Gem is a saved set of instructions inside the Gemini app. As far as I could find, a Gem cannot be used with Gemini Live, and a Gem cannot call Gawah's rules or write to its ledger. So a Gem can be a front door that explains Gawah and links to it. It cannot be the product. A tighter integration means the Live API above, not a Gem.

## Two people, two different assistants

Today the two phones never talk to a model together. They talk to the Gawah server, which holds the deal. That is what makes an interoperable future possible: the server speaks plain JSON over HTTP (`/api/deals/...`), and a person using Gemini and a person using another assistant could both reach it, each through a tool call that wraps those endpoints. The record is the same whichever model heard the words.

Needed before that is real: a documented public API with a stable version, a way for a person to be identified without our own login (a link or a key), and a decision on whether tool access goes through MCP or plain HTTP. Not started.
