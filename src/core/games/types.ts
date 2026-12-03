import type { GameId } from '../types';

export type QuestionGameId = Extract<GameId, 'meaning-match' | 'conjugation-challenge' | 'fill-in-the-blank'>;
export type PlayableGameId = QuestionGameId | 'revision';

export const PLAYABLE_GAMES: readonly { id: QuestionGameId; title: string; description: string }[] = [
  { id: 'meaning-match', title: 'Meaning Match', description: 'Pick the correct meaning of a German verb.' },
  { id: 'conjugation-challenge', title: 'Conjugation Challenge', description: 'Type the correct verb form for a person and tense.' },
  { id: 'fill-in-the-blank', title: 'Fill in the Blank', description: 'Complete an example sentence with the right verb form.' },
];

export const REVISION_GAME = {
  id: 'revision' as const,
  title: 'Revision',
  description: 'Review the verbs that are due, with a mix of question types.',
};

export function isPlayableGame(id: string): id is PlayableGameId {
  return id === 'revision' || PLAYABLE_GAMES.some((g) => g.id === id);
}

export interface Question {
  id: string;
  verbId: string;
  gameId: QuestionGameId;
  questionType: string;
  /** Main text, e.g. the German infinitive or a sentence with a blank. */
  prompt: string;
  promptLang: string;
  /** Secondary line, e.g. a translation of the sentence. */
  detail?: string;
  detailLang?: string;
  input: 'choice' | 'text';
  options?: string[];
  optionsLang?: string;
  /** Shown to the learner after answering. */
  answer: string;
  /** Text answers: every spelling that counts as correct. */
  accepted: string[];
}
