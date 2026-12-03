import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Banner, Button, Input, Switch, Tabs } from '@cloudflare/kumo';
import { ArrowsClockwise, Camera, CaretRight, FileText, Gear, Plus } from '@phosphor-icons/react';
import { call, clearMe, loadMe, loadSettings, saveMe, saveSettings, sleep } from './device.js';
import { tr } from './i18n.js';
import { DealScreen } from './DealScreen.jsx';
import { Scan, idFromCode } from './Scan.jsx';
import { Avatar, Card, Label, Screen, StatusBadge, useAction, useQr } from './ui.jsx';
import { langName, ROOM } from './device.js';
import { ALL_LANGUAGES, isMachine } from '../../src/langs.js';
import { LanguagePicker } from './LanguagePicker.jsx';
import { maybeTour } from './tour.js';

const LEVELS = ['casual', 'standard', 'important'];

// ---- first run ----------------------------------------------------------------------------------

function Onboard({ onDone, hint }) {
  const [name, setName] = useState(hint?.name ?? '');
  const [lang, setLang] = useState(hint?.lang ?? 'hi');
  const [err, setErr] = useState('');
  const t = (k, v) => tr(lang, k, v);
  const go = async () => { try { onDone(await call('POST', '/api/people', { name, lang })); } catch (e) { setErr(e.message); } };
  useAction(window.__reg, 'register', async ({ name: n, lang: l }) => { setName(n); setLang(l); await sleep(900); onDone(await call('POST', '/api/people', { name: n, lang: l })); });
  return (
    <Screen title={t('hello')} sub={t('helloSub')} lang={lang} footer={<Button className="w-full" size="lg" variant="primary" disabled={!name.trim()} onClick={go}>{t('go')}</Button>}>
      <div className="pt-2">
        <Label>{t('yourName')}</Label>
        <Input size="lg" className="w-full" aria-label={t('yourName')} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>
      <div>
        <Label>{t('yourLang')}</Label>
        <LanguagePicker value={lang} onChange={setLang} t={t} />
      </div>
      {isMachine(lang) ? <p className="text-xs text-kumo-subtle">{t('unrevMachine')}</p> : lang !== 'en' && <p className="text-xs text-kumo-subtle">{t('unrev')}</p>}
      {err && <p className="text-sm text-kumo-danger" role="alert">{err}</p>}
    </Screen>
  );
}

// ---- home ---------------------------------------------------------------------------------------

function Home({ ctx }) {
  const { me, t, lang, push, setMe } = ctx;
  const [contacts, setContacts] = useState([]);
  const [rows, setRows] = useState([]);
  const [gear, setGear] = useState(false);
  const url = `${location.origin}/j/${me.person.id}${ROOM ? `?room=${encodeURIComponent(ROOM)}` : ''}`;
  const qr = useQr(url, 420);

  useEffect(() => {
    let live = true;
    const tick = async () => {
      try {
        const [m, r] = await Promise.all([call('GET', '/api/me', null, me), call('GET', '/api/deals', null, me)]);
        if (live) { setContacts(m.contacts); setRows(r); }
      } catch { /* offline: keep what we have */ }
    };
    tick();
    const id = setInterval(tick, 1300);
    return () => { live = false; clearInterval(id); };
  }, [me]);

  // First visit only. Waits for the code to draw so the tour can point at it.
  const tourReady = Boolean(qr);
  useEffect(() => { if (!tourReady) return undefined; const id = setTimeout(() => maybeTour({ id: 'home', lang }), 1200); return () => clearTimeout(id); }, [tourReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const need = rows.filter((r) => r.needsMe && r.status === 'sent');
  const setLang = async (l) => setMe({ ...me, person: (await call('PATCH', '/api/me', { lang: l }, me)).person });

  return (
    <Screen title={me.person.name} sub={t('people')} lang={lang}
      right={<><Tabs variant="segmented" size="sm" value={lang} onValueChange={setLang} tabs={[{ value: 'hi', label: 'हि' }, { value: 'te', label: 'తె' }, { value: 'en', label: 'En' }, ...(isMachine(lang) ? [{ value: lang, label: ALL_LANGUAGES[lang].native }] : [])]} /><Button size="sm" shape="square" variant="ghost" aria-label={t('settings')} icon={<Gear />} onClick={() => setGear(!gear)} /></>}>
      {need.map((r) => (
        <div key={r.id} className="slip flex items-center gap-3 border-l-4 p-4" style={{ borderLeftColor: 'var(--gw-seal)' }}>
          <p className="min-w-0 flex-1 font-semibold">{t('sentYou', { name: r.other.name })}</p>
          <Button size="lg" variant="primary" onClick={() => push({ name: 'deal', id: r.id })}>{t('approve')}</Button>
        </div>
      ))}
      {ROOM && <Banner variant="default" lang={lang} title={t('roomTitle')} description={t('roomNote')} />}
      {gear && <Settings ctx={ctx} />}
      <section>
        <Label>{t('people')}</Label>
        {contacts.length === 0 ? (
          <div className="slip p-5 text-center">
            <p className="serif text-xl">{t('noPeople')}</p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {contacts.map((c) => {
              const flag = rows.some((r) => r.other.id === c.id && r.needsMe);
              return (
                <li key={c.id}>
                  <button type="button" className="slip flex min-h-[72px] w-full items-center gap-3.5 p-3.5 text-left active:bg-kumo-recessed" onClick={() => push({ name: 'contact', id: c.id })} data-contact={c.name}>
                    <Avatar name={c.name} size={44} />
                    <span className="min-w-0 flex-1"><strong className="block truncate text-lg font-semibold">{c.name}</strong><span className="text-sm text-kumo-subtle">{langName(c.lang)}</span></span>
                    {flag ? <span className="tag-seal">{t('waitingForYou')}</span> : <CaretRight className="text-kumo-subtle" weight="bold" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="slip flex items-center gap-4 p-4" data-my-code-card>
        <button type="button" className="shrink-0 rounded-md border border-kumo-line bg-white p-1.5" onClick={() => push({ name: 'code' })} data-my-code aria-label={t('myCode')}>
          {qr ? <img src={qr} alt={`QR ${me.person.name}`} className="h-24 w-24" /> : <div className="h-24 w-24" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="serif text-lg leading-snug">{t('myCode')}</p>
          <p className="mb-3 text-sm text-kumo-subtle">{t('myCodeSub')}</p>
          <Button className="w-full" size="lg" variant="primary" icon={<Camera weight="fill" />} onClick={() => push({ name: 'scan' })} data-scan>{t('scan')}</Button>
        </div>
      </section>
    </Screen>
  );
}

function Settings({ ctx }) {
  const { t, settings, setSettings, cfg, lang, onReset, me, setMe } = ctx;
  const changeLang = async (l) => setMe({ ...me, person: (await call('PATCH', '/api/me', { lang: l }, me)).person });
  const row = (key, label, opts) => (
    <div>
      <Label>{label}</Label>
      <Tabs variant="segmented" size="sm" value={settings[key]} onValueChange={(v) => setSettings({ ...settings, [key]: v })} tabs={opts} />
    </div>
  );
  return (
    <Card className="space-y-3" lang={lang}>
      <div>
        <Label>{t('yourLang')}</Label>
        <LanguagePicker value={lang} onChange={changeLang} t={t} id="settings-lang" />
      </div>
      {row('stt', t('stt'), [{ value: 'auto', label: t('auto') }, { value: 'browser', label: t('thisPhone') }, { value: 'offline', label: t('offline') }])}
      {row('voice', t('voice'), [{ value: 'auto', label: t('auto') }, { value: 'browser', label: t('thisPhone') }, { value: 'offline', label: t('offline') }, ...(cfg?.providers?.tts?.length ? [{ value: 'server', label: t('server') }] : [])])}
      <p className="text-xs text-kumo-subtle">{t('offlineHint')} Whisper (MIT) · Kokoro (Apache-2.0)</p>
      <p className="text-xs text-kumo-subtle">Server: speech {cfg?.providers?.stt?.join(', ') || '—'} · text {cfg?.providers?.llm?.join(', ') || '—'} · voice {cfg?.providers?.tts?.join(', ') || '—'}</p>
      <Button size="sm" variant="ghost" onClick={onReset}>{t('signOut')}</Button>
    </Card>
  );
}

/** The same choice, small: for the contact page. */
function LevelLine({ level, editable, by, onPick, t }) {
  return (
    <div className="slip p-3.5" data-level-line>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-kumo-subtle">{t('howCareful')}</span>
        {editable ? <Tabs variant="segmented" size="sm" value={level} onValueChange={onPick} tabs={LEVELS.map((l) => ({ value: l, label: t(l) }))} /> : <Badge variant="outline">{t(level)}</Badge>}
      </div>
      <p className="mt-1.5 text-xs text-kumo-subtle">{t(`${level}D`)} {editable ? t('levelBy') : t('levelFrom', { name: by ?? '' })}</p>
    </div>
  );
}

// ---- a person and what is between you -----------------------------------------------------------

function Contact({ ctx, id, reg }) {
  const { me, t, lang, pop, push, replace } = ctx;
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    const tick = () => call('GET', `/api/contacts/${id}`, null, me).then((d) => { if (live) { setData(d); setErr(''); } }).catch((e) => live && setErr(e.message));
    tick();
    const timer = setInterval(tick, 1500);
    return () => { live = false; clearInterval(timer); };
  }, [id, me]);
  const startAmend = async (rec) => replace({ name: 'setup', id, amends: rec.id });
  useAction(reg, 'newGawah', () => push({ name: 'setup', id }));
  useAction(reg, 'versions', async () => { const h = data?.history.find((x) => x.versions.length > 1); if (h) setOpen(h.chainId); });
  if (!data) return <Screen title="…" onBack={pop} lang={lang}>{err && <p className="text-sm text-kumo-danger">{err}</p>}</Screen>;
  const { person, history } = data;
  const setLevel = async (l) => { try { await call('PUT', `/api/contacts/${id}/level`, { level: l }, me); setData({ ...data, level: { ...data.level, value: l, chosen: true } }); } catch (e) { setErr(e.message); } };
  const mine = data.deals.filter((r) => r.initiator || r.status !== 'draft'); // the other person's unfinished drafts are theirs
  return (
    <Screen title={person.name} sub={langName(person.lang)} onBack={pop} lang={lang}
      footer={<Button className="w-full" size="lg" variant="primary" icon={<Plus weight="bold" />} onClick={() => push({ name: 'setup', id })} data-new>{t('newGawah')}</Button>}>
      {err && <p className="text-sm text-kumo-danger" role="alert">{err}</p>}
      <LevelLine level={data.level.value} editable={data.level.byMe} by={data.level.by} onPick={setLevel} t={t} />
      {mine.length > 0 && (
        <div>
          <Label>{t('inProgress')}</Label>
          <ul className="space-y-2">{mine.map((r) => (
            <li key={r.id}><button type="button" className="slip flex min-h-[60px] w-full items-center gap-2 p-3.5 text-left active:bg-kumo-recessed" onClick={() => push({ name: 'deal', id: r.id })}>
              <span className="flex-1 font-semibold">{r.amends != null ? '↻ ' : ''}{r.initiator ? '→' : '←'} {person.name}</span>{r.needsMe && <span className="tag-seal">{t('waitingForYou')}</span>}<StatusBadge status={r.status} t={t} />
            </button></li>
          ))}</ul>
        </div>
      )}
      <div>
        <Label>{t('earlier')}</Label>
        {history.length === 0 ? <p className="text-sm text-kumo-subtle" data-empty>{t('noEarlier', { name: person.name })}</p> : (
          <ul className="space-y-2">
            {history.map((h) => (
              <li key={h.chainId}>
                <Card data-history>
                  <div className="flex items-center gap-2">
                    <Badge variant="success">{h.label}</Badge>
                    {h.demo && <Badge variant="outline">{t('demo')}</Badge>}
                    <span className="ml-auto text-xs text-kumo-subtle">{new Date(h.at).toLocaleDateString()}</span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-[15px]" lang={lang}>{h.terms.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" icon={<ArrowsClockwise />} onClick={() => startAmend(h)} data-amend>{t('amend')}</Button>
                    {h.dealId != null && <Button size="sm" variant="secondary" icon={<FileText />} onClick={() => push({ name: 'deal', id: h.dealId })} data-open-deal>{t('openDeal')}</Button>}
                    {h.versions.length > 1 && <Button size="sm" variant="ghost" onClick={() => setOpen(open === h.chainId ? null : h.chainId)}>{h.versions.length} {t('version').toLowerCase()}</Button>}
                    {h.audio > 0 && <Badge variant="outline">🔊 {h.audio}</Badge>}
                  </div>
                  {open === h.chainId && (
                    <ul className="mt-2 space-y-1 border-t border-kumo-line pt-2 text-sm">{h.versions.map((v) => <li key={v.id}><Badge variant="info">{v.label}</Badge> <span className="text-kumo-subtle">{v.changes.map((c) => (c.field === 'term' ? `${c.to ? '+' : '−'} ${c.to ?? c.from}` : `${c.field} ${c.from} → ${c.to}`)).join(', ') || '—'}</span></li>)}</ul>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Screen>
  );
}

// ---- a new gawah --------------------------------------------------------------------------------

/** How careful to be. The person who showed their code picks it; the one who scanned sees it and cannot change it. */
function LevelBox({ level, editable, by, onPick, t }) {
  return (
    <div data-level-box>
      <Label>{t('howCareful')}</Label>
      <div className="space-y-2" role="radiogroup" aria-label={t('howCareful')}>
        {LEVELS.filter((l) => editable || l === level).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={level === l} aria-disabled={!editable} data-level={l} disabled={!editable && level !== l} onClick={() => editable && onPick(l)}
            className={`slip w-full min-h-[76px] p-4 text-left transition ${level === l ? '!border-2 !border-kumo-contrast bg-kumo-recessed' : ''} ${editable ? '' : 'cursor-default'}`}>
            <strong className="serif block text-xl">{t(l)}</strong>
            <span className="text-[15px] text-kumo-subtle">{t(`${l}D`)}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-kumo-subtle" data-level-note>{editable ? t('levelBy') : t('levelFrom', { name: by ?? '' })}</p>
    </div>
  );
}

function Setup({ ctx, id, amends, reg }) {
  const { me, t, lang, pop, replace, cfg } = ctx;
  const [level, setLevel] = useState(cfg?.defaultStrictness ?? 'standard');
  const [info, setInfo] = useState(null); // { value, byMe, by }
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  useEffect(() => { call('GET', `/api/people/${id}`).then((p) => setName(p.name)).catch(() => {}); }, [id]);
  useEffect(() => { call('GET', `/api/contacts/${id}`, null, me).then((c) => { setInfo(c.level); setLevel(c.level.value); }).catch(() => {}); }, [id, me]);
  const editable = info ? info.byMe : true;
  const start = useCallback(async (demo) => {
    setBusy(true);
    try { const d = await call('POST', '/api/deals', { with: id, strictness: level, consent: true, amends: amends ?? null, demo: demo === true }, me); replace({ name: 'deal', id: d.id }); } catch (e) { setErr(e.message); setBusy(false); }
  }, [id, level, amends, me, replace]);
  useAction(reg, 'setup', async ({ level: l, demo }) => { setLevel(l); await sleep(1100); setConsent(true); await sleep(900); await call('POST', '/api/deals', { with: id, strictness: l, consent: true, amends: amends ?? null, demo: demo === true }, me).then((d) => replace({ name: 'deal', id: d.id })); });
  return (
    <Screen title={amends ? `${t('amend')} #${amends}` : t('newGawah')} sub={name} onBack={pop} lang={lang}
      footer={<Button className="w-full" size="lg" variant="primary" disabled={!consent} loading={busy} onClick={() => start(false)} data-start>{t('start')}</Button>}>
      <LevelBox level={level} editable={editable} by={info?.by} onPick={setLevel} t={t} />
      <div className="slip flex items-start gap-3 p-4">
        <Switch aria-label={t('consent')} checked={consent} onCheckedChange={setConsent} data-consent />
        <p className="text-[15px]">{t('consent')}</p>
      </div>
      {err && <p className="text-sm text-kumo-danger" role="alert">{err}</p>}
    </Screen>
  );
}


// ---- my code, full size. When someone scans it, this phone moves on to them. ------------------

function MyCode({ ctx, reg }) {
  const { me, t, lang, pop, replace } = ctx;
  const url = `${location.origin}/j/${me.person.id}${ROOM ? `?room=${encodeURIComponent(ROOM)}` : ''}`;
  const qr = useQr(url, 560);
  const [known] = useState(() => new Set());
  const [first, setFirst] = useState(true);
  const [joined, setJoined] = useState(null);
  useEffect(() => {
    let live = true;
    const tick = async () => {
      try {
        const m = await call('GET', '/api/me', null, me);
        if (!live) return;
        if (first) { m.contacts.forEach((c) => known.add(c.id)); setFirst(false); return; }
        const fresh = m.contacts.find((c) => !known.has(c.id));
        if (fresh) { setJoined(fresh); setTimeout(() => live && replace({ name: 'contact', id: fresh.id }), 1500); }
      } catch { /* keep waiting */ }
    };
    tick();
    const id = setInterval(tick, 700);
    return () => { live = false; clearInterval(id); };
  }, [me, first, known, replace]);
  useAction(reg, 'noop', () => {});
  return (
    <Screen title={t('myCode')} sub={me.person.name} onBack={pop} lang={lang}>
      {joined ? <Banner variant="default" lang={lang} title={t('connected', { name: joined.name })} /> : <p className="text-center text-sm text-kumo-subtle">{t('myCodeSub')}</p>}
      <div className="rounded-2xl border border-kumo-line bg-white p-3">{qr ? <img src={qr} alt={`QR ${me.person.name}`} className="mx-auto w-full max-w-[17rem]" data-my-qr /> : <div className="aspect-square" />}</div>
    </Screen>
  );
}

// ---- the app ------------------------------------------------------------------------------------

/** True on a laptop or desktop window. A phone, and the demo stage's framed phones, stay on the phone layout. */
function useWide() {
  const q = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

export default function PhoneApp({ joinId }) {
  const wide = useWide();
  const [me, setMeState] = useState(loadMe);
  const [cfg, setCfg] = useState(null);
  const [stack, setStack] = useState([{ name: 'home' }]);
  const [settings, setSettingsState] = useState(loadSettings);
  const [sim, setSim] = useState(null);
  const handlers = useRef({});
  const reg = useCallback((n, fn) => { if (fn) handlers.current[n] = fn; else delete handlers.current[n]; }, []);
  window.__reg = reg;
  const lang = me?.person.lang ?? 'hi';
  const t = useCallback((k, v) => tr(lang, k, v), [lang]);

  const setMe = useCallback((m) => { saveMe(m); setMeState(m); }, []);
  const setSettings = useCallback((s) => { saveSettings(s); setSettingsState(s); }, []);
  const push = useCallback((s) => setStack((x) => [...x, s]), []);
  const pop = useCallback(() => setStack((x) => (x.length > 1 ? x.slice(0, -1) : x)), []);
  const replace = useCallback((s) => setStack((x) => [...x.slice(0, -1), s]), []);
  const onReset = useCallback(() => { clearMe(); setMeState(null); setStack([{ name: 'home' }]); }, []);

  useEffect(() => { call('GET', '/api/config').then(setCfg).catch(() => {}); }, []);

  const connect = useCallback(async (code) => {
    const to = idFromCode(code);
    if (!to) return;
    try {
      const { person } = await call('POST', '/api/connect', { to }, me);
      setStack([{ name: 'home' }, { name: 'contact', id: person.id }]);
      setSim(null);
    } catch (e) { alert(e.message); }
  }, [me]);

  // Opened from someone's QR: connect straight away once this phone has an identity.
  useEffect(() => { if (joinId && me) connect(joinId); }, [joinId, me, connect]);

  // The stage drives a phone through these. Each one shows the real screen doing the real thing.
  useEffect(() => {
    const h = handlers.current;
    h.reset = async () => { clearMe(); setMeState(null); setStack([{ name: 'home' }]); };
    h.home = async () => setStack([{ name: 'home' }]);
    h.showCode = async () => push({ name: 'code' });
    h.scan = async ({ url, label }) => { setSim({ url, label }); push({ name: 'scan' }); };
    h.openContact = async (id) => setStack([{ name: 'home' }, { name: 'contact', id }]);
    h.openDeal = async (id) => push({ name: 'deal', id });
    h.whoami = async () => me?.person ?? null;
    h.screen = async () => stack.at(-1);
  });
  useEffect(() => {
    const on = async (e) => {
      if (e.origin !== location.origin || !e.data?.gawah) return;
      const { id, cmd, args } = e.data;
      try {
        for (let i = 0; i < 60 && !handlers.current[cmd]; i++) await sleep(100);
        const result = await handlers.current[cmd]?.(args);
        parent.postMessage({ gawahReply: id, ok: true, result }, location.origin);
      } catch (err) { parent.postMessage({ gawahReply: id, ok: false, error: err.message }, location.origin); }
    };
    addEventListener('message', on);
    return () => removeEventListener('message', on);
  }, []);

  if (!me) return <Onboard onDone={setMe} hint={null} />;

  const ctx = { me, cfg, lang, t, push, pop, replace, setMe, settings, setSettings, onReset, simulate: sim, wide };
  const s = stack.at(-1);
  let screen;
  if (s.name === 'code') screen = <MyCode ctx={ctx} reg={reg} />;
  else if (s.name === 'scan') screen = <Scan ctx={ctx} simulate={sim} onCode={connect} />;
  else if (s.name === 'contact') screen = <Contact key={s.id} ctx={ctx} id={s.id} reg={reg} />;
  else if (s.name === 'setup') screen = <Setup key={`${s.id}-${s.amends}`} ctx={ctx} id={s.id} amends={s.amends} reg={reg} />;
  else if (s.name === 'deal') screen = <DealScreen key={s.id} id={s.id} ctx={ctx} reg={reg} />;
  else if (s.name === 'ledger') screen = <Screen title={t('ledger')} onBack={pop} lang={lang}><a className="text-kumo-link underline" href="/ledger" target="_blank" rel="noreferrer">/ledger</a></Screen>;
  else screen = <Home ctx={ctx} />;
  if (!wide) return screen;

  // A laptop is not a tall phone. People and the code stay on the left; the deal opens on the right, with the details beside it.
  const side = { ...ctx, push: (x) => setStack([{ name: 'home' }, x]) };
  return (
    <div className="grid h-full grid-cols-[minmax(21rem,25rem)_minmax(0,1fr)]" data-desktop>
      <aside className="min-h-0 border-r-2 border-kumo-contrast bg-kumo-canvas"><Home ctx={side} /></aside>
      <section className="min-h-0 bg-kumo-canvas">
        {s.name === 'home' ? (
          <div className="flex h-full items-center justify-center p-10" data-empty-pane>
            <div className="max-w-md text-center"><p className="serif text-3xl leading-snug">{t('pickPerson')}</p><p className="mt-3 text-kumo-subtle">{t('pickPersonSub')}</p></div>
          </div>
        ) : <div className={`mx-auto h-full ${s.name === 'deal' ? 'max-w-6xl' : 'max-w-2xl'}`}>{screen}</div>}
      </section>
    </div>
  );
}
