export interface LevelInfo {
  level: number;
  /** XP earned inside the current level. */
  xpIntoLevel: number;
  /** XP needed to finish the current level. */
  xpForLevel: number;
}

/** Level L starts at 50 * (L-1)^2 XP: level 2 at 50, level 3 at 200, level 4 at 450. */
export function levelStartXp(level: number): number {
  return 50 * (level - 1) ** 2;
}

export function levelFromXp(xp: number): LevelInfo {
  const safe = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safe / 50)) + 1;
  const start = levelStartXp(level);
  return { level, xpIntoLevel: safe - start, xpForLevel: levelStartXp(level + 1) - start };
}
