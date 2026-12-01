# Could this be evidence in court?

**Short answer:** it can help, and it cannot replace a lawyer or the formal requirements. Gawah makes a recording and the record around it easy to produce and easy to check. It does not decide whether a court accepts them.

This note is for a lawyer to read and correct. It was written from published sources, it is not legal advice, and a lawyer has not reviewed it. Citations should be checked before anyone relies on them.

## What Gawah keeps

- The recording, stored under the SHA-256 of its exact bytes, with the time and who made it.
- The words, as the app wrote them or as a person typed them.
- Both approvals, with times and, where given by voice, the recording.
- The questions asked, which were answered and which were skipped on purpose.
- The lawyer warning that was shown, and who confirmed it.
- A hash-chained ledger: each seal includes the one before, so changing an old record changes every later seal.

The two people can download an **evidence pack** (`/api/deals/:id/evidence`) listing all of it and how to check it, and anyone can run `node scripts/verify.js <data folder>` to recompute every seal and recording hash without trusting the app.

## The legal frame (India), as understood

- **Oral agreements** are generally valid under the Indian Contract Act, section 10. Many private contracts need no signature. What an oral agreement lacks is proof, which is the gap Gawah addresses.
- **Electronic records as evidence:** the Bharatiya Sakshya Adhiniyam, 2023 (BSA) section 63 replaced section 65B of the Evidence Act from 1 July 2024. An electronic record is admitted with a certificate in the form in the Schedule. Part A is signed by the person in charge of the device or system, and includes the hash value. Part B is signed by an expert.
- **Who may sign Part B** has been argued. A Madras High Court order (2024 SCC OnLine Mad 6084) took the view that only Examiners of Electronic Evidence notified under section 79A of the IT Act could. The Supreme Court (Pune Bar Association v Union of India, May 2026), as reported, upheld section 63(4), described the hash as an electronic fingerprint, and read the BSA to allow anyone with computer-science or cyber-forensics expertise to sign Part B, saying the Madras view is not binding. Check the judgment and any later development.
- The Madras High Court also observed that few experts were notified and directed the Ministry of Electronics and IT to notify more, and in another order said that a mere fear of tampering is not a good reason to refuse forensic examination.
- **Audio recordings** need the voices identified and the recording shown to be accurate and unaltered. Courts have declined to rely on recordings without the certificate or a voice sample.
- **Electronic signatures** (IT Act section 3A): Aadhaar eSign and a digital signature certificate are strong. A tap on "approve" is weaker. Gawah's approval is an approval inside Gawah, not an e-signature.
- **Excluded classes** under the IT Act's First Schedule include wills and contracts for the sale of immovable property. Property sale generally needs a registered instrument (Transfer of Property Act section 54). These two points are from general knowledge and were not checked against the statutes: a lawyer should confirm them.
- **Cash:** the Income Tax Act sections 269SS and 269ST restrict large cash loans and receipts. Courts have still allowed claims on cash loans in some cases.

## The objection from the Madras High Court, and how Gawah differs

I found no Madras High Court judgment about spoken-deal apps. The objections below are the ones the court has raised about electronic evidence in general.

| Objection | How Gawah differs | What it does not solve |
|---|---|---|
| Only a notified Examiner may certify Part B. | It does not rely on that. The pack gives the hash and a free verifier, so any qualified expert (or a notified one, if the court insists) can certify quickly and cheaply. | Someone with expertise still has to sign Part B if a dispute is contested. Gawah cannot sign it. |
| There are few notified experts and examination is slow. | The facts an expert needs are in one pack, and the check is a hash and a chain, not a forensic reconstruction. | If the court wants a notified Examiner, the wait remains. |
| Electronic records can be tampered with. | Each recording is hashed when stored, approvals are time-stamped, and each seal includes the one before. A changed byte is detectable. | The seal proves the file did not change after it was stored here. It does not prove the speech was true, or who spoke. |
| Identity of the speaker. | Both people are named in the record and both consent to recording. Approval by voice adds a second recording. | A phone key is not identity. Voice identification is a separate step for the court. |

## What a person still has to do

- Keep the original file and the original phone.
- Sign Part A themselves (Gawah can supply the hash, algorithm and times; only the person knows the device and how it is used).
- Pay for an expert to sign Part B if the matter is contested. The cost falls on the person bringing the evidence, at dispute time, not on Gawah.
- For land, a flat or a will, use a registered document drawn up by a lawyer. Gawah records the conversation and warns; it does not stand in for the document.

## What we will not claim

That Gawah's output is admissible, that it satisfies section 63, that it is legally binding, or that it needs no lawyer. Those are for a court and a lawyer. The most we say is that it makes the evidence easier to produce and easier to check.
