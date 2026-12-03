import { Check, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useProgress, useRepositories } from '../../app/providers';
import { levelProgress } from '../../core';
import type { CefrLevel, Topic } from '../../core/types';
import { ErrorMessage, Loading, PageHeader } from '../shared/ui';
import { useAsync } from '../shared/useAsync';

export default function LearningPathPage() {
  const repos = useRepositories();
  const { progress } = useProgress();
  const state = useAsync(() => repos.topics.getAllTopics(), [repos]);

  if (state.error) return <ErrorMessage error={state.error} />;
  if (!state.data) return <Loading />;

  const topics = state.data;
  const perLevel = levelProgress(topics, progress.completedTopicIds);
  const levels: CefrLevel[] = [];
  for (const t of topics) if (!levels.includes(t.level)) levels.push(t.level);

  const status = (topic: Topic) => {
    if (progress.completedTopicIds.includes(topic.id)) return 'completed' as const;
    if (progress.unlockedTopicIds.includes(topic.id)) return 'available' as const;
    return 'locked' as const;
  };

  return (
    <div>
      <PageHeader
        title="Learning path"
        intro="Work through the topics in order. Later topics unlock as you pass earlier ones."
      />
      {levels.map((level) => (
        <section key={level} className="mb-8" aria-labelledby={`level-${level}`}>
          <h2 id={`level-${level}`} className="mb-3 text-xl font-semibold">
            Level {level}
          </h2>
          {(() => {
            const lp = perLevel.find((p) => p.level === level);
            return lp ? (
              <p className="mb-3 text-sm text-muted">
                {lp.completed} of {lp.total} topics completed
              </p>
            ) : null;
          })()}
          <ol className="grid gap-2">
            {topics
              .filter((t) => t.level === level)
              .map((topic) => {
                const s = status(topic);
                const best = progress.topicResults[topic.id]?.bestAccuracy;
                return (
                  <li key={topic.id}>
                    <Link
                      to={`/path/${topic.id}`}
                      className="card flex items-center justify-between gap-4 p-4 transition-colors hover:border-accent"
                    >
                      <span>
                        <span className="block font-display text-lg font-semibold">{topic.title}</span>
                        <span className="block text-sm text-muted">{topic.description}</span>
                        <span className="mt-1 block text-sm text-muted">
                          {topic.verbIds.length} verbs, about {topic.estimatedMinutes} minutes
                        </span>
                      </span>
                      <span className="chip shrink-0 gap-1.5">
                        {s === 'locked' ? <Lock size={12} aria-hidden /> : null}
                        {s === 'completed' ? <Check size={12} aria-hidden /> : null}
                        {s === 'locked' ? 'Locked' : s === 'completed' ? `Completed, best ${Math.round((best ?? 0) * 100)}%` : 'Available'}
                      </span>
                    </Link>
                  </li>
                );
              })}
          </ol>
        </section>
      ))}
    </div>
  );
}
