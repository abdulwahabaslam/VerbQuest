import type { Repositories } from '../core/repositories';
import type { SyncService } from '../core/sync';
import type { DatasetSource } from '../core/types';
import { IndexedDbStore, LocalProgressRepository, type KeyValueStore } from '../persistence';
import { bundledDatasetSource } from './local/bundledDatasetSource';
import { SupabaseProgressRepository, type SupabaseProgressOptions } from './supabase/SupabaseProgressRepository';
import type { CloudProgressStore } from './supabase/SupabaseProgressStore';
import { DatasetStore, LocalTopicRepository, LocalTranslationRepository, LocalVerbRepository } from './local/LocalVerbRepository';

export interface AppRepositories extends Repositories {
  /** Cloud sync for signed-in learners; null when this build has no account settings. */
  sync: SyncService | null;
}

export interface CloudOptions extends SupabaseProgressOptions {
  store: CloudProgressStore;
}

/**
 * Composition root: the single place that picks concrete implementations.
 * Progress is always stored on the device. With `cloud`, it is wrapped by SupabaseProgressRepository,
 * which also uploads a signed-in learner's progress; without it the app is local-only.
 */
export async function createRepositories(
  source: DatasetSource = bundledDatasetSource,
  store: KeyValueStore = new IndexedDbStore(),
  cloud?: CloudOptions,
): Promise<AppRepositories> {
  const dataset = new DatasetStore(source);
  const topics = new LocalTopicRepository(dataset);
  const firstTopic = (await topics.getAllTopics())[0];
  const local = new LocalProgressRepository(store, {
    initialUnlockedTopicIds: firstTopic ? [firstTopic.id] : [],
    getTopics: () => topics.getAllTopics(),
  });
  const synced = cloud ? new SupabaseProgressRepository(local, store, cloud.store, cloud) : null;
  return {
    verbs: new LocalVerbRepository(dataset),
    topics,
    translations: new LocalTranslationRepository(dataset),
    progress: synced ?? local,
    sync: synced,
  };
}

export type { Repositories };

export { readSupabaseConfig, createSupabaseServices, type SupabaseConfig } from './supabase';
