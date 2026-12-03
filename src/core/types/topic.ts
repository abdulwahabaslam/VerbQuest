import type { CefrLevel } from './verb';

/** A short piece of explanatory text shown on the topic page. English only for now; other languages are optional. */
export interface LearningNote {
  id: string;
  title: string;
  text: Partial<Record<string, string>>;
  /** Examples are hand-authored; `de` must be plain German, `en` its translation. */
  examples?: { de: string; en: string }[];
}

/** Topic data. Objectives and notes are hand-authored sample content until Phase 6 review. */
export interface Topic {
  id: string;
  level: CefrLevel;
  /** Position within the level; unlocking follows `order` across the whole path. */
  order: number;
  title: string;
  description: string;
  verbIds: string[];
  estimatedMinutes: number;
  /** Minimum accuracy (0..1) required to pass. */
  passingScore: number;
  /** What the learner should be able to do after the topic. */
  objectives?: string[];
  notes?: LearningNote[];
}

