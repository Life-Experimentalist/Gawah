# Gawah against PS02: Voice-Driven Agentic Workflow Automation

What the brief asks, what runs today, what does not. Nothing here claims more than what runs.

## The fit in one line

A person speaks a deal in their own language. The agent restates it, checks it against fixed rules, reads it back, and writes a sealed record only after a spoken yes from both people. Where the rules say a lawyer is needed, it stops.

- **Target user and setting:** two people with a spoken deal (a loan between neighbours, a wage, a deposit, land), standing together, on phones, often with noise around them.
- **Friction:** the deal is said once and never written down. Later nobody agrees what was said.
- **Action path:** speech, rules (amount, terms, lawyer flag), spoken read-back, a plain yes, a sealed record in a hash-chained ledger, an explanation to the other person in their language, their approval, a confirmation back by voice.
- **Commercial viability:** see `docs/MONETISATION.md`.

## Requirement by requirement

| PS02 asks for | Status | Where |
|---|---|---|
| Native real-time voice, turn-taking, interruptions | **Run against the real Gemini Live service** (`gemini-3.8-live`, short-lived token, from Node). The browser microphone and speaker path has not been tried on a phone. Speaking over the agent stops it (handled in the code; the real service sent `interrupted` in one run). | `src/live.js`, `src/live-agent.js`, `web/src/live.js` |
| Spoken corrections | Built into the gate: a "no" or a changed amount cancels the pending read-back; nothing is saved. After sealing, a change is a new record that supersedes the old (`amend`). | `src/confirm.js`, `src/deal.js` |
| Indic and code-switched speech | Real run: a Hinglish sentence spoken in Latin letters was heard correctly by `gemini-3.5-transcribe` (amount and days intact), and the live model understood Hindi, Hinglish and English. 86 spoken-language options; the detected language shows with each statement, with English as the standard translation. No accuracy figure is claimed. | `src/providers.js`, `src/spoken.js` |
| Tool and API calling | Live: the agent calls `read_terms`, `lawyer_check` and `save_statement` (real run, all three). `read_terms` hands back the exact read-back sentence, built by rules with amounts as words. `say_amount` is on `/mcp` only. | `src/tools.js` |
| Multi-step orchestration | One spoken statement goes through: understand, check terms, check lawyer level, read back, confirm, save. Then explain to the other person, approve, seal. | `src/deal.js` |
| Decisions | Rules, by design. A model never decides a number, a term, an approval or a lawyer flag. | `CLAUDE.md` |
| Exceptions | Incomplete or low-confidence input is not used (noise gate: two retries, then type). Court, police and legal cases are refused as "required". Large cash loans and land get warnings. | `src/lawyer.js`, `src/checklist.js` |
| Human in the loop | The other party approves in their own language. On "required" the agent hands over to a person and saves nothing; the panel marks it. | `src/lawyer.js` |
| Transaction safety | Spoken read-back, plain yes, then save. Sealed records are never edited. | `src/confirm.js`, `src/records.js` |
| Workflow visibility | The Live panel lists every tool call with its time, each interruption, and each handoff. The ledger page lists sealed records. | `web/src/LivePanel.jsx` |
| Visible latency | Last reply and median reply time, in milliseconds. Measured in three real runs from the end of the person's speech to the first audio back: 1.2 to 2.8 seconds, including the tool round trip. That is not sub-second, and we do not claim it is. | `web/src/LivePanel.jsx` |
| Acoustic resilience | The read-back and the gate catch a mishearing (a garbled yes was refused in a real run). Not tested with real background noise. | n/a |
| Bonus: content for other audiences | The explanation is produced in the other person's language, and there is an evidence PDF. | `src/deal.js` |

## What the demo is, and is not

The public demo at gawah.vkrishna04.me runs without keys. Its voice lines are prepared clips marked "demo"; the rules, approvals and ledger are real. Live voice is off there so nobody spends the owner's keys.

## What the real Gemini runs showed (2026-12-01)

Run from Node with real keys, the same agent code as the app:

- **Works:** token and model lock, session setup, hearing spoken Hinglish, `read_terms`, a spoken Hindi read-back ("मैंने सुना: उधार पचास हज़ार रुपये, साठ दिन में। क्या यह सही है?"), a spoken yes, `lawyer_check`, `save_statement`, and a spoken confirmation. Three of three runs saved after a read-back and a yes.
- **Exception path:** a court-and-police sentence made the rules return "required"; the agent logged a handoff, told the person to get a lawyer or the court, and saved nothing.
- **Found and fixed:** the model sometimes ended a turn after tool calls with no speech, and the old gate counted that as a read-back. The gate now needs real speech, and the read-back sentence comes inside `read_terms` so the model reads it out and does not compose it. Another bug: the speech model read an instruction in front of the text aloud (the same sentence took 13 to 20 seconds with it and about 5 without). Speech now gets the bare text.
- **Not checked:** the microphone and speaker code in a browser on a real phone; noise; more than a handful of runs. The `say_amount` tool was dropped from the live session because it made the model chain silent calls.

## What we must not claim

- That it works on a phone in a noisy room. Not tried.
- Accuracy for any language. Not measured.
- That a record is a contract or legally valid. It is not.
- Any saving or ROI figure. None measured.

## What would be shown to judges, in order

1. Open the demo page, take the tour, press Play on the loan story.
2. With a key: press "Talk live", say a deal in Hindi mixed with English, interrupt once, correct the amount, watch the read-back, say yes.
3. Show the lawyer warning on the land story, and the "needs a person" handoff on a court case.
4. Show the ledger and the latency numbers.
