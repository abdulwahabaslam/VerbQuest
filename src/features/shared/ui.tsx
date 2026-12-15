import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { VerbSummary, VerbType } from '../../core/types';
import { pickTranslation, textDirection, verbPath } from './translation';

export function PageHeader({ title, intro }: { title: string; intro?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-3xl font-medium tracking-tight">{title}</h1>
      {intro ? <p className="mt-2 max-w-prose text-muted">{intro}</p> : null}
    </header>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p role="status" className="text-muted">
      {label}
    </p>
  );
}

export function ErrorMessage({ error }: { error: Error }) {
  return (
    <div role="alert" className="card border-warn/50 p-4">
      <p className="font-medium text-warn">Couldn't load this page</p>
      <p className="mt-1 text-sm text-muted">{error.message}</p>
    </div>
  );
}

export function SampleNotice() {
  return (
    <aside className="card mb-6 flex gap-3 border-signal/70 p-4 text-sm" aria-label="Data notice">
      <span aria-hidden className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-signal" />
      <p>
        <strong className="font-medium">Sample data.</strong>{' '}
        <span className="text-muted">
          These verbs were entered by hand and haven't been checked against Wiktionary or Duden. CEFR levels are
          placeholders and Urdu translations are unreviewed.
        </span>
      </p>
    </aside>
  );
}

const TYPE_LABEL: Record<VerbType, string> = {
  regular: 'Regular',
  irregular: 'Irregular',
  mixed: 'Mixed',
  modal: 'Modal',
  auxiliary: 'Auxiliary',
};

export function typeLabel(type: VerbType | null): string {
  return type ? TYPE_LABEL[type] : 'Type not available';
}

/** In lists a missing level shows nothing; on the verb page it says so in quiet text. */
export function CefrBadge({ verb, inList = false }: { verb: VerbSummary; inList?: boolean }) {
  if (!verb.cefr) return inList ? null : <span className="text-xs text-muted">Level not available</span>;
  const verified = verb.cefr.confidence === 'verified' || verb.cefr.confidence === 'sourced';
  return (
    <span
      className="chip"
      title={verified ? `Source: ${verb.cefr.provenance}` : 'Provisional level, not yet checked against a source'}
    >
      {verb.cefr.level}
      {verified ? '' : ' (provisional)'}
    </span>
  );
}

export function VerbRow({ verb, language }: { verb: VerbSummary; language: string }) {
  const translation = pickTranslation(verb, language);
  return (
    <Link to={verbPath(verb.id)} className="list-row items-baseline">
      <span className="min-w-0 flex-1">
        <span className="mr-3 font-display text-xl font-medium">{verb.infinitive}</span>
        {translation ? (
          <span
            className="text-muted"
            lang={translation.language}
            dir={textDirection(translation.language)}
          >
            {translation.items.join(', ')}
          </span>
        ) : (
          <span className="text-sm text-muted">No translation available</span>
        )}
      </span>
      <span className="flex shrink-0 gap-2">
        <CefrBadge verb={verb} inList />
        <span className="chip">{typeLabel(verb.verbType)}</span>
      </span>
    </Link>
  );
}
