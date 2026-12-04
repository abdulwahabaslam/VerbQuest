import type { Repositories } from '../core/repositories';
import type { DatasetSource } from '../core/types';
import { IndexedDbStore, LocalProgressRepository, type KeyValueStore } from '../persistence';
import { bundledDatasetSource } from './local/bundledDatasetSource';
import { DatasetStore, LocalTopicRepository, LocalTranslationRepository, LocalVerbRepository } from './local/LocalVerbRepository';

/**
 * Composition root: the single place that picks concrete implementations.
 * A future Supabase/REST backend replaces these constructors, nothing else.
 */
export async function createRepositories(
  source: DatasetSource = bundledDatasetSource,
  store: KeyValueStore = new IndexedDbStore(),
): Promise<Repositories> {
  const dataset = new DatasetStore(source);
  const topics = new LocalTopicRepository(dataset);
  const firstTopic = (await topics.getAllTopics())[0];
  return {
    verbs: new LocalVerbRepository(dataset),
    topics,
    translations: new LocalTranslationRepository(dataset),
    progress: new LocalProgressRepository(store, {
      initialUnlockedTopicIds: firstTopic ? [firstTopic.id] : [],
      getTopics: () => topics.getAllTopics(),
    }),
  };
}


export type { Repositories };

export { readSupabaseConfig, createSupabaseServices, type SupabaseConfig } from './supabase';
