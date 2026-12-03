import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Banner, Button, Input, Tabs } from '@cloudflare/kumo';
import { ArrowsClockwise, Check, Download, FileText, Gavel, Microphone, PaperPlaneRight, Play, SkipForward, SpeakerHigh, Stop, Warning } from '@phosphor-icons/react';
import { blobCall, call, langName, sleep } from './device.js';
import { isMachine } from '../../src/langs.js';
import { maybeTour } from './tour.js';
import { LanguagePicker } from './LanguagePicker.jsx';
import { listen, liveTextAvailable, micAvailable, startRecording, toBase64 } from './audio.js';
import { speak } from './voice.js';
import { Avatar, Card, Label, Screen, StatusBadge, Wave, useAction } from './ui.jsx';
import { LivePanel } from './LivePanel.jsx';
import { asciiDigits } from './digits.js';

const pick = (lang, en, hi) => (lang === 'hi' ? hi : en);

async function playClip(deal, sha, me) {
  const url = URL.createObjectURL(await blobCall('GET', `/api/deals/${deal.id}/clips/${sha}`, null, me));
  const a = new Audio(url);
  await a.play();
  return a;
}

function ClipButton({ d, sha, ctx }) {
  const [on, setOn] = useState(false);
  const audio = useRef(null);
  const request = useRef(0);
  useEffect(() => () => { request.current++; audio.current?.pause(); }, []);
  const toggle = async () => {
    if (on) {
      request.current++;
      audio.current?.pause();
      if (audio.current) audio.current.currentTime = 0;
      audio.current = null;
      setOn(false);
      return;
    }
    const current = ++request.current;
    setOn(true);
    try {
      const playing = await playClip(d, sha, ctx.me);
      if (current !== request.current) { playing.pause(); return; }
      audio.current = playing;
      playing.onended = () => { audio.current = null; setOn(false); };
    } catch { if (current === request.current) setOn(false); }
  };
  return <Button size="sm" variant="secondary" icon={on ? <Stop /> : <Play />} onClick={toggle}>{ctx.t(on ? 'stop' : 'play')}</Button>;
}

/** The words, in the language they were said and in the others the viewer needs. */
function Statements({ d, ctx }) {
  const { t, lang } = ctx;
  if (!d.statements.length) return null;
  const first = d.statements[0];
  const spoken = first.detected ? first.lang : null; // only where the writing itself settles the language
  // English is the standard form for everyone. The listener also gets their own screen language.
  const others = [...new Set(['en', ...(d.initiator ? [] : [lang])])].filter((l) => l !== spoken);
  return (
    <Card>
      <Label>{t('saidBy', { name: d.starter.name })}{spoken ? ` · ${langName(spoken)}` : ''}</Label>
      <ul className="space-y-2">
        {d.statements.map((s, i) => (
          <li key={i} className="ruled serif py-1 text-[19px]" lang={s.detected ? s.lang : undefined}>
            “{s.text}”
            {s.read?.how === 'translation' && (
              <div className="mt-1 rounded-md border border-dashed border-kumo-line bg-kumo-canvas px-3 py-2 font-[Mukta,sans-serif] text-[15px]" lang="en" data-read-from="translation">
                <span className="block text-[13px] font-semibold text-kumo-subtle">{t('readFromMt', { provider: s.read.provider ? ` (${s.read.provider})` : '' })}</span>
                “{s.read.english}”{s.read.numbers === 'from-words' && <span className="mt-1 block text-[13px] text-kumo-subtle">{t('numbersFromWords')}</span>}
              </div>
            )}
            {s.read?.how === 'none' && <div className="mt-1 font-[Mukta,sans-serif] text-[14px] text-kumo-subtle" data-read-from="none">{t('readNone')}</div>}
            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-[Mukta,sans-serif] text-base">
              <Badge variant="outline">{s.via === 'demo' ? t('demo') : s.via}</Badge>
              {s.provider && <Badge variant="outline">{s.provider}</Badge>}
              {s.clip && <><Badge variant="success"><SpeakerHigh className="mr-1 inline" />{t('audioKept')} · {s.clip.slice(0, 8)}</Badge><ClipButton d={d} sha={s.clip} ctx={ctx} /></>}
            </div>
          </li>
        ))}
      </ul>
      {others.map((l) => d.translation?.[l] && (
        <div key={l} className="mt-3 rounded-md border border-dashed border-kumo-line bg-kumo-canvas px-3 py-2.5" lang={l}>
          <span className="mb-0.5 block text-[13px] font-semibold text-kumo-subtle">{langName(l)} · {d.translation.provider}</span>
          {d.translation[l]}
        </div>
      ))}
    </Card>
  );
}

function Summary({ d, ctx }) {
  const { t, lang } = ctx;
  if (!d.terms.length) return null;
  return (
    <Card>
      <Label>{t('summary')} · {t('summaryRules')}</Label>
      <ul className="space-y-1 text-[15px]" lang={lang}>{d.summary.rules.map((l, i) => <li key={i} className="flex gap-2"><Check className="mt-1 shrink-0 text-kumo-success" />{l}</li>)}</ul>
      {d.initiator && lang !== 'en' && (
        <ul className="mt-2 space-y-1 border-t border-kumo-line pt-2 text-sm text-kumo-subtle" lang="en">{d.summary.rulesEn.map((l, i) => <li key={i}>{l}</li>)}</ul>
      )}
      {d.summary.ai && (
        <div className="mt-3 rounded-lg bg-kumo-recessed px-3 py-2 text-sm">
          <Badge variant="outline">AI · {d.summary.ai.provider}</Badge>
          {d.summary.ai.mine && <p className="mt-1" lang={lang}>{d.summary.ai.mine}</p>}
          {d.initiator && lang !== 'en' && d.summary.ai.en && <p className="mt-1 text-kumo-subtle" lang="en">{d.summary.ai.en}</p>}
          <p className="mt-1 text-xs text-kumo-subtle">{t('aiSummary')}</p>
        </div>
      )}
    </Card>
  );
}

/** Says where a machine-tier language's wording came from, or why it is English. */
function MachineNote({ loc, t }) {
  if (!loc) return <p className="mt-2 text-xs text-kumo-subtle">{t('unrevMachine')}</p>;
  const text = loc.note === 'machine' || loc.note === 'partly' ? t('machineMade', { provider: loc.provider ?? 'a model' })
    : loc.note === 'no-model' ? t('machineNone') : t('machineEnglish');
  return <p className="mt-2 text-xs text-kumo-subtle" role="note">{text} {t('unrevMachine')}</p>;
}

function Lawyer({ d, ctx, run, loc }) {
  const { t, lang, me } = ctx;
  if (d.lawyer.level === 'none') return null;
  const open = async () => {
    const blob = await blobCall('GET', `/api/deals/${d.id}/brief`, null, me);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gawah-lawyer-brief-${d.id}.html`;
    a.click();
  };
  const alert = d.lawyer.level === 'required' || d.lawyer.level === 'strong';
  const title = d.lawyer.level === 'required' ? t('lawReq') : d.lawyer.level === 'strong' ? t('lawStrong') : t('lawRec');
  const ack = d.lawyer.level === 'strong' && d.initiator && d.status === 'draft';
  return (
    <>
      <Banner variant={alert ? 'alert' : 'default'} icon={<Gavel />} lang={lang} title={title}
        description={<>
          {d.lawyer.warning && <p className="mb-2 text-sm">{loc?.warning?.text ?? d.lawyer.warning}</p>}
          <ul className="list-disc pl-5 text-sm">{d.lawyer.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </>}
        action={<Button size="sm" variant="secondary" icon={<Download />} onClick={open}>{t('brief')}</Button>} />
      {ack && (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-kumo-line px-3 py-2.5 text-sm" lang={lang}>
          <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={d.lawyer.acknowledged} disabled={d.lawyer.acknowledged}
            onChange={() => run(`/api/deals/${d.id}/lawyer-ack`).catch(() => {})} data-ack />
          <span>{loc?.ackLabel?.text ?? d.lawyer.ackLabel}</span>
        </label>
      )}
    </>
  );
}

async function download(me, path, name) {
  const blob = await blobCall('GET', path, null, me);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function Evidence({ d, ctx }) {
  const { t, me } = ctx;
  const [err, setErr] = useState('');
  const get = (path, name) => download(me, path, name).catch((e) => setErr(e.message));
  return (
    <Card data-documents>
      <p className="mb-2 text-sm text-kumo-subtle">{t('docSub')}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" icon={<FileText />} onClick={() => get(`/api/deals/${d.id}/document`, `gawah-deal-${d.id}.html`)} data-doc>{t('doc')}</Button>
        <Button size="sm" variant="secondary" icon={<Download />} onClick={() => get(`/api/deals/${d.id}/bundle`, `gawah-deal-${d.id}.zip`)} data-bundle>{t('docBundle')}</Button>
      </div>
      <p className="mb-2 mt-3 text-sm text-kumo-subtle">{t('evidenceSub')}</p>
      <Button size="sm" variant="secondary" icon={<Download />} onClick={() => get(`/api/deals/${d.id}/evidence`, `gawah-evidence-${d.id}.md`)}>{t('evidence')}</Button>
      {err && <p className="mt-2 text-sm text-kumo-danger" role="alert">{err}</p>}
    </Card>
  );
}

/** Desktop only: the facts about this deal, beside the words. */
function Details({ d, ctx }) {
  const { t } = ctx;
  const row = (k, v) => v != null && v !== '' && <div className="flex justify-between gap-3 border-b border-kumo-line py-1.5 text-sm last:border-0"><dt className="shrink-0 text-kumo-subtle">{k}</dt><dd className="min-w-0 text-right font-medium">{v}</dd></div>;
  const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const approvals = Object.values(d.approvals);
  return (
    <aside className="space-y-4" data-details aria-label={t('details')}>
      <Card>
        <Label>{t('details')}</Label>
        <dl>
          {row(t('dealNo'), `#${d.id}${d.amends != null ? ` · ↻ #${d.amends}` : ''}`)}
          {row(t('started'), when(d.createdAt))}
          {row(t('partiesH'), `${d.starter.name}, ${d.starter.id === d.me.id ? d.other.name : d.me.name}`)}
          {row(t('howCareful'), t(d.strictness))}
          {row(t('pickedBy'), d.levelBy)}
          {d.consent?.recording && row(t('recording'), when(d.consent.recording.at))}
        </dl>
      </Card>
      <Card>
        <Label>{t('approvalsH')}</Label>
        {approvals.length ? <ul className="space-y-1 text-sm">{approvals.map((a) => <li key={a.name} className="flex justify-between gap-2"><span className="flex items-center gap-1.5"><Check className="text-kumo-success" weight="bold" />{a.name}</span><span className="text-kumo-subtle">{when(a.at)} · {a.via}</span></li>)}</ul> : <p className="text-sm text-kumo-subtle">—</p>}
      </Card>
      <Card>
        <Label>{t('recordings')}</Label>
        {d.clips.length ? (
          <ul className="space-y-2 text-sm">{d.clips.map((c) => (
            <li key={c.sha256} className="flex items-center justify-between gap-2">
              <span className="min-w-0"><span className="block truncate">{c.byName} · {c.kind}</span><code className="text-xs text-kumo-subtle">{c.sha256.slice(0, 16)}… · {Math.max(1, Math.round(c.bytes / 1024))} KB</code></span>
              <ClipButton d={d} sha={c.sha256} ctx={ctx} />
            </li>
          ))}</ul>
        ) : <p className="text-sm text-kumo-subtle">—</p>}
      </Card>
      {d.record && (
        <Card>
          <Label>{t('seal')}</Label>
          <p className="text-sm"><Badge variant="success">{t('version')} {d.record.label}</Badge> #{d.record.id}</p>
          <p className="mt-2 text-xs text-kumo-subtle">{t('sealOf')}</p><code className="break-all text-xs">{d.record.hash}</code>
          {d.record.prevHash && <><p className="mt-2 text-xs text-kumo-subtle">{t('prevSeal')}</p><code className="break-all text-xs">{d.record.prevHash}</code></>}
        </Card>
      )}
    </aside>
  );
}

function Skipped({ d, ctx }) {
  const skipped = d.checklist.filter((i) => i.status === 'waived');
  if (!skipped.length) return null;
  return (
    <Card>
      <Label>{ctx.t('skippedTitle', { name: d.starter.name })}</Label>
      <ul className="list-disc space-y-0.5 pl-5 text-sm" lang={ctx.lang}>{skipped.map((i) => <li key={i.id}>{i.q}</li>)}</ul>
    </Card>
  );
}

// ---- A: the questions that close gaps ----------------------------------------------------------

function Question({ item, d, ctx, run, highlight }) {
  const { t, lang } = ctx;
  const [text, setText] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (body) => { setBusy(true); try { await run(`/api/deals/${d.id}/answer`, { item: item.id, ...body }); } finally { setBusy(false); } };
  const done = item.status !== 'open';
  return (
    <li className={`rounded-lg border px-3 py-2.5 ${done ? 'border-kumo-line bg-kumo-recessed' : highlight ? 'border-kumo-brand ring-2 ring-kumo-brand/30' : 'border-kumo-line bg-kumo-base'}`} lang={lang}>
      <div className="flex items-start gap-2">
        {item.status === 'fixed' ? <Check className="mt-0.5 shrink-0 text-kumo-success" weight="bold" /> : item.status === 'waived' ? <SkipForward className="mt-0.5 shrink-0 text-kumo-subtle" /> : <Warning className="mt-0.5 shrink-0 text-kumo-warning" />}
        <p className={`flex-1 text-[15px] ${done ? 'text-kumo-subtle' : ''}`}>{item.q}{item.ai && <Badge variant="outline" className="ml-1.5">AI</Badge>}</p>
        {item.status === 'waived' && <Badge variant="neutral">{t('skipped')}</Badge>}
      </div>
      {!done && (
        <div className="mt-2 space-y-2">
          {item.type === 'choice' && (
            <>
              {item.withText && <Input aria-label="Details" size="sm" placeholder="…" value={text} onChange={(e) => setText(e.target.value)} />}
              <div className="flex flex-wrap gap-1.5">{item.choices.map((c) => <Button key={c.id} size="sm" variant="secondary" loading={busy} data-choice={c.id} onClick={() => send({ choice: c.id, text })}>{c.label}</Button>)}</div>
            </>
          )}
          {item.type === 'number' && <div className="flex gap-2"><Input aria-label={item.q} inputMode="numeric" size="sm" className="flex-1" value={value} onChange={(e) => setValue(asciiDigits(e.target.value))} /><Button size="sm" variant="primary" loading={busy} disabled={!value} onClick={() => send({ value: Number(value) })}>{t('answer')}</Button></div>}
          {item.type === 'text' && <div className="flex gap-2"><Input aria-label={item.q} size="sm" className="flex-1" value={text} onChange={(e) => setText(e.target.value)} /><Button size="sm" variant="primary" loading={busy} disabled={!text.trim()} onClick={() => send({ text })}>{t('answer')}</Button></div>}
          <Button size="sm" variant="ghost" icon={<SkipForward />} disabled={busy} onClick={() => send({ skip: true })}>{t('skip')}</Button>
        </div>
      )}
    </li>
  );
}

function Questions({ d, ctx, run, reg }) {
  const { t, cfg, lang } = ctx;
  const [hl, setHl] = useState(null);
  useAction(reg, 'answer', async ({ item, body, ms = 1400 }) => { setHl(item); await sleep(ms); await run(`/api/deals/${d.id}/answer`, { item, ...body }); setHl(null); });
  if (!d.checklist.length) return null;
  return (
    <Card>
      <Label>{t('gaps')}</Label>
      <p className="mb-2 text-xs text-kumo-subtle">{t('gapsSub', { name: d.other.name })}</p>
      <ul className="space-y-2">{d.checklist.map((i) => <Question key={i.id} item={i} d={d} ctx={ctx} run={run} highlight={hl === i.id} />)}</ul>
      {d.strictness === 'important' && cfg?.providers?.llm?.length > 0 && (
        <Button className="mt-2" size="sm" variant="ghost" onClick={() => run(`/api/deals/${d.id}/suggest`, {})}>{t('moreQ')}</Button>
      )}
      <span className="hidden" lang={lang} />
    </Card>
  );
}

// ---- A: saying the deal -------------------------------------------------------------------------

function Recorder({ d, ctx, run, reg }) {
  const { t, lang, me, cfg, settings } = ctx;
  const [phase, setPhase] = useState('idle'); // idle | rec | busy | confirm
  const [live, setLive] = useState('');
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState('');
  const [secs, setSecs] = useState(0);
  const rec = useRef(null);
  const listener = useRef(null);
  const fake = useRef(null);
  const pending = useRef(null);
  const canMic = micAvailable();
  const serverStt = cfg?.providers?.stt?.length > 0;

  useEffect(() => {
    if (phase !== 'rec') return undefined;
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const post = useCallback(async (body) => {
    setPhase('busy');
    try { await run(`/api/deals/${d.id}/statement`, body); setPhase('idle'); setTyped(''); setLive(''); pending.current = null; }
    catch (e) { setErr(e.message); setPhase(body.text || pending.current ? 'confirm' : 'idle'); }
  }, [d.id, run]);

  const begin = async () => {
    setErr(''); setLive(''); setSecs(0);
    try {
      rec.current = await startRecording();
      if (settings.stt !== 'offline') listener.current = listen(lang, setLive);
      setPhase('rec');
    } catch (e) { setErr(e.message); }
  };

  const finish = async () => {
    setPhase('busy');
    listener.current?.stop();
    try {
      const { wav, samples } = await rec.current.stop();
      const audio = toBase64(wav);
      let text = listener.current?.text || live;
      if (settings.stt === 'offline') {
        const { transcribeOffline } = await import('./offline.js');
        text = await transcribeOffline(samples, lang);
      } else if (serverStt && settings.stt === 'auto') {
        text = ''; // the server hears the recording itself
      }
      pending.current = { audio, mime: 'audio/wav' };
      if (!text && !(serverStt && settings.stt === 'auto')) { setTyped(''); setPhase('confirm'); setErr(pick(lang, 'Could not turn the recording into words here. Type what was said; the recording is still kept.', 'यहाँ रिकॉर्डिंग को शब्दों में नहीं बदल पाए। जो कहा गया वह लिखें; रिकॉर्डिंग फिर भी रखी जाएगी।')); return; }
      await post({ text: text || undefined, via: 'voice', ...pending.current });
    } catch (e) { setErr(e.message); setPhase('idle'); }
  };

  // The stage drives this to show a spoken statement: real recording is replaced by a clip of real speech.
  useAction(reg, 'speak', async ({ text, audioUrl, extras, ms = 5000 }) => {
    setErr(''); setLive(''); setSecs(0); setPhase('rec');
    const t0 = Date.now();
    fake.current = () => 0.25 + 0.55 * Math.abs(Math.sin((Date.now() - t0) / 170)) * (0.5 + 0.5 * Math.sin((Date.now() - t0) / 700));
    const words = text.split(/\s+/);
    for (let i = 1; i <= words.length; i++) { setLive(words.slice(0, i).join(' ')); await sleep(ms / words.length); }
    fake.current = null;
    setPhase('busy');
    let audio; let mime;
    if (audioUrl) { audio = toBase64(await (await fetch(audioUrl)).arrayBuffer()); mime = 'audio/wav'; }
    await post({ text, via: 'demo', audio, mime, demoExtras: extras });
  });

  const start = () => (phase === 'rec' ? finish() : begin());
  const level = () => (fake.current ? fake.current() : rec.current?.level?.() ?? 0);

  return (
    <Card>
      <div className="flex flex-col items-center gap-3 py-1">
        <Wave active={phase === 'rec'} level={level} />
        {phase === 'rec' && <p className="flex items-center gap-1.5 text-sm font-medium text-kumo-danger"><span className="rec-dot size-2 rounded-full bg-kumo-danger" />{t('recording')} · {String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</p>}
        {phase === 'rec' && live && <p className="ruled serif max-h-32 w-full overflow-y-auto py-1 text-[19px]" lang={lang} aria-live="polite">{live}</p>}
        {phase !== 'confirm' && (
          <>
            <button type="button" className="mic" data-rec={phase === 'rec'} disabled={phase === 'busy' || (!canMic && phase === 'idle')} onClick={start} data-record
              aria-label={phase === 'rec' ? t('listening') : phase === 'busy' ? t('processing') : t('tapSpeak')}>
              {phase === 'busy' ? <span className="size-8 animate-spin rounded-full border-4 border-white/30 border-t-white" /> : phase === 'rec' ? <Stop weight="fill" size={38} /> : <Microphone weight="fill" size={42} />}
            </button>
            <p className="serif text-lg" aria-live="polite">{phase === 'rec' ? t('listening') : phase === 'busy' ? t('processing') : t('tapSpeak')}</p>
          </>
        )}
        {d.amends != null && phase === 'idle' && <p className="text-xs text-kumo-subtle">{t('changeOnly')}</p>}
      </div>
      {(phase === 'idle' || phase === 'confirm') && (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) post({ text: typed.trim(), via: pending.current ? 'voice' : 'text', ...(pending.current ?? {}) }); }}>
          <Input size="lg" className="flex-1" aria-label={t('typePh')} placeholder={phase === 'confirm' ? t('typePh') : t('typeInstead')} value={typed} onChange={(e) => setTyped(e.target.value)} />
          <Button type="submit" variant="secondary" shape="square" aria-label={t('add')} disabled={!typed.trim()} icon={<PaperPlaneRight />} />
        </form>
      )}
      {err && <p className="mt-2 text-sm text-kumo-danger" role="alert">{err}</p>}
      {!canMic && <p className="mt-2 text-xs text-kumo-subtle">{pick(lang, 'The microphone needs https or localhost. Typing works everywhere.', 'माइक्रोफ़ोन के लिए https या localhost चाहिए। टाइप करना हर जगह चलता है।')}</p>}
      {!liveTextAvailable && canMic && !serverStt && <p className="mt-2 text-xs text-kumo-subtle">{pick(lang, 'This browser cannot turn speech into words by itself. You will be asked to type it; the recording is still kept.', 'यह ब्राउज़र खुद बोले हुए को शब्द नहीं बना सकता। आपको लिखना होगा; रिकॉर्डिंग फिर भी रखी जाएगी।')}</p>}
    </Card>
  );
}

// ---- the screens ---------------------------------------------------------------------------------

function Sealed({ d, ctx }) {
  const { t, lang } = ctx;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2"><span className="stamp serif text-2xl">{t('sealed')}</span>{d.demo && <Badge variant="outline">{t('demo')}</Badge>}</div>
      <p className="mt-3 flex flex-wrap items-center gap-2"><Badge variant="success">{t('version')} {d.record.label}</Badge><span className="text-xs text-kumo-subtle">#{d.record.id} · {t('seal')} {d.record.hash.slice(0, 12)}</span></p>
      <ul className="ruled serif mt-3 text-[19px]" lang={lang}>{d.terms.map((x, i) => <li key={i}>{x.text}</li>)}</ul>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {Object.values(d.approvals).map((a) => <Badge key={a.name} variant="outline">{a.name} ✓ {new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Badge>)}
        {d.clips.length > 0 && <Badge variant="outline"><SpeakerHigh className="mr-1 inline" />{d.clips.length}</Badge>}
      </div>
      <p className="mt-2 text-xs text-kumo-subtle">{t('sealedSub')}</p>
    </Card>
  );
}

export function DealScreen({ id, ctx, reg }) {
  const { me, t, lang, pop, push, replace, settings, cfg, setMe } = ctx;
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState('');
  const [loc, setLoc] = useState(null);
  const voice = useRef(null);
  const alive = useRef(true);

  const refresh = useCallback(async () => { try { const v = await call('GET', `/api/deals/${id}`, null, me); if (alive.current) { setD(v); setErr(''); } } catch (e) { if (alive.current) setErr(e.message); } }, [id, me]);
  useEffect(() => {
    alive.current = true;
    refresh();
    const timer = setInterval(refresh, 1100);
    return () => { alive.current = false; clearInterval(timer); voice.current?.stop(); };
  }, [refresh]);

  // For a language with no fixed wording: Gawah's own sentences, machine-translated and number-checked on the server.
  const machineLang = isMachine(lang);
  const sig = d ? `${d.rev}:${d.status}:${d.lawyer.level}:${d.checklist.length}` : '';
  useEffect(() => {
    if (!machineLang || !d) { setLoc(null); return undefined; }
    let live = true;
    call('GET', `/api/deals/${id}/localised`, null, me).then((r) => { if (live) setLoc(r); }).catch(() => { if (live) setLoc(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machineLang, lang, id, me, sig]);
  // First time a draft is open for speaking. Not on the demo stage's phones (they are framed and the stage narrates).
  const draftOpen = Boolean(d?.initiator && d?.status === 'draft');
  useEffect(() => { if (!draftOpen) return undefined; const id = setTimeout(() => maybeTour({ id: 'deal', lang }), 900); return () => clearTimeout(id); }, [draftOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const explain = loc?.explain?.text ?? d?.explain;

  const run = useCallback(async (path, body) => { setErr(''); try { const v = await call('POST', path, body ?? {}, me); setD(v); return v; } catch (e) { setErr(e.message); throw e; } }, [me]);

  // `arg` is nothing (the button), a number of milliseconds, or { ms, audioUrl } from the demo stage,
  // where a prepared clip of the same words stands in for the voice so the demo sounds the same everywhere.
  const hear = useCallback(async (arg) => {
    if (!d) return;
    const ms = typeof arg === 'number' ? arg : arg?.ms;
    const audioUrl = typeof arg === 'object' ? arg?.audioUrl : null;
    voice.current?.stop();
    setSpeaking(true);
    let v;
    if (audioUrl && d.demo) {
      try { (window.top.__audioLog ??= []).push({ clip: audioUrl.split('/').pop().replace('.wav', ''), t: Date.now() }); } catch { /* not framed */ }
      const a = new Audio(audioUrl);
      v = { stop: () => a.pause(), done: a.play().then(() => new Promise((r) => { a.onended = r; a.onerror = r; })).catch(() => {}) };
    } else v = speak({ text: explain, lang, engine: settings.voice, me, providers: cfg?.providers });
    voice.current = v;
    await Promise.race([v.done, ...(ms ? [sleep(ms)] : [])]);
    if (voice.current === v) { v.stop(); setSpeaking(false); }
  }, [d, explain, lang, settings.voice, me, cfg]);

  useAction(reg, 'ack', async () => { await run(`/api/deals/${id}/lawyer-ack`); });
  useAction(reg, 'send', async () => { await run(`/api/deals/${id}/send`); });
  useAction(reg, 'hear', (arg) => hear(arg));
  useAction(reg, 'lang', async (l) => { const r = await call('PATCH', '/api/me', { lang: l }, me); setMe({ ...me, person: r.person }); });
  useAction(reg, 'approve', async () => { await run(`/api/deals/${id}/approve`, { via: 'tap' }); });
  useAction(reg, 'amend', async (extra = {}) => { const v = await call('POST', '/api/deals', { with: d.other.id, amends: d.record.id, consent: true, ...extra }, me); replace({ name: 'deal', id: v.id }); });

  if (!d) return <Screen title="…" onBack={pop} lang={lang}><p className="text-sm text-kumo-subtle">{err || '…'}</p></Screen>;

  const starter = d.starter.name;
  const setLang = async (l) => {
    const r = await call('PATCH', '/api/me', { lang: l }, me);
    setMe({ ...me, person: r.person });
  };

  let footer = null;
  let body;
  if (d.status === 'filed') {
    body = (
      <>
        <Sealed d={d} ctx={ctx} />
        <Statements d={d} ctx={ctx} />
        <Skipped d={d} ctx={ctx} />
        <Lawyer d={d} ctx={ctx} run={run} loc={loc} />
        <Evidence d={d} ctx={ctx} />
      </>
    );
    footer = (
      <div className="flex gap-2">
        <Button className="flex-1" variant="secondary" icon={<ArrowsClockwise />} onClick={async () => { try { const v = await call('POST', '/api/deals', { with: d.other.id, amends: d.record.id, consent: true, strictness: d.strictness, demo: d.demo }, me); replace({ name: 'deal', id: v.id }); } catch (e) { setErr(e.message); } }}>{t('amend')}</Button>
        <Button variant="ghost" onClick={() => push({ name: 'ledger' })} icon={<FileText />}>{t('ledger')}</Button>
      </div>
    );
  } else if (d.status === 'cancelled') {
    body = <Card>{t('cancelled')}</Card>;
  } else if (d.initiator && d.status === 'draft') {
    const blocked = !d.canSend || d.open > 0 || !d.terms.length;
    body = (
      <>
        {d.escalations?.length > 0 && <Banner variant="default" icon={<Gavel />} lang={lang} data-raised title={t('raisedTitle', { level: t(d.strictness) })} description={<ul className="list-disc pl-5 text-sm">{[...new Set(d.escalations.flatMap((e) => e.reasons))].map((r) => <li key={r}>{r}</li>)}</ul>} />}
        {d.note && <Banner variant="alert" text={`${t('note', { name: d.note.name })}${d.note.text ? `: “${d.note.text}”` : ''}`} lang={lang} />}
        {cfg?.live?.available && !d.demo && <LivePanel d={d} ctx={ctx} run={run} />}
        <Recorder d={d} ctx={ctx} run={run} reg={reg} />
        <Statements d={d} ctx={ctx} />
        <Summary d={d} ctx={ctx} />
        {d.statements.length > 0 && <Questions d={d} ctx={ctx} run={run} reg={reg} />}
        <Lawyer d={d} ctx={ctx} run={run} loc={loc} />
      </>
    );
    footer = (
      <div className="space-y-1.5">
        <Button className="w-full" size="lg" variant="primary" disabled={blocked} icon={<PaperPlaneRight weight="fill" />} onClick={() => run(`/api/deals/${id}/send`).catch(() => {})} data-send>{t('send', { name: d.other.name })}</Button>
        <p className="text-center text-xs text-kumo-subtle">{d.open > 0 ? t('answerFirst') : !d.terms.length ? t('needAmount') : d.lawyer.level === 'strong' && !d.lawyer.acknowledged ? t('ackFirst') : t('sendHelp', { name: d.other.name })}</p>
      </div>
    );
  } else if (d.initiator && d.status === 'sent') {
    body = (
      <>
        <Banner variant="default" text={t('waiting', { name: d.other.name })} lang={lang} />
        <Statements d={d} ctx={ctx} />
        <Summary d={d} ctx={ctx} />
        <Skipped d={d} ctx={ctx} />
        <Lawyer d={d} ctx={ctx} run={run} loc={loc} />
      </>
    );
    footer = <Button className="w-full" variant="ghost" onClick={() => run(`/api/deals/${id}/change`).catch(() => {})}>{t('withdraw')}</Button>;
  } else if (!d.initiator && d.status === 'draft') {
    body = <Card>{t('stillWriting', { name: starter })}</Card>;
  } else {
    // B: listens, reads in their own language, approves.
    body = (
      <>
        <div className="flex items-center gap-3">
          <Avatar name={starter} size={44} />
          <p className="flex-1 text-lg font-semibold leading-snug">{t('sentYou', { name: starter })}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-kumo-subtle">{t('yourDefault')}</span>
          <LanguagePicker size="sm" value={lang} onChange={setLang} t={t} />
        </div>
        <Card className={speaking ? 'ring-2 ring-kumo-brand/40' : ''}>
          <Button className="w-full" size="lg" variant={speaking ? 'secondary' : 'primary'} icon={speaking ? <Stop weight="fill" /> : <SpeakerHigh weight="fill" />} onClick={() => (speaking ? (voice.current?.stop(), setSpeaking(false)) : hear())} data-hear>{speaking ? t('stopHear') : t('hear')}</Button>
          <p className="serif mt-3.5 text-[20px] leading-[1.6]" lang={lang}>{explain}</p>
          {machineLang && <MachineNote loc={loc} t={t} />}
        </Card>
        <Statements d={d} ctx={ctx} />
        <Summary d={d} ctx={ctx} />
        <Skipped d={d} ctx={ctx} />
        <Lawyer d={d} ctx={ctx} run={run} loc={loc} />
      </>
    );
    footer = changing ? (
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(`/api/deals/${id}/change`, { note }).then(() => setChanging(false)).catch(() => {}); }}>
        <Input className="flex-1" autoFocus aria-label={t('changePh')} placeholder={t('changePh')} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" variant="primary">{t('sendChange')}</Button>
      </form>
    ) : (
      <div className="flex gap-2">
        <Button className="flex-1" size="lg" variant="primary" icon={<Check weight="bold" />} onClick={() => run(`/api/deals/${id}/approve`, { via: 'tap' }).catch(() => {})} data-approve>{t('approve')}</Button>
        <Button size="lg" variant="secondary" onClick={() => setChanging(true)}>{t('askChange')}</Button>
      </div>
    );
  }

  return (
    <Screen title={`${d.amends != null ? '↻ ' : ''}${d.other.name}`} sub={`${t(d.strictness)}${d.demo ? ` · ${t('demo')}` : ''}`} onBack={pop} right={<StatusBadge status={d.status} t={t} />} footer={footer} lang={lang}>
      {err && <p className="rounded-lg bg-kumo-danger/10 px-3 py-2 text-sm text-kumo-danger" role="alert">{err}</p>}
      {ctx.wide ? <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]"><div className="min-w-0 space-y-4">{body}</div><Details d={d} ctx={ctx} /></div> : body}
    </Screen>
  );
}
