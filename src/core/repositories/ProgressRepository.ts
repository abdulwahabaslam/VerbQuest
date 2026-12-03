import type { GameResult, UserProgress } from '../types';

export interface ProgressRepository {
  getProgress(): Promise<UserProgress>;
  /** Applies `updater` to the current progress and persists the result. Writes are serialised. */
  updateProgress(updater: (current: UserProgress) => UserProgress): Promise<UserProgress>;
  getUnlockedTopics(): Promise<string[]>;
  /** Appends to history and updates XP, streak, per-verb stats, topic best accuracy and personal bests. */
  saveGameResult(result: GameResult): Promise<UserProgress>;
  /** Replaces all progress (used by import). */
  replaceProgress(progress: UserProgress): Promise<UserProgress>;
  resetProgress(): Promise<UserProgress>;
}

