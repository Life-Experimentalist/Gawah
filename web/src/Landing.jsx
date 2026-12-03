// The public front page. Everything it says about the product comes from the same places the app
// does: the sample sentence is the first demo story in script.json, and the question table mirrors
// src/checklist.js. Nothing here is a claim about accuracy or legal standing.
import { useEffect, useState } from 'react';
import script from './script.json';
import { MACHINE_LANGUAGES } from '../../src/langs.js';

const MORE_LANGS = Object.values(MACHINE_LANGUAGES).filter((l) => l.speech !== 'hear').length;
const HEAR_LANGS = Object.values(MACHINE_LANGUAGES).filter((l) => l.speech === 'hear').length;

const story = script.scenarios[0];
const REPO = 'https://github.com/Life-Experimentalist/Gawah';

// Which questions each level asks. Mirrors src/checklist.js: the level it starts at, and the case
// where it applies when that is not every deal. Gawah only asks what it did not already hear.
const QUESTIONS = [
  ['How much', 'casual', 'if no amount was said'],
  ['When it is paid', 'standard', 'when there is an amount'],
  ['How it is paid', 'standard', 'when there is an amount'],
  ['Who handles any material', 'standard', 'when material is involved'],
  ['What happens if it is late', 'important', 'when there is an amount'],
  ['How a disagreement is settled', 'important'],
  ['What happens if someone cancels', 'important'],
  ['The standard of the work', 'important', 'for work or material'],
  ['A witness', 'important'],
];
const LEVELS = ['casual', 'standard', 'important'];
const asked = (from, level) => LEVELS.indexOf(level) >= LEVELS.indexOf(from);

const STEPS = [
  ['Scan', `${story.b.name} scans ${story.a.name}’s code with their phone camera.`],
  ['Speak', `${story.a.name} says the deal out loud, in English, Hindi or Telugu. With everyone’s consent, the recording is kept as proof.`],
  ['Check', 'Gawah writes it down and asks the questions that close loopholes: a few for a small deal, more for a big one. A question can be skipped on purpose, and the other person is told.'],
  ['Send', `${story.a.name} presses send. Sending is ${story.a.name}’s approval.`],
  ['Hear', `${story.b.name} hears it explained as a voice, in the language they choose.`],
  ['Approve', `${story.b.name} approves, or asks for a change.`],
  ['Seal', 'Once both have approved, the deal and a fingerprint of the recording go into the ledger. A sealed deal cannot be edited. A change is a new version, and the old one stays.'],
];

// SHA-256 of the sample sentence, computed in the browser so the number on the page is the real one.
function useFingerprint(text) {
  const [hex, setHex] = useState(null);
  useEffect(() => {
    let live = true;
    if (!globalThis.crypto?.subtle) return undefined;
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then((buf) => {
      if (live) setHex([...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''));
    }).catch(() => {});
    return () => { live = false; };
  }, [text]);
  return hex;
}

function Record() {
  const hex = useFingerprint(story.say.text);
  return (
    <figure className="relative">
      <div className="relative border border-[var(--rule)] bg-[var(--paper-raised)] shadow-[0_1px_0_var(--rule),0_14px_28px_-18px_rgba(27,42,56,.45)]">
        <div className="flex items-baseline justify-between gap-4 border-b border-[var(--rule)] px-5 py-3 text-[0.95rem] text-[var(--ink-soft)]">
          <span>{story.a.name} and {story.b.name}</span>
          <span className="border border-[var(--rule)] px-2 text-sm">Sample record</span>
        </div>
        <div className="px-5 pb-6 pt-5 sm:px-7">
          <p className="text-sm text-[var(--ink-soft)]">{story.a.name} said, in Hindi</p>
          <p lang="hi" className="mt-1 text-[1.65rem] leading-[1.45] sm:text-[2rem]">{story.say.text}</p>
          <p className="mt-5 border-t border-[var(--rule)] pt-4 text-sm text-[var(--ink-soft)]">Written down in English for {story.b.name}</p>
          <p className="mt-1 text-lg leading-snug">{story.say.translation.en}</p>
        </div>
        <dl className="border-t border-[var(--rule)] text-[0.95rem]">
          <div className="grid grid-cols-[7.5rem_1fr] gap-x-4 border-b border-[var(--rule)] px-5 py-2.5 sm:px-7">
            <dt className="text-[var(--ink-soft)]">Approved by</dt>
            <dd>{story.a.name} (by sending), {story.b.name}</dd>
          </div>
          <div className="grid grid-cols-[7.5rem_1fr] gap-x-4 px-5 py-2.5 sm:px-7">
            <dt className="text-[var(--ink-soft)]">SHA-256 of the sentence</dt>
            <dd className="break-all font-mono text-[0.8rem] leading-snug tracking-tight" aria-label="SHA-256 fingerprint of the sentence above">{hex ?? 'works in a secure browser tab'}</dd>
          </div>
        </dl>
        <div className="seal pointer-events-none relative -mb-7 ml-auto mr-4 mt-3 w-fit sm:absolute sm:-bottom-7 sm:-right-4 sm:m-0" aria-hidden="true">
        <span className="display block text-[1.9rem]">Sealed</span>
        <span className="block text-[0.8rem] font-semibold">approved by both</span>
        </div>
      </div>
      <figcaption className="mt-10 text-sm text-[var(--ink-soft)]">A made-up example from the demo. Not a real deal between real people.</figcaption>
    </figure>
  );
}

export default function Landing() {
  return (
    <div className="site min-h-full overflow-x-hidden">
      {/* One filter, used by the seal to give it a slightly uneven ink edge. */}
      <svg width="0" height="0" aria-hidden="true" focusable="false" className="absolute">
        <filter id="ink-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
        </filter>
      </svg>

      <header className="mx-auto flex max-w-6xl flex-wrap items-baseline gap-x-8 gap-y-2 px-5 pt-6 sm:px-8">
        <a href="/" className="display text-2xl no-underline">Gawah <span lang="hi" className="text-[var(--ink-soft)]">गवाह</span></a>
        <nav aria-label="Main" className="flex sm:ml-auto flex-wrap gap-x-6 gap-y-1 text-[0.98rem]">
          <a href="#how">How it works</a>
          <a href="/stage">Watch a demo</a>
          <a href="/app">Try it</a>
          <a href={REPO}>Source</a>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl gap-x-14 gap-y-14 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-20">
          <div>
            <h1 className="display text-balance text-[2.6rem] leading-[1.08] sm:text-6xl">Say the deal out loud. Both people approve it before it is sealed.</h1>
            <p className="mt-6 max-w-[34rem] text-[1.15rem] leading-relaxed">Gawah is a witness for spoken deals, built on Gemini for speech and translation. It writes down what was said, reads it back to each person in their own language, and seals it only when both have approved.</p>
            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3">
              <a href="/stage" className="btn">Watch two phones play a deal</a>
              <a href="/app" className="btn-quiet">Try it yourself</a>
            </div>
            <p className="mt-6 max-w-[30rem] text-sm text-[var(--ink-soft)]">Gawah is a shared record, not a legal contract.</p>
          </div>
          <Record />
        </section>

        <section id="how" className="border-t border-[var(--rule)]">
          <div className="mx-auto grid max-w-6xl gap-x-14 gap-y-8 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <h2 className="display self-start text-4xl leading-tight lg:sticky lg:top-8">How a deal goes</h2>
            <ol className="m-0 list-none p-0">
              {STEPS.map(([name, text], i) => (
                <li key={name} className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-t border-[var(--rule)] py-4 first:border-t-0 first:pt-0 sm:grid-cols-[2.75rem_1fr]">
                  <span className="display text-2xl leading-8 text-[var(--ink-soft)]" aria-hidden="true">{i + 1}</span>
                  <div><h3 className="m-0 text-lg font-semibold">{name}</h3><p className="m-0 mt-0.5 max-w-[34rem]">{text}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t border-[var(--rule)] bg-[var(--paper-raised)]">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="display text-4xl leading-tight">The bigger the deal, the more it asks</h2>
            <p className="mt-4 max-w-[38rem]">Before the deal is sent, whoever is making it picks how careful to be. Each level asks everything the one before it did, and more. Some questions only come up when they apply, and Gawah skips anything it already heard.</p>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full min-w-[34rem] border-collapse text-left">
                <caption className="sr-only">Which questions Gawah asks at each level</caption>
                <thead>
                  <tr className="border-b-2 border-[var(--ink)]">
                    <th scope="col" className="py-2 pr-4 font-semibold">Gawah asks</th>
                    {LEVELS.map((l) => <th key={l} scope="col" className="w-28 py-2 text-center font-semibold capitalize">{l}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {QUESTIONS.map(([q, from, when]) => (
                    <tr key={q} className="border-b border-[var(--rule)]">
                      <th scope="row" className="py-2.5 pr-4 font-normal">{q}{when && <span className="block text-sm text-[var(--ink-soft)]">{when}</span>}</th>
                      {LEVELS.map((l) => (
                        <td key={l} className="text-center">
                          {asked(from, l)
                            ? <><span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--ink)]" /><span className="sr-only">asked</span></>
                            : <span className="text-[var(--ink-soft)]"><span aria-hidden="true">–</span><span className="sr-only">not asked</span></span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-6 max-w-[40rem]"><strong className="font-semibold">Some deals need a lawyer.</strong> Land, a flat, a registry or a will cannot be settled by a voice note. Gawah will still record what was said, but only after the seller reads a strong warning and confirms it, and the buyer sees the same warning before approving. Gawah also writes a brief to take to a lawyer. A very large sum, or a child being mentioned, gets the same warning and confirmation. A court or police case is not recorded at all. The brief is not legal advice.</p>
          </div>
        </section>

        <section className="border-t border-[var(--rule)]">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="display max-w-[40rem] text-4xl leading-tight">The model listens and speaks. Rules decide.</h2>
            <div className="mt-8 grid gap-x-14 gap-y-8 md:grid-cols-2">
              <div>
                <h3 className="text-lg font-semibold">Fixed rules decide</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-[var(--ink-soft)]">
                  <li>Every number and every term</li>
                  <li>Which questions are asked</li>
                  <li>Whether a deal needs a lawyer</li>
                  <li>Who has approved, and when it is sealed</li>
                </ul>
              </div>
              <div>
                <h3 className="text-lg font-semibold">A model does the listening and speaking, and says so</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-[var(--ink-soft)]">
                  <li>Turn speech, in any language it supports, into text</li>
                  <li>Translate and summarise it, labelled on the screen</li>
                  <li>Read the explanation aloud</li>
                </ul>
              </div>
            </div>
            <p className="mt-8 max-w-[40rem]">A model never decides an amount, a term, an approval or what is filed, so two people can check the same result and get the same answer.</p>
            <div className="mt-10 border-t border-[var(--rule)] pt-8">
              <h3 className="display text-2xl leading-tight">Gemini is the model Gawah is built on</h3>
              <ul className="mt-3 max-w-[44rem] list-disc space-y-1 pl-5 marker:text-[var(--ink-soft)]">
                <li>Gemini hears the spoken deal and turns it into text.</li>
                <li>Gemini translates it for the other person, and summarises it. Both are labelled on screen.</li>
                <li>Gemini speaks the explanation aloud, in the other person’s language.</li>
                <li>Next: Gemini Live, so two people can talk to the same session in real time, with the rules answering every question about numbers and approvals.</li>
              </ul>
              <p className="mt-4 max-w-[44rem] text-sm text-[var(--ink-soft)]">The provider can be swapped. This public demo makes no AI calls: its spoken lines are prepared clips, and the Gemini code has been run against Google's real service in tests, but not on a phone in a noisy room.</p>
            </div>
          </div>
        </section>

        <section className="border-t border-[var(--rule)] bg-[var(--paper-raised)]">
          <div className="mx-auto grid max-w-6xl gap-x-14 gap-y-6 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <h2 className="display self-start text-4xl leading-tight lg:sticky lg:top-8">Where this stands</h2>
            <ul className="m-0 list-none space-y-3 p-0">
              <li>It is a prototype, built to show the idea, not to rely on.</li>
              <li>The demo keeps what you do in memory on one server, and it resets. Please do not enter real deals or real details.</li>
              <li>The speech and AI parts have been run against Google's real Gemini service from a test script. They have not been tried on a phone in a noisy room, and no accuracy figure has been measured.</li>
              <li>Gawah’s own wording is written by us in English, Hindi and Telugu, and the Hindi and Telugu text has not yet been reviewed by a native reader. In {MORE_LANGS} more languages Gemini can speak, the wording is machine-translated, labelled, and a rule rejects any translation that changes a number. In {HEAR_LANGS} further languages Gemini can listen but not speak, so the explanation is shown as text. None of those has been reviewed by a native speaker, and how well they hold up has not been measured.</li>
              <li>Gawah is a shared record, not a legal contract.</li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--rule)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-baseline gap-x-8 gap-y-2 px-5 py-8 text-[0.95rem] text-[var(--ink-soft)] sm:px-8">
          <span>Built by Krishna GSVV, Komal Kumar Adimulam and Teja Chalamalasetty.</span>
          <a className="ml-auto" href={REPO}>Source on GitHub</a>
          <a href="/ledger">Ledger</a>
        </div>
      </footer>
    </div>
  );
}
