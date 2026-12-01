# How Gawah could make money

Short version: the people who need this most cannot pay, so someone else has to. None of this is tested with a buyer. These are options to talk through, with the costs we can actually source.

## Who pays

| Payer | Why they would | What they would pay for | Confidence |
|---|---|---|---|
| Lenders and platforms that work with informal borrowers (microfinance, chit funds, cooperatives, gig and labour platforms) | A spoken agreement in the borrower's language, with proof they understood it, reduces disputes | A small fee per sealed record, or a monthly fee per branch | Guess. Needs conversations with two or three real organisations. |
| Legal-aid bodies, NGOs, mediation centres | They already explain terms to people in their language | Free or grant-funded use, as the impact story | Plausible, low revenue |
| Developers (via the MCP tools and the API) | The rules and read-back are reusable | Metered API after a free tier | Speculative |
| Individuals | The deal is theirs | Free. Charging the person who has no paper is the wrong end. | Decision: stay free |

Suggested order: free for individuals, a per-record fee for organisations, grants for the rest.

## What a record costs us

Only the model parts cost money. Rules, ledger and hosting on the demo cost nothing on the free Cloudflare plan.

| Part | Rate | Source |
|---|---|---|
| Live voice, `gemini-3.8-live` | about $0.005 a minute of speech in, about $0.018 a minute out | third-party summaries of Google's price list; check Google's page |
| Spoken explanation, `gemini-3.8-flash-lite-tts` (the cheaper option; the default is `flash-tts` at $9, then $18) | $6 per 1M audio tokens to 31 Dec 2026, $12 from 1 Jan 2027 | Google Cloud pricing page, already in `docs/GEMINI.md` |
| Transcribe, `gemini-3.5-transcribe` | about $0.005 a minute | third-party; unconfirmed |
| Browser voice instead of a model voice | free | n/a |

A rough worked case, with assumptions: a 3-minute Live session where the person speaks about 2 minutes and the agent about 1 minute is about 2 x $0.005 + 1 x $0.018 = $0.028. Add one 40-second spoken explanation, about $0.008 at today's rate. So roughly $0.04 per deal, under four US cents. At an assumed ₹90 to the dollar that is about ₹3.50. The forum reports say Live bills accumulated audio on every turn, so real sessions may cost more than this arithmetic. Measure before quoting.

If a lender pays ₹10 to ₹20 a record, the model cost is well covered. That price is a guess, not a quote.

## What we do not claim

No savings, no disputes avoided, no adoption numbers. The pitch is a stated cost per record and a stated assumption about who pays, nothing more.

## What to find out first

1. Would a small lender or cooperative pay per record, and how much? Ask three.
2. Does a recorded, two-sided, read-back agreement change anything for them in a dispute? Ask a lawyer (`docs/ASK_A_LAWYER.md`).
3. What does a real Live session cost per deal? Run ten with a key and read the bill.

## Sources

- Gemini 3.8 Live rates: https://www.cekura.ai/blogs/gemini-live-api-pricing and https://aireiter.com/blog/gemini-3-8-live-api-pricing (third-party; not Google's own page).
- TTS rates: https://cloud.google.com/text-to-speech/pricing
