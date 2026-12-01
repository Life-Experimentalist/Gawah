// When the moon is full or new, by the standard series in Jean Meeus, "Astronomical Algorithms", chapter 49.
// Plain arithmetic, no AI and no network. It is good to a few minutes, which is far finer than a calendar day.
// The astronomical instant is not the same thing as a festival date: a purnima day in a Hindu calendar is chosen by
// tithi and can fall a day away. Callers keep that in mind and say "about".

const rad = (d) => (d * Math.PI) / 180;
const sin = (d) => Math.sin(rad(d));

/** Julian day (UT) of the k-th phase: k = whole number for new moon, whole + 0.5 for full moon. */
function phaseJD(k) {
  const full = Math.abs(k % 1) === 0.5;
  const T = k / 1236.85;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T * T + 0.00001238 * T ** 3;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T - 0.00000227 * T ** 3;
  const O = 124.7746 - 1.56375588 * k + 0.0020672 * T * T;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.00000015 * T ** 3;
  const c = full
    ? -0.40614 * sin(Mp) + 0.17302 * E * sin(M) + 0.01614 * sin(2 * Mp) + 0.01043 * sin(2 * F) + 0.00734 * E * sin(Mp - M)
      - 0.00515 * E * sin(Mp + M) + 0.00209 * E * E * sin(2 * M) - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F)
      + 0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F)
      - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(O)
    : -0.4072 * sin(Mp) + 0.17241 * E * sin(M) + 0.01608 * sin(2 * Mp) + 0.01039 * sin(2 * F) + 0.00739 * E * sin(Mp - M)
      - 0.00514 * E * sin(Mp + M) + 0.00208 * E * E * sin(2 * M) - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F)
      + 0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F)
      - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(O);
  jde += c;
  return jde - 69 / 86400; // dynamical time to UT, to within a second or two
}

const jdToMs = (jd) => (jd - 2440587.5) * 86400000;

/** The first full (or new) moon strictly after `after` (a Date). Returns a Date. */
export function nextPhase(after, kind = 'full') {
  const years = (after.getTime() / 86400000 + 2440587.5 - 2451545) / 365.25;
  let k = Math.floor(years * 12.3685) - 2;
  k = kind === 'full' ? Math.floor(k) + 0.5 : Math.floor(k);
  for (let i = 0; i < 8; i++, k += 1) {
    const t = jdToMs(phaseJD(k));
    if (t > after.getTime()) return new Date(t);
  }
  throw new Error('moon: no phase found');
}
