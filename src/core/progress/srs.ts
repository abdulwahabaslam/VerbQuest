import type { MasteryStatus, VerbStats } from '../types';

/** Leitner boxes: days until the next review after a correct round, by box. Box 0 means "due now". */
export const BOX_INTERVAL_DAYS = [0, 1, 2, 4, 8, 16, 32] as const;
export const MAX_BOX = BOX_INTERVAL_DAYS.length - 1;
const DAY_MS = 86_400_000;

export function masteryForBox(box: number): MasteryStatus {
  if (box >= 5) return 'mastered';
  if (box >= 3) return 'reviewing';
  return 'learning';
}

/**
 * Applies one review outcome. A fully correct round moves the verb up a box and schedules it further out;
 * any mistake sends it back to box 0 (due immediately). Counters (attempts/correct/incorrect) are left to the caller.
 */
export function applyReview(stats: VerbStats, correct: boolean, now: Date): VerbStats {
  const box = correct ? Math.min(MAX_BOX, (stats.box ?? 0) + 1) : 0;
  return {
    ...stats,
    box,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: new Date(now.getTime() + (BOX_INTERVAL_DAYS[box] ?? 0) * DAY_MS).toISOString(),
    mastery: masteryForBox(box),
  };
}

export function isDue(stats: VerbStats, now: Date): boolean {
  if (stats.attempts === 0) return false;
  // Stats saved before Phase 5 have no schedule: treat them as due so they enter the review queue.
  if (!stats.nextReviewAt) return true;
  return new Date(stats.nextReviewAt).getTime() <= now.getTime();
}

/** Verbs due for review, most overdue first. */
export function dueVerbIds(verbStats: Record<string, VerbStats>, now: Date): string[] {
  return Object.values(verbStats)
    .filter((s) => isDue(s, now))
    .sort((a, b) => (a.nextReviewAt ?? '').localeCompare(b.nextReviewAt ?? ''))
    .map((s) => s.verbId);
}
