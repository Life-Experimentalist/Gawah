// The notice: what Gawah keeps, who sees it, and what it is not. Mirrors docs/LEGAL.md.
// No lawyer has reviewed it, and the page says so.

import { createFileRoute } from '@tanstack/react-router';
import { publicHead } from '../client/site.ts';
import { strings } from '../client/strings.ts';
import { Shell } from '../client/ui/Shell.tsx';
import { preferredLang } from '../client/ui/SignUp.tsx';

export const Route = createFileRoute('/legal')({
  ssr: false,
  head: () => publicHead('/legal', 'Privacy, and what Gawah is not | Gawah', 'What Gawah keeps, who can see it, and what it is not. Gawah is a prototype and not a legal contract, legal advice or a registration of anything.'),
  component: Legal,
});

function Legal() {
  const t = strings(preferredLang());
  return (
    <Shell t={t} back>
      <article className="legal">
        <h1 className="h">Privacy, and what Gawah is not</h1>
        <p className="lede">
          This page is in English only. No lawyer has reviewed it, the consent wording or the record
          format. Gawah is a prototype: use made-up deals and made-up amounts.
        </p>

        <h2>What it is not</h2>
        <p>
          Gawah keeps a record of what two people said and agreed. It is not a legal contract, not
          legal advice and not a registration of anything. Whether a record or its audio can be used
          as evidence has not been reviewed. Gawah does not check who anyone is: a person is whoever
          holds that phone's key.
        </p>

        <h2>What is collected, and why</h2>
        <ul>
          <li>Your name, your screen language and a hash of your phone's key, to give you a place to keep deals.</li>
          <li>The words you say or type, and the voice recording of them, to make and check the deal.</li>
          <li>The terms, the approvals, an activity log and the sealed record, to show what was agreed.</li>
        </ul>
        <p>
          Nothing of yours is recorded until you tap to agree on your own phone. The app is meant for
          adults.
        </p>

        <h2>Who processes it</h2>
        <p>
          Your words and voice are sent to Google Gemini, through Google Cloud, to talk with you, to
          translate, to check the deal and to write summaries. The AI can mishear, mistranslate or
          miss a term. A second check, a spoken read-back and two separate approvals lower that risk
          and do not remove it.
        </p>

        <h2>Who can see it</h2>
        <p>
          In the app, only the two people in a deal can open it or its audio. Whoever runs the Google
          Cloud project can read the database and the audio bucket.
        </p>

        <h2>How long it is kept, and taking it back</h2>
        <p>
          Nothing expires today, and the app has no delete button. A sealed record is never changed or
          removed by the app: a correction is a new deal. To ask for your data to be looked at or
          removed, or to withdraw your consent, tell the person who gave you the access code. They run
          this copy and can act on the database. This is a demonstration, and a full retention and
          erasure process under the Digital Personal Data Protection Act 2023 has not been built or
          reviewed.
        </p>

        <h2>Open source</h2>
        <p>The code is under the Apache 2.0 licence.</p>
      </article>
    </Shell>
  );
}
