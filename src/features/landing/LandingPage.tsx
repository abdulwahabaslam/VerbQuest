import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { diffFromStem } from '../../core';
import { Faq } from './Faq';
import { LandingFooter } from './LandingFooter';
import { LandingHeader } from './LandingHeader';
import { TwistScenes } from './TwistScenes';
import { VerbCritter } from './VerbCritter';

/** A verb form with the letters that differ from the stem highlighted, by the same rule as the verb tables. */
function Form({ form, stem }: { form: string; stem: string }) {
  return (
    <>
      {diffFromStem(form, stem).map((part, i) => (
        <span key={i} className={part.changed ? 'changed' : undefined}>
          {part.text}
        </span>
      ))}
    </>
  );
}

/** Faint ruled lines and a margin rule, like a page from an exercise book. */
const RULED =
  'bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_31px,rgb(var(--accent)/0.08)_31px,rgb(var(--accent)/0.08)_32px)]';

function Panel({ example, title, children }: { example: ReactNode; title: string; children: ReactNode }) {
  return (
    <article className="card flex flex-col p-6">
      <p className="font-display text-3xl italic tracking-tight" aria-hidden>
        {example}
      </p>
      <h3 className="mt-6 text-xl font-medium">{title}</h3>
      <div className="mt-2 text-muted">{children}</div>
    </article>
  );
}

export default function LandingPage() {
  return (
    <div id="top" className="min-h-screen">
      <LandingHeader />

      <main>
        <section aria-labelledby="landing-title" className={`border-b border-line ${RULED}`}>
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 md:grid-cols-[1.1fr_1fr] md:border-l-2 md:border-warn/25 md:px-10 md:py-20">
            <div>
              <h1 id="landing-title" className="text-4xl font-medium leading-tight tracking-tight md:text-6xl">
                German verbs change shape. Learn how they do it.
              </h1>
              <p className="mt-5 max-w-prose text-lg text-muted">
                <em className="font-display text-ink">gehen</em> turns into{' '}
                <em className="font-display text-ink">
                  <Form form="geht" stem="geh" />
                </em>
                ,{' '}
                <em className="font-display text-ink">
                  <Form form="ging" stem="geh" />
                </em>{' '}
                and{' '}
                <em className="font-display text-ink">
                  <Form form="gegangen" stem="geh" />
                </em>
                . VerbQuest teaches 1,500 of them through short games, a path from A1 to B1, and reviews timed for
                just before you'd forget.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/dashboard" className="btn btn-primary h-11 px-5">
                  Start learning
                </Link>
                <Link to="/verbs" className="btn btn-quiet h-11 px-5">
                  Browse the verbs
                </Link>
              </div>
              <p className="mt-4 text-sm text-muted">Free, and no account needed.</p>
            </div>
            <VerbCritter className="mx-auto w-full max-w-sm md:max-w-md" />
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="how-title" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-16 md:px-8">
          <h2 id="how-title" className="text-3xl font-medium tracking-tight">
            How it works
          </h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            <Panel example="A1 → A2 → B1" title="Follow a path">
              71 topics, ordered by CEFR level. Each one has a short learning note, and passing it unlocks the next.
            </Panel>
            <Panel
              example={
                <>
                  sprechen → <Form form="spricht" stem="sprech" />
                </>
              }
              title="Play short rounds"
            >
              Match meanings, type conjugations, and fill gaps in real example sentences. A round is ten questions at
              most.
            </Panel>
            <Panel example="1, 2, 4, 8 … 32" title="Come back at the right time">
              Get a verb fully right and it comes back days later. Slip up and it's due again straight away.
            </Panel>
          </div>
        </section>

        <section id="verb-changes" aria-labelledby="twist-title" className="mx-auto max-w-6xl scroll-mt-16 px-5 pb-16 md:px-8">
          <h2 id="twist-title" className="text-3xl font-medium tracking-tight">
            Three ways a verb changes shape
          </h2>
          <TwistScenes />
        </section>

        <section id="your-data" aria-labelledby="data-title" className="scroll-mt-16 border-y border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:grid-cols-2 md:px-8">
            <h2 id="data-title" className="text-3xl font-medium tracking-tight">
              Your progress stays on your device
            </h2>
            <div className="space-y-4 text-muted">
              <p>
                VerbQuest runs in your browser and saves progress there. There are no ads, analytics or tracking
                scripts.
              </p>
              <p>
                An account is optional. It only syncs progress between your devices, and you can download or delete
                everything from Settings.
              </p>
            </div>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="mx-auto max-w-3xl scroll-mt-16 px-5 py-16 md:px-8">
          <h2 id="faq-title" className="text-3xl font-medium tracking-tight">
            Questions and answers
          </h2>
          <Faq />
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-20 pt-4 text-center md:px-8">
          <p className="font-display text-3xl font-medium tracking-tight md:text-4xl">
            Los <Form form="geht" stem="geh" />'s.
          </p>
          <Link to="/dashboard" className="btn btn-primary mt-6 h-11 px-5">
            Start learning
          </Link>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
