import type { UserProgress } from '../types';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  isEarned(progress: UserProgress): boolean;
}

const mastered = (p: UserProgress) => Object.values(p.verbStats).filter((s) => s.mastery === 'mastered').length;

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-round', title: 'First round', description: 'Finish your first game.', isEarned: (p) => p.gameHistory.length >= 1 },
  {
    id: 'perfect-round', title: 'Perfect round', description: 'Answer every question correctly in a round of at least 5.',
    isEarned: (p) => p.gameHistory.some((g) => g.answers.length >= 5 && g.accuracy === 1),
  },
  { id: 'streak-3', title: 'Three in a row', description: 'Practise 3 days in a row.', isEarned: (p) => p.streak.longest >= 3 },
  { id: 'streak-7', title: 'A full week', description: 'Practise 7 days in a row.', isEarned: (p) => p.streak.longest >= 7 },
  { id: 'xp-100', title: '100 XP', description: 'Earn 100 XP in total.', isEarned: (p) => p.xp >= 100 },
  { id: 'xp-500', title: '500 XP', description: 'Earn 500 XP in total.', isEarned: (p) => p.xp >= 500 },
  { id: 'topic-1', title: 'First topic', description: 'Pass your first topic.', isEarned: (p) => p.completedTopicIds.length >= 1 },
  { id: 'topics-3', title: 'Three topics', description: 'Pass three topics.', isEarned: (p) => p.completedTopicIds.length >= 3 },
  { id: 'verbs-10', title: 'Ten verbs practised', description: 'Practise 10 different verbs.', isEarned: (p) => Object.keys(p.verbStats).length >= 10 },
  { id: 'mastered-5', title: 'Five verbs mastered', description: 'Get 5 verbs to mastered.', isEarned: (p) => mastered(p) >= 5 },
  { id: 'revision', title: 'Reviewer', description: 'Finish a revision round.', isEarned: (p) => p.gameHistory.some((g) => g.gameId === 'revision') },
];

/** Ids of achievements earned by `progress` that are not recorded yet. Earned achievements are never removed. */
export function newAchievementIds(progress: UserProgress): string[] {
  return ACHIEVEMENTS.filter((a) => !progress.achievementIds.includes(a.id) && a.isEarned(progress)).map((a) => a.id);
}
