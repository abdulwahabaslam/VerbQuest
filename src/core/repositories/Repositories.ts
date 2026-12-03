import type { ProgressRepository } from './ProgressRepository';
import type { TopicRepository } from './TopicRepository';
import type { TranslationRepository } from './TranslationRepository';
import type { VerbRepository } from './VerbRepository';

/** The set of repositories the UI receives from the composition root. */
export interface Repositories {
  verbs: VerbRepository;
  topics: TopicRepository;
  translations: TranslationRepository;
  progress: ProgressRepository;
}
