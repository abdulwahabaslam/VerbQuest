export type LanguageCode = string; // 'en' | 'ur' | future codes

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export const CEFR_LEVELS: readonly CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * verified     – checked against an authoritative source
 * sourced      – imported from a dataset, not independently checked
 * needs-review – uncertain or conflicting
 * sample       – hand-authored placeholder data
 */
export type Confidence = 'verified' | 'sourced' | 'needs-review' | 'sample';

export type Person = 'ich' | 'du' | 'er_sie_es' | 'wir' | 'ihr' | 'sie_Sie';
export const PERSONS: readonly Person[] = ['ich', 'du', 'er_sie_es', 'wir', 'ihr', 'sie_Sie'];
export type PersonForms = Record<Person, string>;

export type Tense = 'praesens' | 'praeteritum' | 'perfekt' | 'konjunktivI' | 'konjunktivII';

export type ImperativeForms = Partial<Record<'du' | 'ihr' | 'wir_Sie', string>>;

/** Any field may be missing or null: the UI must render "not available". */
export interface Conjugations {
  praesens?: PersonForms | null;
  praeteritum?: PersonForms | null;
  konjunktivI?: PersonForms | null;
  konjunktivII?: PersonForms | null;
  imperativ?: ImperativeForms | null;
  partizipI?: string | null;
  partizipII?: string | null;
}

export type VerbType = 'regular' | 'irregular' | 'mixed' | 'modal' | 'auxiliary';
export type AuxiliaryVerb = 'haben' | 'sein' | 'haben_or_sein';

export interface DataSourceRef {
  name: string;
  url?: string;
  license?: string;
  retrievedAt?: string;
  note?: string;
}

export interface CefrAssessment {
  level: CefrLevel;
  confidence: Confidence;
  /** e.g. 'goethe-wortliste', 'curated', 'sample-unverified' */
  provenance: string;
}

export type Translations = Partial<Record<LanguageCode, string[]>>;

export interface TranslationProvenance {
  source: string;
  confidence: Confidence;
}

export interface VerbSense {
  id: string;
  translations: Translations;
  cefr: CefrAssessment | null;
  note?: string;
}

export interface ExampleSentence {
  id: string;
  de: string;
  translations: Partial<Record<LanguageCode, string>>;
  /** Surface forms in `de` that belong to the verb (e.g. ['stehe', 'auf']); used to build blanks. */
  focusForms: string[];
  tense: Tense | null;
  person: Person | null;
  source: string;
  license: string;
  attribution?: string;
  confidence: Confidence;
}

export interface GrammarNote {
  id: string;
  text: Partial<Record<LanguageCode, string>>;
}

export interface Expression {
  de: string;
  translations: Partial<Record<LanguageCode, string>>;
}

export interface Verb {
  id: string;
  infinitive: string;
  translations: Translations;
  translationProvenance: Partial<Record<LanguageCode, TranslationProvenance>>;
  cefr: CefrAssessment | null;
  verbType: VerbType | null;
  auxiliaryVerb: AuxiliaryVerb | null;
  isSeparable: boolean | null;
  /** e.g. 'auf' for aufstehen */
  separablePrefix: string | null;
  isReflexive: boolean | null;
  conjugations: Conjugations;
  senses: VerbSense[];
  examples: ExampleSentence[];
  grammarNotes: GrammarNote[];
  expressions: Expression[];
  relatedVerbIds: string[];
  dataSources: DataSourceRef[];
  confidence: Confidence;
  isSample: boolean;
}

