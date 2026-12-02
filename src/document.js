// The deal document: one readable page for the two people, built only from what Gawah kept. It is a record of what
// was said and approved. It is not a contract, not legal advice and not an electronic signature, and it says so.
// Fixed wording only: no model writes any of it.

import { LANGUAGES } from './langs.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const when = (iso) => (iso ? `${String(iso).replace('T', ' ').slice(0, 16)} UTC` : '');
const langName = (l) => LANGUAGES[l]?.name ?? l;
const LEVEL = { casual: 'Casual', standard: 'Standard', important: 'Important' };

/**
 * `data` comes from DealStore.documentData. `audioDir` is the folder the recordings sit in when the page is read
 * from the bundle (players are drawn only then); without it the page lists each recording and its hash.
 */
export function documentHtml(data, { audioDir = null } = {}) {
  const d = data;
  const sealed = Boolean(d.record);
  const clip = (sha) => d.clips.find((c) => c.sha256 === sha);
  const player = (sha) => {
    const c = clip(sha);
    if (!sha || !c) return '';
    return audioDir
      ? `<div class="clip"><audio controls preload="none" src="${esc(`${audioDir}/${sha}.${c.mime.includes('webm') ? 'webm' : 'wav'}`)}"></audio><code>${esc(sha)}</code></div>`
      : `<div class="clip"><span class="tag">audio kept</span> <code>${esc(sha)}</code></div>`;
  };
  const rows = (items, f) => items.map(f).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.title)}</title>
<style>
:root{--paper:#e8edef;--raised:#f7f8f8;--ink:#1b2a38;--soft:#4a5b6a;--rule:#b4c1ca;--seal:#a8271f}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 "Mukta","Noto Sans","Noto Sans Devanagari","Noto Sans Telugu",system-ui,sans-serif}
main{max-width:52rem;margin:0 auto;padding:2rem 1.25rem 4rem}
h1{font:400 2rem/1.2 "Tiro Devanagari Hindi",Georgia,serif;margin:0 0 .25rem}
h2{font-size:1.05rem;margin:2rem 0 .5rem;padding-bottom:.25rem;border-bottom:2px solid var(--ink)}
.sub{color:var(--soft);margin:0}
.stamp{display:inline-block;margin:1rem 0;padding:.3rem .9rem;border:3px solid var(--seal);color:var(--seal);border-radius:6px;font-weight:700;letter-spacing:.02em}
.stamp.open{border-color:var(--soft);color:var(--soft)}
.note{background:var(--raised);border:1px solid var(--rule);border-left:4px solid var(--soft);padding:.7rem 1rem;margin:1rem 0;font-size:.95rem}
.card{background:var(--raised);border:1px solid var(--rule);padding:1rem 1.1rem;margin:.6rem 0}
.terms{list-style:none;padding:0;margin:.4rem 0}
.terms li{padding:.35rem 0;border-bottom:1px solid var(--rule);font-size:1.15rem}
.terms li:last-child{border:0}
table{width:100%;border-collapse:collapse;font-size:.95rem}
th,td{text-align:left;vertical-align:top;padding:.45rem .5rem;border-bottom:1px solid var(--rule)}
th{color:var(--soft);font-weight:600}
code{font:12px/1.4 ui-monospace,Consolas,monospace;word-break:break-all}
.tag{font-size:.78rem;border:1px solid var(--rule);padding:0 .35rem;border-radius:3px;color:var(--soft)}
.clip{margin:.3rem 0;display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
audio{height:32px;max-width:100%}
.say{font-size:1.1rem}
.who{color:var(--soft);font-size:.9rem}
@media print{body{background:#fff}main{padding:0}.card,.note{break-inside:avoid}audio{display:none}}
</style></head><body><main>
<p class="sub">Gawah · a witness for spoken deals${d.demo ? ' · <strong>DEMO DATA</strong>' : ''}</p>
<h1>${esc(d.parties.map((p) => p.name).join(' and '))}</h1>
<p class="sub">Document prepared ${esc(when(d.prepared))}${d.amends != null ? ` · changes record #${esc(d.amends)}` : ''}</p>
<div class="stamp${sealed ? '' : ' open'}">${sealed ? `SEALED · record #${esc(d.record.id)} · version ${esc(d.record.version)}` : 'NOT SEALED YET · waiting for both approvals'}</div>
<div class="note">This is a record of what was said and approved in Gawah. It is <strong>not a contract</strong>, it is not legal advice, and a tap or a spoken yes in Gawah is not an electronic signature. Some deals (land, a flat, a will) need a written, registered document and a lawyer.</div>

<h2>The agreement, in plain words</h2>
<div class="card">${d.agreement.length ? `<ul class="terms">${d.agreement.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>No terms were recorded.</p>'}<p class="sub">Worked out by fixed rules from what was said. Dates are in India time. A date marked "around" comes from astronomy and a calendar may differ by a day. Read the statements below in order: a later one can change an earlier one.</p></div>

<h2>The deal, as each person reads it</h2>
<div class="card">
${rows(d.parties, (p) => `<p class="who">${esc(p.name)} reads it in ${esc(langName(p.lang))}</p><ul class="terms" lang="${esc(p.lang)}">${p.terms.map((t) => `<li>${esc(t)}</li>`).join('') || '<li>No terms were found.</li>'}</ul>`)}
${!d.parties.some((p) => p.lang === 'en') ? `<p class="who">In English</p><ul class="terms" lang="en">${d.termsEn.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
</div>
<p class="sub">How careful: <strong>${esc(LEVEL[d.level] ?? d.level)}</strong>${d.levelBy ? `, picked by ${esc(d.levelBy)} (who showed their code first, so there is one person to set it; it favours nobody)` : ''}.</p>
${(d.escalations ?? []).map((e) => `<p class="sub">It went up from ${esc(e.from)} to ${esc(e.to)} on its own: ${esc(e.because.join(' '))}</p>`).join('')}

<h2>What each person was told before approving</h2>
${rows(d.parties, (p) => `<div class="card" lang="${esc(p.lang)}"><p class="who">${esc(p.name)} · ${esc(langName(p.lang))}</p><p class="say">${esc(p.explain)}</p></div>`)}

<h2>What was said</h2>
${d.statements.length ? `<div class="card">${rows(d.statements, (s) => `<div style="padding:.4rem 0;border-bottom:1px solid var(--rule)"><p class="who">${esc(s.by)} · ${esc(when(s.at))} · ${esc(s.via)} · ${esc(langName(s.lang))}</p><p class="say" lang="${esc(s.lang)}">“${esc(s.text)}”</p>${s.read?.how === 'translation' ? `<p class="who">The terms were read from a machine translation into English${s.read.provider ? ` (${esc(s.read.provider)})` : ''}, not from the words above: “${esc(s.read.english)}”</p>` : ''}${(s.effect ?? []).length ? `<ul class="who">${s.effect.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${player(s.audio)}</div>`)}</div>` : '<p>Nothing was said.</p>'}

<h2>Questions Gawah asked</h2>
${d.questions.length ? `<table><tr><th>Question</th><th>Result</th></tr>${rows(d.questions, (q) => `<tr><td>${esc(q.q)}</td><td>${esc(q.status)}</td></tr>`)}</table>` : '<p>None for this level.</p>'}

<h2>Approvals</h2>
${d.approvals.length ? `<table><tr><th>Who</th><th>When</th><th>How</th></tr>${rows(d.approvals, (a) => `<tr><td>${esc(a.by)}</td><td>${esc(when(a.at))}</td><td>${esc(a.via)}${a.audio ? `<div>${player(a.audio)}</div>` : ''}</td></tr>`)}</table>` : '<p>No one has approved yet.</p>'}
${d.consent ? `<p class="sub">Recording was agreed for everyone in the deal by ${esc(d.consent.by)} on ${esc(when(d.consent.at))}.</p>` : ''}
${d.lawyer ? `<h2>Lawyer warning</h2><div class="card"><p><strong>${esc(d.lawyer.level)}</strong></p><ul>${d.lawyer.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${d.lawyer.confirmed ? `<p>${esc(d.lawyer.confirmed.by)} read the strong warning and confirmed on ${esc(when(d.lawyer.confirmed.at))} that the deal should still be recorded.</p>` : ''}</div>` : ''}

<h2>Recordings kept</h2>
${d.clips.length ? `<table><tr><th>Kind</th><th>By</th><th>When</th><th>Size</th><th>SHA-256 of the file</th></tr>${rows(d.clips, (c) => `<tr><td>${esc(c.kind)}</td><td>${esc(c.by)}</td><td>${esc(when(c.at))}</td><td>${esc(c.bytes)} bytes</td><td><code>${esc(c.sha256)}</code></td></tr>`)}</table>` : '<p>No audio was kept for this deal.</p>'}

<h2>The seal</h2>
${sealed ? `<div class="card"><p>Record #${esc(d.record.id)}, version ${esc(d.record.version)}, sealed ${esc(when(d.record.createdAt))}.</p><p>Seal (SHA-256): <code>${esc(d.record.hash)}</code></p><p>Previous seal in the ledger: <code>${esc(d.record.prevHash)}</code></p></div>
<p class="sub">The seal covers the terms, the exact words, the approvals and the recording hashes. Each seal includes the one before it, so changing anything changes every later seal. Compute the SHA-256 of a recording and compare it with the table above. A sealed record is never edited: a change is a new record that says which one it replaces.</p>` : '<p>Sealed once both people have approved.</p>'}

<p class="sub" style="margin-top:2rem">Not shown here: which phone or browser made the recording, or proof of who was speaking. Gawah tells people apart by a key on each phone, which is not an identity check. A court may ask for more (for example a certificate under section 63(4) of the Bharatiya Sakshya Adhiniyam, 2023). Ask a lawyer.</p>
<h2>Words used here</h2>
<ul>${rows(d.glossary ?? [], ([t, m]) => `<li><strong>${esc(t)}</strong>: ${esc(m)}</li>`)}</ul>
</main></body></html>`;
}
