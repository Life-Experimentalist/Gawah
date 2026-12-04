// The frame every screen shares: the red cover, the honest label when no model is connected, and
// the note that Hindi and Telugu interface text has not been reviewed.

import { ArrowLeft } from '@phosphor-icons/react';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import { api, type ServerConfig } from '../api.ts';
import type { Strings } from '../strings.ts';
import { Wordmark } from './Wordmark.tsx';

let asked: Promise<ServerConfig> | undefined;

/** What the server says it is running with. Asked once; a failure is asked again next time. */
export function useConfig(): { config: ServerConfig | null; error: string } {
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    asked ??= api.config();
    asked.then(setConfig, (failure: Error) => {
      asked = undefined;
      setError(failure.message);
    });
  }, []);
  return { config, error };
}

export function Shell({ t, back, who, children }: { t: Strings; back?: boolean; who?: string; children: ReactNode }) {
  const { config, error } = useConfig();
  return (
    <main className="app">
      <header className="top">
        {back ? (
          <Link to="/" className="back">
            <ArrowLeft size={22} weight="bold" aria-hidden /> {t.back}
          </Link>
        ) : (
          <Wordmark />
        )}
        {who ? <span className="who">{who}</span> : null}
      </header>
      {error ? <p className="note bad" role="alert">{error}</p> : null}
      {config?.ai === 'fake' ? <p className="note">{t.noModel}</p> : null}
      {children}
      {t.unreviewed ? <p className="foot">{t.unreviewed}</p> : null}
    </main>
  );
}
