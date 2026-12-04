import {
  PROGRESS_SCHEMA_VERSION,
  type AnswerRecord,
  type DailyGoal,
  type GameResult,
  type Preferences,
  type Streak,
  type TopicResult,
  type UserProgress,
  type VerbStats,
} from '../types';

/**
 * Validation and migration for progress that comes from outside this device's own store:
 * an imported backup file or the cloud copy. Both are untrusted and go through `parseProgress`.
 */

export const HISTORY_LIMIT = 500;

export type ProgressDataErrorCode = 'newer-schema' | 'invalid';

export class ProgressDataError extends Error {
  constructor(
    readonly code: ProgressDataErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ProgressDataError';
  }
}

const invalid = (what: string) => new ProgressDataError('invalid', `Progress data is missing required fields or has the wrong shape (${what}).`);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCount = (v: unknown): v is number => isNum(v) && v >= 0;
const isRatio = (v: unknown): v is number => isNum(v) && v >= 0 && v <= 1;
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStrOrNull = (v: unknown): v is string | null => v === null || isStr(v);
const isStrArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Copies a JSON object into a fresh record, checking every entry; refuses keys that could pollute prototypes. */
function record<T>(v: unknown, what: string, parse: (value: unknown, key: string) => T): Record<string, T> {
  if (!isObj(v)) throw invalid(what);
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(v)) {
    if (UNSAFE_KEYS.has(key)) throw invalid(what);
    out[key] = parse(value, key);
  }
  return out;
}

const MASTERY = new Set(['new', 'learning', 'reviewing', 'mastered']);
const THEMES = new Set(['light', 'dark', 'system']);

function verbStats(v: unknown, key: string): VerbStats {
  if (
    !isObj(v) ||
    v.verbId !== key ||
    !isCount(v.attempts) ||
    !isCount(v.correct) ||
    !isCount(v.incorrect) ||
    !isStrOrNull(v.lastReviewedAt) ||
    !isStrOrNull(v.nextReviewAt) ||
    !(v.box === undefined || (Number.isInteger(v.box) && (v.box as number) >= 0 && (v.box as number) <= 6)) ||
    !MASTERY.has(v.mastery as string)
  ) {
    throw invalid(`verbStats.${key}`);
  }
  const out: VerbStats = {
    verbId: key,
    attempts: v.attempts,
    correct: v.correct,
    incorrect: v.incorrect,
    lastReviewedAt: v.lastReviewedAt,
    nextReviewAt: v.nextReviewAt,
    mastery: v.mastery as VerbStats['mastery'],
  };
  if (v.box !== undefined) out.box = v.box as number;
  return out;
}

function topicResult(v: unknown, key: string): TopicResult {
  if (
    !isObj(v) ||
    v.topicId !== key ||
    !isCount(v.attempts) ||
    !isRatio(v.bestAccuracy) ||
    !isBool(v.revisionCompleted) ||
    !isBool(v.completed) ||
    !isStrOrNull(v.completedAt)
  ) {
    throw invalid(`topicResults.${key}`);
  }
  return {
    topicId: key,
    attempts: v.attempts,
    bestAccuracy: v.bestAccuracy,
    revisionCompleted: v.revisionCompleted,
    completed: v.completed,
    completedAt: v.completedAt,
  };
}

function answer(v: unknown): AnswerRecord {
  if (
    !isObj(v) ||
    !isStr(v.verbId) ||
    !isBool(v.correct) ||
    !isStr(v.questionType) ||
    !(v.given === undefined || isStr(v.given)) ||
    !(v.expected === undefined || isStr(v.expected))
  ) {
    throw invalid('gameHistory answer');
  }
  const out: AnswerRecord = { verbId: v.verbId, correct: v.correct, questionType: v.questionType };
  if (v.given !== undefined) out.given = v.given as string;
  if (v.expected !== undefined) out.expected = v.expected as string;
  return out;
}

function gameResult(v: unknown): GameResult {
  if (
    !isObj(v) ||
    !isStr(v.id) ||
    !isStr(v.gameId) ||
    !isStrOrNull(v.topicId) ||
    !isStr(v.playedAt) ||
    !isCount(v.durationMs) ||
    !Array.isArray(v.answers) ||
    !isRatio(v.accuracy) ||
    !isNum(v.score) ||
    !isNum(v.xpEarned)
  ) {
    throw invalid('gameHistory');
  }
  return {
    id: v.id,
    gameId: v.gameId as GameResult['gameId'],
    topicId: v.topicId,
    playedAt: v.playedAt,
    durationMs: v.durationMs,
    answers: v.answers.map(answer),
    accuracy: v.accuracy,
    score: v.score,
    xpEarned: v.xpEarned,
  };
}

function streak(v: unknown, fallback: Streak): Streak {
  if (v === undefined) return fallback;
  if (!isObj(v) || !isCount(v.current) || !isCount(v.longest) || !isStrOrNull(v.lastActiveDate)) throw invalid('streak');
  return { current: v.current, longest: v.longest, lastActiveDate: v.lastActiveDate };
}

function dailyGoal(v: unknown, fallback: DailyGoal): DailyGoal {
  if (v === undefined) return fallback;
  if (!isObj(v) || !isNum(v.targetXp) || v.targetXp <= 0 || !isStrOrNull(v.date) || !isCount(v.xpToday)) {
    throw invalid('dailyGoal');
  }
  return { targetXp: v.targetXp, date: v.date, xpToday: v.xpToday };
}

function preferences(v: unknown, fallback: Preferences): Preferences {
  if (v === undefined) return fallback;
  if (!isObj(v) || !isStr(v.translationLanguage) || !THEMES.has(v.theme as string)) throw invalid('preferences');
  return { translationLanguage: v.translationLanguage as Preferences['translationLanguage'], theme: v.theme as Preferences['theme'] };
}

/** Upgrades an older stored shape to the current one, one version at a time. */
export function migrateProgress(data: Obj, fromVersion: number): Obj {
  let out = { ...data };
  if (fromVersion < 2) out = { ...out, updatedAt: null, preferencesUpdatedAt: null };
  return out;
}

/**
 * Checks untrusted progress data, migrates it to the current schema and rebuilds it field by field,
 * so nothing unknown is carried along. Optional fields missing from older data come from `defaults`.
 * Throws ProgressDataError: `newer-schema` when it was written by a newer app (never apply or overwrite it),
 * `invalid` when it doesn't have the expected shape.
 */
export function parseProgress(data: unknown, schemaVersion: unknown, defaults: UserProgress): UserProgress {
  if (!Number.isInteger(schemaVersion) || (schemaVersion as number) < 1) throw invalid('schemaVersion');
  if ((schemaVersion as number) > PROGRESS_SCHEMA_VERSION) {
    throw new ProgressDataError('newer-schema', 'This progress was saved by a newer version of VerbQuest.');
  }
  if (!isObj(data)) throw invalid('progress');
  const p = migrateProgress(data, schemaVersion as number);

  if (!isCount(p.xp) || !isStrArray(p.unlockedTopicIds) || !isStrArray(p.completedTopicIds) || !Array.isArray(p.gameHistory)) {
    throw invalid('xp, topics or history');
  }
  const bests = p.personalBests === undefined ? {} : record(p.personalBests, 'personalBests', (v) => {
    if (!isNum(v)) throw invalid('personalBests');
    return v;
  });
  if (p.achievementIds !== undefined && !isStrArray(p.achievementIds)) throw invalid('achievementIds');
  if (!isStrOrNull(p.updatedAt ?? null) || !isStrOrNull(p.preferencesUpdatedAt ?? null)) throw invalid('timestamps');

  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    xp: p.xp,
    streak: streak(p.streak, defaults.streak),
    dailyGoal: dailyGoal(p.dailyGoal, defaults.dailyGoal),
    unlockedTopicIds: [...new Set(p.unlockedTopicIds)],
    completedTopicIds: [...new Set(p.completedTopicIds)],
    topicResults: p.topicResults === undefined ? {} : record(p.topicResults, 'topicResults', topicResult),
    verbStats: record(p.verbStats, 'verbStats', verbStats),
    gameHistory: p.gameHistory.map(gameResult).slice(-HISTORY_LIMIT),
    personalBests: bests as UserProgress['personalBests'],
    achievementIds: [...new Set((p.achievementIds as string[] | undefined) ?? [])],
    preferences: preferences(p.preferences, defaults.preferences),
    updatedAt: (p.updatedAt as string | null | undefined) ?? null,
    preferencesUpdatedAt: (p.preferencesUpdatedAt as string | null | undefined) ?? null,
  };
}

const settingsOf = (p: UserProgress) => JSON.stringify([p.preferences.theme, p.preferences.translationLanguage, p.dailyGoal.targetXp]);

/** Records when a change happened: `updatedAt` always, `preferencesUpdatedAt` when settings changed. */
export function stampChanges(previous: UserProgress, next: UserProgress, nowIso: string): UserProgress {
  return {
    ...next,
    updatedAt: nowIso,
    preferencesUpdatedAt: settingsOf(previous) === settingsOf(next) ? next.preferencesUpdatedAt : nowIso,
  };
}

/** True once the learner has done anything worth keeping (settings alone don't count). */
export function hasProgress(p: UserProgress): boolean {
  return (
    p.xp > 0 ||
    p.gameHistory.length > 0 ||
    Object.keys(p.verbStats).length > 0 ||
    p.completedTopicIds.length > 0 ||
    p.achievementIds.length > 0
  );
}

export interface ProgressSummary {
  xp: number;
  gamesPlayed: number;
  verbsPractised: number;
  lastPlayedAt: string | null;
}

export function summarizeProgress(p: UserProgress): ProgressSummary {
  return {
    xp: p.xp,
    gamesPlayed: p.gameHistory.length,
    verbsPractised: Object.keys(p.verbStats).length,
    lastPlayedAt: p.gameHistory.at(-1)?.playedAt ?? null,
  };
}

/** Key-order independent JSON, so two copies of the same data compare equal. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObj(v)) {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/** Same learning data and settings, ignoring the change timestamps. */
export function sameProgress(a: UserProgress, b: UserProgress): boolean {
  const strip = (p: UserProgress) => ({ ...p, updatedAt: null, preferencesUpdatedAt: null });
  return canonical(strip(a)) === canonical(strip(b));
}
