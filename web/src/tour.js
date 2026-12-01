// Short tours, each shown once per browser. driver.js is loaded only when a tour starts.
// Copy is fixed Hindi and English; other interface languages see English.

const key = (id) => `gawah.tour.${id}.v1`;
const seen = (id) => { try { return localStorage.getItem(key(id)) === '1'; } catch { return false; } };
const mark = (id) => { try { localStorage.setItem(key(id), '1'); } catch { /* private mode: it shows again, which is fine */ } };

const UI = {
  en: { next: 'Next', prev: 'Back', done: 'Done', progress: '{{current}} of {{total}}' },
  hi: { next: 'आगे', prev: 'पीछे', done: 'ठीक है', progress: '{{current}} / {{total}}' },
};

// Each step: a CSS selector (omit for a centred card) and text per language.
const TOURS = {
  stage: [
    { title: { en: 'Two phones, one deal' }, text: { en: 'This is the real app, running in two frames. A deal is spoken on one phone and heard on the other.' } },
    { el: '#tour-stories', title: { en: 'Pick a story' }, text: { en: 'A small loan, a large loan with nothing left open, and land, which gets a strong lawyer warning.' } },
    { el: '[data-play]', title: { en: 'Press Play' }, text: { en: 'The stage taps through both phones for you. The spoken lines are prepared clips, marked “demo”. The rules, approvals and ledger are real.' } },
    { el: '#tour-phones', side: 'top', title: { en: 'Or use the phones yourself' }, text: { en: 'The left phone speaks the deal. The right phone hears it explained in its own language and approves. You can tap either one.' } },
    { el: '[data-caption]', side: 'top', title: { en: 'What is happening' }, text: { en: 'This line says what the story is doing at each step.' } },
    { el: '#tour-links', title: { en: 'Try it for real' }, text: { en: '“Use it yourself” opens the app with your own deals. The ledger lists every sealed record.' } },
  ],
  home: [
    { el: '[data-my-code-card]', title: { en: 'Your code', hi: 'आपका कोड' }, text: { en: 'Show this to the other person. When they scan it, the two of you can make a deal.', hi: 'यह दूसरे व्यक्ति को दिखाइए। वे इसे स्कैन करेंगे, तभी आप दोनों मिलकर सौदा बना सकेंगे।' } },
    { el: '[data-scan]', title: { en: 'Scan theirs', hi: 'उनका कोड स्कैन करें' }, text: { en: 'Or scan the other person’s code. You do this once per person.', hi: 'या दूसरे व्यक्ति का कोड स्कैन करें। हर व्यक्ति के लिए बस एक बार।' } },
    { el: '[data-contact]', title: { en: 'Your people', hi: 'आपके लोग' }, text: { en: 'Everyone you have scanned. Open a name to start a deal or see earlier ones.', hi: 'जिन्हें आपने स्कैन किया है। सौदा शुरू करने या पुराने देखने के लिए नाम खोलिए।' } },
  ],
  deal: [
    { el: '[data-record]', title: { en: 'Say the deal', hi: 'सौदा बोलिए' }, text: { en: 'Tap, say what was agreed in any language, tap again. Say the amounts and days out loud.', hi: 'दबाइए, जो तय हुआ किसी भी भाषा में बोलिए, फिर दबाइए। रकम और दिन साफ़ बोलिए।' } },
    { el: '[data-live]', title: { en: 'Or talk live', hi: 'या सीधे बात करें' }, text: { en: 'Gawah listens, reads it back and asks you to confirm. It never decides for you.', hi: 'गवाह सुनता है, दोहराता है और आपसे पूछता है। फ़ैसला वह नहीं करता।' } },
    { el: '[data-send]', side: 'top', title: { en: 'Send for approval', hi: 'मंज़ूरी के लिए भेजें' }, text: { en: 'The other person hears it in their own language and approves. Nothing is final until both say yes.', hi: 'दूसरा व्यक्ति इसे अपनी भाषा में सुनकर मंज़ूर करेगा। दोनों की हाँ के बिना कुछ पक्का नहीं।' } },
  ],
};

/** True when this page is one of the stage's phone frames (the stage already narrates) or told not to show tours. */
const quiet = () => { try { return window.self !== window.top || new URLSearchParams(location.search).has('notour'); } catch { return true; } };

/**
 * Shows tour `id` once. `force` shows it again (the "Take the tour" link). Steps whose element is not on the page are
 * skipped, and a tour with nothing to point at does not start.
 */
const starting = new Set();
export async function maybeTour({ id = 'stage', lang = 'en', force = false } = {}) {
  if (!force && (seen(id) || quiet() || starting.has(id))) return;
  starting.add(id);
  const steps = (TOURS[id] ?? []).filter((s) => !s.el || document.querySelector(s.el));
  if (!steps.length) { starting.delete(id); return; }
  const [{ driver }] = await Promise.all([import('driver.js'), import('driver.js/dist/driver.css')]);
  mark(id); // closing it half way counts as seen
  const L = (o) => o?.[lang] ?? o?.en ?? '';
  const u = UI[lang] ?? UI.en;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  driver({
    showProgress: true,
    progressText: u.progress,
    animate: !reduced,
    smoothScroll: !reduced,
    overlayOpacity: 0.55,
    nextBtnText: u.next,
    prevBtnText: u.prev,
    doneBtnText: u.done,
    popoverClass: 'gw-tour',
    onDestroyed: () => starting.delete(id),
    steps: steps.map((s) => ({ ...(s.el ? { element: s.el } : {}), popover: { title: L(s.title), description: L(s.text), ...(s.side ? { side: s.side } : {}) } })),
  }).drive();
}
