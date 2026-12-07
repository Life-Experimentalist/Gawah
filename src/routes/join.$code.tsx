// The invite link. Someone new picks a language and a name, then lands on the deal.

import { Button } from '@cloudflare/kumo/components/button';
import { Loader } from '@cloudflare/kumo/components/loader';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { api, readSession, type Session } from '../client/api.ts';
import { privateHead } from '../client/site.ts';
import { strings } from '../client/strings.ts';
import { Note, Shell } from '../client/ui/Shell.tsx';
import { SignUp, Welcome, preferredLang } from '../client/ui/SignUp.tsx';

export const Route = createFileRoute('/join/$code')({ ssr: false, head: () => privateHead('Join a deal | Gawah'), component: Join });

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
    <Shell t={t} who={session?.person.name} narrow>
      {error ? <Note tone="bad" alert><p>{error}</p></Note> : null}
      {!invite ? (error ? null : <p className="busy" role="status"><Loader size="sm" />{t.loading}</p>) : (
        <>
          <Welcome t={t} title={t.invitedBy(invite.from.name)} />
          {invite.taken ? <Note><p>{t.inviteTaken}</p></Note> : null}
          {session ? (
            // Whoever already joined gets back in with the same link.
            <Button variant="primary" size="lg" className="wide" loading={busy} onClick={() => open()}>{t.openDeal}</Button>
          ) : invite.taken ? null : (
            <SignUp lang={lang} onLang={setLang} submitLabel={t.openDeal} onDone={open} />
          )}
        </>
      )}
    </Shell>
  );
}
