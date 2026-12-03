import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useProgress, useRepositories } from '../../app/providers';
import {
  PERSONS,
  baseInfinitive,
  diffFromStem,
  markWords,
  splitSeparable,
  verbStem,
  type Person,
  type Verb,
} from '../../core';
import { REFLEXIVE_PRONOUNS } from '../../core/util/text';
import { languageLabel, pickSentence, pickTranslation, textDirection } from '../shared/translation';
import { CefrBadge, ErrorMessage, Loading, PageHeader, VerbRow, typeLabel } from '../shared/ui';
import { useAsync } from '../shared/useAsync';

const PERSON_LABEL: Record<Person, string> = {
  ich: 'ich',
  du: 'du',
  er_sie_es: 'er/sie/es',
  wir: 'wir',
  ihr: 'ihr',
  sie_Sie: 'sie/Sie',
};

const NOT_AVAILABLE = <span className="text-sm text-muted">not available</span>;

function FormCell({ verb, form, person, stem }: { verb: Verb; form: string | undefined; person: Person; stem: string }) {
  if (!form) return NOT_AVAILABLE;
  const { main, particle } = splitSeparable(form, verb.separablePrefix);
  return (
    <span className="font-display text-xl">
      {diffFromStem(main, stem).map((part, i) => (
        <span key={i} className={part.changed ? 'changed' : undefined}>
          {part.text}
        </span>
      ))}
      {verb.isReflexive ? <span className="text-muted"> {REFLEXIVE_PRONOUNS[person]}</span> : null}
      {particle ? <span className="text-muted"> {particle}</span> : null}
    </span>
  );
}

function ConjugationSheet({ verb }: { verb: Verb }) {
  const stem = verbStem(baseInfinitive(verb.infinitive, verb.separablePrefix));
  const { praesens, praeteritum } = verb.conjugations;
  return (
    <section aria-labelledby="conj-heading" className="mt-8">
      <h2 id="conj-heading" className="text-xl font-semibold">
        Conjugation
      </h2>
      <div className="card mt-3 overflow-x-auto">
        <table className="w-full text-left">
          <caption className="sr-only">Präsens and Präteritum forms of {verb.infinitive}</caption>
          <thead>
            <tr className="border-b border-line text-sm text-muted">
              <td className="px-4 py-2" />
              <th scope="col" className="px-4 py-2 font-medium">
                Präsens
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Präteritum
              </th>
            </tr>
          </thead>
          <tbody>
            {PERSONS.map((person) => (
              <tr key={person} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-2.5 text-sm font-medium text-muted">
                  {PERSON_LABEL[person]}
                </th>
                <td className="px-4 py-2.5">
                  <FormCell verb={verb} form={praesens?.[person]} person={person} stem={stem} />
                </td>
                <td className="px-4 py-2.5">
                  <FormCell verb={verb} form={praeteritum?.[person]} person={person} stem={stem} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-muted">Highlighted letters differ from the verb stem "{stem}".</p>

      <dl className="mt-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Partizip II</dt>
          <dd className="font-display text-xl">{verb.conjugations.partizipII ?? NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt className="text-muted">Perfekt auxiliary</dt>
          <dd className="font-display text-xl">
            {verb.auxiliaryVerb ? verb.auxiliaryVerb.replace('_or_', ' or ') : NOT_AVAILABLE}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function yesNo(value: boolean | null, detail?: string | null): string {
  if (value === null) return 'not available';
  if (!value) return 'No';
  return detail ? `Yes, prefix "${detail}"` : 'Yes';
}

export default function VerbDetailPage() {
  const { verbId = '' } = useParams();
  const repos = useRepositories();
  const { progress } = useProgress();
  const language = progress.preferences.translationLanguage;

  const state = useAsync(async () => {
    const verb = await repos.verbs.getVerbById(verbId);
    const related = verb ? await repos.verbs.getRelatedVerbs(verbId) : [];
    return { verb, related };
  }, [repos, verbId]);

  if (state.error) return <ErrorMessage error={state.error} />;
  if (!state.data) return <Loading />;
  const { verb, related } = state.data;

  if (!verb) {
    return (
      <div>
        <PageHeader title="Verb not found" intro="This verb isn't in the current dataset." />
        <Link to="/verbs" className="btn btn-primary">
          Back to verbs
        </Link>
      </div>
    );
  }

  const translation = pickTranslation(verb, language);
  const provenance = translation ? verb.translationProvenance[translation.language] : undefined;

  return (
    <article>
      <Link to="/verbs" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Verbs
      </Link>

      <header>
        <h1 className="font-display text-4xl font-semibold tracking-tight">{verb.infinitive}</h1>
        {translation ? (
          <p className="mt-2 text-xl" lang={translation.language} dir={textDirection(translation.language)}>
            {translation.items.join(', ')}
          </p>
        ) : (
          <p className="mt-2 text-muted">No translation available.</p>
        )}
        {translation?.fellBack ? (
          <p className="mt-1 text-sm text-muted">
            No {languageLabel(language)} translation yet, so English is shown.
          </p>
        ) : null}
        {provenance && provenance.confidence !== 'verified' && provenance.confidence !== 'sourced' ? (
          <p className="mt-1 text-sm text-muted">This translation hasn't been reviewed.</p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <CefrBadge verb={verb} />
          <span className="chip">{typeLabel(verb.verbType)}</span>
          {verb.isSeparable ? <span className="chip">Separable</span> : null}
          {verb.isReflexive ? <span className="chip">Reflexive</span> : null}
        </div>
      </header>

      {verb.isSample ? (
        <aside className="card mt-6 border-signal/70 p-4 text-sm" aria-label="Data notice">
          <strong className="font-semibold">Sample entry.</strong>{' '}
          <span className="text-muted">
            These forms were entered by hand and haven't been checked against Wiktionary or Duden.
          </span>
        </aside>
      ) : null}

      <ConjugationSheet verb={verb} />

      <section className="mt-8" aria-labelledby="grammar-heading">
        <h2 id="grammar-heading" className="text-xl font-semibold">
          Grammar
        </h2>
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Separable</dt>
            <dd>{yesNo(verb.isSeparable, verb.separablePrefix)}</dd>
          </div>
          <div>
            <dt className="text-muted">Reflexive</dt>
            <dd>{yesNo(verb.isReflexive)}</dd>
          </div>
        </dl>
        {verb.grammarNotes.map((note) => {
          const text = note.text[language] ?? note.text.en;
          return text ? (
            <p key={note.id} className="mt-3 max-w-prose">
              {text}
            </p>
          ) : null;
        })}
      </section>

      {verb.senses.length > 1 ? (
        <section className="mt-8" aria-labelledby="meanings-heading">
          <h2 id="meanings-heading" className="text-xl font-semibold">
            Meanings
          </h2>
          <ol className="mt-3 grid max-w-prose list-decimal gap-2 pl-6">
            {verb.senses.map((sense) => (
              <li key={sense.id}>
                {sense.translations.en?.[0] ?? 'Not available'}
                {sense.note ? <span className="block text-sm text-muted">{sense.note}</span> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="mt-8" aria-labelledby="examples-heading">
        <h2 id="examples-heading" className="text-xl font-semibold">
          Examples
        </h2>
        {verb.examples.length === 0 ? (
          <p className="mt-3 text-muted">No example sentences available.</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {verb.examples.map((example) => {
              const sentence = pickSentence(example.translations, language);
              return (
                <li key={example.id} className="card p-4">
                  <p lang="de" className="font-display text-xl">
                    {markWords(example.de, example.focusForms).map((seg, i) => (
                      <span key={i} className={seg.match ? 'changed' : undefined}>
                        {seg.text}
                      </span>
                    ))}
                  </p>
                  {sentence ? (
                    <p className="mt-1 text-muted" lang={sentence.language} dir={textDirection(sentence.language)}>
                      {sentence.text}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-muted">
                    Source: {example.source}. License: {example.license}.
                    {example.attribution ? ` ${example.attribution}.` : ''}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {related.length ? (
        <section className="mt-8" aria-labelledby="related-heading">
          <h2 id="related-heading" className="text-xl font-semibold">
            Related verbs
          </h2>
          <ul className="mt-3 grid gap-2">
            {related.map((r) => (
              <li key={r.id}>
                <VerbRow verb={r} language={language} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {verb.dataSources.length ? (
        <section className="mt-8" aria-labelledby="sources-heading">
          <h2 id="sources-heading" className="text-xl font-semibold">
            Sources
          </h2>
          <ul className="mt-3 grid gap-1 text-sm text-muted">
            {verb.dataSources.map((src) => (
              <li key={src.name}>
                {src.url ? (
                  <a href={src.url} className="underline" target="_blank" rel="noreferrer">
                    {src.name}
                  </a>
                ) : (
                  src.name
                )}
                {src.license ? ` · ${src.license}` : ''}
                {src.retrievedAt ? ` · retrieved ${src.retrievedAt}` : ''}
                {src.note ? ` · ${src.note}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
