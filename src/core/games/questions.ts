import type { Person, Tense, Verb } from '../types';
import { PERSONS } from '../types';
import { REFLEXIVE_PRONOUNS } from '../util/text';
import { shuffle, type Rng } from './random';
import type { PlayableGameId, Question } from './types';

export const DEFAULT_QUESTION_COUNT = 10;

const PERSON_LABEL: Record<Person, string> = {
  ich: 'ich', du: 'du', er_sie_es: 'er/sie/es', wir: 'wir', ihr: 'ihr', sie_Sie: 'sie/Sie',
};
const TENSE_LABEL: Partial<Record<Tense, string>> = { praesens: 'Präsens', praeteritum: 'Präteritum' };

/** Lower-case, trim, collapse spaces, NFC. */
function canon(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Keyboard-friendly spelling: ä->ae, ö->oe, ü->ue, ß->ss. */
function transliterate(value: string): string {
  return canon(value).replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}

export function checkAnswer(question: Question, given: string): boolean {
  if (question.input === 'choice') return given === question.answer;
  const g = transliterate(given);
  if (!g) return false;
  return question.accepted.some((a) => transliterate(a) === g);
}

interface Gloss {
  lang: string;
  text: string;
}

/** First translation in the preferred language, else English, else null. */
function gloss(verb: Verb, language: string): Gloss | null {
  const own = verb.translations[language]?.[0];
  if (own) return { lang: language, text: own };
  const en = verb.translations.en?.[0];
  return en ? { lang: 'en', text: en } : null;
}

export function meaningMatchQuestions(verbs: Verb[], pool: Verb[], language: string, rng: Rng, count: number): Question[] {
  const out: Question[] = [];
  for (const verb of shuffle(verbs, rng)) {
    if (out.length >= count) break;
    const g = gloss(verb, language);
    if (!g) continue;
    const own = new Set((verb.translations[g.lang] ?? []).map(canon));
    const distractors = new Set<string>();
    for (const other of shuffle(pool, rng)) {
      if (other.id === verb.id) continue;
      const text = other.translations[g.lang]?.[0];
      if (text && !own.has(canon(text))) distractors.add(text);
      if (distractors.size === 3) break;
    }
    if (distractors.size < 3) continue; // not enough same-language options to make a fair question
    out.push({
      id: `mm_${verb.id}`, verbId: verb.id, gameId: 'meaning-match', questionType: 'meaning',
      prompt: verb.infinitive, promptLang: 'de', input: 'choice',
      options: shuffle([g.text, ...distractors], rng), optionsLang: g.lang,
      answer: g.text, accepted: [g.text],
    });
  }
  return out;
}

export function conjugationQuestions(verbs: Verb[], rng: Rng, count: number): Question[] {
  const tenses = ['praesens', 'praeteritum'] as const;
  const candidates: Question[] = [];
  for (const verb of verbs) {
    for (const tense of tenses) {
      const forms = verb.conjugations[tense];
      if (!forms) continue;
      for (const person of PERSONS) {
        const form = forms[person];
        if (!form) continue;
        const accepted = [form];
        if (verb.isReflexive) accepted.push(`${form} ${REFLEXIVE_PRONOUNS[person]}`);
        candidates.push({
          id: `cc_${verb.id}_${tense}_${person}`, verbId: verb.id, gameId: 'conjugation-challenge',
          questionType: `${tense}-${person}`,
          prompt: `${PERSON_LABEL[person]} …`, promptLang: 'de',
          detail: `${TENSE_LABEL[tense]} of ${verb.infinitive}`, detailLang: 'en',
          input: 'text', answer: form, accepted,
        });
      }
    }
  }
  // One question per verb first, then fill up with further forms.
  const shuffled = shuffle(candidates, rng);
  const seen = new Set<string>();
  const first: Question[] = [];
  const rest: Question[] = [];
  for (const q of shuffled) {
    if (seen.has(q.verbId)) rest.push(q);
    else {
      first.push(q);
      seen.add(q.verbId);
    }
  }
  return [...first, ...rest].slice(0, count);
}

const BLANK = '_____';

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function fillBlankQuestions(verbs: Verb[], language: string, rng: Rng, count: number): Question[] {
  const out: Question[] = [];
  for (const verb of shuffle(verbs, rng)) {
    if (out.length >= count) break;
    for (const ex of verb.examples) {
      const focus = ex.focusForms[0];
      if (!focus) continue;
      const re = new RegExp(`(?<![\\p{L}])${escapeRegExp(focus)}(?![\\p{L}])`, 'u');
      if (!re.test(ex.de)) continue;
      const tr = ex.translations[language] ?? ex.translations.en;
      const trLang = ex.translations[language] ? language : 'en';
      out.push({
        id: `fb_${ex.id}`, verbId: verb.id, gameId: 'fill-in-the-blank', questionType: 'blank',
        prompt: ex.de.replace(re, BLANK), promptLang: 'de',
        detail: [tr, `Verb: ${verb.infinitive}`].filter(Boolean).join(' · '), detailLang: tr ? trLang : 'en',
        input: 'text', answer: focus, accepted: [focus],
      });
      break;
    }
  }
  return out;
}

/** One question per due verb, rotating through the three question types so a review round feels varied. */
export function revisionQuestions(dueVerbs: Verb[], pool: Verb[], language: string, rng: Rng, count: number): Question[] {
  const all = dueVerbs.length;
  const byType = [
    meaningMatchQuestions(dueVerbs, pool, language, rng, all),
    conjugationQuestions(dueVerbs, rng, Number.MAX_SAFE_INTEGER),
    fillBlankQuestions(dueVerbs, language, rng, all),
  ];
  const out: Question[] = [];
  shuffle(dueVerbs, rng).forEach((verb, i) => {
    if (out.length >= count) return;
    for (let k = 0; k < byType.length; k++) {
      const q = byType[(i + k) % byType.length]!.find((x) => x.verbId === verb.id);
      if (q) {
        out.push(q);
        return;
      }
    }
  });
  return out;
}

export function buildQuestions(
  gameId: PlayableGameId,
  verbs: Verb[],
  opts: { pool: Verb[]; language: string; rng: Rng; count?: number },
): Question[] {
  const count = opts.count ?? DEFAULT_QUESTION_COUNT;
  switch (gameId) {
    case 'meaning-match': return meaningMatchQuestions(verbs, opts.pool, opts.language, opts.rng, count);
    case 'conjugation-challenge': return conjugationQuestions(verbs, opts.rng, count);
    case 'fill-in-the-blank': return fillBlankQuestions(verbs, opts.language, opts.rng, count);
    case 'revision': return revisionQuestions(verbs, opts.pool, opts.language, opts.rng, count);
  }
}
