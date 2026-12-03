import type { LanguageCode } from '../types';

export interface TranslationRepository {
  /** Translations of a verb in `language`, or null when none exist. Never throws for missing data. */
  getTranslation(verbId: string, language: LanguageCode): Promise<string[] | null>;
  /** Languages with at least one translation in the dataset. */
  getAvailableLanguages(): Promise<LanguageCode[]>;
}

