// The first screen: sign up on a new phone, otherwise the list of deals.

import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { readSession, type Session } from '../client/api.ts';
import { strings } from '../client/strings.ts';
import { Home } from '../client/ui/Home.tsx';
import { Shell } from '../client/ui/Shell.tsx';
import { SignUp, preferredLang } from '../client/ui/SignUp.tsx';

// The session lives on the phone, so there is nothing to render on the server.
export const Route = createFileRoute('/')({ ssr: false, component: Start });

function Start() {
  const [session, setSession] = useState<Session | null>(readSession);
  const [lang, setLang] = useState(preferredLang);
  const t = strings(lang);

  useEffect(() => {
    if (!session) document.documentElement.lang = lang;
  }, [session, lang]);

  if (session) return <Home session={session} onForget={() => setSession(null)} />;
  return (
    <Shell t={t}>
      <h1 className="h">{t.tagline}</h1>
      <p className="guide">{t.pitch}</p>
      <SignUp lang={lang} onLang={setLang} onDone={setSession} />
      <p className="foot">{t.notContract}</p>
    </Shell>
  );
}
