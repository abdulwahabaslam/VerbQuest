import type { ProgressRepository } from '../core/repositories';
import {
  PROGRESS_SCHEMA_VERSION,
  type GameResult,
  type Topic,
  type UserProgress,
  type VerbStats,
} from '../core/types';
import { daysBetween, toLocalDateString } from '../core/util/dates';
import { applyTopicProgression } from '../core/util/progression';
import { HISTORY_LIMIT, applyReview, newAchievementIds, stampChanges } from '../core/progress';
import type { KeyValueStore } from './KeyValueStore';

const PROGRESS_KEY = 'progress';

export interface LocalProgressOptions {
  /** Topics unlocked on a fresh profile (normally the first topic of the path). */
  initialUnlockedTopicIds: string[];
  defaultDailyGoalXp?: number;
  now?: () => Date;
  /** Topics in learning-path order; when given, saving a result updates completion and unlocking. */
  getTopics?: () => Promise<Topic[]>;
}

export function createEmptyProgress(initialUnlocked: string[], dailyGoalXp = 50): UserProgress {
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    xp: 0,
    streak: { current: 0, longest: 0, lastActiveDate: null },
    dailyGoal: { targetXp: dailyGoalXp, date: null, xpToday: 0 },
    unlockedTopicIds: [...initialUnlocked],
    completedTopicIds: [],
    topicResults: {},
    verbStats: {},
    gameHistory: [],
    personalBests: {},
    achievementIds: [],
    preferences: { translationLanguage: 'en', theme: 'system' },
    updatedAt: null,
    preferencesUpdatedAt: null,
  };
}

function emptyStats(verbId: string): VerbStats {
  return { verbId, attempts: 0, correct: 0, incorrect: 0, lastReviewedAt: null, nextReviewAt: null, mastery: 'new' };
}

export function applyStreak(streak: UserProgress['streak'], today: string): UserProgress['streak'] {
  if (streak.lastActiveDate === today) return streak;
  const consecutive = streak.lastActiveDate !== null && daysBetween(streak.lastActiveDate, today) === 1;
  const current = consecutive ? streak.current + 1 : 1;
  return { current, longest: Math.max(streak.longest, current), lastActiveDate: today };
}

export class LocalProgressRepository implements ProgressRepository {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly now: () => Date;

  constructor(
    private readonly store: KeyValueStore,
    private readonly options: LocalProgressOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  private fresh(): UserProgress {
    return createEmptyProgress(this.options.initialUnlockedTopicIds, this.options.defaultDailyGoalXp);
  }

  /** Serialises read-modify-write cycles so concurrent updates cannot overwrite each other. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<UserProgress> {
    const stored = await this.store.get<UserProgress>(PROGRESS_KEY);
    if (!stored) return this.fresh();
    // Fill any fields added in later versions without discarding stored data. The only shape change so far
    // (v2) added nullable timestamps, which `fresh()` supplies.
    return { ...this.fresh(), ...stored, schemaVersion: PROGRESS_SCHEMA_VERSION };
  }

  getProgress(): Promise<UserProgress> {
    return this.enqueue(() => this.read());
  }

  updateProgress(updater: (current: UserProgress) => UserProgress): Promise<UserProgress> {
    return this.enqueue(async () => {
      const current = await this.read();
      const next = stampChanges(current, updater(current), this.now().toISOString());
      await this.store.set(PROGRESS_KEY, next);
      return next;
    });
  }

  async getUnlockedTopics(): Promise<string[]> {
    return (await this.getProgress()).unlockedTopicIds;
  }

  async saveGameResult(result: GameResult): Promise<UserProgress> {
    const topics = (await this.options.getTopics?.()) ?? [];
    return this.updateProgress((current) => {
      const now = this.now();
      const today = toLocalDateString(now);

      // One review outcome per verb per round: a verb counts as correct only if every answer for it was correct.
      const verbStats = { ...current.verbStats };
      const perVerb = new Map<string, { n: number; ok: number }>();
      for (const answer of result.answers) {
        const e = perVerb.get(answer.verbId) ?? { n: 0, ok: 0 };
        e.n += 1;
        e.ok += answer.correct ? 1 : 0;
        perVerb.set(answer.verbId, e);
      }
      for (const [verbId, e] of perVerb) {
        const prev = verbStats[verbId] ?? emptyStats(verbId);
        verbStats[verbId] = applyReview(
          { ...prev, attempts: prev.attempts + e.n, correct: prev.correct + e.ok, incorrect: prev.incorrect + (e.n - e.ok) },
          e.ok === e.n,
          now,
        );
      }

      const sameDay = current.dailyGoal.date === today;
      const topicResults = { ...current.topicResults };
      if (result.topicId) {
        const prev = topicResults[result.topicId] ?? {
          topicId: result.topicId,
          attempts: 0,
          bestAccuracy: 0,
          revisionCompleted: false,
          completed: false,
          completedAt: null,
        };
        topicResults[result.topicId] = {
          ...prev,
          attempts: prev.attempts + 1,
          bestAccuracy: Math.max(prev.bestAccuracy, result.accuracy),
          revisionCompleted: prev.revisionCompleted || result.gameId === 'revision',
        };
      }

      const next: UserProgress = {
        ...current,
        xp: current.xp + result.xpEarned,
        streak: applyStreak(current.streak, today),
        dailyGoal: {
          ...current.dailyGoal,
          date: today,
          xpToday: (sameDay ? current.dailyGoal.xpToday : 0) + result.xpEarned,
        },
        verbStats,
        topicResults,
        gameHistory: [...current.gameHistory, result].slice(-HISTORY_LIMIT),
        personalBests: {
          ...current.personalBests,
          [result.gameId]: Math.max(current.personalBests[result.gameId] ?? 0, result.score),
        },
      };
      const progressed = topics.length ? applyTopicProgression(next, topics, now.toISOString()) : next;
      return { ...progressed, achievementIds: [...progressed.achievementIds, ...newAchievementIds(progressed)] };
    });
  }

  replaceProgress(progress: UserProgress): Promise<UserProgress> {
    return this.enqueue(async () => {
      await this.store.set(PROGRESS_KEY, progress);
      return progress;
    });
  }

  resetProgress(): Promise<UserProgress> {
    return this.replaceProgress({ ...this.fresh(), updatedAt: this.now().toISOString() });
  }

  /** Removes stored progress, so the next read returns a fresh profile. */
  clear(): Promise<void> {
    return this.enqueue(() => this.store.delete(PROGRESS_KEY));
  }

  /** A fresh profile for this app's learning path, without touching storage. */
  emptyProgress(): UserProgress {
    return this.fresh();
  }
}

