import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Dataset, GameResult, VerbStats } from '../src/core/types';
import { ACHIEVEMENTS, BOX_INTERVAL_DAYS, applyReview, dueVerbIds, levelFromXp, newAchievementIds, revisionQuestions, seededRng } from '../src/core';
import { LocalProgressRepository, MemoryStore, createEmptyProgress } from '../src/persistence';

const dataset: Dataset = JSON.parse(readFileSync(new URL('../src/data/sample/dataset.sample.json', import.meta.url), 'utf8'));
const T0 = new Date('2026-11-13T10:00:00.000Z');
const day = (n: number) => new Date(T0.getTime() + n * 86_400_000);
const fresh = (id = 'verb_machen'): VerbStats => ({ verbId: id, attempts: 1, correct: 1, incorrect: 0, lastReviewedAt: null, nextReviewAt: null, mastery: 'new' });

test('levels: thresholds and progress inside a level', () => {
  assert.deepEqual(levelFromXp(0), { level: 1, xpIntoLevel: 0, xpForLevel: 50 });
  assert.equal(levelFromXp(49).level, 1);
  assert.deepEqual(levelFromXp(50), { level: 2, xpIntoLevel: 0, xpForLevel: 150 });
  assert.equal(levelFromXp(199).level, 2);
  assert.equal(levelFromXp(200).level, 3);
  assert.equal(levelFromXp(-5).level, 1);
});

test('srs: correct rounds climb boxes and push the review date out; a mistake resets to box 0', () => {
  let s = applyReview(fresh(), true, T0);
  assert.equal(s.box, 1);
  assert.equal(s.nextReviewAt, day(BOX_INTERVAL_DAYS[1]).toISOString());
  s = applyReview(s, true, T0);
  assert.equal(s.box, 2);
  assert.equal(s.nextReviewAt, day(2).toISOString());
  for (let i = 0; i < 10; i++) s = applyReview(s, true, T0);
  assert.equal(s.box, 6);
  assert.equal(s.mastery, 'mastered');
  assert.equal(s.nextReviewAt, day(32).toISOString());
  s = applyReview(s, false, T0);
  assert.equal(s.box, 0);
  assert.equal(s.mastery, 'learning');
  assert.equal(s.nextReviewAt, T0.toISOString());
});

test('srs: due list is ordered, excludes unseen verbs and future reviews, and includes pre-Phase-5 stats', () => {
  const a = applyReview(fresh('verb_a'), true, T0); // due in 1 day
  const b = applyReview(fresh('verb_b'), false, T0); // due now
  const legacy = { ...fresh('verb_legacy'), nextReviewAt: null };
  const unseen = { ...fresh('verb_unseen'), attempts: 0 };
  const stats = { verb_a: a, verb_b: b, verb_legacy: legacy, verb_unseen: unseen };
  assert.deepEqual(dueVerbIds(stats, T0), ['verb_legacy', 'verb_b']);
  assert.deepEqual(dueVerbIds(stats, day(1)), ['verb_legacy', 'verb_b', 'verb_a']);
});

test('achievements: earned once, never duplicated', () => {
  const p = createEmptyProgress([]);
  assert.deepEqual(newAchievementIds(p), []);
  const earned = { ...p, xp: 120, streak: { current: 3, longest: 3, lastActiveDate: '2026-11-13' } };
  assert.deepEqual(newAchievementIds(earned).sort(), ['streak-3', 'xp-100']);
  assert.deepEqual(newAchievementIds({ ...earned, achievementIds: ['streak-3', 'xp-100'] }), []);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
});

function result(id: string, verbs: [string, boolean][], over: Partial<GameResult> = {}): GameResult {
  const correct = verbs.filter(([, ok]) => ok).length;
  return {
    id, gameId: 'conjugation-challenge', topicId: null, playedAt: T0.toISOString(), durationMs: 1000,
    answers: verbs.map(([verbId, ok]) => ({ verbId, correct: ok, questionType: 'q' })),
    accuracy: correct / verbs.length, score: correct * 10, xpEarned: correct * 3, ...over,
  };
}

test('repository: one review outcome per verb per round, schedule and achievements saved', async () => {
  let now = T0;
  const repo = new LocalProgressRepository(new MemoryStore(), { initialUnlockedTopicIds: [], now: () => now });
  // machen answered twice in one round, once wrong: counts as ONE failed review (box 0), attempts +2
  let p = await repo.saveGameResult(result('a', [['verb_machen', true], ['verb_machen', false], ['verb_gehen', true]]));
  assert.equal(p.verbStats.verb_machen?.attempts, 2);
  assert.equal(p.verbStats.verb_machen?.box, 0);
  assert.equal(p.verbStats.verb_gehen?.box, 1);
  assert.deepEqual(dueVerbIds(p.verbStats, now), ['verb_machen']);
  assert.ok(p.achievementIds.includes('first-round'));
  now = day(2);
  p = await repo.saveGameResult(result('b', [['verb_gehen', true]], { gameId: 'revision' }));
  assert.equal(p.verbStats.verb_gehen?.box, 2);
  assert.equal(p.achievementIds.filter((id) => id === 'first-round').length, 1);
  assert.ok(p.achievementIds.includes('revision'));
});

test('revision questions: one per due verb, mixed types, only due verbs', () => {
  const due = dataset.verbs.filter((v) => ['verb_machen', 'verb_gehen', 'verb_lesen', 'verb_sein', 'verb_haben', 'verb_kaufen'].includes(v.id));
  const qs = revisionQuestions(due, dataset.verbs, 'en', seededRng(5), 10);
  assert.equal(qs.length, due.length);
  assert.equal(new Set(qs.map((q) => q.verbId)).size, due.length);
  assert.ok(new Set(qs.map((q) => q.gameId)).size >= 2, 'expected more than one question type');
  assert.deepEqual(revisionQuestions([], dataset.verbs, 'en', seededRng(1), 10), []);
});
