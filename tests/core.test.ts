import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Dataset, GameResult } from '../src/core/types';
import { validateVerbs } from '../src/core/validation/validateVerb';
import { DatasetStore, LocalTopicRepository, LocalTranslationRepository, LocalVerbRepository } from '../src/data/local/LocalVerbRepository';
import { LocalProgressRepository, MemoryStore, applyStreak, exportProgress, importProgress, ProgressImportError } from '../src/persistence';

const dataset: Dataset = JSON.parse(
  readFileSync(new URL('../src/data/sample/dataset.sample.json', import.meta.url), 'utf8'),
);
const source = { load: async () => dataset };

function repos() {
  const store = new DatasetStore(source);
  return { verbs: new LocalVerbRepository(store), topics: new LocalTopicRepository(store), tr: new LocalTranslationRepository(store) };
}

function result(over: Partial<GameResult> = {}): GameResult {
  return {
    id: 'r1', gameId: 'conjugation-challenge', topicId: dataset.topics[0]?.id ?? null,
    playedAt: '2026-11-12T10:00:00.000Z', durationMs: 1000,
    answers: [{ verbId: 'verb_machen', correct: true, questionType: 'conj' }, { verbId: 'verb_machen', correct: false, questionType: 'conj' }],
    accuracy: 0.5, score: 10, xpEarned: 20, ...over,
  };
}

test('sample dataset is labelled as sample and has no validation errors', () => {
  assert.equal(dataset.meta.isSample, true);
  assert.ok(dataset.verbs.length >= 30 && dataset.verbs.length <= 50);
  assert.ok(dataset.verbs.every((v) => v.isSample && v.confidence !== 'verified'));
  const errors = validateVerbs(dataset.verbs).filter((i) => i.severity === 'error');
  assert.deepEqual(errors, []);
});

test('verb repository lookup, search and filters', async () => {
  const { verbs } = repos();
  assert.equal((await verbs.getAllVerbs()).length, dataset.verbs.length);
  assert.equal(await verbs.getVerbById('nope'), null);
  const machen = await verbs.getVerbById('verb_machen');
  assert.equal(machen?.infinitive, 'machen');
  assert.ok((await verbs.searchVerbs({ text: 'MACHEN' })).some((v) => v.id === 'verb_machen'));
  const irregular = await verbs.searchVerbs({ irregular: true });
  assert.ok(irregular.length > 0 && irregular.every((v) => v.verbType !== 'regular' && v.verbType != null));
  const sep = await verbs.searchVerbs({ isSeparable: true });
  assert.ok(sep.every((v) => v.separablePrefix));
});

test('topic and translation repositories tolerate missing data', async () => {
  const { topics, tr, verbs } = repos();
  const all = await topics.getAllTopics();
  assert.ok(all.length > 0);
  assert.equal(await topics.getTopicById('missing'), null);
  assert.equal(await tr.getTranslation('verb_missing', 'ur'), null);
  assert.equal(await tr.getTranslation('verb_machen', 'xx' as never), null);
  assert.ok((await tr.getAvailableLanguages()).includes('en'));
  for (const t of all) await verbs.getVerbsByTopic(t.id);
});

test('progress persists across repository instances and serialises writes', async () => {
  const store = new MemoryStore();
  const a = new LocalProgressRepository(store, { initialUnlockedTopicIds: ['t1'], now: () => new Date('2026-11-12T10:00:00') });
  await Promise.all([a.saveGameResult(result({ id: 'a' })), a.saveGameResult(result({ id: 'b' }))]);
  const b = new LocalProgressRepository(store, { initialUnlockedTopicIds: ['t1'] });
  const p = await b.getProgress();
  assert.equal(p.xp, 40);
  assert.equal(p.gameHistory.length, 2);
  assert.equal(p.verbStats['verb_machen'].attempts, 4);
  assert.equal(p.verbStats['verb_machen'].incorrect, 2);
  assert.equal(p.personalBests['conjugation-challenge'], 10);
  assert.deepEqual(await b.getUnlockedTopics(), ['t1']);
});

test('streak logic', () => {
  const s0 = { current: 0, longest: 0, lastActiveDate: null };
  const s1 = applyStreak(s0, '2026-11-10');
  const s2 = applyStreak(s1, '2026-11-11');
  assert.equal(applyStreak(s2, '2026-11-11'), s2);
  assert.equal(s2.current, 2);
  const broken = applyStreak(s2, '2026-11-14');
  assert.equal(broken.current, 1);
  assert.equal(broken.longest, 2);
});

test('export/import round trip and rejection of bad files', async () => {
  const mk = () => new LocalProgressRepository(new MemoryStore(), { initialUnlockedTopicIds: ['t1'] });
  const src = mk();
  await src.saveGameResult(result());
  const json = await exportProgress(src);
  const dst = mk();
  const imported = await importProgress(dst, json);
  assert.equal(imported.xp, 20);
  assert.equal((await dst.getProgress()).xp, 20);
  await assert.rejects(importProgress(dst, 'not json'), ProgressImportError);
  await assert.rejects(importProgress(dst, '{"format":"other"}'), ProgressImportError);
  await assert.rejects(importProgress(dst, JSON.stringify({ format: 'verbquest-progress', schemaVersion: 99, progress: {} })), ProgressImportError);
  assert.equal((await dst.getProgress()).xp, 20);
});

