import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useProgress, useRepositories } from '../../app/providers';
import { prerequisiteOf } from '../../core';
import { GameList } from '../games/GamePage';
import { ErrorMessage, Loading, PageHeader, VerbRow } from '../shared/ui';
import { useAsync } from '../shared/useAsync';

export default function TopicPage() {
  const { topicId = '' } = useParams();
  const repos = useRepositories();
  const { progress } = useProgress();
  const state = useAsync(
    async () => ({
      topic: await repos.topics.getTopicById(topicId),
      verbs: await repos.verbs.getVerbsByTopic(topicId),
      allTopics: await repos.topics.getAllTopics(),
    }),
    [repos, topicId],
  );

  if (state.error) return <ErrorMessage error={state.error} />;
  if (!state.data) return <Loading />;
  const { topic, verbs, allTopics } = state.data;

  if (!topic) {
    return (
      <div>
        <PageHeader title="Topic not found" intro="This topic doesn't exist in the current dataset." />
        <Link to="/path" className="btn btn-primary">
          Back to the learning path
        </Link>
      </div>
    );
  }

  const unlocked = progress.unlockedTopicIds.includes(topic.id);
  const completed = progress.completedTopicIds.includes(topic.id);
  const prerequisite = prerequisiteOf(topic, allTopics);
  const best = progress.topicResults[topic.id]?.bestAccuracy;

  return (
    <div>
      <Link to="/path" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> Learning path
      </Link>
      <PageHeader title={topic.title} intro={topic.description} />
      <p className="mb-6 text-sm text-muted">
        Level {topic.level}, about {topic.estimatedMinutes} minutes. Pass with {Math.round(topic.passingScore * 100)}%
        accuracy to unlock the next topic.
        {best !== undefined ? ` Your best so far: ${Math.round(best * 100)}%.` : ''}
      </p>
      {completed ? <p className="chip mb-6">Completed</p> : null}
      {!unlocked && prerequisite ? (
        <p className="card mb-6 p-4 text-sm" role="note">
          Locked. Pass <Link className="underline" to={`/path/${prerequisite.id}`}>{prerequisite.title}</Link> with{' '}
          {Math.round(prerequisite.passingScore * 100)}% accuracy to unlock this topic. You can still read the notes and study the verbs.
        </p>
      ) : null}

      {topic.objectives?.length ? (
        <section className="mb-6" aria-labelledby="objectives">
          <h2 id="objectives" className="mb-2 text-xl font-semibold">
            What you will learn
          </h2>
          <ul className="list-disc pl-5 text-sm">
            {topic.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {topic.notes?.length ? (
        <section className="mb-6" aria-labelledby="notes">
          <h2 id="notes" className="mb-3 text-xl font-semibold">
            Learning notes
          </h2>
          <div className="grid gap-3">
            {topic.notes.map((n) => (
              <article key={n.id} className="card p-4">
                <h3 className="font-display text-lg font-semibold">{n.title}</h3>
                <p className="mt-1 text-sm">{n.text[progress.preferences.translationLanguage] ?? n.text.en}</p>
                {n.examples?.length ? (
                  <ul className="mt-2 grid gap-1 text-sm">
                    {n.examples.map((ex) => (
                      <li key={ex.de}>
                        <span lang="de" className="font-medium">{ex.de}</span> <span className="text-muted">{ex.en}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Notes are hand-written sample content and have not been reviewed by a teacher.</p>
        </section>
      ) : null}

      <section className="mb-6" aria-labelledby="practice">
        <h2 id="practice" className="mb-3 text-xl font-semibold">Practice</h2>
        {unlocked ? (
          <GameList topicId={topic.id} />
        ) : (
          <p className="text-sm text-muted">Practice unlocks when you pass the topic before this one. Study the notes and verbs below in the meantime.</p>
        )}
      </section>

      <h2 className="mb-3 text-xl font-semibold">Verbs in this topic</h2>
      <ul className="grid gap-2">
        {verbs.map((verb) => (
          <li key={verb.id}>
            <VerbRow verb={verb} language={progress.preferences.translationLanguage} />
          </li>
        ))}
      </ul>
    </div>
  );
}
