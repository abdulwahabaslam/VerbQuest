import { PROGRESS_SCHEMA_VERSION, type TopicResult, type UserProgress, type VerbStats } from '../types';
import { HISTORY_LIMIT } from './schema';

/**
 * Combines two copies of one learner's progress (e.g. this device and the cloud) without losing either side's work.
 * Pure and symmetric in everything except ties, where `a` wins. Rules:
 * - XP, personal bests, topic attempts and best accuracy: the higher value
 * - verb stats: the record reviewed later (so its SRS box and next review date stay consistent), with the higher counts
 * - topics, unlocks and achievements: union
 * - game history: union by id, oldest first, capped at 500
 * - streak: the one active more recently; longest is the higher
 * - settings (preferences, daily goal target): from the copy whose settings changed more recently
 */
export function mergeProgress(a: UserProgress, b: UserProgress): UserProgress {
  const settingsFrom = laterOrFirst(a.preferencesUpdatedAt, b.preferencesUpdatedAt) === 'b' ? b : a;

  const streakFrom = compareText(b.streak.lastActiveDate, a.streak.lastActiveDate) > 0 ? b : a;
  const sameDay = a.streak.lastActiveDate === b.streak.lastActiveDate;
  const goalFrom = compareText(b.dailyGoal.date, a.dailyGoal.date) > 0 ? b : a;
  const sameGoalDay = a.dailyGoal.date === b.dailyGoal.date;

  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    xp: Math.max(a.xp, b.xp),
    streak: {
      current: sameDay ? Math.max(a.streak.current, b.streak.current) : streakFrom.streak.current,
      longest: Math.max(a.streak.longest, b.streak.longest),
      lastActiveDate: streakFrom.streak.lastActiveDate,
    },
    dailyGoal: {
      targetXp: settingsFrom.dailyGoal.targetXp,
      date: goalFrom.dailyGoal.date,
      xpToday: sameGoalDay ? Math.max(a.dailyGoal.xpToday, b.dailyGoal.xpToday) : goalFrom.dailyGoal.xpToday,
    },
    unlockedTopicIds: union(a.unlockedTopicIds, b.unlockedTopicIds),
    completedTopicIds: union(a.completedTopicIds, b.completedTopicIds),
    topicResults: mergeRecords(a.topicResults, b.topicResults, mergeTopic),
    verbStats: mergeRecords(a.verbStats, b.verbStats, mergeVerb),
    gameHistory: mergeHistory(a.gameHistory, b.gameHistory),
    personalBests: mergeRecords(a.personalBests, b.personalBests, (x, y) => Math.max(x, y)),
    achievementIds: union(a.achievementIds, b.achievementIds),
    preferences: { ...settingsFrom.preferences },
    updatedAt: laterOrFirst(a.updatedAt, b.updatedAt) === 'b' ? b.updatedAt : a.updatedAt,
    preferencesUpdatedAt: settingsFrom.preferencesUpdatedAt,
  };
}

/** ISO strings of the same format sort chronologically; null sorts first. */
function compareText(x: string | null, y: string | null): number {
  if (x === y) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  return x < y ? -1 : 1;
}

/** For timestamps written by different devices: compares instants, so offsets and precision don't matter. */
function laterOrFirst(x: string | null, y: string | null): 'a' | 'b' {
  const tx = x ? Date.parse(x) : NaN;
  const ty = y ? Date.parse(y) : NaN;
  if (Number.isNaN(ty)) return 'a';
  if (Number.isNaN(tx)) return 'b';
  return ty > tx ? 'b' : 'a';
}

function union(x: string[], y: string[]): string[] {
  return [...new Set([...x, ...y])];
}

function mergeRecords<T>(
  x: Partial<Record<string, T>>,
  y: Partial<Record<string, T>>,
  combine: (a: T, b: T) => T,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(x)) if (value !== undefined) out[key] = value;
  for (const [key, value] of Object.entries(y)) {
    if (value === undefined) continue;
    const mine = out[key];
    out[key] = mine === undefined ? value : combine(mine, value);
  }
  return out;
}

function mergeTopic(a: TopicResult, b: TopicResult): TopicResult {
  const completedAt = [a.completedAt, b.completedAt].filter((d): d is string => d !== null).sort()[0] ?? null;
  return {
    topicId: a.topicId,
    attempts: Math.max(a.attempts, b.attempts),
    bestAccuracy: Math.max(a.bestAccuracy, b.bestAccuracy),
    revisionCompleted: a.revisionCompleted || b.revisionCompleted,
    completed: a.completed || b.completed,
    completedAt,
  };
}

function mergeVerb(a: VerbStats, b: VerbStats): VerbStats {
  const byReview = laterOrFirst(a.lastReviewedAt, b.lastReviewedAt);
  const tie = (a.lastReviewedAt ?? '') === (b.lastReviewedAt ?? '');
  const later = tie ? (laterOrFirst(a.nextReviewAt, b.nextReviewAt) === 'b' ? b : a) : byReview === 'b' ? b : a;
  return {
    ...later,
    attempts: Math.max(a.attempts, b.attempts),
    correct: Math.max(a.correct, b.correct),
    incorrect: Math.max(a.incorrect, b.incorrect),
  };
}

function mergeHistory(a: UserProgress['gameHistory'], b: UserProgress['gameHistory']): UserProgress['gameHistory'] {
  const byId = new Map(a.map((g) => [g.id, g]));
  for (const g of b) if (!byId.has(g.id)) byId.set(g.id, g);
  return [...byId.values()]
    .sort((x, y) => Date.parse(x.playedAt) - Date.parse(y.playedAt) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
    .slice(-HISTORY_LIMIT);
}
