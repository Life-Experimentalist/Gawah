# Questions people ask

Plain answers, including the unwelcome ones. Where a legal point is involved, the authority and its confidence label are in `docs/LEGAL_RESEARCH.md`. None of this is legal advice.

## About the idea

**Is this a contract?**
No. Two people made an agreement out loud. Gawah keeps what was said and what each person approved. Whether that agreement is enforceable is decided by law, not by the app.

**Will a court accept it?**
Nobody can promise that, and we do not. A court may admit a recording with the right certificate and may give it weight, or may not. No Indian decision was found on an app-made, hash-chained recording. The honest claim is that it makes the evidence easier to produce and easier to check.

**Who is it for?**
People who deal in cash and words: daily-wage work, small loans, deposits, shared costs, and who are not served by contract software.

**Why not WhatsApp voice notes?**
They also work as evidence. Gawah adds things a voice note does not: a read-back in the other person's language, two separate approvals, a list of questions asked and skipped, and a record sealed so later changes are visible. Whether that is worth a new app is for people to judge. It has not been tested with users.

## About AI

**You say "less AI", yet this is an AI voice project. Isn't that a contradiction?**
It reads that way, and the old wording was poor. The accurate version: a model does the part only a model can do (hearing, translating, speaking), and fixed rules do the part that has to be reproducible (every number, term, question, approval, lawyer flag, and the seal). Rules are tested and give the same answer every time. A model deciding those things could be wrong without anyone noticing, and could not be shown to a court as a repeatable process.

**Why Gemini?**
Gemini is the first provider because it covers speech in and out and many languages in one service, and it has a Live API for real-time voice. The provider can be swapped (`AI_PROVIDER`). Status: the Gemini code has been run against the real service from a test script (speech out and back, translation, a Live session). It has not been tried on a phone in a noisy room, and no accuracy has been measured.

**Can two people use Gemini Live directly instead of this app?**
Not today. Gems cannot be used with Gemini Live. The Live API supports a custom app that calls our rules as tools and reads the rules' own text out. That layer is designed in `docs/GEMINI.md` and not built.

**Can one person use Gemini and the other another assistant?**
Possible later if both sides speak the same record format through the API. Not built.

**Can the translation be wrong?**
Yes. That is why the original audio is the record, the translation is labelled as machine output, and the other person approves the terms, not a transcript. Accuracy has not been measured. For languages without reviewed fixed wording, a rule rejects any translation that changes a number.

**Which languages?**
English, Hindi and Telugu have fixed wording written by us. A native speaker has not yet reviewed Hindi or Telugu. Other languages that the model supports can be used with machine-made wording, labelled as such. Numbers are always checked by rules, not by the model.

## Legal objections, and the answers

**"The certificate is the problem. Without it the record is excluded."**
Correct today. Section 63 of the BSA needs a certificate each time. Gawah gives Part A its hash and facts. Part B still needs an expert whom the court accepts. Gawah does not remove that step.

**"Who may sign Part B?"**
Unsettled. Madras said only a notified examiner. The Supreme Court (May 2026) said that view is not binding and left the question open. A Delhi bench reportedly read it more widely. Re-check before relying on any of it.

**"A hash proves nothing about who spoke."**
True. It shows the file has not changed since sealing. It does not show who spoke or that the audio was real when sealed. Identity rests on the parties and voice comparison.

**"Voices can be cloned."**
True, and no Indian ruling was found. Two devices, live approval and immediate sealing make fabrication harder, not impossible.

**"You are practising law."**
Gawah gives no opinion on rights and drafts no instrument; it refers people to a lawyer. But substance decides (*A.K. Balaji*), and the lawyer brief is the weakest point. It should be read by counsel.

**"You are helping unlicensed lending and large cash loans."**
The app does not lend. A cash loan of Rs 20,000 or more breaches the tax rule, but the debt can still be enforced (*Sanjabij Tari*). The app should warn at that amount and on repeat lending. That warning is not built yet.

**"An immutable ledger breaches the right to erasure."**
Only if personal data is on it. The plan is hashes on the ledger and audio kept separately where it can be deleted, with deletion itself recorded. The law on this is untested and the retention period is not decided.

**"Poor or unlettered users will think this is a contract."**
A real risk. A disclaimer cannot cure a misleading impression. The spoken text has to say plainly what the record is not, and it has not been tested with real users.

**"Who certifies in ten years if the team is gone?"**
Anyone can recompute the hashes with the open verifier, but a certificate needs a person. Unsolved.

**"Is sending audio to a model a privacy problem?"**
It is a transfer to a third-party processor, possibly abroad. It needs clear notice and consent. This is a question for counsel.

## Arguments in favour, in short

- Oral agreements are valid where no law requires writing (*Aloka Bose*).
- A contract is not invalid because acceptance was electronic (IT Act section 10A).
- Electronic records and recordings are admissible in principle (BSA sections 2, 57, 61). Recording with everyone's consent is the stronger case.
- Several of the older judgments' tests are met by the design: both speakers state their names, the recording is made at the time, custody is fixed by a hash, and the terms are read back and approved.
- The Supreme Court has said a hash is an electronic fingerprint.
- Even a cash debt above the tax limit stays enforceable (*Sanjabij Tari*).
- Where proof is light, as in family courts, mediation and settlement, a clear record of what was agreed is useful even if never filed.
- Other legal systems direct courts not to refuse electronic evidence just because it is electronic. This shows a direction, not a rule here.

## Cost, support and running it

**Does it cost anything to run?**
The public demo runs on a free Cloudflare plan with fixed clips and spends no keys. A live version with a real model costs money per use. No paid plan is in use. Phone calls or SMS for feature phones would also cost money through a telecom provider.

**Does it need a security team?**
It needs less than a typical app, because there is no login, no accounts and little stored. That also limits what it can do. Any public use with real voices needs a login or a private link first.

**Can it work on a basic phone?**
Not yet. A feature-phone version would use a phone call or SMS through a provider, which brings cost and its own rules. It is on the roadmap, not built (`docs/PLATFORMS.md`).

## Questions for a lawyer

Short first-meeting list: `docs/ASK_A_LAWYER.md`. The full list:

1. Who signs Part A for a Gawah record: each party, the operator, or both?
2. Is a certificate needed when the original phone is produced and its owner testifies?
3. After *Pune Bar* and the Delhi order, what will a trial court in Tamil Nadu or Telangana accept for Part B?
4. Is the record an instrument chargeable to stamp duty, and does it trigger BSA sections 94-95?
5. Is the operator a Data Fiduciary, a Processor, or neither if data stays on the two phones? Is a hash personal data?
6. Does sending audio to Gemini need separate notice and consent?
7. Is a voice recording sensitive personal data under the 2011 rules until May 2027?
8. Does the lawyer brief or the flag logic amount to practice of law?
9. Should the app refuse or warn on cash loans of Rs 20,000 or more, and on repeat lenders?
10. Is Gawah an intermediary under the IT Act and the 2026 synthetic-content rules?
11. What age check is enough to refuse minors?
12. How is spoken consent from someone who cannot read shown to be informed?
13. Can a spoken, recorded acknowledgment ever satisfy the limitation rule that needs a signed writing?
14. If recordings are kept in a free-tier cloud bucket located in the United States, is that acceptable for voices of people in India, and what must the person be told?
