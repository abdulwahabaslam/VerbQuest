import type { CefrLevel, Verb, VerbSummary, VerbType, AuxiliaryVerb } from '../types';

export interface VerbQuery {
  /** Matches the infinitive and any translation, ignoring case and diacritics. */
  text?: string;
  levels?: CefrLevel[];
  verbTypes?: VerbType[];
  auxiliary?: AuxiliaryVerb;
  isSeparable?: boolean;
  isReflexive?: boolean;
  /** true = irregular/mixed/modal/auxiliary, false = regular. Verbs with unknown type never match. */
  irregular?: boolean;
  /** Include verbs whose CEFR level is unknown when filtering by level. Default false. */
  includeUnclassified?: boolean;
}

/**
 * Summaries come from the small dataset index, so they are cheap. Methods returning full `Verb`s may load the
 * complete verb data first: use them only where conjugations, examples or notes are shown.
 */
export interface VerbRepository {
  getVerbSummaries(): Promise<VerbSummary[]>;
  /** The topic's verbs in topic order, as summaries. */
  getVerbSummariesByTopic(topicId: string): Promise<VerbSummary[]>;
  searchVerbs(query: VerbQuery): Promise<VerbSummary[]>;
  getAllVerbs(): Promise<Verb[]>;
  getVerbById(id: string): Promise<Verb | null>;
  getVerbsByLevel(level: CefrLevel): Promise<Verb[]>;
  getVerbsByTopic(topicId: string): Promise<Verb[]>;
  getRelatedVerbs(verbId: string): Promise<Verb[]>;
}
