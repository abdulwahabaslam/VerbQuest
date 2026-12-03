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

/** Where a dataset comes from (bundled JSON now; an API later). */
export interface DatasetSource {
  load(): Promise<Dataset>;
}

