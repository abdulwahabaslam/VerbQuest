import type { AnswerRecord, GameResult } from '../types';
import { checkAnswer } from './questions';
import type { PlayableGameId, Question } from './types';

export interface SessionState {
  questions: Question[];
  index: number;
  answers: AnswerRecord[];
  phase: 'asking' | 'feedback' | 'done';
  lastCorrect: boolean | null;
  startedAt: number;
}

export function createSession(questions: Question[], now: number): SessionState {
  return { questions, index: 0, answers: [], phase: questions.length ? 'asking' : 'done', lastCorrect: null, startedAt: now };
}

export function currentQuestion(state: SessionState): Question | null {
  return state.questions[state.index] ?? null;
}

/** Records an answer. Ignored unless a question is waiting for one, so double submits cannot count twice. */
export function submitAnswer(state: SessionState, given: string): SessionState {
  const q = currentQuestion(state);
  if (state.phase !== 'asking' || !q) return state;
  const correct = checkAnswer(q, given);
  return {
    ...state,
    phase: 'feedback',
    lastCorrect: correct,
    answers: [...state.answers, { verbId: q.verbId, correct, questionType: q.questionType, given, expected: q.answer }],
  };
}

export function advance(state: SessionState): SessionState {
  if (state.phase !== 'feedback') return state;
  const index = state.index + 1;
  return index >= state.questions.length
    ? { ...state, index, phase: 'done', lastCorrect: null }
    : { ...state, index, phase: 'asking', lastCorrect: null };
}

export const POINTS_PER_CORRECT = 10;
export const XP_PER_CORRECT = 3;
export const XP_PERFECT_BONUS = 5;

export function buildGameResult(
  state: SessionState,
  meta: { id: string; gameId: PlayableGameId; topicId: string | null; now: number },
): GameResult {
  const total = state.answers.length;
  const correct = state.answers.filter((a) => a.correct).length;
  const accuracy = total ? correct / total : 0;
  return {
    id: meta.id,
    gameId: meta.gameId,
    topicId: meta.topicId,
    playedAt: new Date(meta.now).toISOString(),
    durationMs: Math.max(0, meta.now - state.startedAt),
    answers: state.answers,
    accuracy,
    score: correct * POINTS_PER_CORRECT,
    xpEarned: correct * XP_PER_CORRECT + (total > 0 && correct === total ? XP_PERFECT_BONUS : 0),
  };
}
