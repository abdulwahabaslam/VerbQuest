import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HISTORY_LIMIT,
  ProgressDataError,
  hasProgress,
  mergeProgress,
  parseProgress,
  sameProgress,
  stampChanges,
} from '../src/core/progress';
import { PROGRESS_SCHEMA_VERSION, type GameResult, type UserProgress, type VerbStats } from '../src/core/types';
import { createEmptyProgress } from '../src/persistence';

const empty = () => createEmptyProgress(['t1']);

function game(id: string, playedAt: string, extra: Partial<GameResult> = {}): GameResult {
  return {
    id,
    gameId: 'meaning-match',
    topicId: null,
    playedAt,
    durationMs: 1000,
    answers: [{ verbId: 'verb_gehen', correct: true, questionType: 'meaning' }],
    accuracy: 1,
    score: 10,
    xpEarned: 10,
    ...extra,
  };
}

function verb(verbId: string, lastReviewedAt: string | null, extra: Partial<VerbStats> = {}): VerbStats {
  return { verbId, attempts: 1, correct: 1, incorrect: 0, lastReviewedAt, nextReviewAt: null, box: 1, mastery: 'learning', ...extra };
}

describe('mergeProgress', () => {
  test('keeps the higher XP and personal bests', () => {
    const a = { ...empty(), xp: 120, personalBests: { 'meaning-match': 50, 'speed-round': 9 } };
    const b = { ...empty(), xp: 300, personalBests: { 'meaning-match': 40, 'verb-forms': 7 } };
    const m = mergeProgress(a, b);
    assert.equal(m.xp, 300);
    assert.deepEqual(m.personalBests, { 'meaning-match': 50, 'speed-round': 9, 'verb-forms': 7 });
  });

  test('keeps the best accuracy and most attempts per topic, and completion from either side', () => {
    const a: UserProgress = {
      ...empty(),
      topicResults: {
        t1: { topicId: 't1', attempts: 3, bestAccuracy: 0.9, revisionCompleted: false, completed: true, completedAt: '2026-11-02T10:00:00.000Z' },
        t2: { topicId: 't2', attempts: 1, bestAccuracy: 0.4, revisionCompleted: false, completed: false, completedAt: null },
      },
    };
    const b: UserProgress = {
      ...empty(),
      topicResults: {
        t1: { topicId: 't1', attempts: 5, bestAccuracy: 0.7, revisionCompleted: true, completed: true, completedAt: '2026-11-01T10:00:00.000Z' },
        t3: { topicId: 't3', attempts: 2, bestAccuracy: 1, revisionCompleted: false, completed: false, completedAt: null },
      },
    };
    const m = mergeProgress(a, b);
    assert.deepEqual(m.topicResults.t1, {
      topicId: 't1',
      attempts: 5,
      bestAccuracy: 0.9,
      revisionCompleted: true,
      completed: true,
      completedAt: '2026-11-01T10:00:00.000Z',
    });
    assert.deepEqual(Object.keys(m.topicResults).sort(), ['t1', 't2', 't3']);
  });

  test('takes the verb record with the later review date, keeping its SRS schedule, and the higher counts', () => {
    const a = {
      ...empty(),
      verbStats: {
        verb_gehen: verb('verb_gehen', '2026-11-01T09:00:00.000Z', { box: 4, nextReviewAt: '2026-11-09T09:00:00.000Z', attempts: 9, correct: 8, incorrect: 1, mastery: 'reviewing' }),
        verb_sein: verb('verb_sein', '2026-11-05T09:00:00.000Z', { box: 2 }),
      },
    };
    const b = {
      ...empty(),
      verbStats: {
        verb_gehen: verb('verb_gehen', '2026-11-03T09:00:00.000Z', { box: 0, nextReviewAt: '2026-11-03T09:00:00.000Z', attempts: 4, correct: 2, incorrect: 2 }),
        verb_sein: verb('verb_sein', '2026-11-04T09:00:00.000Z', { box: 5 }),
        verb_haben: verb('verb_haben', null),
      },
    };
    const m = mergeProgress(a, b);
    assert.equal(m.verbStats.verb_gehen?.lastReviewedAt, '2026-11-03T09:00:00.000Z');
    assert.equal(m.verbStats.verb_gehen?.box, 0);
    assert.equal(m.verbStats.verb_gehen?.nextReviewAt, '2026-11-03T09:00:00.000Z');
    assert.deepEqual([m.verbStats.verb_gehen?.attempts, m.verbStats.verb_gehen?.correct, m.verbStats.verb_gehen?.incorrect], [9, 8, 2]);
    assert.equal(m.verbStats.verb_sein?.box, 2);
    assert.ok(m.verbStats.verb_haben);
  });

  test('compares review times as instants, whatever their format', () => {
    const a = { ...empty(), verbStats: { v: verb('v', '2026-11-03T10:00:00+02:00', { box: 1 }) } }; // 08:00Z
    const b = { ...empty(), verbStats: { v: verb('v', '2026-11-03T09:00:00.000Z', { box: 3 }) } };
    assert.equal(mergeProgress(a, b).verbStats.v?.box, 3);
  });

  test('unions achievements, topics and unlocks', () => {
    const a = { ...empty(), achievementIds: ['first-round', 'streak-3'], unlockedTopicIds: ['t1', 't2'], completedTopicIds: ['t1'] };
    const b = { ...empty(), achievementIds: ['streak-3', 'perfect'], unlockedTopicIds: ['t1', 't3'], completedTopicIds: ['t3'] };
    const m = mergeProgress(a, b);
    assert.deepEqual(m.achievementIds, ['first-round', 'streak-3', 'perfect']);
    assert.deepEqual(m.unlockedTopicIds, ['t1', 't2', 't3']);
    assert.deepEqual(m.completedTopicIds, ['t1', 't3']);
  });

  test('unions game history by id, in time order, capped at 500', () => {
    const shared = game('g-shared', '2026-11-01T10:00:00.000Z');
    const a = { ...empty(), gameHistory: [shared, game('a1', '2026-11-03T10:00:00.000Z')] };
    const b = { ...empty(), gameHistory: [game('b1', '2026-11-02T10:00:00.000Z'), shared] };
    assert.deepEqual(mergeProgress(a, b).gameHistory.map((g) => g.id), ['g-shared', 'b1', 'a1']);

    const many = (prefix: string, start: number) =>
      Array.from({ length: 400 }, (_, i) => game(`${prefix}${i}`, new Date(Date.UTC(2026, 0, 1) + (start + i * 2) * 60_000).toISOString()));
    const big = mergeProgress({ ...empty(), gameHistory: many('a', 0) }, { ...empty(), gameHistory: many('b', 1) });
    assert.equal(big.gameHistory.length, HISTORY_LIMIT);
    assert.equal(big.gameHistory.at(-1)?.id, 'b399', 'keeps the most recent games');
  });

  test('settings come from the copy whose settings changed most recently', () => {
    const a: UserProgress = {
      ...empty(),
      preferences: { translationLanguage: 'ur', theme: 'dark' },
      dailyGoal: { targetXp: 100, date: '2026-11-05', xpToday: 30 },
      preferencesUpdatedAt: '2026-11-01T10:00:00.000Z',
    };
    const b: UserProgress = {
      ...empty(),
      preferences: { translationLanguage: 'en', theme: 'light' },
      dailyGoal: { targetXp: 20, date: '2026-11-05', xpToday: 45 },
      preferencesUpdatedAt: '2026-11-04T10:00:00.000Z',
    };
    const m = mergeProgress(a, b);
    assert.deepEqual(m.preferences, { translationLanguage: 'en', theme: 'light' });
    assert.equal(m.dailyGoal.targetXp, 20);
    assert.equal(m.dailyGoal.xpToday, 45, 'same day: the higher daily XP');
    assert.equal(m.preferencesUpdatedAt, '2026-11-04T10:00:00.000Z');
    // A copy whose settings were never changed loses to one that was.
    assert.equal(mergeProgress({ ...b, preferencesUpdatedAt: null }, a).preferences.theme, 'dark');
  });

  test('streak follows the copy active most recently; longest is the higher', () => {
    const a = { ...empty(), streak: { current: 5, longest: 9, lastActiveDate: '2026-11-03' } };
    const b = { ...empty(), streak: { current: 1, longest: 4, lastActiveDate: '2026-11-04' } };
    assert.deepEqual(mergeProgress(a, b).streak, { current: 1, longest: 9, lastActiveDate: '2026-11-04' });
    const sameDay = { ...b, streak: { current: 2, longest: 4, lastActiveDate: '2026-11-03' } };
    assert.deepEqual(mergeProgress(a, sameDay).streak, { current: 5, longest: 9, lastActiveDate: '2026-11-03' });
  });

  test('merging with yourself changes nothing, and the result is a valid record', () => {
    const p: UserProgress = {
      ...empty(),
      xp: 40,
      gameHistory: [game('g1', '2026-11-01T10:00:00.000Z')],
      verbStats: { verb_gehen: verb('verb_gehen', '2026-11-01T10:00:00.000Z') },
      achievementIds: ['first-round'],
    };
    const m = mergeProgress(p, p);
    assert.ok(sameProgress(m, p));
    assert.doesNotThrow(() => parseProgress(m, PROGRESS_SCHEMA_VERSION, empty()));
    assert.ok(sameProgress(mergeProgress(empty(), p), p), 'an empty copy adds nothing');
  });
});

describe('parseProgress (shared by import and cloud load)', () => {
  test('migrates a version 1 record and adds the new timestamps', () => {
    const v1 = { ...empty() } as Partial<UserProgress>;
    delete v1.updatedAt;
    delete v1.preferencesUpdatedAt;
    const p = parseProgress({ ...v1, schemaVersion: 1 }, 1, empty());
    assert.equal(p.schemaVersion, PROGRESS_SCHEMA_VERSION);
    assert.equal(p.updatedAt, null);
    assert.equal(p.preferencesUpdatedAt, null);
  });

  test('refuses data from a newer schema with a distinct error', () => {
    assert.throws(
      () => parseProgress(empty(), PROGRESS_SCHEMA_VERSION + 1, empty()),
      (e: unknown) => e instanceof ProgressDataError && e.code === 'newer-schema',
    );
  });

  test('rejects malformed data', () => {
    const bad: [string, unknown, unknown][] = [
      ['not an object', 'hello', 2],
      ['missing version', empty(), undefined],
      ['negative xp', { ...empty(), xp: -5 }, 2],
      ['xp as text', { ...empty(), xp: '100' }, 2],
      ['verb stat under the wrong key', { ...empty(), verbStats: { verb_a: verb('verb_b', null) } }, 2],
      ['accuracy above 1', { ...empty(), gameHistory: [game('g', '2026-11-01T00:00:00Z', { accuracy: 3 })] }, 2],
      ['unknown theme', { ...empty(), preferences: { translationLanguage: 'en', theme: 'neon' } }, 2],
      ['history not a list', { ...empty(), gameHistory: {} }, 2],
    ];
    for (const [label, data, version] of bad) {
      assert.throws(() => parseProgress(data, version, empty()), (e: unknown) => e instanceof ProgressDataError && e.code === 'invalid', label);
    }
  });

  test('refuses prototype-polluting keys', () => {
    const json = `{"xp":1,"unlockedTopicIds":[],"completedTopicIds":[],"gameHistory":[],"verbStats":{"__proto__":{"polluted":true}}}`;
    assert.throws(() => parseProgress(JSON.parse(json), 2, empty()), ProgressDataError);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  });

  test('drops unknown fields, de-duplicates lists and caps history', () => {
    const history = Array.from({ length: 520 }, (_, i) => game(`g${i}`, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()));
    const p = parseProgress({ ...empty(), injected: '<script>', achievementIds: ['a', 'a'], gameHistory: history }, 2, empty());
    assert.equal('injected' in p, false);
    assert.deepEqual(p.achievementIds, ['a']);
    assert.equal(p.gameHistory.length, HISTORY_LIMIT);
    assert.equal(p.gameHistory.at(-1)?.id, 'g519');
  });
});

describe('progress helpers', () => {
  test('stampChanges marks settings changes separately from other changes', () => {
    const before = empty();
    const played = stampChanges(before, { ...before, xp: 10 }, '2026-11-01T10:00:00.000Z');
    assert.equal(played.updatedAt, '2026-11-01T10:00:00.000Z');
    assert.equal(played.preferencesUpdatedAt, null);
    const themed = stampChanges(played, { ...played, preferences: { ...played.preferences, theme: 'dark' } }, '2026-11-02T10:00:00.000Z');
    assert.equal(themed.preferencesUpdatedAt, '2026-11-02T10:00:00.000Z');
  });

  test('hasProgress ignores settings-only changes', () => {
    assert.equal(hasProgress(empty()), false);
    assert.equal(hasProgress({ ...empty(), preferences: { translationLanguage: 'ur', theme: 'dark' } }), false);
    assert.equal(hasProgress({ ...empty(), xp: 1 }), true);
  });

  test('sameProgress ignores key order and timestamps', () => {
    const a = empty();
    const reordered = JSON.parse(JSON.stringify({ preferences: a.preferences, ...a, updatedAt: 'x' })) as UserProgress;
    assert.ok(sameProgress(a, reordered));
    assert.ok(!sameProgress(a, { ...a, xp: 1 }));
  });
});
