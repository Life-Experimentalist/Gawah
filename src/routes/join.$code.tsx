// The invite link. Someone new picks a language and a name, then lands on the deal.

import { Button } from '@cloudflare/kumo/components/button';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { api, readSession, type Session } from '../client/api.ts';
import { strings } from '../client/strings.ts';
import { Shell } from '../client/ui/Shell.tsx';
import { SignUp, preferredLang } from '../client/ui/SignUp.tsx';

export const Route = createFileRoute('/join/$code')({ ssr: false, component: Join });

function Join() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const [session] = useState(readSession);
  const [lang, setLang] = useState(() => session?.person.lang ?? preferredLang());
  const [invite, setInvite] = useState<{ from: { name: string }; taken: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const t = strings(lang);

  useEffect(() => {
    api.invite(code).then(setInvite, (failure: Error) => setError(failure.message));
  }, [code]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  async function open(_session?: Session) {
    setBusy(true);
    setError('');
    try {
      const deal = await api.join(code);
      await navigate({ to: '/d/$id', params: { id: deal.id } });
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <Shell t={t} who={session?.person.name}>
      {invite ? <h1 className="h">{t.invitedBy(invite.from.name)}</h1> : null}
      {error ? <p className="note bad" role="alert">{error}</p> : null}
      {!invite ? (error ? null : <p className="quiet">{t.loading}</p>) : (
        <>
          {invite.taken ? <p className="note">{t.inviteTaken}</p> : null}
          {session ? (
            // Whoever already joined gets back in with the same link.
            <Button variant="primary" size="lg" className="wide" loading={busy} onClick={() => open()}>{t.openDeal}</Button>
          ) : invite.taken ? null : (
            <>
              <p>{t.pitch}</p>
              <SignUp lang={lang} onLang={setLang} submitLabel={t.openDeal} onDone={open} />
            </>
          )}
        </>
      )}
      <p className="foot">{t.notContract}</p>
    </Shell>
  );
}
