import type { LanguageCode } from './verb';

/**
 * Version of the UserProgress shape. Bump it when the shape changes and add a step to
 * core/progress/schema.ts `migrateProgress`, which import and cloud sync both use.
 * 1: original shape. 2: adds updatedAt and preferencesUpdatedAt (needed to merge devices).
 */
export const PROGRESS_SCHEMA_VERSION = 2;

export type GameId =
  | 'meaning-match'
  | 'conjugation-challenge'
  | 'fill-in-the-blank'
  | 'verb-forms'
  | 'translation-challenge'
  | 'speed-round'
  | 'verb-detective'
  | 'revision';

export type MasteryStatus = 'new' | 'learning' | 'reviewing' | 'mastered';

export interface VerbStats {
  verbId: string;
  attempts: number;
  correct: number;
  incorrect: number;
  /** ISO timestamps; null until the verb has been reviewed / scheduled (scheduling arrives in Phase 5). */
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  /** Leitner box 0..6 (see core/progress/srs). Absent on stats saved before Phase 5. */
  box?: number;
  mastery: MasteryStatus;
}

export interface AnswerRecord {
  verbId: string;
  correct: boolean;
  questionType: string;
  given?: string;
  expected?: string;
}

export interface GameResult {
  id: string;
  gameId: GameId;
  topicId: string | null;
  playedAt: string; // ISO
  durationMs: number;
  answers: AnswerRecord[];
  /** 0..1 */
  accuracy: number;
  score: number;
  xpEarned: number;
}

export interface TopicResult {
  topicId: string;
  attempts: number;
  /** 0..1 */
  bestAccuracy: number;
  revisionCompleted: boolean;
  completed: boolean;
  completedAt: string | null;
}

export interface Streak {
  current: number;
  longest: number;
  /** Local calendar date, YYYY-MM-DD */
  lastActiveDate: string | null;
}

export interface DailyGoal {
  targetXp: number;
  /** Local date the counter refers to */
  date: string | null;
  xpToday: number;
}

export interface Preferences {
  /** Language for translations and explanations. German stays the learning language. */
  translationLanguage: LanguageCode;
  theme: 'light' | 'dark' | 'system';
}

export interface UserProgress {
  schemaVersion: number;
  xp: number;
  streak: Streak;
  dailyGoal: DailyGoal;
  unlockedTopicIds: string[];
  completedTopicIds: string[];
  topicResults: Record<string, TopicResult>;
  verbStats: Record<string, VerbStats>;
  gameHistory: GameResult[];
  personalBests: Partial<Record<GameId, number>>;
  achievementIds: string[];
  preferences: Preferences;
  /** ISO time of the last change to anything in this record; null on a profile that was never changed. */
  updatedAt: string | null;
  /** ISO time the settings (preferences and daily goal target) last changed; decides which device's settings win a merge. */
  preferencesUpdatedAt: string | null;
}

