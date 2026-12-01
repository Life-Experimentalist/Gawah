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
| Native real-time voice, turn-taking, interruptions | **Built, not yet run against the real Gemini service.** "Talk live" opens a Gemini Live session (`gemini-3.8-live`) with a short-lived token. Speaking over the agent stops it. | `src/live.js`, `src/live-agent.js`, `web/src/live.js` |
| Spoken corrections | Built into the gate: a "no" or a changed amount cancels the pending read-back; nothing is saved. After sealing, a change is a new record that supersedes the old (`amend`). | `src/confirm.js`, `src/deal.js` |
| Indic and code-switched speech | Transcribe is asked for automatic language detection; 86 spoken-language options. Detected language shows with each statement, with English as the standard translation. **Not measured on real Hindi or Hinglish audio.** | `src/providers.js`, `src/spoken.js` |
| Tool and API calling | The Live agent calls three tools into the rules: `read_terms`, `lawyer_check`, `say_amount`, plus `save_statement`. The same three are served over MCP at `POST /mcp`. | `src/tools.js` |
| Multi-step orchestration | One spoken statement goes through: understand, check terms, check lawyer level, read back, confirm, save. Then explain to the other person, approve, seal. | `src/deal.js` |
| Decisions | Rules, by design. A model never decides a number, a term, an approval or a lawyer flag. | `CLAUDE.md` |
| Exceptions | Incomplete or low-confidence input is not used (noise gate: two retries, then type). Court, police and legal cases are refused as "required". Large cash loans and land get warnings. | `src/lawyer.js`, `src/checklist.js` |
| Human in the loop | The other party approves in their own language. On "required" the agent hands over to a person and saves nothing; the panel marks it. | `src/lawyer.js` |
| Transaction safety | Spoken read-back, plain yes, then save. Sealed records are never edited. | `src/confirm.js`, `src/records.js` |
| Workflow visibility | The Live panel lists every tool call with its time, each interruption, and each handoff. The ledger page lists sealed records. | `web/src/LivePanel.jsx` |
| Visible latency | Last reply and median reply time, in milliseconds, measured in the browser. | `web/src/LivePanel.jsx` |
| Acoustic resilience | Only the noise gate and the read-back. **Not tested with real noise.** | n/a |
| Bonus: content for other audiences | The explanation is produced in the other person's language, and there is an evidence PDF. | `src/deal.js` |

## What the demo is, and is not

The public demo at gawah.vkrishna04.me runs without keys. Its voice lines are prepared clips marked "demo"; the rules, approvals and ledger are real. The Live layer needs a Gemini key and has not been run against the real service by us. Its message shapes follow Google's published Live API pages, and some nesting is inferred. The first run with a real key may need small fixes.

## What we must not claim

- That the Live layer works end to end. It is tested against stand-ins only.
- Accuracy for any language. Not measured.
- That a record is a contract or legally valid. It is not.
- Any saving or ROI figure. None measured.

## What would be shown to judges, in order

1. Open the demo page, take the tour, press Play on the loan story.
2. With a key: press "Talk live", say a deal in Hindi mixed with English, interrupt once, correct the amount, watch the read-back, say yes.
3. Show the lawyer warning on the land story, and the "needs a person" handoff on a court case.
4. Show the ledger and the latency numbers.
