import type { CefrLevel, Topic, UserProgress } from '../types';

/** A topic counts as passed when the best accuracy reaches its passing score. */
export function hasPassed(topic: Topic, bestAccuracy: number | undefined): boolean {
  return (bestAccuracy ?? 0) >= topic.passingScore;
}

/**
 * Recomputes completed and unlocked topics from results. `topics` must be in learning-path order.
 * Rules: the first topic is always unlocked; a topic unlocks when the one before it is completed
 * (this also carries the learner from the last topic of one CEFR level to the first of the next).
 * Completion is never revoked, and unlocked topics stay unlocked.
 */
export function applyTopicProgression(progress: UserProgress, topics: Topic[], nowIso: string): UserProgress {
  const completed = new Set(progress.completedTopicIds);
  const unlocked = new Set(progress.unlockedTopicIds);
  const topicResults = { ...progress.topicResults };

  topics.forEach((topic, i) => {
    if (i === 0) unlocked.add(topic.id);
    const result = topicResults[topic.id];
    if (result && !completed.has(topic.id) && hasPassed(topic, result.bestAccuracy)) {
      completed.add(topic.id);
      topicResults[topic.id] = { ...result, completed: true, completedAt: nowIso };
    }
    if (completed.has(topic.id)) {
      const next = topics[i + 1];
      if (next) unlocked.add(next.id);
    }
  });

  return {
    ...progress,
    completedTopicIds: topics.filter((t) => completed.has(t.id)).map((t) => t.id),
    unlockedTopicIds: topics.filter((t) => unlocked.has(t.id)).map((t) => t.id),
    topicResults,
  };
}

export interface LevelProgress {
  level: CefrLevel;
  total: number;
  completed: number;
}

export function levelProgress(topics: Topic[], completedTopicIds: string[]): LevelProgress[] {
  const done = new Set(completedTopicIds);
  const out: LevelProgress[] = [];
  for (const t of topics) {
    let entry = out.find((e) => e.level === t.level);
    if (!entry) out.push((entry = { level: t.level, total: 0, completed: 0 }));
    entry.total += 1;
    if (done.has(t.id)) entry.completed += 1;
  }
  return out;
}

/** The topic that must be completed before `topic` unlocks, or null for the first topic. */
export function prerequisiteOf(topic: Topic, topics: Topic[]): Topic | null {
  const i = topics.findIndex((t) => t.id === topic.id);
  return i > 0 ? (topics[i - 1] ?? null) : null;
}
