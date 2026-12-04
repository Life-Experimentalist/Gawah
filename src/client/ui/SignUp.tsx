// Language first, in its own script, then a name. Nothing is recorded here.

import { Button } from '@cloudflare/kumo/components/button';
import { useState, type FormEvent } from 'react';
import { api, writeSession, type Session } from '../api.ts';
import { LANGUAGES, strings } from '../strings.ts';
import { useConfig } from './Shell.tsx';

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

  if (config && !config.signUpOpen) return <p className="note">{t.signUpClosed}</p>;

  return (
    <form className="stack" onSubmit={submit}>
      <fieldset className="langs">
        <legend>{t.chooseLang}</legend>
        {LANGUAGES.map((l) => (
          <button key={l.code} type="button" lang={l.code} aria-pressed={l.code === lang} onClick={() => onLang(l.code)}>
            {l.name}
          </button>
        ))}
      </fieldset>
      <label className="field">
        {t.yourName}
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" required />
      </label>
      {config?.accessCodeRequired ? (
        <label className="field">
          {t.accessCode}
          <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
        </label>
      ) : null}
      {error ? <p className="note bad" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" size="lg" className="wide" loading={busy}>
        {submitLabel ?? t.begin}
      </Button>
    </form>
  );
}
