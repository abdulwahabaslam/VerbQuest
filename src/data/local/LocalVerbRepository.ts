import type { TopicRepository, TranslationRepository, VerbQuery, VerbRepository } from '../../core/repositories';
import {
  toDatasetIndex,
  type CefrLevel,
  type Dataset,
  type DatasetIndex,
  type DatasetSource,
  type LanguageCode,
  type Topic,
  type Verb,
  type VerbSummary,
} from '../../core/types';
import { normalizeForSearch } from '../../core/util/text';

/**
 * Loads the dataset once and shares it between the local repositories. The index (topics and verb summaries) is
 * enough for most pages; the full verb data is loaded only when something asks for it.
 */
export class DatasetStore {
  private indexPromise: Promise<DatasetIndex> | null = null;
  private fullPromise: Promise<Dataset> | null = null;
  constructor(private readonly source: DatasetSource) {}

  index(): Promise<DatasetIndex> {
    this.indexPromise ??= (this.source.loadIndex ? this.source.loadIndex() : this.full().then(toDatasetIndex)).catch(
      (error: unknown) => {
        this.indexPromise = null; // let the next call retry, e.g. after a network error
        throw error;
      },
    );
    return this.indexPromise;
  }

  full(): Promise<Dataset> {
    this.fullPromise ??= this.source.load().catch((error: unknown) => {
      this.fullPromise = null;
      throw error;
    });
    return this.fullPromise;
  }
}

const NON_REGULAR = new Set(['irregular', 'mixed', 'modal', 'auxiliary']);

/** The topic's verbs in topic order; ids missing from `verbs` are skipped. */
function inTopicOrder<T extends { id: string }>(verbs: T[], topics: Topic[], topicId: string): T[] {
  const topic = topics.find((t) => t.id === topicId);
  if (!topic) return [];
  const byId = new Map(verbs.map((v) => [v.id, v]));
  return topic.verbIds.flatMap((id) => {
    const verb = byId.get(id);
    return verb ? [verb] : [];
  });
}

export class LocalVerbRepository implements VerbRepository {
  constructor(private readonly store: DatasetStore) {}

  async getVerbSummaries(): Promise<VerbSummary[]> {
    return [...(await this.store.index()).verbs];
  }

  async getVerbSummariesByTopic(topicId: string): Promise<VerbSummary[]> {
    const { verbs, topics } = await this.store.index();
    return inTopicOrder(verbs, topics, topicId);
  }

  async getAllVerbs(): Promise<Verb[]> {
    return [...(await this.store.full()).verbs];
  }

  async getVerbById(id: string): Promise<Verb | null> {
    return (await this.store.full()).verbs.find((v) => v.id === id) ?? null;
  }

  async getVerbsByLevel(level: CefrLevel): Promise<Verb[]> {
    return (await this.store.full()).verbs.filter((v) => v.cefr?.level === level);
  }

  async getVerbsByTopic(topicId: string): Promise<Verb[]> {
    const { verbs, topics } = await this.store.full();
    return inTopicOrder(verbs, topics, topicId);
  }

  async searchVerbs(query: VerbQuery): Promise<VerbSummary[]> {
    const { verbs } = await this.store.index();
    const text = query.text ? normalizeForSearch(query.text) : '';
    return verbs.filter((v) => {
      if (query.levels?.length) {
        if (v.cefr) {
          if (!query.levels.includes(v.cefr.level)) return false;
        } else if (!query.includeUnclassified) return false;
      }
      if (query.verbTypes?.length && (!v.verbType || !query.verbTypes.includes(v.verbType))) return false;
      if (query.auxiliary && v.auxiliaryVerb !== query.auxiliary) return false;
      if (query.isSeparable !== undefined && v.isSeparable !== query.isSeparable) return false;
      if (query.isReflexive !== undefined && v.isReflexive !== query.isReflexive) return false;
      if (query.irregular !== undefined) {
        if (!v.verbType) return false;
        if (NON_REGULAR.has(v.verbType) !== query.irregular) return false;
      }
      if (text) {
        const haystack = [v.infinitive, ...Object.values(v.translations).flatMap((t) => t ?? [])];
        if (!haystack.some((h) => normalizeForSearch(h).includes(text))) return false;
      }
      return true;
    });
  }

  async getRelatedVerbs(verbId: string): Promise<Verb[]> {
    const { verbs } = await this.store.full();
    const verb = verbs.find((v) => v.id === verbId);
    if (!verb) return [];
    const byId = new Map(verbs.map((v) => [v.id, v]));
    return verb.relatedVerbIds.flatMap((id) => {
      const rel = byId.get(id);
      return rel ? [rel] : [];
    });
  }
}

export class LocalTopicRepository implements TopicRepository {
  constructor(private readonly store: DatasetStore) {}

  private async sorted(): Promise<Topic[]> {
    const levelRank = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
    return [...(await this.store.index()).topics].sort(
      (a, b) => levelRank.indexOf(a.level) - levelRank.indexOf(b.level) || a.order - b.order,
    );
  }

  getAllTopics(): Promise<Topic[]> {
    return this.sorted();
  }
  async getTopicById(id: string): Promise<Topic | null> {
    return (await this.sorted()).find((t) => t.id === id) ?? null;
  }
  async getTopicsByLevel(level: CefrLevel): Promise<Topic[]> {
    return (await this.sorted()).filter((t) => t.level === level);
  }
}

export class LocalTranslationRepository implements TranslationRepository {
  constructor(private readonly store: DatasetStore) {}

  async getTranslation(verbId: string, language: LanguageCode): Promise<string[] | null> {
    const verb = (await this.store.index()).verbs.find((v) => v.id === verbId);
    const list = verb?.translations[language];
    return list && list.length ? list : null;
  }

  async getAvailableLanguages(): Promise<LanguageCode[]> {
    const langs = new Set<LanguageCode>();
    for (const v of (await this.store.index()).verbs) {
      for (const [lang, list] of Object.entries(v.translations)) if (list?.length) langs.add(lang);
    }
    return [...langs].sort();
  }
}
