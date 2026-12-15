import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SECTIONS, type SectionId } from './sections';

/** The section in the middle of the screen, watched with one IntersectionObserver (no scroll listener). */
function useActiveSection(): SectionId | null {
  const [active, setActive] = useState<SectionId | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id as SectionId);
        }
      },
      // A thin band across the middle of the viewport: whichever section crosses it is the current one.
      { rootMargin: '-45% 0px -50% 0px' },
    );
    for (const { id } of SECTIONS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);
  return active;
}

export function LandingHeader() {
  const active = useActiveSection();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const sectionLinks = (onClick?: () => void) =>
    SECTIONS.map(({ id, label }) => (
      <a
        key={id}
        href={`#${id}`}
        onClick={onClick}
        aria-current={active === id ? 'location' : undefined}
        className={`rounded px-1 py-0.5 text-sm font-medium hover:text-ink ${active === id ? 'changed text-ink' : 'text-muted'}`}
      >
        {label}
      </a>
    ));

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 md:px-8">
        <a href="#top" className="font-display text-2xl font-medium tracking-tight">
          VerbQuest
        </a>

        <nav aria-label="Page sections" className="hidden items-center gap-5 md:flex">
          {sectionLinks()}
        </nav>

        <div className="ml-auto flex items-center gap-4">
          <Link to="/verbs" className="hidden text-sm font-medium text-muted hover:text-ink sm:inline">
            Browse verbs
          </Link>
          <Link to="/dashboard" className="btn btn-primary h-9 px-3.5">
            Start learning
          </Link>
          <button
            type="button"
            className="btn btn-quiet h-9 px-3 md:hidden"
            aria-expanded={open}
            aria-controls="landing-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>

      {open ? (
        <nav id="landing-menu" aria-label="Page sections" className="border-t border-line bg-surface md:hidden">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-3 px-5 py-4">
            {sectionLinks(() => setOpen(false))}
            <Link to="/verbs" className="px-1 py-0.5 text-sm font-medium text-muted hover:text-ink">
              Browse verbs
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
