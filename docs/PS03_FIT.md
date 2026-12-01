# Gawah against PS03: Customer & Frontline Voice Agents

An honest map of what the brief asks for, what Gawah does today, what is missing, and what we say about each.
Written for the team and for judges; nothing here claims a thing that does not run.

## The one-line fit

**Gawah is a frontline voice agent for the informal sector: a person speaks a deal in their own language, the agent restates it in the other person's language, checks it against fixed rules, and writes a sealed record. It stops and hands over to a human lawyer where the rules say so.**

The customer is a person with no legal vocabulary, who can be misled by the other side. The agent's job is to make sure they understand before they agree.

## Requirement by requirement

| PS03 asks for | Gawah today | Gap |
|---|---|---|
| Real-time Gemini Live voice-to-voice | Turn-based: record, transcribe, read back. Browser voices or Gemini TTS. | **Missing.** No streaming Live session yet. |
| Interruptions (barge-in) | Pressing the mic stops playback. Not voice barge-in. | **Missing** until the Live layer exists. |
| Code-switching | Transcribe is called with automatic language detection (Hindi/English mixes); 86 spoken-language options; fixed wording for en/hi/te. | Tested only against mocks. Not run on real Hinglish audio. |
| Grounding in org knowledge | The rules, checklist, lawyer triggers and number matcher are the knowledge base. Nothing is invented by a model. | Strong: this is the "less AI" design. Needs to be said as grounding, not as "no AI". |
| A real backend action | Sealed record in a hash-chained ledger (Durable Object SQLite on the live demo); evidence pack download. | Real and working. |
| Human handoff | Four lawyer levels: none, recommend, strong (warning plus checkbox), required (not recorded). Court, police and legal cases are not recorded. | Works. Needs a visible "talk to a person" path, not only a warning. |
| Visible latency | Not shown. | **Missing.** Add per-turn timings on screen. |
| ROI and unit economics | Not written down. | See below. |

## What we must not claim

- That Gawah is a Live voice agent today. It is a turn-based voice flow with rules deciding.
- That any provider has run against the real service. The Gemini providers are tested against mocks; the first real run is waiting for keys.
- That a record is a court certificate or legally valid. The evidence pack says it is not.
- Accuracy figures for speech recognition. Not measured.

## Plan to close the gaps (in order of value for the hackathon)

1. **Live layer.** The browser asks the server for a short-lived token, opens a Gemini Live session, and registers the same three tools the `/mcp` endpoint already exposes (`read_terms`, `lawyer_check`, `say_amount`) as function declarations. The model speaks only what the tools return. Barge-in comes with the Live session.
2. **Latency strip.** Show time to first audio and time per turn under each turn. Real numbers, measured in the browser.
3. **Handoff.** On `strong` or `required`, show a "Talk to a person" action with a prepared brief (the lawyer brief already exists in `src/lawyer.js`). No call is placed by the app.
4. **Real-audio test.** Hindi and Hinglish recordings through transcribe; publish the error rate we measure, whatever it is.

Until keys arrive, the demo runs scripted: prepared clips and the rules engine. It is labelled as a demo.

## Unit economics (assumptions, labelled)

Prices below are the published rates for the Gemini 3.8 TTS models. Through 31 December 2026 the rates are lower; from 1 January 2027 they double. The prices for `gemini-3.5-transcribe` and `gemini-3.5-live-translate-preview` were not found on a page we could read: check them before quoting.

| Model | Input per 1M text tokens | Output per 1M audio tokens (to 31 Dec 2026) | From 1 Jan 2027 |
|---|---|---|---|
| gemini-3.8-flash-tts | $0.50 | $9.00 | $18.00 |
| gemini-3.8-flash-lite-tts | $0.50 | $6.00 | $12.00 |

Assumptions to replace with measurements: one deal has one spoken explanation of about 40 seconds, and audio output is roughly 25 to 32 tokens per second. That is about 1,000 to 1,300 output tokens.

- Flash-Lite, to 31 Dec 2026: about $0.006 to $0.008 for the explanation, so under one rupee per deal for the voice.
- The same, from 1 Jan 2027: double.
- Rules, ledger and storage on the live demo cost nothing on the free Cloudflare plan.

Only the voice costs money, and only if the browser voice is not used. The comparison that matters is not a model cost: it is the cost of a dispute that was never written down.

**Not claimed:** any saving, any number of disputes avoided. We have not measured them.

## Sources

- Gemini 3.8 TTS rates and the January 2027 change: Google Cloud Text-to-Speech pricing page, https://cloud.google.com/text-to-speech/pricing
