import { CEFR_LEVELS, PERSONS } from '../types';
import type { Verb } from '../types';

export interface ValidationIssue {
  verbId: string;
  severity: 'error' | 'warning';
  message: string;
}

/**
 * Structural and consistency checks. Does not judge linguistic correctness
 * (that needs a source); it catches malformed records and internal contradictions.
 */
export function validateVerb(verb: Verb): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (severity: ValidationIssue['severity'], message: string) =>
    issues.push({ verbId: verb.id, severity, message });

  if (!verb.id.startsWith('verb_')) add('error', 'id must start with "verb_"');
  if (!verb.infinitive.trim()) add('error', 'infinitive is empty');

  if (verb.cefr && !CEFR_LEVELS.includes(verb.cefr.level)) add('error', `invalid CEFR level ${verb.cefr.level}`);
  if (!verb.cefr) add('warning', 'no CEFR classification');

  if (!verb.translations.en?.length) add('warning', 'no English translation');
  if (!verb.translations.ur?.length) add('warning', 'no Urdu translation');

  const praesens = verb.conjugations.praesens;
  if (!praesens) add('warning', 'no Präsens forms');
  else for (const p of PERSONS) if (!praesens[p]) add('error', `Präsens missing form for ${p}`);

  const prat = verb.conjugations.praeteritum;
  if (!prat) add('warning', 'no Präteritum forms');
  else for (const p of PERSONS) if (!prat[p]) add('error', `Präteritum missing form for ${p}`);

  if (!verb.conjugations.partizipII) add('warning', 'no Partizip II');
  if (!verb.auxiliaryVerb) add('warning', 'auxiliary verb unknown');

  if (verb.isSeparable === true && !verb.separablePrefix) add('error', 'separable verb without separablePrefix');
  if (verb.isSeparable === false && verb.separablePrefix) add('error', 'non-separable verb has separablePrefix');
  if (verb.isSeparable === true && praesens && verb.separablePrefix) {
    if (!praesens.ich.endsWith(` ${verb.separablePrefix}`)) {
      add('warning', 'separable Präsens form does not end with the prefix');
    }
  }

  if (!verb.examples.length) add('warning', 'no example sentences');
  for (const ex of verb.examples) {
    if (!ex.de.trim()) add('error', `example ${ex.id} has empty German text`);
    if (!ex.source || !ex.license) add('error', `example ${ex.id} lacks source/license`);
    for (const focus of ex.focusForms) {
      if (!ex.de.includes(focus)) add('error', `example ${ex.id}: focus form "${focus}" not found in sentence`);
    }
  }

  if (verb.isSample && verb.confidence === 'verified') add('error', 'sample data cannot be marked verified');

  return issues;
}

export function validateVerbs(verbs: Verb[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  const ids = new Set(verbs.map((v) => v.id));
  for (const verb of verbs) {
    if (seen.has(verb.id)) issues.push({ verbId: verb.id, severity: 'error', message: 'duplicate id' });
    seen.add(verb.id);
    issues.push(...validateVerb(verb));
    for (const rel of verb.relatedVerbIds) {
      if (!ids.has(rel)) issues.push({ verbId: verb.id, severity: 'error', message: `related verb ${rel} does not exist` });
    }
  }
  return issues;
}

