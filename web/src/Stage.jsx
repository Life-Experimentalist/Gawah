// Two phones side by side. The stage does nothing a person could not do with their thumbs: it taps
// through each phone's own screens (by message) and the server does the real work. Spoken lines are
// recordings made from web/src/script.json, labelled "demo" on the deal itself.
import { ALL_LANGUAGES as LANGUAGES } from '../../src/langs.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Tabs } from '@cloudflare/kumo';
import { FilePdf, Play, Stop, X } from '@phosphor-icons/react';
import script from './script.json';
import { Phone, H, W } from './Phone.jsx';
import { sleep } from './device.js';
import { maybeTour } from './tour.js';

const q = new URLSearchParams(location.search);
const PACE = Number(q.get('pace')) > 0 ? Number(q.get('pace')) : 1;
const AUTO = q.get('auto');

const meOf = (dev) => { try { return JSON.parse(localStorage.getItem(`gawah.me.${dev}`)); } catch { return null; } };
const api = async (me, method, path, body) => {
  const res = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${me.person.id}.${me.key}` }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `${method} ${path} ${res.status}`);
  return data;
};
const b64 = async (url) => { const buf = new Uint8Array(await (await fetch(url)).arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); };

export default function Stage() {
  const [pick, setPick] = useState(q.get('s') ?? script.scenarios[0].id);
  const [running, setRunning] = useState(false);
  const [caption, setCaption] = useState('Pick a story and press Play. Both phones are the real app; you can also tap them yourself.');
  const [glow, setGlow] = useState(null);
  const [brief, setBrief] = useState(null);
  const [scale, setScale] = useState(0.8);
  const [durations, setDurations] = useState({});
  const frames = { a: useRef(null), b: useRef(null) };
  const run = useRef(0);
  const pending = useRef(new Map());
  const sc = script.scenarios.find((s) => s.id === pick);

  useEffect(() => {
    const fit = () => setScale(Math.max(0.45, Math.min(1, (innerHeight - 235) / (H + 22), (innerWidth - 80) / (2 * (W + 22) + 40))));
    fit(); addEventListener('resize', fit); return () => removeEventListener('resize', fit);
  }, []);
  useEffect(() => { document.title = 'Gawah demo: two phones, one deal'; }, []);
  useEffect(() => { fetch('/demo-audio/index.json').then((r) => r.json()).then(setDurations).catch(() => {}); }, []);
  useEffect(() => {
    const on = (e) => {
      const r = e.data?.gawahReply;
      if (r == null || e.origin !== location.origin) return;
      const p = pending.current.get(r);
      if (p) { pending.current.delete(r); e.data.ok ? p.ok(e.data.result) : p.no(new Error(e.data.error)); }
    };
    addEventListener('message', on); return () => removeEventListener('message', on);
  }, []);

  const rpc = useCallback((who, cmd, args) => new Promise((ok, no) => {
    const id = Math.random().toString(36).slice(2);
    const t = setTimeout(() => { pending.current.delete(id); no(new Error(`${who} phone: ${cmd} did not answer`)); }, 90000);
    pending.current.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } });
    frames[who].current?.contentWindow?.postMessage({ gawah: 1, id, cmd, args }, location.origin);
  }), []);

  const play = useCallback(async () => {
    const mine = ++run.current;
    const alive = () => { if (run.current !== mine) throw new Error('stopped'); };
    const wait = async (ms) => { await sleep(ms * PACE); alive(); };
    const say = (text, who = null) => { setCaption(text); setGlow(who); };
    const dur = (clip, fallback = 5000) => (durations[clip] ?? fallback) + 400;
    const clip = (name) => `/demo-audio/${name}.wav`;
    const note = (name) => { (window.__audioLog ??= []).push({ clip: name, t: Date.now() }); };
    const until = async (who, name) => { for (let i = 0; i < 60; i++) { alive(); if ((await rpc(who, 'screen'))?.name === name) return; await sleep(250); } throw new Error(`${who} never reached ${name}`); };
    const deal = async (who, pred) => { for (let i = 0; i < 40; i++) { alive(); const rows = await api(meOf(who), 'GET', '/api/deals'); const hit = rows.find(pred); if (hit) return hit; await sleep(250); } throw new Error('deal did not appear'); };
    const extras = (s) => ({ translation: s.translation, summary: s.summary });
    const { a, b } = sc;
    setRunning(true); setBrief(null);
    try {
      say(`${a.name} and ${b.name} each open Gawah on their own phone.`);
      await Promise.all([rpc('a', 'reset'), rpc('b', 'reset')]); await wait(700);
      await Promise.all([rpc('a', 'register', a), rpc('b', 'register', b)]); await wait(1200);

      say(`${a.name} is Party A and opens their code.`, 'a');
      await rpc('a', 'showCode'); await wait(2600);
      const idA = meOf('a').person.id;
      say(`${b.name} is Party B. ${b.name} scans the code with the camera.`, 'b');
      await rpc('b', 'scan', { url: `${location.origin}/j/${idA}`, label: a.name });
      await until('b', 'contact');
      if (sc.prior) {
        // An earlier, finished deal between the same two, so the history has something to show.
        const A = meOf('a'); const B = meOf('b');
        const d = await api(A, 'POST', '/api/deals', { with: B.person.id, strictness: 'casual', consent: true, demo: true });
        await api(A, 'POST', `/api/deals/${d.id}/statement`, { text: sc.prior.text, via: 'demo', audio: await b64(`/demo-audio/${sc.prior.clip}.wav`), mime: 'audio/wav' });
        await api(A, 'POST', `/api/deals/${d.id}/send`, {});
        await api(B, 'POST', `/api/deals/${d.id}/approve`, { via: 'tap' });
      }
      await until('a', 'contact');
      say(`Both phones now show each other. Their earlier gawahs ${sc.prior ? 'are listed here' : 'would be listed here; there are none yet'}.`);
      await wait(4200);

      say(`${a.name} taps New Gawah and picks how careful to be: ${sc.level}. Everyone agrees to be recorded.`, 'a');
      await rpc('a', 'newGawah'); await wait(900);
      await rpc('a', 'setup', { level: sc.level, demo: true });
      await wait(900);

      say(`${a.name} speaks in ${LANGUAGES[a.lang]?.name ?? a.lang}. The recording is kept as proof. Gawah writes it down in the same language.`, 'a');
      const ms = dur(sc.say.clip) + 600;
      note(sc.say.clip); new Audio(clip(sc.say.clip)).play().catch(() => {});
      await rpc('a', 'speak', { text: sc.say.text, audioUrl: clip(sc.say.clip), extras: extras(sc.say), ms });
      await wait(1500);
      say(a.lang === 'hi'
        ? `Below it: the same in English, and a short AI summary in both languages. Both are labelled, and the rules (not the AI) decide what is filed.`
        : `${a.name} spoke English, so there is one language. The AI summary is labelled, and the rules (not the AI) decide what is filed.`, 'a');
      await wait(5200);

      if (sc.answers) {
        say(`Because this deal is ${sc.level}, Gawah asks the questions that close the loopholes. Answer now, or skip on purpose; ${b.name} will be told what was skipped.`, 'a');
        await wait(2500);
        for (const x of sc.answers) await rpc('a', 'answer', { item: x.item, body: x.skip ? { skip: true } : { choice: x.choice, text: x.text }, ms: 1500 });
        await wait(1500);
      }

      if (sc.id === 'lawyer') {
        say('This is a land deal. Gawah shows a strong warning: it can record what was said, but it cannot make the sale valid. A lawyer is needed. Sending stays blocked until the seller confirms.', 'a');
        await wait(5600);
        say(`${a.name} confirms she has read the warning and wants it recorded anyway.`, 'a');
        await rpc('a', 'ack'); await wait(2200);
      }

      say(`${a.name} presses send. Sending is ${a.name}’s approval.`, 'a');
      await rpc('a', 'send'); await rpc('b', 'home'); await wait(2400);
      say(`${b.name}’s phone: a gawah is waiting.`, 'b'); await wait(1800);
      const sent = await deal('b', (r) => r.status === 'sent' && r.needsMe);
      await rpc('b', 'openDeal', sent.id); await wait(1200);
      say(`${b.name} hears it explained, in ${LANGUAGES[b.lang]?.name ?? b.lang}, as a voice. ${b.name} can pick a language of their own.`, 'b');
      const hearMs = Math.min(dur(sc.say.explainClip, 9000), 32000);
      await rpc('b', 'hear', { ms: hearMs, audioUrl: clip(sc.say.explainClip) });
      await wait(900);
      if (b.lang !== a.lang) { say(`${b.name} can switch the language for themselves.`, 'b'); await rpc('b', 'lang', a.lang); await wait(2600); await rpc('b', 'lang', b.lang); await wait(900); }
      say(`${b.name} approves.`, 'b'); await wait(1200);
      await rpc('b', 'approve'); await wait(2800);
      say('Both approved. The deal is sealed in the ledger together with the hash of the recording. It cannot be edited.');
      await wait(4200);

      if (sc.amend) {
        say(`Next time, it can only be amended. ${a.name} opens the sealed deal and says only what changed.`, 'a');
        await rpc('a', 'amend', { strictness: sc.level, demo: true }); await wait(1400);
        note(sc.amend.clip); new Audio(clip(sc.amend.clip)).play().catch(() => {});
        await rpc('a', 'speak', { text: sc.amend.text, audioUrl: clip(sc.amend.clip), extras: extras(sc.amend), ms: dur(sc.amend.clip, 2500) + 400 });
        await wait(2600);
        await rpc('a', 'send'); await rpc('b', 'home'); await wait(2000);
        const am = await deal('b', (r) => r.status === 'sent' && r.needsMe);
        await rpc('b', 'openDeal', am.id); await wait(900);
        say(`${b.name} hears what changed and approves.`, 'b');
        await rpc('b', 'hear', { ms: Math.min(dur(sc.amend.explainClip, 9000), 32000), audioUrl: clip(sc.amend.explainClip) });
        await rpc('b', 'approve'); await wait(3000);
        say('A new version is sealed. The first stays in the ledger.');
        await wait(3000);
        say('Back on each phone, the history shows the deal at its latest version, with every version kept.');
        await Promise.all([rpc('a', 'openContact', meOf('b').person.id), rpc('b', 'openContact', idA)]); await wait(2500);
        await Promise.all([rpc('a', 'versions'), rpc('b', 'versions')]); await wait(4200);
      }
      if (sc.id === 'lawyer') {
        const A = meOf('a');
        const d = await deal('a', (r) => r.status === 'filed');
        const res = await fetch(`/api/deals/${d.id}/brief?format=html`, { headers: { authorization: `Bearer ${A.person.id}.${A.key}` } });
        setBrief(URL.createObjectURL(await res.blob()));
        say('The record carries the warning and the confirmation. The brief for a lawyer is ready: parties, terms, what was said, evidence hashes, and questions to ask. It is not legal advice.');
        return;
      }
      say('That is the whole loop: scan, speak, check, send, hear, approve, seal.');
    } catch (e) {
      if (e.message !== 'stopped') setCaption(`The story stopped: ${e.message}`);
    } finally { if (run.current === mine) setRunning(false); }
  }, [sc, durations, rpc]);

  const stop = () => { run.current += 1; setRunning(false); setGlow(null); };
  useEffect(() => { if (AUTO && Object.keys(durations).length) { const t = setTimeout(play, 1200); return () => clearTimeout(t); } return undefined; }, [durations]); // eslint-disable-line react-hooks/exhaustive-deps

  const aSub = `${LANGUAGES[sc.a.lang]?.name ?? sc.a.lang} · holds the code`;
  const bSub = `${LANGUAGES[sc.b.lang]?.name ?? sc.b.lang} · scans it`;
  const tabs = useMemo(() => script.scenarios.map((s) => ({ value: s.id, label: s.title })), []);
  // First visit only, and never in the automatic runs used to record the demo.
  useEffect(() => { if (AUTO) return undefined; const id = setTimeout(() => maybeTour({ id: 'stage' }), 900); return () => clearTimeout(id); }, []);

  return (
    <div className="site flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 px-5 py-3">
        <a href="/" className="display mr-2 text-xl no-underline" aria-label="Gawah, back to the front page">Gawah <span lang="hi" className="text-[var(--ink-soft)]">गवाह</span></a>
        <div id="tour-stories"><Tabs variant="segmented" value={pick} onValueChange={(v) => { if (!running) setPick(v); }} tabs={tabs} /></div>
        {running ? <Button variant="secondary" icon={<Stop weight="fill" />} onClick={stop}>Stop</Button> : <button type="button" className="btn cursor-pointer items-center gap-2 border-0" style={{ display: "inline-flex" }} onClick={play} data-play><Play weight="fill" />Play this story</button>}
        <span className="hidden text-sm text-[var(--ink-soft)] lg:block">{sc.blurb}</span>
        <nav id="tour-links" className="ml-auto flex items-center gap-4 text-sm"><button type="button" className="cursor-pointer border-0 bg-transparent p-0 underline" onClick={() => maybeTour({ id: 'stage', force: true })} data-tour>Take the tour</button><a href="/app" target="_blank" rel="noreferrer">Use it yourself</a><a href="/ledger">Ledger</a></nav>
      </header>
      <main id="tour-phones" className="flex min-h-0 flex-1 items-start justify-center gap-10 px-4 pb-2">
        <Phone ref={frames.a} src="/app?dev=a&embed=1" scale={scale} name={sc.a.name} role="A" sub={aSub} glow={glow === 'a'} />
        <Phone ref={frames.b} src="/app?dev=b&embed=1" scale={scale} name={sc.b.name} role="B" sub={bSub} glow={glow === 'b'} />
      </main>
      <p role="status" aria-live="polite" className="mx-auto mb-3 min-h-[3.25rem] max-w-3xl px-5 text-center text-[17px] leading-snug" data-caption>{caption}</p>
      <p className="pb-2 text-center text-xs text-[var(--ink-soft)]">Spoken lines in these stories are prepared voice clips and are marked “demo” on the deal. The recording, the rules, the approvals and the ledger are real. Gawah is a shared record, not a legal contract.</p>
      {brief && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/55 p-6" role="dialog" aria-label="Lawyer brief">
          <div className="flex h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center gap-2 border-b px-4 py-2"><FilePdf /><strong className="flex-1">Brief for a lawyer</strong><Button size="sm" shape="square" variant="ghost" aria-label="Close" icon={<X />} onClick={() => setBrief(null)} /></div>
            <iframe title="Lawyer brief" src={brief} className="min-h-0 flex-1" />
          </div>
        </div>
      )}
    </div>
  );
}
