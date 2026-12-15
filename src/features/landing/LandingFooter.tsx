import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SECTIONS } from './sections';

const linkClass = 'text-muted hover:text-ink hover:underline underline-offset-2';

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="font-sans text-sm font-medium">{title}</h2>
      <ul className="mt-3 space-y-2 text-sm">{children}</ul>
    </div>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:px-8">
        <div>
          <p className="font-display text-2xl font-medium tracking-tight">VerbQuest</p>
          <p className="mt-3 max-w-xs text-sm text-muted">
            German verbs, A1 to B1, learned in short rounds. No ads, analytics or tracking.
          </p>
        </div>

        <nav aria-label="App">
          <Column title="Learn">
            <li>
              <Link to="/path" className={linkClass}>
                Learning path
              </Link>
            </li>
            <li>
              <Link to="/play" className={linkClass}>
                Practice games
              </Link>
            </li>
            <li>
              <Link to="/verbs" className={linkClass}>
                Verb explorer
              </Link>
            </li>
            <li>
              <Link to="/dashboard" className={linkClass}>
                Dashboard
              </Link>
            </li>
          </Column>
        </nav>

        <nav aria-label="On this page">
          <Column title="On this page">
            {SECTIONS.map(({ id, label }) => (
              <li key={id}>
                <a href={`#${id}`} className={linkClass}>
                  {label}
                </a>
              </li>
            ))}
          </Column>
        </nav>

        <nav aria-label="About">
          <Column title="About">
            <li>
              <Link to="/privacy" className={linkClass}>
                Privacy policy
              </Link>
            </li>
            <li>
              <Link to="/settings" className={linkClass}>
                Backup and settings
              </Link>
            </li>
          </Column>
        </nav>
      </div>

      <div className="border-t border-line">
        <p className="mx-auto max-w-6xl px-5 py-5 text-xs text-muted md:px-8">
          Verb data from Wiktionary, Wikidata and Tatoeba, shared under CC BY-SA 4.0. CEFR levels are derived from the
          Goethe-Institut word lists.
        </p>
      </div>
    </footer>
  );
}
