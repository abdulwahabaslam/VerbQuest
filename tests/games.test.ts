import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Dataset } from '../src/core/types';
import {
  advance, buildGameResult, buildQuestions, checkAnswer, conjugationQuestions, createSession,
  fillBlankQuestions, meaningMatchQuestions, seededRng, submitAnswer,
} from '../src/core/games';

const dataset: Dataset = JSON.parse(readFileSync(new URL('../src/data/sample/dataset.sample.json', import.meta.url), 'utf8'));
const verbs = dataset.verbs;
const byId = (id: string) => verbs.find((v) => v.id === id)!;

test('meaning match: four unique options including the answer, one question per verb', () => {
  const qs = meaningMatchQuestions(verbs, verbs, 'en', seededRng(1), 10);
  assert.equal(qs.length, 10);
  assert.equal(new Set(qs.map((q) => q.verbId)).size, qs.length);
  for (const q of qs) {
    assert.equal(q.options?.length, 4);
    assert.equal(new Set(q.options).size, 4);
    assert.ok(q.options?.includes(q.answer));
  }
});

test('meaning match in Urdu keeps each question in one language and falls back to English per verb', () => {
  const qs = meaningMatchQuestions(verbs, verbs, 'ur', seededRng(2), 50);
  assert.ok(qs.length > 0);
  for (const q of qs) {
    const lang = q.optionsLang!;
    assert.ok(byId(q.verbId).translations[lang]?.includes(q.answer));
    for (const o of q.options ?? []) assert.ok(verbs.some((v) => v.translations[lang]?.[0] === o), `${o} is not a ${lang} gloss`);
  }
  assert.ok(qs.some((q) => q.optionsLang === 'ur'));
  assert.equal(qs.find((q) => q.verbId === 'verb_fahren')?.optionsLang, 'en', 'fahren has no Urdu gloss');
});

test('meaning match yields nothing when there are too few distractors', () => {
  assert.deepEqual(meaningMatchQuestions(verbs.slice(0, 3), verbs.slice(0, 3), 'en', seededRng(1), 5), []);
});

test('conjugation answers match the dataset forms; reflexive verbs also accept the pronoun', () => {
  const qs = conjugationQuestions(verbs, seededRng(3), 200);
  assert.ok(qs.length > 10);
  assert.equal(new Set(qs.map((q) => q.id)).size, qs.length);
  const freuen = conjugationQuestions([byId('verb_freuen')], seededRng(1), 20).find((q) => q.id.endsWith('praesens_ich'))!;
  assert.equal(freuen.answer, 'freue');
  assert.ok(checkAnswer(freuen, 'freue mich'));
  const aufstehen = conjugationQuestions([byId('verb_aufstehen')], seededRng(1), 20).find((q) => q.id.endsWith('praesens_ich'))!;
  assert.ok(checkAnswer(aufstehen, ' Stehe  auf '));
});

test('text answers are case-insensitive and accept ae/oe/ue/ss spellings, but not wrong forms', () => {
  const q = conjugationQuestions([byId('verb_fahren')], seededRng(1), 20).find((x) => x.id.endsWith('praesens_du'))!;
  assert.equal(q.answer, 'fährst');
  assert.ok(checkAnswer(q, 'Fährst'));
  assert.ok(checkAnswer(q, 'faehrst'));
  assert.ok(!checkAnswer(q, 'fahrst'));
  assert.ok(!checkAnswer(q, ''));
});

test('fill in the blank: blanks exactly the focus form and the answer restores the sentence', () => {
  const qs = fillBlankQuestions(verbs, 'en', seededRng(4), 100);
  assert.equal(qs.length, verbs.length);
  for (const q of qs) {
    assert.equal(q.prompt.split('_____').length, 2, q.prompt);
    const ex = byId(q.verbId).examples[0]!;
    assert.equal(q.prompt.replace('_____', q.answer), ex.de);
  }
  const mit = qs.find((q) => q.verbId === 'verb_mitkommen')!;
  assert.equal(mit.prompt, '_____ du mit?');
});

test('questions are reproducible for a seed and respect the count', () => {
  const a = buildQuestions('conjugation-challenge', verbs, { pool: verbs, language: 'en', rng: seededRng(9), count: 5 });
  const b = buildQuestions('conjugation-challenge', verbs, { pool: verbs, language: 'en', rng: seededRng(9), count: 5 });
  assert.equal(a.length, 5);
  assert.deepEqual(a.map((q) => q.id), b.map((q) => q.id));
});

test('session: double submits count once, scoring and XP, perfect bonus', () => {
  const qs = fillBlankQuestions(verbs.slice(0, 2), 'en', seededRng(1), 2);
  let s = createSession(qs, 1000);
  s = submitAnswer(s, qs[0]!.answer);
  const again = submitAnswer(s, 'wrong');
  assert.equal(again.answers.length, 1);
  s = advance(s);
  s = submitAnswer(s, qs[1]!.answer);
  s = advance(s);
  assert.equal(s.phase, 'done');
  const r = buildGameResult(s, { id: 'x', gameId: 'fill-in-the-blank', topicId: null, now: 4000 });
  assert.equal(r.accuracy, 1);
  assert.equal(r.score, 20);
  assert.equal(r.xpEarned, 2 * 3 + 5);
  assert.equal(r.durationMs, 3000);

  let t = createSession(qs, 0);
  t = advance(submitAnswer(t, 'nope'));
  t = advance(submitAnswer(t, qs[1]!.answer));
  const r2 = buildGameResult(t, { id: 'y', gameId: 'fill-in-the-blank', topicId: 't', now: 1 });
  assert.equal(r2.accuracy, 0.5);
  assert.equal(r2.xpEarned, 3);
});
