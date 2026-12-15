import type { LanguageCode, VerbSummary } from '../../core/types';

export interface PickedTranslation {
  language: LanguageCode;
  items: string[];
  /** true when the preferred language had nothing and English is shown instead. */
  fellBack: boolean;
}

export function pickTranslation(verb: Pick<VerbSummary, 'translations'>, preferred: LanguageCode): PickedTranslation | null {
  const own = verb.translations[preferred];
  if (own?.length) return { language: preferred, items: own, fellBack: false };
  const en = verb.translations.en;
  if (en?.length) return { language: 'en', items: en, fellBack: preferred !== 'en' };
  return null;
}

export interface PickedSentence {
  language: LanguageCode;
  text: string;
  fellBack: boolean;
}

export function pickSentence(
  translations: Partial<Record<LanguageCode, string>>,
  preferred: LanguageCode,
): PickedSentence | null {
  const own = translations[preferred];
  if (own) return { language: preferred, text: own, fellBack: false };
  const en = translations.en;
  if (en) return { language: 'en', text: en, fellBack: preferred !== 'en' };
  return null;
}

/** "Urdu (اردو)" style label; falls back to the code if Intl doesn't know it. */
export function languageLabel(code: LanguageCode): string {
  try {
    const english = new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
    const native = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    return native && native !== english ? `${english} (${native})` : english;
  } catch {
    return code;
  }
}

export function textDirection(code: LanguageCode): 'rtl' | 'ltr' {
  return ['ur', 'ar', 'fa', 'he'].includes(code) ? 'rtl' : 'ltr';
}

export function verbPath(id: string): string {
  return `/verbs/${encodeURIComponent(id)}`;
}

export function sortKey(infinitive: string): string {
  return infinitive.replace(/^sich\s+/, '');
}
