# Architecture

Gawah is a witness for spoken deals. One person says a deal, the other hears it in their own
language, both approve it by voice, and the words, voices and terms are sealed together.
It is a witness, not a legal contract.

## Who does what

The AI does the understanding. It converses, works out the terms, decides what to ask,
how careful to be, whether a lawyer should be suggested and whether a request must be refused.
There are no language rules or keyword lists in the code.

A single model should not both propose a deal and vouch for it, so there are two:

| Part | Model | Job |
|---|---|---|
| Voice agent | Gemini Live (native audio) | Listens, asks, reads back, speaks in each person's language, calls actions |
| Judge | Gemini (structured output, temperature 0) | Checks a draft against what was said, and checks that a reply is a clear yes, from the stored audio |
| Writer | Gemini | Per-language summaries and the lawyer brief |

A model check can still be wrong. The safety net is the spoken read-back and the two approvals.

The code only guards integrity, and no model can switch these off:

1. Nothing is recorded for a person before that person agrees to recording.
2. Only the two people in a deal can read it or play its audio.
3. A deal is sealed only when both people approved the same terms (matched by hash).
4. Sealed records are never updated or deleted. They form a SHA-256 hash chain. A correction is a new deal that points at the old one.
5. Money is whole rupees, and the shape of every action is validated.
6. If the Judge is unreachable or answers badly, nothing is saved (fail closed). Tap approval still works, because a tap needs no interpretation.

## Shape

```
Phone (TanStack Start page, Kumo)
  │  audio both ways, directly, with a one-use token
  ├───────────────► Gemini Live
  │  function calls and clips
  ▼
Cloud Run (the same TanStack Start server, stateless)
  /api/*  and  /mcp   ──► one action dispatcher
        ├─ Judge and Writer (Gemini)
        ├─ Firestore: people, deals, activity, sealed ledger
        ├─ Cloud Storage: audio clips
        └─ Notifier (polling today, Firebase Cloud Messaging later)
```

No request depends on memory left by an earlier one, so instances can scale to zero.

## Code layout

| Path | Holds |
|---|---|
| `src/core` | Types, ports, actions, ledger. No vendor code |
| `src/ai` | Prompts, schemas, Gemini client, Live setup and tokens, labelled fake |
| `src/adapters` | `memory` (tests, laptop) and `google` (Firestore, Cloud Storage) |
| `src/server` | Config, wiring, HTTP handlers as `Request -> Response`, auth, MCP |
| `src/routes`, `src/client` | Pages, UI (`client/ui`), browser audio and the Live session (`client/live`) |
| `eval`, `scripts/eval.ts` | Cases run against real Gemini by hand |

Moving to another host means a new adapter folder and a build preset. `src/core` does not change.

## Models and settings

The Judge and Writer default to `gemini-3.8-flash`, with `gemini-3.5-flash` as a backup. If a
model has not answered after 6 seconds, the next one is asked as well and the first well-formed
answer wins. A model that was unavailable or overtaken is rested for a minute, and a key that is
out of quota is swapped for the next. A badly formed or blocked answer is retried at most once and
never passed to another model. The extra call costs tokens that the activity log does not count.
The voice agent is `gemini-4-live` on the Gemini API and `gemini-3.8-live` on Vertex. Which AI and store are
used, and every other setting, comes from the environment (`.env.example`). With nothing set, a
laptop run uses a memory store and a scripted stand-in that the page labels as fake.

## Actions

Every change to a deal goes through `dispatch(principal, name, args)` in `src/core/actions.ts`.
The browser (relaying the voice agent, or a button) and MCP clients use the same function.

| Action | Who | Effect |
|---|---|---|
| `get_deal` | either person | Current deal, as that person may see it |
| `save_draft` | initiator | Two steps, below. A change asked by the other person comes back to the initiator |
| `send_to_other` | the approver of the current draft | Writes summaries in both languages, notifies the other person |
| `record_approval` | the other person | Verifies the yes; seals when both have approved |
| `request_change` | either person, before sealing | Clears approvals and hands the deal back |
| `withdraw` | initiator, before the other approves | Ends the deal |
| `lawyer_brief` | either person | Writer produces a brief from the record |
| `start_amendment` | either person, after sealing | New deal that supersedes the sealed one |
| `add_statement` | either person, from the phone | Stores what that person said or typed, with the clip, before it is judged. Spoken text is the phone's running transcript, which can be wrong; when a spoken yes is accepted, the words the Judge heard in the recording replace it |
| `log_step` | either person | Reply time and token use measured on the phone |

Consent to record is given only by the person with a tap (`POST /api/deals/:id/consent`).
It is deliberately not an action a model can call.

### `save_draft`

1. `{ deal_id, terms }`: the Judge reads the terms against the stored statements and audio.
   - Something not allowed: `refused`, with the reason. Nothing is saved.
   - Something missing, unclear or not said: `needs_work`, with what to ask.
   - Otherwise: `read_back`, with `terms_hash`, how careful the deal is, any lawyer advice, and whether it looks like an earlier deal.
2. `{ deal_id, terms, terms_hash, reply }` after the read-back: the reply is a voice clip, typed text or a tap.
   A voice or typed reply goes to the Judge. Only a clear yes saves a new version with that person's approval.

Results are `{ ok: true, ... }` or `{ ok: false, code, message, ... }`, so the voice agent can
read the reason and carry on. Codes: `needs_work`, `refused`, `not_a_yes`, `stale_terms`,
`lawyer_not_acknowledged`, `no_consent`, `wrong_state`, `invalid`, `forbidden`, `not_found`,
`ai_unavailable`, `conflict`.

## States

`drafting` → (`save_draft` yes) approved by one → (`send_to_other`) `sent` →
(`record_approval` yes) `sealed`. `request_change` goes back to `drafting`. `withdraw` goes to
`withdrawn`.

## Activity log and measurements

The server writes an entry for every action, with how long it took, whether a person or the
agent did it, and which model was used. The phone adds the voice reply time and token use with
`log_step`. The deal page shows the log, where a person stepped in, and the model cost
estimated from the measured tokens. Nothing on screen is a target or a made-up number.

## Access

- People: `Authorization: Bearer <id>.<key>`. The server keeps only a hash of the key.
- Sign-up is open: no access code is checked. `ACCESS_CODE` is still read from the environment but gates nothing.
- `/mcp` accepts a person's token, a Google OAuth token for an allowed email mapped to a person
  (both act as that person), or an operator credential (`MCP_TOKEN`, or an allowed email with no
  person) which can only check the ledger.
- MCP can never approve for a person: `record_approval` is not offered, and `save_draft` over MCP
  only checks a draft.
- Gemini keys stay on the server. The phone gets a one-use Live token.

## Installable app, search and print

- The site is an installable web app: `public/manifest.webmanifest`, icons (any and maskable), and
  `public/sw.js`. The service worker caches only the app's own built files and icons. It never
  caches `/api`, `/mcp`, `/health`, `/d/` or `/join/`, and page navigations always go to the
  network, with `public/offline.html` shown when there is none. A new version is applied only when
  the person taps Reload. It registers in production builds only.
- Search and link previews: public pages (`/`, `/legal`) carry a canonical address, Open Graph and
  Twitter tags and JSON-LD (`src/client/site.ts`). Deals and invites are `noindex` and disallowed in
  `public/robots.txt`. Pages are rendered in the browser, so crawlers rely on these tags and the
  `noscript` text; none of this has been measured against a search engine.
- The printed record (`RecordSheet`) is the browser's Save as PDF, so Hindi and Telugu render with the
  phone's own fonts. It is styled by the print block at the end of `app.css`.

## Screen sizes

The phone layout is the base. `src/styles/app.css` ends with the size tiers, which only change two
variables (`--measure`, the page width, and `--gutter`, the side padding) plus a few columns:

- under 22.5rem (foldable cover screens): tighter padding and cover.
- 40rem to 60rem (tablets, unfolded foldables in portrait): a centred 46rem page, two columns on Home.
- 60rem and up (laptops): two column deal page. 90rem and up: wider page.
- under 32rem tall (phone held sideways): shorter cover, dock and captions.
- two screens side by side (`horizontal-viewport-segments: 2`): columns take one screen each, the
  step track skips the hinge, the voice dock sits in the first screen.
- two screens stacked (`vertical-viewport-segments: 2`): the dock takes the lower screen.

Checked in Chromium with emulated viewports and its display feature emulation (nothing sits under
the hinge). Not yet checked on real foldables, tablets or a real phone dock.

## Status

See `README.md` for what has been run against real Google services and what has only been
tested against mocks.
