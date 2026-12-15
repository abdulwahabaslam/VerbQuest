import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useProgress, useRepositories } from '../../app/providers';
import type { VerbQuery } from '../../core/repositories';
import { CEFR_LEVELS, type AuxiliaryVerb, type CefrLevel, type VerbType } from '../../core/types';
import { sortKey } from '../shared/translation';
import { ErrorMessage, PageHeader, VerbRow, typeLabel } from '../shared/ui';
import { useAsync } from '../shared/useAsync';

const TYPES: VerbType[] = ['regular', 'irregular', 'mixed', 'modal', 'auxiliary'];

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`h-8 rounded-md border px-3 text-sm font-medium transition-colors ${
        pressed ? 'border-ink/40 bg-raised text-ink' : 'border-line bg-surface text-muted hover:bg-raised hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

export default function VerbExplorerPage() {
  const repos = useRepositories();
  const { progress } = useProgress();
  const language = progress.preferences.translationLanguage;

  const [text, setText] = useState('');
  const [level, setLevel] = useState<CefrLevel | null>(null);
  const [type, setType] = useState<VerbType | ''>('');
  const [auxiliary, setAuxiliary] = useState<AuxiliaryVerb | ''>('');
  const [separable, setSeparable] = useState(false);
  const [reflexive, setReflexive] = useState(false);

  const all = useAsync(() => repos.verbs.getVerbSummaries(), [repos]);
  const levelsPresent = useMemo(
    () => CEFR_LEVELS.filter((l) => all.data?.some((v) => v.cefr?.level === l)),
    [all.data],
  );

  const query: VerbQuery = {
    text: text.trim() || undefined,
    levels: level ? [level] : undefined,
    verbTypes: type ? [type] : undefined,
    auxiliary: auxiliary || undefined,
    isSeparable: separable ? true : undefined,
    isReflexive: reflexive ? true : undefined,
  };
  const results = useAsync(
    () => repos.verbs.searchVerbs(query),
    [repos, text, level, type, auxiliary, separable, reflexive],
  );

  const filtered = Boolean(text.trim() || level || type || auxiliary || separable || reflexive);
  const clear = () => {
    setText('');
    setLevel(null);
    setType('');
    setAuxiliary('');
    setSeparable(false);
    setReflexive(false);
  };

  const sorted = useMemo(
    () => [...(results.data ?? [])].sort((a, b) => sortKey(a.infinitive).localeCompare(sortKey(b.infinitive), 'de')),
    [results.data],
  );

  if (results.error) return <ErrorMessage error={results.error} />;

  return (
    <div>
      <PageHeader title="Verbs" intro="Search by German verb or by meaning, then filter by level or kind." />

      <div className="relative">
        <Search size={18} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search verbs or meanings"
          aria-label="Search verbs or meanings"
          className="h-10 w-full rounded-md border border-line bg-surface pl-10 pr-3 placeholder:text-muted"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        {levelsPresent.map((l) => (
          <Toggle key={l} pressed={level === l} onClick={() => setLevel(level === l ? null : l)}>
            {l}
          </Toggle>
        ))}
        <Toggle pressed={separable} onClick={() => setSeparable(!separable)}>
          Separable
        </Toggle>
        <Toggle pressed={reflexive} onClick={() => setReflexive(!reflexive)}>
          Reflexive
        </Toggle>
        <label className="sr-only" htmlFor="verb-type">
          Verb type
        </label>
        <select
          id="verb-type"
          value={type}
          onChange={(e) => setType(e.target.value as VerbType | '')}
          className="h-8 rounded-md border border-line bg-surface px-2 text-sm text-muted"
        >
          <option value="">Any type</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="verb-aux">
          Auxiliary verb
        </label>
        <select
          id="verb-aux"
          value={auxiliary}
          onChange={(e) => setAuxiliary(e.target.value as AuxiliaryVerb | '')}
          className="h-8 rounded-md border border-line bg-surface px-2 text-sm text-muted"
        >
          <option value="">Any auxiliary</option>
          <option value="haben">haben</option>
          <option value="sein">sein</option>
          <option value="haben_or_sein">haben or sein</option>
        </select>
      </div>

      <p role="status" className="mb-3 mt-5 text-sm text-muted tabular-nums">
        {results.data ? `${sorted.length} ${sorted.length === 1 ? 'verb' : 'verbs'}` : 'Loading…'}
      </p>

      {results.data && sorted.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="font-medium">No verbs match these filters.</p>
          {filtered ? (
            <button type="button" className="btn btn-quiet mt-3" onClick={clear}>
              Clear filters
            </button>
          ) : null}
        </div>
      ) : (
        <ul className="list">
          {sorted.map((verb) => (
            <li key={verb.id}>
              <VerbRow verb={verb} language={language} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
