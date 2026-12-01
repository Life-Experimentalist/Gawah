// A short tour of the demo page, shown once. driver.js is loaded only when the tour starts.
const KEY = 'gawah.tour.stage.v1';

const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const mark = () => { try { localStorage.setItem(KEY, '1'); } catch { /* private mode: it will show again, which is fine */ } };

const STEPS = [
  { popover: { title: 'Two phones, one deal', description: 'This is the real app, running in two frames. A deal is spoken on one phone and heard on the other.' } },
  { element: '#tour-stories', popover: { title: 'Pick a story', description: 'A small loan, a large loan with nothing left open, and land, which gets a strong lawyer warning.' } },
  { element: '[data-play]', popover: { title: 'Press Play', description: 'The stage taps through both phones for you. The spoken lines are prepared clips, marked “demo”. The rules, approvals and ledger are real.' } },
  { element: '#tour-phones', popover: { title: 'Or use the phones yourself', description: 'The left phone speaks the deal. The right phone hears it explained in its own language and approves. You can tap either one.', side: 'top' } },
  { element: '[data-caption]', popover: { title: 'What is happening', description: 'This line says what the story is doing at each step.', side: 'top' } },
  { element: '#tour-links', popover: { title: 'Try it for real', description: '“Use it yourself” opens the app with your own deals. The ledger lists every sealed record.' } },
];

/** Shows the tour once per browser. `force` shows it again (the “Take the tour” button). */
export async function maybeTour({ force = false } = {}) {
  if (!force && seen()) return;
  const [{ driver }] = await Promise.all([import('driver.js'), import('driver.js/dist/driver.css')]);
  mark(); // closing it half way counts as seen
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  driver({
    showProgress: true,
    animate: !reduced,
    smoothScroll: !reduced,
    overlayOpacity: 0.55,
    nextBtnText: 'Next',
    prevBtnText: 'Back',
    doneBtnText: 'Done',
    popoverClass: 'gw-tour',
    steps: STEPS.filter((s) => !s.element || document.querySelector(s.element)),
  }).drive();
}
