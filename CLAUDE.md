# CLAUDE.md: Gawah

A witness for spoken deals: one person says a deal, the other hears it in their own language,
both approve it by voice, and a sealed record keeps the voices, words and terms.
Read `README.md` and `docs/ARCHITECTURE.md` first.

## Prime directive: AI native, guarded

The AI does the understanding: conversation, extraction, questions, strictness, lawyer advice,
refusals, translation, summaries. Do not add keyword lists, regexes over speech, language packs
or hand-written decision tables. If the AI gets something wrong, improve the prompt, the schema
or the Judge, and add a case to `eval/cases.json`.

Reliability comes from checks, not from rules about language:

- Voice agent proposes, a separate Judge call verifies from the stored audio and words.
- Both people hear a read-back and approve.
- If the Judge fails or answers off-schema, nothing is saved.

## Integrity that must not break

- Nothing is recorded for a person before their own tap consent.
- Only the two people in a deal can read it or fetch its audio.
- A deal seals only when both approved the same terms hash.
- Sealed records are immutable. `LedgerRepo` is append only. A correction is a new deal.
- Money is whole rupees (integers).
- Every deal change goes through `dispatch` in `src/core/actions.ts`, from the page and from MCP.
- Never commit keys, `.env`, `data/`, `.secrets/`, `.dev.vars` or anything under `_handoff/`.
- Do not describe Gawah as a legal contract, and do not claim accuracy, savings or legal
  validity that has not been measured or reviewed.

## Code

- TypeScript, ESM, Node 24 or newer. One TanStack Start app (pages and API) with Kumo for UI.
- `src/core`, `src/ai`, `src/adapters`, `src/server` and `test` run directly under `node --test`
  with type stripping: relative imports ending in `.ts`, `import type` for types, no path aliases,
  no enums, namespaces or constructor parameter properties, no TSX.
- `src/core` imports no vendor and no framework code.
- Stateless server: nothing needed by a later request may live only in memory (the `memory`
  adapter is for tests and a laptop).
- Provider code takes an injected `fetch` and is tested against mocks. Say plainly in any report
  when something has not been run against the real service.
- Plain, specific, short copy. Hindi and Telugu interface text stays labelled as not reviewed.
- Few documents: `README.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOY.md`, `docs/LEGAL.md`.
  Update these instead of adding files.
- CI and deploy workflows run by hand only (`workflow_dispatch`).

## Commands

```bash
npm install
npm test            # node --test, no network
npm run typecheck
npm run dev         # http://localhost:3000, no keys needed (labelled fake AI)
npm run build && npm start
npm run eval        # real Gemini over eval/cases.json, needs keys, never in CI
```

Tests and typecheck must pass before a change is called done. Add a test with every behaviour change.
