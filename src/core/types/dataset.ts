import type { Topic } from './topic';
import type { Verb } from './verb';

export interface DatasetMeta {
  datasetId: string;
  generatedAt: string;
  isSample: boolean;
  description: string;
  warnings: string[];
}

/** The processed, application-ready dataset. Only repositories see this shape. */
export interface Dataset {
  meta: DatasetMeta;
  verbs: Verb[];
  topics: Topic[];
}

/**
 * The fields of a verb that lists, search and the dashboard need. Everything else (conjugations, senses,
 * examples, notes, sources) is only needed for games and the verb page, and is loaded when they ask for it.
 */
export const VERB_SUMMARY_FIELDS = [
  'id',
  'infinitive',
  'translations',
  'cefr',
  'verbType',
  'auxiliaryVerb',
  'isSeparable',
  'separablePrefix',
  'isReflexive',
  'confidence',
  'isSample',
] as const satisfies readonly (keyof Verb)[];

export type VerbSummary = Pick<Verb, (typeof VERB_SUMMARY_FIELDS)[number]>;

/** The small part of the dataset that every page needs: metadata, topics and verb summaries. */
export interface DatasetIndex {
  meta: DatasetMeta;
  verbs: VerbSummary[];
  topics: Topic[];
}

export function toVerbSummary(verb: Verb): VerbSummary {
  const summary: Partial<Record<keyof VerbSummary, unknown>> = {};
  for (const field of VERB_SUMMARY_FIELDS) summary[field] = verb[field];
  return summary as VerbSummary;
}

export function toDatasetIndex(dataset: Dataset): DatasetIndex {
  return { meta: dataset.meta, topics: dataset.topics, verbs: dataset.verbs.map(toVerbSummary) };
}

/** Everything about a verb that is not in its summary. */
export type VerbDetails = Omit<Verb, keyof VerbSummary>;

/** Splits a dataset into the index and the per-verb details (scripts/split-dataset.ts writes both). */
export function splitDataset(dataset: Dataset): { index: DatasetIndex; details: Record<string, VerbDetails> } {
  const summaryFields = new Set<string>(VERB_SUMMARY_FIELDS);
  const details: Record<string, VerbDetails> = {};
  for (const verb of dataset.verbs) {
    details[verb.id] = Object.fromEntries(
      Object.entries(verb).filter(([field]) => !summaryFields.has(field)),
    ) as VerbDetails;
  }
  return { index: toDatasetIndex(dataset), details };
}

/** Rebuilds the full dataset from the two halves. Throws when a verb's details are missing. */
export function joinDataset(index: DatasetIndex, details: Record<string, VerbDetails>): Dataset {
  const verbs = index.verbs.map((summary) => {
    const rest = details[summary.id];
    if (!rest) throw new Error(`The verb data is incomplete: no details for ${summary.id}.`);
    return { ...summary, ...rest };
  });
  return { meta: index.meta, topics: index.topics, verbs };
}

/** Where a dataset comes from (bundled JSON now; an API later). */
export interface DatasetSource {
  /** The whole dataset. */
  load(): Promise<Dataset>;
  /**
   * Only the index. Optional: without it the index is derived from `load()`. A source that can fetch the index
   * on its own (the bundled one) lets every page start without downloading the full verb data.
   */
  loadIndex?(): Promise<DatasetIndex>;
}

