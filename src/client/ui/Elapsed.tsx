// A running timer for a check that is in flight.

import { useEffect, useState } from 'react';
import type { Strings } from '../strings.ts';

export function Elapsed({ since, t }: { since: number; t: Strings }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  return <span className="timer">{t.checking((Math.max(0, now - since) / 1000).toFixed(1))}</span>;
}
