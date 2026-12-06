// A short first-visit tour, shown once per phone. Needs the browser, so it is only called from effects.

import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import type { Strings } from './strings.ts';

const SEEN = 'gawah.tour';

/** Steps whose element is not on the page are skipped, so a changed layout never breaks the tour. */
export function runTour(kind: 'landing' | 'home', t: Strings, targets: string[]): void {
  try {
    if (globalThis.localStorage.getItem(`${SEEN}.${kind}`)) return;
    const copy = kind === 'landing' ? t.tourLanding : t.tourHome;
    const steps = copy.flatMap(([title, description], i) => (document.querySelector(targets[i]) ? [{ element: targets[i], popover: { title, description } }] : []));
    if (!steps.length) return;
    globalThis.localStorage.setItem(`${SEEN}.${kind}`, '1');
    driver({ showProgress: false, allowClose: true, nextBtnText: t.tourNext, doneBtnText: t.tourDone, showButtons: ['next', 'close'], steps }).drive();
  } catch {
    // The tour is a nicety. Never let it get in the way.
  }
}
