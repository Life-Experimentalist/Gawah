// Two small notices that belong to the installed app: the phone is offline, and a new version is
// ready. Both float at the top, under the status bar, and neither blocks the page.

import { Button } from '@cloudflare/kumo/components/button';
import { ArrowsClockwise, WifiSlash } from '@phosphor-icons/react';
import { useEffect, useSyncExternalStore } from 'react';
import { readSession } from '../api.ts';
import { applyUpdate, startPwa, subscribe, updateReady } from '../pwa.ts';
import { strings } from '../strings.ts';
import { preferredLang } from './SignUp.tsx';

export function PwaBar() {
  useEffect(startPwa, []);
  // The server has no connection to speak of, so it renders neither notice: both appear after mount.
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const ready = useSyncExternalStore(subscribe, updateReady, () => false);
  const t = strings(readSession()?.person.lang ?? preferredLang());
  const offline = !online;
  if (!offline && !ready) return null;
  return (
    <div className="pwa-bar" role="status">
      {offline ? (
        <p className="pwa-note"><WifiSlash size={20} weight="bold" aria-hidden />{t.offline}</p>
      ) : null}
      {ready ? (
        <p className="pwa-note">
          <ArrowsClockwise size={20} weight="bold" aria-hidden />{t.updateReady}
          <Button variant="primary" size="sm" onClick={applyUpdate}>{t.reload}</Button>
        </p>
      ) : null}
    </div>
  );
}
