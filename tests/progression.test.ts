import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Dataset, GameResult } from '../src/core/types';
import { applyTopicProgression, levelProgress, prerequisiteOf } from '../src/core/util/progression';
import { createEmptyProgress, LocalProgressRepository, MemoryStore } from '../src/persistence';
import { DatasetStore, LocalTopicRepository } from '../src/data/local/LocalVerbRepository';

const dataset: Dataset = JSON.parse(readFileSync(new URL('../src/data/sample/dataset.sample.json', import.meta.url), 'utf8'));
const topics = new LocalTopicRepository(new DatasetStore({ load: async () => dataset }));

function result(topicId: string, accuracy: number, id = 'r'): GameResult {
  return {
    id, gameId: 'conjugation-challenge', topicId, playedAt: '2026-11-13T10:00:00.000Z', durationMs: 1000,
    answers: [{ verbId: 'verb_machen', correct: accuracy >= 0.5, questionType: 'conj' }],
    accuracy, score: 1, xpEarned: 10,
  };
}

test('every topic has objectives and notes; example sentences are non-empty', () => {
  for (const t of dataset.topics) {
    assert.ok(t.objectives?.length, `${t.id} objectives`);
    assert.ok(t.notes?.length, `${t.id} notes`);
    for (const n of t.notes ?? []) assert.ok(n.text.en && n.title, `${t.id}/${n.id}`);
  }
});

test('passing a topic completes it and unlocks only the next one', async () => {
  const all = await topics.getAllTopics();
  const repo = new LocalProgressRepository(new MemoryStore(), { initialUnlockedTopicIds: [all[0]!.id], getTopics: () => topics.getAllTopics() });
  let p = await repo.saveGameResult(result(all[0]!.id, 0.5, 'a'));
  assert.deepEqual(p.completedTopicIds, []);
  assert.deepEqual(p.unlockedTopicIds, [all[0]!.id]);
  p = await repo.saveGameResult(result(all[0]!.id, 0.9, 'b'));
  assert.deepEqual(p.completedTopicIds, [all[0]!.id]);
  assert.deepEqual(p.unlockedTopicIds, [all[0]!.id, all[1]!.id]);
  assert.equal(p.topicResults[all[0]!.id]?.completed, true);
  // a worse later attempt does not revoke completion
  p = await repo.saveGameResult(result(all[0]!.id, 0.1, 'c'));
  assert.deepEqual(p.completedTopicIds, [all[0]!.id]);
});

test('finishing the last A1 topic unlocks the first A2 topic', async () => {
  const all = await topics.getAllTopics();
  const lastA1 = all.filter((t) => t.level === 'A1').at(-1)!;
  const firstA2 = all.find((t) => t.level === 'A2')!;
  let p = createEmptyProgress([all[0]!.id]);
  p = { ...p, topicResults: { [lastA1.id]: { topicId: lastA1.id, attempts: 1, bestAccuracy: 1, revisionCompleted: false, completed: false, completedAt: null } } };
  const out = applyTopicProgression(p, all, '2026-11-13T10:00:00.000Z');
  assert.ok(out.unlockedTopicIds.includes(firstA2.id));
});

test('level progress and prerequisites', async () => {
  const all = await topics.getAllTopics();
  const lp = levelProgress(all, [all[0]!.id]);
  assert.equal(lp[0]?.level, 'A1');
  assert.equal(lp[0]?.completed, 1);
  assert.equal(prerequisiteOf(all[0]!, all), null);
  assert.equal(prerequisiteOf(all[1]!, all)?.id, all[0]!.id);
});
