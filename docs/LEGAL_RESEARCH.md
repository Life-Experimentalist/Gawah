# Gawah: legal position in India (research note, for counsel)

**This is research for counsel to check line by line. It is not legal advice.** Prepared 1 December 2026. The product is a prototype with no deployment.

Confidence labels: **VERIFIED** = primary text or judgment read in this session. **REPORTED** = secondary source only. **UNVERIFIED** = not confirmed in this session (often well-known law stated from general knowledge; check before relying). Source numbers `[S#]` refer to the table in Part D.

## 0. Corrections to the brief (read first)

| Point in the brief | What was found | Label |
|---|---|---|
| "SC decided in May 2026 that Part B can be signed by any person with computer-science / cyber-forensics expertise" | Partly wrong. *Pune Bar Association v Union of India*, WP(C) 599/2026, order of 22 May 2026 (Surya Kant CJI, Bagchi, Pancholi JJ), upheld s.63(4) and said the Madras finding is not a binding precedent. It said such a person "may sign" if the court is satisfied on "unimpeachable material", but it declined to admit the petition, gave no conclusive opinion and kept the question of law open. It is a short order disposing of the petition, not a full reasoned judgment. | VERIFIED [S1][S2] |
| Three separate Madras HC orders (R v B; MeitY per-district direction; tampering order) | Two orders, not three. The MeitY direction is in *R v B* itself. Experts "in each district" was called advisable, not ordered. The tampering order is a different case (*CJ Christopher Signi*). | VERIFIED / REPORTED [S3][S5] |
| IT Act First Schedule has five entries including "contract for sale or conveyance of immovable property" | Out of date. Notification S.O. 4720(E) (signed 26 Sep 2022, gazetted 4 Oct 2022) omitted entry 5 and narrowed entries 1 and 2. Trusts and wills remain excluded. Registration and stamp law still govern land deals. | VERIFIED [S9][S10] |
| "Telegraph Act s.5 / interception rules" | The Telecommunications Act 2023 and 2024 interception rules now cover this ground; commencement of each section not checked. | REPORTED [S30] |
| "BULA Bill 2024" | Only a draft Bill (DFS, 13 Dec 2024) was found. No enactment or introduction confirmed. | REPORTED / UNVERIFIED [S24] |
| "Sections 269SS/269ST/269T" | From 1 April 2026 the Income-tax Act 2025 applies: ss.185, 186, 188 (penalties ss.450, 451, 453). | VERIFIED (s.185) / REPORTED (mapping) [S21][S22] |
| "s.85A-type presumptions" | BSA equivalents are ss.85, 86, 87, 90, 93. They attach to electronic or digital signatures and "secure" records, which Gawah does not use. | VERIFIED [S7] |

---

## A. Legal objections and risks (against)

### A1. Admissibility: the s.63 certificate is the main obstacle

| # | Proposition | Authority | Label |
|---|---|---|---|
| A1.1 | An electronic record is admissible "subject to section 63". Each time it is filed it needs a certificate identifying the record, the device and the s.63(2) conditions. | BSA ss.61, 62, 63(1)-(4) | VERIFIED [S6] |
| A1.2 | The Schedule certificate has Part A (party) and Part B (expert), each stating a hash value (SHA1, SHA256, MD5 or other) with a hash report. | BSA Schedule | VERIFIED [S7] |
| A1.3 | Who may sign Part B is unsettled. Madras HC: only a s.79A-notified examiner. SC: that view is not binding; other experts may sign if the court is satisfied; question left open. | *R v B*, CRP(MD) 2362/2024, 30 Oct 2024, G.R. Swaminathan J, 2024 SCC OnLine Mad 6084; *Pune Bar Association* | VERIFIED [S1][S3] |
| A1.4 | Delhi HC (DB, Prathiba Singh and Dinesh Bhatt JJ, 17 Nov 2026, *Management Committee of NPSC CGHS v Registrar of Cooperative Societies*, WP(C) 14951/2026) read *Pune Bar* as meaning s.79A notification is not mandatory; a university professor signed. | Secondary report only | REPORTED [S4] |
| A1.5 | Few s.79A examiners exist. Six more were notified on 9 July 2026; none reported in Tamil Nadu. | MeitY notifications as reported | REPORTED [S11] |
| A1.6 | Without the certificate the record is excluded, and oral evidence cannot fill the gap (old s.65B line). Patna HC applied this to WhatsApp messages on 10 Aug 2026. | *Jyoti Rani v Nishant Kumar*, Misc Appeal 32/2024; *Arjun Panditrao Khotkar v Kailash Kushanrao Gorantyal*, (2020) 7 SCC 1, 2020 INSC 453; *Anvar P.V. v P.K. Basheer*, (2014) 10 SCC 473 | REPORTED [S12] (Arjun and Anvar not re-read; see D) |
| A1.7 | *Shafhi Mohammad v State of HP* (2018), which relaxed the certificate, was overruled by *Arjun Panditrao*. | Same | UNVERIFIED (general knowledge) |
| A1.8 | s.63(2) speaks of a device in "regular use" by a person with lawful control. Whether that is the user's phone, Gawah's server, or Google's model service is untested. If the audio sits on a server, the operator may have to sign Part A, which conflicts with the "zero ongoing cost, no maintained people" aim. | BSA s.63(2)-(4) | VERIFIED text; application is opinion |

Practical effect: a neighbour's Rs 5,000 loan would need a party certificate and, on the stricter view, an expert's Part B. The cost may exceed the claim.

### A2. Audio: strict judge-made tests, and voice identification is weak evidence

| # | Proposition | Authority | Label |
|---|---|---|---|
| A2.1 | A recorded conversation needs relevance, identified voices and proven accuracy with tampering ruled out. | *R.M. Malkani v State of Maharashtra*, (1973) 1 SCC 471, 22 Sep 1972 | VERIFIED [S13] |
| A2.2 | Six conditions, including safe custody of the recording and clear audibility; "very strict proof" if the maker denies the voice. | *Ram Singh v Col. Ram Singh*, 1985 Supp SCC 611, 7 Aug 1985 | VERIFIED [S14] |
| A2.3 | Audio and video are easily edited, so proof of authenticity must be "more stringent" than for other documents. Cassette rejected. | *Tukaram S. Dighole v Manikrao Shivaji Kokate*, (2010) 4 SCC 329, 5 Feb 2010 | VERIFIED [S15] |
| A2.4 | Voice identification called "at best suspect"; a recording corroborates and is not substantive proof alone (criminal case). | *Nilesh Dinkar Paradkar v State of Maharashtra*, 9 Mar 2011 | VERIFIED [S16] |
| A2.5 | Tape records are "documents". | *Ziyauddin Burhanuddin Bukhari v Brijmohan Ramdass Mehra*, AIR 1975 SC 1788, as cited in *Tukaram* and Kerala HC | REPORTED via later judgments [S15][S17] |

A hash proves a file has not changed since hashing. It does not prove who spoke, that the speaker was free and sober, or that the audio was genuine when hashed. A cloned voice can be hashed as easily as a real one.

### A3. No authority on app-generated or hash-chained recordings

- **None found**: no Indian decision (Madras HC included) on app-generated, blockchain, hash-chain or third-party-timestamped recordings as proof of an oral agreement. UNVERIFIED negative (search-based).
- The SC's only relevant statement is general: a hash is "synonymous with an electronic fingerprint" (*Pune Bar*, para 4). VERIFIED [S1].
- *Samiullah v State of Bihar* (SC 2025) is reported to mention blockchain for land records as a reform idea, not an evidence ruling. REPORTED [S18].

### A4. Contract, property and formalities

| # | Proposition | Authority | Label |
|---|---|---|---|
| A4.1 | Compulsory registration for instruments creating rights in immovable property worth Rs 100 or more, gifts, and leases over a year. An unregistered s.53A contract has no effect for part performance. | Registration Act 1908 s.17(1), (1A) | VERIFIED [S19] |
| A4.2 | Sale of immovable property of Rs 100+ needs a registered instrument. | Transfer of Property Act s.54 | UNVERIFIED (not re-read) |
| A4.3 | A will needs the testator's signature and two attesting witnesses. A recording cannot be a will. | Indian Succession Act 1925 s.63 | VERIFIED [S20] |
| A4.4 | IT Act still does not apply to trusts and wills (and most negotiable instruments and powers of attorney). | IT Act s.1(4), First Schedule as amended 2022 | VERIFIED [S9][S10] |
| A4.5 | Suit for money lent: three years from the date of the loan (Arts. 19, 21). Extension needs a signed written acknowledgment (s.18). | Limitation Act 1963 | REPORTED (Law Commission page) [S23]; s.18 UNVERIFIED |
| A4.6 | Where terms are "reduced to the form of a document", other oral evidence of the terms is barred. A court could treat a Gawah record as that document, which cuts both ways. | BSA ss.94, 95 | VERIFIED text [S7]; application untested |
| A4.7 | Stamp duty: a record that functions as an agreement or acknowledgment of debt may be chargeable under the Indian Stamp Act or a State Act, and an unstamped instrument may be inadmissible until duty and penalty are paid. | Indian Stamp Act 1899 ss.2(14), 35 and State Acts | UNVERIFIED; question for counsel |
| A4.8 | Agreements with minors are void. The app refuses minors but cannot verify age. | Contract Act s.11; *Mohori Bibee* (PC 1903) | UNVERIFIED |

### A5. Signature and presumptions

- A tap or spoken "yes" is not an "electronic signature": s.3A requires a technique listed in the Second Schedule (Aadhaar eSign and similar). IT Act ss.2(1)(ta), 3A, 5. VERIFIED [S10] (Second Schedule rows not shown in the copy read).
- So none of the BSA presumptions applies (s.85 electronic agreements, s.86 secure records, s.87 certificates). s.66 requires an alleged electronic signature to be proved. s.90 lets a court presume message content but never the sender. VERIFIED [S6][S7].
- Gawah is right not to call itself an e-signature.

### A6. Privacy and data protection

| # | Proposition | Authority | Label |
|---|---|---|---|
| A6.1 | DPDP Act: consent must be free, specific, informed and unambiguous; notice must precede it; withdrawal must be as easy as giving; the fiduciary bears the burden of proving consent. | DPDP Act 2023 ss.5, 6 | VERIFIED [S25] |
| A6.2 | Erasure on withdrawal or when purpose is served (s.8(7)); right to erasure (s.12). An append-only ledger containing personal data conflicts with this. | DPDP Act | VERIFIED [S25] |
| A6.3 | Children are under 18; verifiable parental consent; penalty up to Rs 200 crore. | s.9, Schedule | VERIFIED [S25] |
| A6.4 | Status: Act and Rules notified 13 Nov 2025 (G.S.R. 843(E), 846(E)). Board provisions in force then; consent-manager provisions from 13 Nov 2026; core duties (ss.3-17 etc.) from 13 May 2027. No Board members reported appointed as of Nov 2026. A proposal to shorten to 12 months was reported but no instrument found. A Removal of Difficulties Order (S.O. 5458(E), 6 Oct 2026) amended ss.9(1) and 10(2). A constitutional challenge is pending in the SC without stay. | Trackers and PIB | REPORTED [S26][S27][S28] |
| A6.5 | The Act has no "sensitive" or "biometric" category. Until s.44(2) commences (May 2027), IT Act s.43A and the 2011 SPDI Rules remain; whether a voice recording is "biometric" under those Rules is not checked. | DPDP s.44(2); IT Act s.43A | VERIFIED (Act) / UNVERIFIED (2011 Rules) |
| A6.6 | s.72A: disclosure of personal information in breach of a lawful contract, up to three years or Rs 5 lakh. | IT Act s.72A | VERIFIED [S10] |
| A6.7 | Audio sent to Gemini goes to a third-party processor, possibly abroad. Government may restrict transfers by notification (s.16). | DPDP s.16 | VERIFIED [S25] |
| A6.8 | Madras HC in *R v B* held evidence obtained by invading a spouse's privacy inadmissible. The SC took the opposite approach on admissibility in *Vibhor Garg* (B2.3). | [S3][S29] | VERIFIED |
| A6.9 | Right to privacy is a fundamental right. | *K.S. Puttaswamy v Union of India* (2017) 10 SCC 1 | UNVERIFIED (not re-read) |

### A7. Practice of law and consumer law

| # | Proposition | Authority | Label |
|---|---|---|---|
| A7.1 | Advocates are the only class entitled to practise law; unauthorised practice before a court: up to six months. | Advocates Act 1961 ss.29, 33, 45 | VERIFIED [S31] |
| A7.2 | "Practice of law" includes non-litigation work (opinions, drafting). A label on a service is not conclusive; substance decides. | *Bar Council of India v A.K. Balaji*, 13 Mar 2018, paras 39-46 | VERIFIED [S32] |
| A7.3 | Risk points for Gawah: rules that decide "this needs a lawyer", and a generated "brief for a lawyer", could be argued to be advice or drafting. No Indian ruling on a software tool was found. | Opinion | none found |
| A7.4 | Misleading advertisements: penalty up to Rs 10 lakh (Rs 50 lakh repeat). A disclaimer cannot correct a misleading claim or hide material information, and must match the claim's language and font. | Consumer Protection Act 2019 ss.2(28), 21; CCPA Guidelines 2022 | REPORTED (PIB release) [S33] |
| A7.5 | "Deficiency" liability if the record fails in court after users were led to rely on it. | CPA 2019 s.2(11) | UNVERIFIED |

### A8. Lending and tax

| # | Proposition | Authority | Label |
|---|---|---|---|
| A8.1 | Loans or deposits of Rs 20,000 or more must go through banking channels (limited exceptions, e.g. both parties with only agricultural income). | Income-tax Act 2025 s.185 | VERIFIED [S21] |
| A8.2 | Penalty provisions renumbered to ss.450-453; cash receipt limit Rs 2 lakh in s.186; new Act in force 1 April 2026. | Mapping article | REPORTED [S22] |
| A8.3 | Telangana: a person lending "in the ordinary course of his business" needs a licence; an unlicensed money lender's suit must be dismissed; unlicensed lending is punishable. | Telangana Money Lenders Act 1349 F ss.2(7), 3, 9 | VERIFIED [S34] |
| A8.4 | Tamil Nadu, Karnataka, Maharashtra have comparable licensing statutes. | State Acts | UNVERIFIED |
| A8.5 | RBI Digital Lending Directions (8 May 2025) apply to banks, NBFCs and other regulated entities and their agents, not to loans between individuals (inference from the applicability clause). RBI's late-2025 consolidation may have re-housed them. | RBI/2025-26/36 | VERIFIED [S35]; consolidation UNVERIFIED |
| A8.6 | Draft BULA Bill: 2 to 7 years and fines for unregulated lending. Whether it exempts loans to relatives or friends was not confirmed. | Draft, 13 Dec 2024 | REPORTED [S24] |

A Gawah record of a Rs 50,000 cash loan is also a record of a tax contravention, and a ledger of repeated lending is evidence that someone is a money lender.

### A9. AI-specific

| # | Proposition | Authority | Label |
|---|---|---|---|
| A9.1 | IT Rules amendment (notified 10 Feb 2026, in force 20 Feb 2026) defines synthetically generated information and requires labels; duties fall mainly on intermediaries; transcription, translation and accessibility uses are excluded where substance is not altered. | Law-firm analysis | REPORTED [S36] |
| A9.2 | SC has treated AI-fabricated citations as misconduct and set aside orders built on them (*Gummadi Usha Rani*, 27 Feb 2026; *Pooja Ramesh Singh v J&K Bank*, 2 July 2026; others). | Tracker | REPORTED [S37] |
| A9.3 | SC draft "Regulations for Use of AI in Courts, 2026" (3 June 2026, not notified) would require declaring AI use in filings. | Tracker | REPORTED [S37] |
| A9.4 | Kerala HC policy (19 July 2025): AI not to be used for findings or orders; all outputs, including translations, to be verified by a person. Gujarat and Punjab & Haryana have similar instruments. | Policy as reported | REPORTED [S37][S38] |
| A9.5 | No Indian decision found on a deepfake or cloned-voice exhibit, or on an AI transcript or translation as evidence. | Search-based | none found |

An AI transcript or translation is a model's output, not what the person said. If the second party approved a mistranslated read-back, consent to the real terms is open to attack.

---

## B. Arguments and authorities in favour (for)

### B1. Oral deals are valid; Gawah only supplies proof

| # | Proposition | Authority | Label |
|---|---|---|---|
| B1.1 | An oral agreement is valid where no law requires writing (there, even an agreement to sell land). | *Aloka Bose v Parmatma Devi*, (2009) 2 SCC 582, 17 Dec 2008 | VERIFIED [S39] |
| B1.2 | A contract is not unenforceable solely because offer and acceptance were electronic. A tap or spoken yes can be acceptance without being a signature. | IT Act s.10A | VERIFIED [S10] |
| B1.3 | Free consent, competent parties, lawful consideration make a contract. | Contract Act 1872 ss.2, 10 | UNVERIFIED (not re-read) |
| B1.4 | A cash loan above Rs 20,000 is still a legally enforceable debt; the tax breach attracts only a penalty. Kerala HC's contrary view set aside. | *Sanjabij Tari v Kishore S. Borcar*, 2025 INSC 1158, 25 Sep 2025, paras 19-20 | VERIFIED [S40] |

### B2. Electronic records and recordings are admissible in principle

| # | Proposition | Authority | Label |
|---|---|---|---|
| B2.1 | "Document" includes electronic and digital records; evidence includes statements given electronically. An electronic record is not to be denied admissibility for being electronic. | BSA ss.2(1)(d), (e), 61 | VERIFIED [S6] |
| B2.2 | Primary evidence now includes each stored file, and an electronic record "produced from proper custody" unless disputed. | BSA s.57 Explanations 4-7 | VERIFIED [S6] |
| B2.3 | A relevant recording is admissible even if made without consent; test is relevance, voice identification, accuracy. Gawah records only with consent, a stronger position. | *Vibhor Garg v Neha*, 2025 INSC 829, 14 July 2025; *Malkani*; *Yusufalli Esmail Nagree* (AIR 1968 SC 147, as cited) | REPORTED (SC Observer) / VERIFIED (*Malkani*) [S29][S13] |
| B2.4 | Gawah's design answers several *Ram Singh* conditions: both speakers state their names, recording is contemporaneous, custody is fixed by hash, terms are read back and approved. | Opinion applying [S14] | n/a |
| B2.5 | A party may self-certify records on their own phone (s.65B; said to carry to s.63). | AP HC, *X v Y*, CRP 1239/2024, reported 13 May 2026 | REPORTED [S41] |
| B2.6 | Fear of alteration is a reason to order forensic examination, not to refuse it. | *CJ Christopher Signi v State of Tamil Nadu*, Crl.RC(MD) 475/2025, B. Pugalendhi J, 2025 LiveLaw (Mad) 257 | REPORTED [S5] |
| B2.7 | Hash value described as an electronic fingerprint; hash disclosure serves authenticity. Gawah computes SHA-256 at creation, the field Part A asks for. | *Pune Bar Association*, para 4; BSA Schedule | VERIFIED [S1][S7] |
| B2.8 | Experts other than s.79A examiners may be accepted (subject to A1.3). | *Pune Bar*, para 7; Delhi HC 17 Nov 2026 | VERIFIED / REPORTED [S1][S4] |

### B3. Forums where simple proof matters most

- Family Courts may receive material regardless of strict admissibility (Family Courts Act s.14, as discussed in *R v B*). REPORTED [S3]. A similar provision in the Gram Nyayalayas Act 2008, and Lok Adalat settlement under the Legal Services Authorities Act 1987, are UNVERIFIED.
- Mediation Act 2023: the Mediation Council of India was notified on 27 Aug 2026; the Act's objects include community mediation. REPORTED [S42]. A clear record of what was agreed helps settlement even if never tendered in court.
- Most small disputes end without trial. A record both sides approved discourages denial; this is a practical, not legal, argument.

### B4. Privacy design arguments

- Individuals processing data for a "personal or domestic purpose" are outside the DPDP Act (s.3(c)(i)). Two neighbours keeping their own record may fall here; a hosted operator does not. VERIFIED text [S25].
- Processing "necessary for enforcing any legal right or claim" is exempt from most of Chapters II and III, including erasure (s.17(1)(a)). Untested. VERIFIED text [S25].
- Erasure yields where retention is "necessary for compliance with any law" (ss.8(7), 12). VERIFIED text [S25].
- Design that fits both: ledger holds only hashes and non-identifying metadata; audio and transcript live separately and can be deleted; deletion is itself a new ledger entry. Whether a hash of personal data is itself personal data is an open question.
- Recording by a participant with everyone's consent is not interception (*Malkani*). VERIFIED [S13].

### B5. Not practising law

- Gawah gives no opinion on rights, drafts no instrument, and tells users to see a lawyer for land, wills and court matters. A referral is the opposite of substituting for an advocate. Fixed, published rules are closer to a checklist than to advice. Opinion, to be tested against *A.K. Balaji* para 46.

### B6. International analogues (brief)

| Jurisdiction | Proposition | Label |
|---|---|---|
| EU / UK retained | An electronic signature is not to be denied effect or admissibility solely because it is electronic or not qualified (eIDAS Art. 25(1)). | VERIFIED [S43] |
| USA | E-SIGN (15 USC 7001) and UETA give similar non-discrimination. | UNVERIFIED |
| Singapore | Electronic Transactions Act, similar. | UNVERIFIED |
| Kenya (M-Pesa records) | Not verified; do not cite. | UNVERIFIED |

These show a direction of travel only. None binds an Indian court.

### B7. Policy context

e-Courts Phase III and Digital India are commonly cited for digitisation; no document was read in this session. UNVERIFIED. Do not cite as support without a source.

---

## B8. Sceptic's objections and honest answers

| Objection | Honest answer |
|---|---|
| "Without a s.63(4) certificate with Part B this is inadmissible." | Correct today. The pack makes Part A easy and supplies the hash; Part B still needs an expert the court accepts. Gawah does not remove that step. |
| "A hash proves nothing about who spoke or whether the audio was real." | Correct. It proves integrity after sealing only. Identity rests on the parties' own testimony and voice comparison. |
| "Voices can be cloned." | True, and no Indian ruling yet. Two devices, live two-party approval and immediate sealing raise the cost of fabrication; they do not exclude it. |
| "The AI translation may be wrong, so the consent is defective." | The original audio is the record; the translation is an aid, labelled as machine output. Accuracy has not been measured. A human-checked fixed template for common terms reduces the risk. |
| "You are practising law without enrolment." | No opinion, no drafting, no representation; only a referral. But substance decides, and the lawyer brief is the weakest point. Counsel should review it. |
| "You are helping unlicensed money-lending and cash loans above the tax limit." | The app does not lend. It should warn at Rs 20,000 and on repeat lending. The debt remains enforceable (*Sanjabij Tari*) but penalties and State licensing law apply. |
| "An immutable ledger breaches the right to erasure." | Only if personal data is on the ledger. Keep hashes there and deletable audio elsewhere; rely on s.17(1)(a) only with counsel's view. |
| "Poor or unlettered users will think this is a contract." | A real risk. Disclaimers cannot cure a misleading impression (CCPA). The spoken text must say plainly what the record is not. |
| "Who will certify in ten years if the team is gone?" | The open verifier lets anyone recompute hashes, but a certificate needs a person. This is unsolved. |

## B9. What the team should not claim

Do not say: "legally valid", "court-approved", "admissible", "binding", "a contract", "an e-signature", "tamper-proof", "blockchain-certified", "replaces a witness or a lawyer", "Supreme Court approved hashes", "DPDP compliant", "accurate translation", or any saving or success figure. Do not cite *Pune Bar* as settling who signs Part B. Safe wording: a consented recording with an integrity check, which may help show what was said, and which a court may or may not accept.

---

## C. Open questions for counsel

1. Who signs Part A for a Gawah record: each party for their own phone, the operator, or both? Does a server copy make the operator a necessary certifier?
2. Under BSA s.57 Explanations 4-5, is a certificate needed when the original phone is produced and its owner testifies (the *Arjun Panditrao* exception)?
3. After *Pune Bar* and the Delhi order, what will a trial court in Tamil Nadu or Telangana accept for Part B? Could legal aid clinics or university departments supply it?
4. Is the record an "instrument" chargeable to stamp duty in any State? Does it trigger BSA ss.94-95?
5. Is the operator a Data Fiduciary, a Processor, or neither if data stays on the two phones? Is a hash personal data? Does s.17(1)(a) cover long-term retention?
6. Does sending audio to Gemini need separate notice and consent, and what are the transfer and retention terms?
7. Is voice "biometric" SPDI under the 2011 Rules until May 2027?
8. Does the lawyer brief or the flag logic amount to practice of law? Would a Bar Council view be worth seeking?
9. Should the app refuse or warn on cash loans of Rs 20,000 or more, and on repeat lenders?
10. Is Gawah an "intermediary" under the IT Act and the 2026 synthetic-content rules? Must the spoken read-back carry an audio label?
11. Age checks: what is sufficient to refuse minors?
12. How is spoken consent by a person who cannot read shown to be informed, and does the old s.111-type burden for persons in a position of confidence (BSA equivalent not checked) matter?
13. Limitation: can a spoken, recorded acknowledgment ever satisfy s.18 ("in writing and signed")?

---

## D. Source table

| # | Source | URL | Read? |
|---|---|---|---|
| S1 | *Pune Bar Association v UoI*, SC, 22 May 2026 (Indian Kanoon) | https://indiankanoon.org/doc/5836207/ | Yes |
| S2 | Same, order PDF (LiveLaw upload); JSA note | https://www.livelaw.in/pdf_upload/2026/05/27/pune-bar-association-v-union-of-india-676590.pdf ; https://www.jsalaw.com/wp-content/uploads/2026/06/JSA-Prism-Dispute-Resolution-June-2026-Electronic-Evidence.Final_.pdf | Yes |
| S3 | *R v B*, Madras HC (Madurai), 30 Oct 2024, order PDF; LiveLaw report (2024 LiveLaw (Mad) 414) | https://www.verdictum.in/pdf_upload/crpmdno2362-of-2024-1663828.pdf ; https://www.livelaw.in/high-court/madras-high-court/madras-high-court-section-63-bsa-meity-notify-experts-within-3-months-274015 | Yes (order copy on a secondary host) |
| S4 | Delhi HC, NPSC CGHS, 17 Nov 2026 (report) | https://lawchakra.in/high-court/delhi-high-court/bsa-certificate-expert/ | Secondary |
| S5 | *CJ Christopher Signi* (LiveLaw; part paywalled; judgment date not seen) | https://www.livelaw.in/high-court/madras-high-court/madras-high-court-forensic-examination-apprension-that-content-altered-not-ground-to-reject-299070 | Secondary |
| S6, S7 | BSA 2023 text (India Code): ss.2, 39, 57, 61-63, 66, 67, 73, 81; ss.85-99, 170, Schedule | https://www.indiacode.nic.in/bitstream/123456789/20063/1/aa202347.pdf | Yes |
| S9 | S.O. 4720(E), First Schedule amendment | https://www.cca.gov.in/sites/files/pdf/ACT/SO4720.pdf | Yes |
| S10 | IT Act 2000 (PRS copy, pre-2022 schedule) | https://prsindia.org/files/bills_acts/bills_parliament/2021/IT%20Act,%202000.pdf | Yes |
| S11 | Six s.79A examiners, July 2026 | https://www.medianama.com/2026/08/223-meity-six-examiners-electronic-evidence/ | Secondary |
| S12 | Patna HC, *Jyoti Rani* | https://www.livelaw.in/high-court/patna-high-court/patna-high-court-whatsapp-messages-inadmissible-section65b-certificate-545171 | Secondary |
| S13 | *R.M. Malkani* | https://future.indiankanoon.org/doc/1179783 | Yes |
| S14 | *Ram Singh v Col. Ram Singh* | https://future.indiankanoon.org/doc/22898 | Yes (first part) |
| S15 | *Tukaram S. Dighole* | https://future.indiankanoon.org/doc/276737/ | Yes |
| S16 | *Nilesh Dinkar Paradkar* | https://api.sci.gov.in/jonew/judis/37783.pdf | Yes |
| S17 | Kerala HC, *Pootholi Damodaran Nair v Babu*, 30 Mar 2005 (cites *Bukhari*) | https://future.indiankanoon.org/doc/777248/ | Yes |
| S18 | Article on *Samiullah v State of Bihar* | https://www.indialaw.in/md/blog/real-estate/blockchain-and-evidence-integrity-supreme-courts-vision/ | Secondary |
| S19 | Registration Act s.17 | https://www.incometaxindia.gov.in/w/section-17-199 | Yes |
| S20 | Succession Act s.63 | https://future.indiankanoon.org/doc/1673132 | Yes |
| S21 | Income-tax Act 2025 s.185 | https://www.incometaxindia.gov.in/w/section-185-79 | Yes |
| S22 | Old-to-new section mapping | https://www.taxclue.in/blog/section-269ss-269st-income-tax-act-2025-mapping/ | Secondary |
| S23 | Limitation Arts. 19-22 (Law Commission extract) | https://www.advocatekhoj.com/library/lawreports/limitationact1963/63.php | Secondary |
| S24 | Draft BULA Bill note | https://www.jsalaw.com/newsletters-and-updates/jsa-prism-fintech-january-2025/ | Secondary |
| S25 | DPDP Act 2023 (India Code) | https://www.indiacode.nic.in/bitstream/123456789/22037/2/a2023-22.pdf | Yes |
| S26 | PIB note on DPDP Rules | https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf | Yes |
| S27 | DPDP commencement tracker | https://dpdprules.org/blog/dpdp-act-rules-what-is-in-force-2026 | Secondary |
| S28 | Board status, Nov 2026 | https://ppc.land/a-year-after-india-fixed-its-data-board-at-4-members-none-are-appointed/ | Secondary |
| S29 | *Vibhor Garg v Neha* (SC Observer) | https://www.scobserver.in/supreme-court-observer-law-reports-scolr/evidentiary-value-of-secretly-recorded-phone-calls-between-spouses-in-marital-disputes-vibhor-garg-v-neha/ | Secondary |
| S30 | Telecom interception rules 2024 (search result only) | https://prsindia.org/billtrack/2024-draft-telecom-rules-on-interception-temporary-suspension-of-services-and-cyber-security | Not read |
| S31 | Advocates Act 1961 | https://thc.nic.in/Central%20Governmental%20Acts/Advocates%20Act,%201961..pdf | Yes |
| S32 | *BCI v A.K. Balaji* | https://api.sci.gov.in/supremecourt/2012/13890/13890_2012_Judgement_13-Mar-2018.pdf | Yes |
| S33 | PIB, CCPA Guidelines 2022 | https://pib.gov.in/PressReleasePage.aspx?PRID=1832906 | Yes (release, not the Guidelines) |
| S34 | Telangana Money Lenders Act 1349 F | https://www.indiacode.nic.in/bitstream/123456789/8481/1/act_5_of_1349_f.pdf | Yes |
| S35 | RBI Digital Lending Directions 2025 | https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12848 | Yes |
| S36 | IT Rules 2026 amendment analysis | https://www.nishithdesai.com/research-and-articles/hotline/technology-law-analysis/deepfakes-disclosure-and-due-diligence-unpacking-indias-sgi-amendments-15532 | Secondary |
| S37 | AI-in-courts tracker (Oct 2026) | https://lawgix.tech/blog/ai-rules-indian-courts/ | Secondary |
| S38 | Kerala HC AI policy note | https://ssrana.in/articles/kerala-high-courts-new-ai-guidelines-set-national-standard-for-judicial-integrity/ | Secondary |
| S39 | *Aloka Bose v Parmatma Devi* | https://future.indiankanoon.org/doc/1090967 | Yes |
| S40 | *Sanjabij Tari v Kishore S. Borcar* | https://api.sci.gov.in/supremecourt/2009/31112/31112_2009_12_1501_64549_Judgement_25-Sep-2025.pdf | Yes |
| S41 | AP HC, *X v Y* | https://www.livelaw.in/high-court/andhra-pradesh-high-court/andhra-pradesh-high-court-section-65b-electronic-evidence-self-certificate-whatsapp-533986 | Secondary |
| S42 | Mediation Council notified | https://www.livelaw.in/news-updates/centre-notifies-establishment-of-mediation-council-of-india-having-head-office-at-delhi-547657 | Secondary |
| S43 | eIDAS Art. 25 | https://www.legislation.gov.uk/eur/2014/910/article/25/data.html | Yes |

**Could not be opened in this session:** the full text of *Arjun Panditrao Khotkar* (https://indiankanoon.org/doc/172105947/ was blocked) and an alternate BSA PDF (https://www.indiacode.nic.in/bitstream/123456789/20063/1/a2023-47.pdf, blocked). *Anvar*, *Shafhi Mohammad*, *Puttaswamy*, the Contract Act, the Transfer of Property Act, the Stamp Act, the Gram Nyayalayas Act and the Legal Services Authorities Act were not re-read.

## E. What changed since 2024/2025, and what to re-check before relying on this

1. BSA in force 1 July 2024; pending cases continue under the Evidence Act (s.170). Check which Act governs any given dispute.
2. Part B signatory: *R v B* (Oct 2024), then *Pune Bar* (May 2026, question open), then Delhi HC (Nov 2026). Expect more High Court rulings; re-check monthly.
3. s.79A examiner list grew in July 2026; check MeitY for the current list by State.
4. IT Act First Schedule changed in 2022; many online copies of the Act still show the old five entries.
5. DPDP: core duties due 13 May 2027; watch for Board appointments, any shortening of the timeline, the SC challenge, and further Removal of Difficulties Orders.
6. Income-tax Act 2025 from 1 April 2026: use the new section numbers; read ss.185-189 and 450-453 in full.
7. BULA: confirm whether a Bill has been introduced or passed, and its exemption for loans between relatives or friends.
8. RBI: confirm where the Digital Lending Directions now sit after the 2025 consolidation.
9. IT Rules on synthetic content in force 20 Feb 2026; read the notified text, not summaries.
10. SC draft AI-in-courts Regulations (June 2026): check whether notified.
11. Read *Arjun Panditrao* and the full *Vibhor Garg* judgment directly; this note relies on reports for both.
12. Stamp duty and money-lending law are State-specific; check for each State of launch.
