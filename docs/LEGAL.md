# What Gawah is, and what it is not

Gawah keeps a record of what two people said and agreed. It is not a legal contract, it is not
legal advice, and it is not a registration of anything. No lawyer has reviewed this page, the
consent wording or the record format.

The same notice is shown to every visitor at `/legal` (English only), linked from the footer of
every screen. Keep the two in step.

## Consent and recordings

- Each person agrees to recording with a tap on their own phone before anything of theirs is
  recorded. No model can give that consent.
- The app says what happens before asking: voice and words are recorded and kept with the deal,
  only the two people can open them, and Google Gemini processes them to check the deal.

## What is kept

| Data | Where |
|---|---|
| Name, language, a hash of the phone's key | Firestore |
| Words said or typed, terms, approvals, activity log, sealed record | Firestore |
| Audio clips, with their SHA-256 | Cloud Storage (private bucket) |

Audio and words are sent to Gemini to converse, check and summarise. Which terms apply to that
processing depends on the key's plan. Under Google's unpaid Gemini API tier, submitted content
may be used to improve Google's products. Until a deployment uses a paid project and someone has
read those terms, use made-up data only.

## Who can see it

In the app, only the two people in a deal. Whoever runs the Google Cloud project can read the
database and the bucket. The MCP operator credential can only check the hash chain.

## What the record can show

- Sealed records are never updated or deleted by the app, and they form a SHA-256 hash chain, so
  an edit to a stored record shows up.
- The chain is not anchored outside the project. Someone who controls the database could rebuild
  all of it. It is not proof to an outsider by itself.
- Gawah does not check identity. A person is whoever holds that phone's key. The first person to
  use an invite becomes the other side.
- Whether, and how, a record or its audio can be used as evidence has not been reviewed.

## Where the AI can be wrong

Gemini can mishear, mistranslate, miss a term, or misjudge what needs a lawyer or must be
refused. The safeguards are a second model call that checks the first, a spoken read-back and two
separate approvals. They lower the risk and do not remove it. What has been measured so far is
listed in the [README](../README.md#measured), and it was measured on typed text and a little synthesised speech, never on a human voice.

The Hindi and Telugu interface text has not been reviewed by a native reviewer.

## Needed before real use

- Consent wording, notice, retention period and a way to ask for erasure, reviewed under the
  Digital Personal Data Protection Act 2023. Append-only records and a right to erasure pull
  against each other, and today nothing expires and the app has no delete.
- A legal view on what the sealed record may be called and relied on for.
- Review of when Gawah suggests a lawyer and when it refuses.
- Identity checks, if either side may later deny who they were.
