// Plays the scripted demo deals through the real app, in memory, and returns what the second person
// is told in each one. web/src/script.json keeps those sentences next to the audio made from them, and
// test/demo-script.test.js fails when the app's wording moves on, so the two cannot drift apart.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

export async function computeExplains(script) {
  const config = loadConfig({ DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'gawah-script-')) });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`${method} ${p}: ${data?.error ?? res.status}`);
    return data;
  };
  const out = {};
  try {
    for (const s of script.scenarios) {
      const A = await call('POST', '/api/people', s.a);
      const B = await call('POST', '/api/people', s.b);
      await call('POST', '/api/connect', { to: A.person.id }, B);
      const d = await call('POST', '/api/deals', { with: B.person.id, strictness: s.level, consent: true, demo: true }, A);
      await call('POST', `/api/deals/${d.id}/statement`, { text: s.say.text, via: 'demo' }, A);
      for (const a of s.answers ?? []) await call('POST', `/api/deals/${d.id}/answer`, { item: a.item, ...(a.skip ? { skip: true } : { choice: a.choice, text: a.text }) }, A);
      const mine = await call('GET', `/api/deals/${d.id}`, null, A);
      out[s.id] = { lawyer: mine.lawyer.level, open: mine.open, canSend: mine.canSend };
      if (!s.say.explainClip) continue;
      if (mine.lawyer.level === 'strong') await call('POST', `/api/deals/${d.id}/lawyer-ack`, {}, A);
      await call('POST', `/api/deals/${d.id}/send`, {}, A);
      out[s.id].explain = (await call('GET', `/api/deals/${d.id}`, null, B)).explain;
      if (s.amend) {
        await call('POST', `/api/deals/${d.id}/approve`, { via: 'tap' }, B);
        const v = await call('POST', '/api/deals', { with: B.person.id, amends: d.record?.id ?? (await call('GET', `/api/deals/${d.id}`, null, A)).record.id, strictness: s.level, consent: true, demo: true }, A);
        await call('POST', `/api/deals/${v.id}/statement`, { text: s.amend.text, via: 'demo' }, A);
        await call('POST', `/api/deals/${v.id}/send`, {}, A);
        out[s.id].amendExplain = (await call('GET', `/api/deals/${v.id}`, null, B)).explain;
      }
    }
  } finally { server.close(); }
  return out;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const file = new URL('../web/src/script.json', import.meta.url);
  const script = JSON.parse(fs.readFileSync(file, 'utf8'));
  const got = await computeExplains(script);
  for (const s of script.scenarios) {
    if (got[s.id].explain) s.say.explain = got[s.id].explain;
    if (got[s.id].amendExplain) s.amend.explain = got[s.id].amendExplain;
  }
  fs.writeFileSync(file, `${JSON.stringify(script, null, 2)}\n`);
  console.log(JSON.stringify(got, null, 2));
}
