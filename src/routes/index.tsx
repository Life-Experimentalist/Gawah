// The first screen: sign up on a new phone, otherwise the list of deals.

import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { readSession, type Session } from '../client/api.ts';
import { publicHead } from '../client/site.ts';
import { strings } from '../client/strings.ts';
import { runTour } from '../client/tour.ts';
import { Home } from '../client/ui/Home.tsx';
import { Shell } from '../client/ui/Shell.tsx';
import { SignIn, SignUp, Welcome, preferredLang } from '../client/ui/SignUp.tsx';

// The session lives on the phone, so there is nothing to render on the server.
export const Route = createFileRoute('/')({ ssr: false, head: () => publicHead('/'), component: Start });

function Start() {
  const [session, setSession] = useState<Session | null>(readSession);
  const [lang, setLang] = useState(preferredLang);
  const t = strings(lang);

  useEffect(() => {
    if (!session) document.documentElement.lang = lang;
  }, [session, lang]);

  useEffect(() => {
    if (!session) void Promise.resolve().then(() => runTour('landing', t, ['.langs', '.big-input', '.how']));
  }, [session]);

  if (session) return <Home session={session} onForget={() => setSession(null)} />;
  return (
    <Shell t={t} narrow>
      <Welcome t={t} title={t.tagline} />
      <SignUp lang={lang} onLang={setLang} onDone={setSession} />
      <SignIn lang={lang} onDone={setSession} />
      <section className="how" aria-labelledby="how-h">
        <h2 id="how-h">{t.howTitle}</h2>
        <ol>{t.how.map((line) => <li key={line}>{line}</li>)}</ol>
      </section>
    </Shell>
  );
}
