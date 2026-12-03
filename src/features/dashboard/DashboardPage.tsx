import { Flame, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useProgress, useRepositories } from '../../app/providers';
import { ACHIEVEMENTS, dueVerbIds, levelFromXp } from '../../core';
import type { MasteryStatus } from '../../core/types';
import { daysBetween, toLocalDateString } from '../../core/util/dates';
import { ErrorMessage, Loading, PageHeader, SampleNotice } from '../shared/ui';
import { useAsync } from '../shared/useAsync';

const MASTERY: { key: MasteryStatus; label: string; swatch: string }[] = [
  { key: 'new', label: 'New', swatch: 'bg-line' },
  { key: 'learning', label: 'Learning', swatch: 'bg-signal' },
  { key: 'reviewing', label: 'Reviewing', swatch: 'bg-accent' },
  { key: 'mastered', label: 'Mastered', swatch: 'bg-good' },
];

export default function DashboardPage() {
  const repos = useRepositories();
  const { progress } = useProgress();
  const state = useAsync(
    async () => ({ verbs: await repos.verbs.getAllVerbs(), topics: await repos.topics.getAllTopics() }),
    [repos],
  );

  const today = toLocalDateString(new Date());
  const { streak, dailyGoal } = progress;
  // The stored streak only resets on the next activity, so show 0 once a day has been missed.
  const streakAlive = streak.lastActiveDate !== null && daysBetween(streak.lastActiveDate, today) <= 1;
  const streakDays = streakAlive ? streak.current : 0;
  const xpToday = dailyGoal.date === today ? dailyGoal.xpToday : 0;
  const levelInfo = levelFromXp(progress.xp);
  const levelPercent = Math.round((levelInfo.xpIntoLevel / levelInfo.xpForLevel) * 100);
  const dueCount = dueVerbIds(progress.verbStats, new Date()).length;
  const goalPercent = Math.min(100, Math.round((xpToday / Math.max(1, dailyGoal.targetXp)) * 100));

  if (state.error) return <ErrorMessage error={state.error} />;
  if (!state.data) return <Loading />;
  const { verbs, topics } = state.data;

  const counts: Record<MasteryStatus, number> = { new: 0, learning: 0, reviewing: 0, mastered: 0 };
  for (const verb of verbs) counts[progress.verbStats[verb.id]?.mastery ?? 'new'] += 1;

  const nextTopic = topics.find(
    (t) => progress.unlockedTopicIds.includes(t.id) && !progress.completedTopicIds.includes(t.id),
  );
  const recent = progress.gameHistory.slice(-5).reverse();

  return (
    <div>
      <PageHeader title="Your German verbs" intro="Pick up where you left off." />
      {verbs.some((v) => v.isSample) ? <SampleNotice /> : null}

      <section aria-label="Progress" className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4">
          <p className="flex items-center gap-2 text-sm text-muted">
            <Flame size={16} aria-hidden /> Streak
          </p>
          <p className="mt-2 font-display text-3xl font-semibold">
            {streakDays} {streakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="mt-1 text-sm text-muted">Longest: {streak.longest}</p>
        </div>
        <div className="card p-4">
          <p className="flex items-center gap-2 text-sm text-muted">
            <Zap size={16} aria-hidden /> Total XP
          </p>
          <p className="mt-2 font-display text-3xl font-semibold">{progress.xp}</p>
          <p className="mt-1 text-sm text-muted">
            Level {levelInfo.level}, {progress.gameHistory.length} games played
          </p>
          <div
            role="progressbar"
            aria-label={`Progress to level ${levelInfo.level + 1}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={levelPercent}
            className="mt-3 h-2 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full bg-accent" style={{ width: `${levelPercent}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {levelInfo.xpIntoLevel} / {levelInfo.xpForLevel} XP to level {levelInfo.level + 1}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-muted">Daily goal</p>
          <p className="mt-2 font-display text-3xl font-semibold">
            {xpToday} <span className="text-lg text-muted">/ {dailyGoal.targetXp} XP</span>
          </p>
          <div
            role="progressbar"
            aria-label="Daily goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={goalPercent}
            className="mt-3 h-2 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full bg-good" style={{ width: `${goalPercent}%` }} />
          </div>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Next topic</h2>
        {nextTopic ? (
          <Link
            to={`/path/${nextTopic.id}`}
            className="card mt-3 block p-4 transition-colors hover:border-accent"
          >
            <p className="font-display text-lg font-semibold">{nextTopic.title}</p>
            <p className="mt-1 text-sm text-muted">
              {nextTopic.description} {nextTopic.verbIds.length} verbs, about {nextTopic.estimatedMinutes} minutes.
            </p>
          </Link>
        ) : (
          <p className="mt-3 text-muted">You've completed every available topic.</p>
        )}
      </section>

      <section className="mt-8" aria-labelledby="review">
        <h2 id="review" className="text-xl font-semibold">Review</h2>
        {dueCount ? (
          <div className="card mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
            <p>
              <strong>{dueCount}</strong> {dueCount === 1 ? 'verb is' : 'verbs are'} due for review.
            </p>
            <Link to="/play/revision" className="btn btn-primary">Start revision</Link>
          </div>
        ) : (
          <p className="mt-3 text-muted">Nothing is due. Verbs you practise come back here when it's time to review them.</p>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Verb mastery</h2>
        <div
          className="mt-3 flex h-3 overflow-hidden rounded-full bg-line"
          role="img"
          aria-label={MASTERY.map((m) => `${counts[m.key]} ${m.label.toLowerCase()}`).join(', ')}
        >
          {MASTERY.map((m) =>
            counts[m.key] ? (
              <div key={m.key} className={m.swatch} style={{ width: `${(counts[m.key] / verbs.length) * 100}%` }} />
            ) : null,
          )}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {MASTERY.map((m) => (
            <li key={m.key} className="flex items-center gap-2">
              <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${m.swatch}`} />
              {m.label}: {counts[m.key]}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8" aria-labelledby="achievements">
        <h2 id="achievements" className="text-xl font-semibold">
          Achievements ({progress.achievementIds.length} of {ACHIEVEMENTS.length})
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {ACHIEVEMENTS.map((a) => {
            const earned = progress.achievementIds.includes(a.id);
            return (
              <li key={a.id} className={`card px-4 py-3 text-sm ${earned ? '' : 'opacity-60'}`}>
                <span className="font-medium">{a.title}</span>
                <span className="chip ml-2">{earned ? 'Earned' : 'Locked'}</span>
                <span className="block text-muted">{a.description}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Recent games</h2>
        {recent.length ? (
          <ul className="mt-3 grid gap-2">
            {recent.map((game) => (
              <li key={game.id} className="card flex justify-between px-4 py-3 text-sm">
                <span>{game.gameId.replace(/-/g, ' ')}</span>
                <span className="text-muted">
                  {Math.round(game.accuracy * 100)}% correct, +{game.xpEarned} XP
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted">No games yet. Your results will appear here.</p>
        )}
      </section>
    </div>
  );
}
