// The frame every screen shares: the navy top bar, the honest label when no model is
// connected, and the note that Hindi and Telugu interface text has not been reviewed.

import { Banner } from '@cloudflare/kumo/components/banner';
import { ArrowLeft, Flask, Info, WarningCircle } from '@phosphor-icons/react';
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

/** A message on the page: a problem, or something Gawah needs. Text first, the icon only marks it. */
export function Note({ tone = 'warn', title, children, alert }: {
  tone?: 'warn' | 'bad' | 'calm';
  title?: string;
  children?: ReactNode;
  alert?: boolean;
}) {
  const Icon = tone === 'calm' ? Info : WarningCircle;
  return (
    <Banner
      className={`notice ${tone}`}
      variant={tone === 'calm' ? 'default' : tone === 'bad' ? 'error' : 'alert'}
      icon={<Icon size={22} weight="fill" aria-hidden />}
      title={title}
      description={children ? <div className="notice-body">{children}</div> : undefined}
      role={alert ? 'alert' : undefined}
    />
  );
}

export function Shell({ t, back, who, band, aside, dock, narrow, children }: {
  t: Strings;
  back?: boolean;
  who?: string;
  /** Drawn on the cover, under the wordmark row: the step track on a deal. */
  band?: ReactNode;
  /** Proof that sits beside the main column on a wide screen and below it on a phone. */
  aside?: ReactNode;
  /** The voice dock, held to the bottom edge. */
  dock?: ReactNode;
  narrow?: boolean;
  children: ReactNode;
}) {
  const { config, error } = useConfig();
  return (
    <div className="app">
      <header className="cover">
        <div className="cover-in">
          {back ? (
            <Link to="/" className="back">
              <ArrowLeft size={22} weight="bold" aria-hidden /> {t.back}
            </Link>
          ) : (
            <Link to="/" aria-label="Gawah"><Wordmark /></Link>
          )}
          {who ? (
            <span className="who">
              <span className="initial" aria-hidden>{[...who][0]?.toUpperCase()}</span>
              <span>{who}</span>
            </span>
          ) : null}
        </div>
        {config?.ai === 'fake' ? (
          <p className="stand-in"><Flask size={16} weight="fill" aria-hidden />{t.noModel}</p>
        ) : null}
        {band}
      </header>
      <main className={aside ? 'page two' : 'page'}>
        <div className={narrow ? 'main narrow' : 'main'}>
          {error ? <Note tone="bad" alert><p>{error}</p></Note> : null}
          {children}
        </div>
        {aside ? <aside className="side">{aside}</aside> : null}
      </main>
      {dock}
      <footer className="foot">
        <p>{t.notContract}</p>
        {t.unreviewed ? <p>{t.unreviewed}</p> : null}
        <p><Link to="/legal" className="foot-link">{t.legalLink}</Link></p>
        <p>
          <a href="https://vkrishna04.me/" className="foot-link">Built by VKrishna04 and team</a> ·{" "}
          <a href="https://vkrishna04.me/projects" className="foot-link">More projects</a>
        </p>
        <p>
          Also from me:{" "}
          <a href="https://parley.vkrishna04.me/" className="foot-link">Parley</a>
        </p>
      </footer>
    </div>
  );
}
