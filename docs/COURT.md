# Could this be evidence in court?

**Short answer:** it can help, and it cannot replace a lawyer or the formal requirements. Gawah makes a recording and the record around it easy to produce and easy to check. It does not decide whether a court accepts them.

This note is for a lawyer to read and correct. It is not legal advice and no lawyer has reviewed it. The long version, with every authority labelled VERIFIED, REPORTED or UNVERIFIED and a source table, is `docs/LEGAL_RESEARCH.md` (prepared 1 December 2026). Questions people ask, including the objections, are in `docs/QUESTIONS.md`.

## What Gawah keeps

- The recording, stored under the SHA-256 of its exact bytes, with the time and who made it.
- The words, as the app wrote them or as a person typed them.
- Both approvals, with times and, where given by voice, the recording.
- The questions asked, which were answered and which were skipped on purpose.
- The lawyer warning that was shown, and who confirmed it.
- A hash-chained ledger: each seal includes the one before, so changing an old record changes every later seal.

The two people can download an **evidence pack** (`/api/deals/:id/evidence`) listing all of it and how to check it. Anyone can run `node scripts/verify.js <data folder>` to recompute every seal and recording hash without trusting the app.

## The legal frame (India), as understood in December 2026

- **Oral agreements** are valid where no law requires writing (*Aloka Bose v Parmatma Devi*, (2009) 2 SCC 582). What an oral agreement lacks is proof. That is the gap Gawah addresses.
- **Electronic records:** the Bharatiya Sakshya Adhiniyam 2023 (BSA) section 63 replaced section 65B of the Evidence Act from 1 July 2024. A record is admitted with a certificate in the Schedule form. Part A is signed by the party and states a hash value. Part B is signed by an expert and also states the hash.
- **Who may sign Part B is not settled.** The Madras High Court (*R v B*, 30 October 2024) said only an examiner notified under section 79A of the IT Act may. In *Pune Bar Association v Union of India* (order of 22 May 2026) the Supreme Court upheld section 63(4), called a hash an electronic fingerprint, and said the Madras finding is not a binding precedent. It said another expert may sign if the court is satisfied, and left the wider question open. A Delhi High Court bench is reported (17 November 2026) to have read it as making section 79A notification not mandatory. Few notified examiners exist. Do not cite *Pune Bar* as having settled this.
- **Audio** needs relevance, identified voices, proven accuracy and no tampering (*R.M. Malkani*, 1973; *Ram Singh*, 1985; *Tukaram Dighole*, 2010). Courts treat voice identification as weak on its own (*Nilesh Dinkar Paradkar*, 2011).
- **No Indian decision was found** on an app-made, hash-chained or third-party-timestamped recording of an oral agreement, or on a cloned-voice or AI-translated exhibit.
- **Signatures:** a tap or a spoken "yes" is not an electronic signature under IT Act section 3A, which needs a technique in the Second Schedule such as Aadhaar eSign. So the BSA presumptions for electronic signatures and secure records do not apply. Acceptance can still be given electronically (IT Act section 10A). Gawah does not call itself an e-signature.
- **Land, wills and similar:** the IT Act First Schedule was narrowed in October 2022. The entry for contracts of sale or conveyance of immovable property was omitted. Trusts and wills remain excluded. Registration and stamp law still require a registered instrument for most property sales and gifts (Registration Act section 17), and a will needs two attesting witnesses (Succession Act section 63). A recording does none of this.
- **Cash loans:** loans or deposits of Rs 20,000 or more are meant to go through banking channels (Income-tax Act 2025, section 185, from 1 April 2026). The Supreme Court has held the debt itself can still be enforced and the breach attracts a penalty (*Sanjabij Tari v Kishore S. Borcar*, 2025 INSC 1158). State money-lending licence laws may apply to someone who lends repeatedly.
- **Privacy:** the Digital Personal Data Protection Act 2023 and Rules are notified. The core duties start on 13 May 2027, as reported. Until then the 2011 rules under IT Act section 43A remain. An append-only ledger conflicts with erasure only if personal data sits on it.

## The Madras High Court's concerns, and how Gawah differs

No Madras judgment about spoken-deal apps was found. The concerns below are about electronic evidence in general.

| Concern | How Gawah differs | What it does not solve |
|---|---|---|
| Only a notified examiner may certify Part B. | It does not rely on that. The pack gives the hash and a free verifier, so any expert the court accepts can check it quickly. | Someone with expertise still has to sign Part B if a dispute is contested. Gawah cannot sign it. |
| Few notified experts, slow examination. | The facts an expert needs are in one pack, and the check is a hash and a chain, not a forensic reconstruction. | If the court wants a notified examiner, the wait remains. |
| Electronic records can be tampered with. | Each recording is hashed when stored and each seal includes the one before. A changed byte is detectable. | The seal proves the file has not changed since sealing. It does not prove who spoke or that the audio was genuine when sealed. A cloned voice hashes as easily. |
| Identity of the speaker. | Both people are named, both consent, and a voice approval adds a second recording. | A phone key is not identity. Voice identification is for the court. |
| Evidence got by invading privacy (Madras, *R v B*). | Recording starts only after everyone consents. | The Supreme Court has taken a different line on admissibility of secret recordings (*Vibhor Garg v Neha*, 2025), as reported. |

## What a person still has to do

- Keep the original file and the original phone.
- Sign Part A themselves. Gawah supplies the hash, algorithm and times; only the person knows the device and how it is used.
- Arrange an expert for Part B if the matter is contested. That cost falls on the person bringing the evidence, at dispute time, not on Gawah.
- For land, a flat or a will, use a registered document drawn up by a lawyer.

## What we will not claim

Do not say: legally valid, court-approved, admissible, binding, a contract, an e-signature, tamper-proof, blockchain-certified, replaces a witness or a lawyer, DPDP compliant, or an accurate translation. Do not give any saving or success figure. The safe wording is: a consented recording with an integrity check, which may help show what was said, and which a court may or may not accept. A disclaimer in small print does not cure a misleading headline claim (Consumer Protection Act 2019, section 21).

## What would change this note

Re-check monthly: Part B rulings by High Courts, the section 79A examiner list, DPDP commencement and any shortening of its timeline, the Supreme Court's draft rules on AI in courts, and the status of the draft Banning of Unregulated Lending Activities Bill. The full re-check list is Part E of `docs/LEGAL_RESEARCH.md`.
