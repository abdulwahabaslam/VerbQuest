import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const QUESTIONS: { q: string; a: ReactNode }[] = [
  {
    q: 'Is VerbQuest free?',
    a: 'Yes. There are no ads, subscriptions or paid features.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. Your progress is saved in your browser from the first round. An account is optional and only syncs your progress between devices.',
  },
  {
    q: 'Which levels does it cover?',
    a: 'A1 to B1: 1,500 verbs across 71 topics on the learning path. CEFR levels are derived from the Goethe-Institut word lists.',
  },
  {
    q: 'Where do the verbs and examples come from?',
    a: (
      <>
        Forms and meanings come from Wiktionary and are cross-checked against Wikidata; example sentences come from
        Tatoeba. Entries where the sources disagree are marked for review, and anything we couldn't find is shown as
        “not available” rather than guessed.
      </>
    ),
  },
  {
    q: 'How do reviews work?',
    a: 'Each verb sits in a box. Get it fully right and it moves up a box and comes back later: after 1, 2, 4, 8, 16 or 32 days. Any mistake sends it back to the first box, so it’s due again straight away.',
  },
  {
    q: 'I can’t type ä, ö, ü or ß. Is that a problem?',
    a: 'No. Typed answers accept ae, oe, ue and ss, and capital letters don’t matter.',
  },
  {
    q: 'Which languages are the meanings in?',
    a: 'English, and Urdu where available. The Urdu meanings haven’t been reviewed yet, so treat them as a guide.',
  },
  {
    q: 'Does it work offline?',
    a: 'Once VerbQuest has loaded, everything runs in your browser, so you can keep practising if your connection drops. Opening it needs a connection: there is no installable offline version yet.',
  },
  {
    q: 'How do I move my progress to another device?',
    a: (
      <>
        Export a backup file in{' '}
        <Link to="/settings" className="underline underline-offset-2 hover:text-ink">
          Settings
        </Link>{' '}
        and import it on the other device, or sign in with an account to keep both in step automatically.
      </>
    ),
  },
  {
    q: 'What do you know about me?',
    a: (
      <>
        Without an account, nothing: your progress never leaves your browser. With an account we store your email
        address and your progress. The{' '}
        <Link to="/privacy" className="underline underline-offset-2 hover:text-ink">
          privacy policy
        </Link>{' '}
        has the details.
      </>
    ),
  },
];

export function Faq() {
  return (
    <div className="mt-8 divide-y divide-line border-y border-line">
      {QUESTIONS.map(({ q, a }) => (
        <details key={q} className="group">
          <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 py-4 font-medium [&::-webkit-details-marker]:hidden">
            {q}
            {/* A plus sign that turns into a cross: a typed character, not an icon. */}
            <span aria-hidden className="font-display text-2xl leading-none text-muted transition-transform group-open:rotate-45">
              +
            </span>
          </summary>
          <div className="max-w-prose pb-5 text-muted">{a}</div>
        </details>
      ))}
    </div>
  );
}
