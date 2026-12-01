# Why use Gawah

Two people agree something out loud: a loan between neighbours, a day rate, a deposit. Later they remember it differently. Gawah is for that gap.

It does four things and tries to do them plainly.

1. **It keeps what was said.** With everyone's consent, the recording and the words are stored. Each recording is named by its SHA-256, so a changed file is detectable.
2. **It reads the deal back in each person's own language.** The second person hears the terms before approving, and is told what was left out on purpose.
3. **It needs two approvals.** Sending is the first person's approval. The second person's tap or spoken yes is the second. Only then is the deal sealed.
4. **It cannot be quietly edited.** A sealed record is never changed. A change is a new version, and the old one stays.

## Where a model is used, and where it is not

A model hears and speaks. Rules decide.

- **Models do what only a model can:** turn speech into text, translate, summarise, read aloud. Gemini is the first provider; Wispr and Claude are optional; the provider can be swapped (`AI_PROVIDER`, `src/providers.js`). Anything a model produces is labelled on the screen.
- **Rules do what must be reproducible:** every number and term, which questions are asked, whether a lawyer is needed, who has approved, and when it is sealed. Two people (or a court) can run the same words through the same rules and get the same result. A model that decided these things could not give that guarantee, and could be wrong without anyone noticing.

This is a design choice, not a wish for less AI. For a voice product the AI part is large: listening in a noisy room, in a mix of languages, and speaking back clearly. The rules part is small on purpose, because it is the part people have to trust.

## Who it is for

People who deal in cash and words: daily-wage work, small loans, deposits, shared costs. They are usually not served by contract software, and a paper contract is often not on the table.

## What it does not do

- It is not a contract, and it is not a legal opinion.
- It does not make a sale of land, a flat or a will valid. It records what was said, warns strongly, and prepares a brief for a lawyer.
- It does not prove who was speaking. See `docs/COURT.md`.
- It does not check anyone's identity. A phone holds a key; that is not the same thing.

## What is not finished

See "Known limits" in `README.md`. In short: the Gemini speech and AI parts have been run against the real service from a test script, but not on a phone in a noisy room, and no accuracy has been measured; the Hindi and Telugu wording has not been read by a native speaker; there is no login.
