import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitDataset, toDatasetIndex, type Dataset, type DatasetSource } from '../src/core/types';
import { DatasetStore, LocalTopicRepository, LocalTranslationRepository, LocalVerbRepository } from '../src/data/local/LocalVerbRepository';

const dataset: Dataset = JSON.parse(readFileSync(new URL('../src/data/sample/dataset.sample.json', import.meta.url), 'utf8'));

/** A source like the bundled one: a separate index, and a full load that the test can count. */
function splitSource() {
  const calls = { index: 0, full: 0 };
  const source: DatasetSource = {
    loadIndex: async () => {
      calls.index += 1;
      return splitDataset(dataset).index;
    },
    load: async () => {
      calls.full += 1;
      return dataset;
    },
  };
  return { source, calls };
}

test('lists, search, topics and translations use only the index', async () => {
  const { source, calls } = splitSource();
  const store = new DatasetStore(source);
  const verbs = new LocalVerbRepository(store);
  const topics = new LocalTopicRepository(store);
  const translations = new LocalTranslationRepository(store);

  const summaries = await verbs.getVerbSummaries();
  assert.equal(summaries.length, dataset.verbs.length);
  assert.ok(!('conjugations' in summaries[0]!));
  const topic = (await topics.getAllTopics())[0]!;
  assert.deepEqual((await verbs.getVerbSummariesByTopic(topic.id)).map((v) => v.id), topic.verbIds);
  assert.ok((await verbs.searchVerbs({ text: 'machen' })).some((v) => v.id === 'verb_machen'));
  assert.ok(await translations.getTranslation('verb_machen', 'en'));
  assert.deepEqual(calls, { index: 1, full: 0 });

  // Full verbs load the rest once, and agree with the summaries.
  const full = await verbs.getVerbsByTopic(topic.id);
  assert.deepEqual(full.map((v) => v.id), topic.verbIds);
  assert.ok(full[0]!.conjugations);
  await verbs.getVerbById('verb_machen');
  assert.deepEqual(calls, { index: 1, full: 1 });
});

test('a source without loadIndex derives the index from the full dataset', async () => {
  const store = new DatasetStore({ load: async () => dataset });
  assert.deepEqual(await store.index(), toDatasetIndex(dataset));
});

test('a failed load is retried on the next call', async () => {
  let attempts = 0;
  const store = new DatasetStore({
    load: async () => dataset,
    loadIndex: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('offline');
      return toDatasetIndex(dataset);
    },
  });
  await assert.rejects(store.index(), /offline/);
  assert.equal((await store.index()).verbs.length, dataset.verbs.length);
});
