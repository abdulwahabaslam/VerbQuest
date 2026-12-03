import type { CefrLevel, Verb, VerbType, AuxiliaryVerb } from '../types';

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

export interface VerbRepository {
  getAllVerbs(): Promise<Verb[]>;
  getVerbById(id: string): Promise<Verb | null>;
  getVerbsByLevel(level: CefrLevel): Promise<Verb[]>;
  getVerbsByTopic(topicId: string): Promise<Verb[]>;
  searchVerbs(query: VerbQuery): Promise<Verb[]>;
  getRelatedVerbs(verbId: string): Promise<Verb[]>;
}

