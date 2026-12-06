// Screen language first, in its own script, then a name. Spoken language is not chosen: Gemini Live follows the voice. Nothing is recorded here.

import { Button } from '@cloudflare/kumo/components/button';
import { Input } from '@cloudflare/kumo/components/input';
import { Radio } from '@cloudflare/kumo/components/radio';
import { SealCheck } from '@phosphor-icons/react';
import { useState, type FormEvent } from 'react';
import { api, writeSession, type Session } from '../api.ts';
import { LANGUAGES, strings, type Strings } from '../strings.ts';
import { Note, useConfig } from './Shell.tsx';

/** The idea in one picture: two people, two languages, one seal. Then the title and the pitch. */
export function Welcome({ t, title }: { t: Strings; title: string }) {
  return (
    <div className="welcome">
      <div className="welcome-art" aria-hidden>
        <span className="bubble"><small>Krishna</small><span lang="hi">हाँ</span></span>
        <span className="seal-mini"><SealCheck size={30} weight="fill" /></span>
        <span className="bubble"><small>Komal</small><span lang="te">అవును</span></span>
      </div>
      <div className="heading">
        <h1 className="h">{title}</h1>
        <p className="lede">{t.pitch}</p>
      </div>
    </div>
  );
}

export function preferredLang(): string {
  const wanted = globalThis.navigator?.language?.slice(0, 2);
  return LANGUAGES.some((l) => l.code === wanted) ? wanted! : 'en';
}

export function SignUp({ lang, onLang, submitLabel, onDone }: {
  lang: string;
  onLang(lang: string): void;
  submitLabel?: string;
  onDone(session: Session): void | Promise<void>;
}) {
  const t = strings(lang);
  const { config } = useConfig();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const session = await api.signUp(name.trim(), lang, code.trim() || undefined);
      writeSession(session);
      await onDone(session);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  if (config && !config.signUpOpen) return <Note><p>{t.signUpClosed}</p></Note>;

  return (
    <form className="stack sheet" onSubmit={submit}>
      <Radio.Group className="langs" legend={t.chooseLang} appearance="card" orientation="horizontal" name="lang" value={lang} onValueChange={onLang}>
        {LANGUAGES.map((l) => <Radio.Item key={l.code} value={l.code} label={<span lang={l.code}>{l.name}</span>} />)}
      </Radio.Group>
      <Input size="lg" className="big-input" label={t.yourName} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" required />
      {config?.accessCodeRequired ? (
        <Input size="lg" className="big-input" label={t.accessCode} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
      ) : null}
      {error ? <Note tone="bad" alert><p>{error}</p></Note> : null}
      <Button type="submit" variant="primary" size="lg" className="wide" loading={busy}>
        {submitLabel ?? t.begin}
      </Button>
    </form>
  );
}

/** For someone who signed up before: the code shown on Home, typed on this phone. */
export function SignIn({ lang, onDone }: { lang: string; onDone(session: Session): void | Promise<void> }) {
  const t = strings(lang);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const session = await api.signIn(code.trim());
      writeSession({ ...session, code: code.trim().toUpperCase() });
      await onDone(session);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="stack sheet signin" onSubmit={submit}>
      <h2 className="small-h">{t.signInTitle}</h2>
      <Input size="lg" className="big-input" label={t.signInLabel} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      {error ? <Note tone="bad" alert><p>{error}</p></Note> : null}
      <Button type="submit" variant="secondary" size="lg" className="wide" loading={busy}>{t.signInBtn}</Button>
    </form>
  );
}
