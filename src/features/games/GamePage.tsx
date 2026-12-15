import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useProgress, useRepositories } from '../../app/providers';
import {
  ACHIEVEMENTS,
  PLAYABLE_GAMES,
  REVISION_GAME,
  advance,
  buildGameResult,
  buildQuestions,
  createSession,
  dueVerbIds,
  levelFromXp,
  currentQuestion,
  isPlayableGame,
  seededRng,
  submitAnswer,
  type PlayableGameId,
  type Question,
  type SessionState,
  type Topic,
  type Verb,
} from '../../core';
import { textDirection } from '../shared/translation';
import { ErrorMessage, Loading, PageHeader } from '../shared/ui';
import { useAsync } from '../shared/useAsync';

interface Setup {
  topic: Topic | null;
  verbs: Verb[];
  pool: Verb[];
}

export default function GamePage() {
  const { gameId = '' } = useParams();
  const [params] = useSearchParams();
  const topicId = params.get('topic');
  const repos = useRepositories();
  const { progress } = useProgress();
  const [round, setRound] = useState(0);

  const state = useAsync<Setup>(async () => {
    const pool = await repos.verbs.getAllVerbs();
    const topic = topicId ? await repos.topics.getTopicById(topicId) : null;
    const verbs = topic ? await repos.verbs.getVerbsByTopic(topic.id) : pool;
    return { topic, verbs, pool };
  }, [repos, topicId]);

  if (!isPlayableGame(gameId)) {
    return (
      <div>
        <PageHeader title="Choose a game" intro="Short rounds of up to 10 questions. Results count towards your streak and XP." />
        <GameList topicId={topicId} />
      </div>
    );
  }
  if (state.error) return <ErrorMessage error={state.error} />;
  if (!state.data) return <Loading />;
  const { topic, verbs, pool } = state.data;

  if (topicId && !topic) {
    return (
      <div>
        <PageHeader title="Topic not found" intro="This topic doesn't exist in the current dataset." />
        <Link to="/path" className="btn btn-primary">Back to the learning path</Link>
      </div>
    );
  }
  if (topic && !progress.unlockedTopicIds.includes(topic.id)) {
    return (
      <div>
        <PageHeader title={topic.title} intro="This topic is still locked. Pass the topic before it to unlock it." />
        <Link to={`/path/${topic.id}`} className="btn btn-primary">Back to the topic</Link>
      </div>
    );
  }

  return (
    <Round
      key={`${gameId}-${topicId ?? 'all'}-${round}`}
      gameId={gameId}
      topic={topic}
      verbs={verbs}
      pool={pool}
      language={progress.preferences.translationLanguage}
      onAgain={() => setRound((n) => n + 1)}
    />
  );
}

export function GameList({ topicId }: { topicId: string | null }) {
  const { progress } = useProgress();
  const suffix = topicId ? `?topic=${encodeURIComponent(topicId)}` : '';
  const due = dueVerbIds(progress.verbStats, new Date()).length;
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {PLAYABLE_GAMES.map((g) => (
        <li key={g.id} className="card flex flex-col p-4">
          <h2 className="font-display text-lg font-medium">{g.title}</h2>
          <p className="mt-1 flex-1 text-sm text-muted">{g.description}</p>
          <Link to={`/play/${g.id}${suffix}`} className="btn btn-primary mt-4">
            Play {g.title}
          </Link>
        </li>
      ))}
      {topicId ? null : (
        <li className="card flex flex-col p-4">
          <h2 className="font-display text-lg font-medium">{REVISION_GAME.title}</h2>
          <p className="mt-1 flex-1 text-sm text-muted">
            {REVISION_GAME.description} {due} {due === 1 ? 'verb is' : 'verbs are'} due.
          </p>
          <Link to="/play/revision" className="btn btn-primary mt-4">
            Start revision
          </Link>
        </li>
      )}
    </ul>
  );
}

function Round({
  gameId, topic, verbs, pool, language, onAgain,
}: {
  gameId: PlayableGameId; topic: Topic | null; verbs: Verb[]; pool: Verb[]; language: string; onAgain: () => void;
}) {
  const { progress } = useProgress();
  const before = useRef({ unlocked: progress.unlockedTopicIds, xp: progress.xp, achievements: progress.achievementIds });
  // Revision uses the verbs due when the round starts; progress reloads after saving and must not change the round.
  const [roundVerbs] = useState(() => {
    if (gameId !== 'revision') return verbs;
    const due = new Set(dueVerbIds(progress.verbStats, new Date()));
    return pool.filter((v) => due.has(v.id));
  });
  const questions = useMemo(
    () => buildQuestions(gameId, roundVerbs, { pool, language, rng: seededRng(Math.floor(Math.random() * 2 ** 31)) }),
    [gameId, roundVerbs, pool, language],
  );
  const [session, setSession] = useState<SessionState>(() => createSession(questions, Date.now()));
  const title = gameId === 'revision' ? REVISION_GAME.title : (PLAYABLE_GAMES.find((g) => g.id === gameId)?.title ?? 'Game');

  if (session.questions.length === 0) {
    return (
      <div>
        <PageHeader
          title={title}
          intro={gameId === 'revision' ? 'Nothing is due for review right now. Play a topic game, then come back later.' : "There isn't enough data for this game with these verbs yet."}
        />
        <Link to={topic ? `/path/${topic.id}` : '/play'} className="btn btn-primary">Back</Link>
      </div>
    );
  }

  if (session.phase === 'done') {
    return <Summary session={session} gameId={gameId} topic={topic} before={before.current} onAgain={onAgain} />;
  }

  const q = currentQuestion(session)!;
  return (
    <div>
      <PageHeader title={title} intro={topic ? topic.title : 'All verbs'} />
      <p className="mb-3 text-sm text-muted" aria-live="polite">
        Question {session.index + 1} of {session.questions.length}
      </p>
      <QuestionCard
        key={q.id}
        question={q}
        session={session}
        onSubmit={(given) => setSession((s) => submitAnswer(s, given))}
        onNext={() => setSession((s) => advance(s))}
      />
    </div>
  );
}

function QuestionCard({
  question: q, session, onSubmit, onNext,
}: { question: Question; session: SessionState; onSubmit: (given: string) => void; onNext: () => void }) {
  const [text, setText] = useState('');
  const feedback = session.phase === 'feedback';
  const last = session.answers[session.answers.length - 1];
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (feedback) nextRef.current?.focus();
  }, [feedback]);

  return (
    <div className="card p-5">
      <p lang={q.promptLang} dir={textDirection(q.promptLang)} className="font-display text-2xl font-medium">
        {q.prompt}
      </p>
      {q.detail ? (
        <p lang={q.detailLang} dir={textDirection(q.detailLang ?? 'en')} className="mt-1 text-sm text-muted">
          {q.detail}
        </p>
      ) : null}

      {q.input === 'choice' ? (
        <ul className="mt-4 grid gap-2" aria-label="Answers">
          {q.options?.map((option) => {
            const chosen = feedback && last?.given === option;
            const correct = feedback && option === q.answer;
            return (
              <li key={option}>
                <button
                  type="button"
                  className={`btn w-full justify-start ${correct ? 'border-green-600' : chosen ? 'border-red-600' : ''}`}
                  disabled={feedback}
                  lang={q.optionsLang}
                  dir={textDirection(q.optionsLang ?? 'en')}
                  onClick={() => onSubmit(option)}
                >
                  {option}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!feedback && text.trim()) onSubmit(text);
          }}
        >
          <div className="grid gap-1">
            <label htmlFor="answer" className="text-sm font-medium">Your answer</label>
            <input
              id="answer"
              className="h-10 rounded-md border border-line bg-surface px-3"
              value={text}
              onChange={(e) => setText(e.target.value)}
              readOnly={feedback}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              lang="de"
              autoFocus
            />
          </div>
          {!feedback ? (
            <button type="submit" className="btn btn-primary" disabled={!text.trim()}>Check</button>
          ) : null}
        </form>
      )}

      <div role="status" aria-live="polite" className="mt-4 min-h-6 text-sm">
        {feedback ? (
          session.lastCorrect ? (
            <p className="font-medium">Correct.</p>
          ) : (
            <p className="font-medium">
              Not quite. The answer is <span lang={q.input === 'choice' ? q.optionsLang : 'de'}>{q.answer}</span>.
            </p>
          )
        ) : null}
      </div>
      {feedback ? (
        <button ref={nextRef} type="button" className="btn btn-primary mt-2" onClick={onNext}>
          {session.index + 1 >= session.questions.length ? 'See results' : 'Next question'}
        </button>
      ) : null}
    </div>
  );
}

function Summary({
  session, gameId, topic, before, onAgain,
}: {
  session: SessionState; gameId: PlayableGameId; topic: Topic | null;
  before: { unlocked: string[]; xp: number; achievements: string[] }; onAgain: () => void;
}) {
  const repos = useRepositories();
  const { reload } = useProgress();
  const saved = useRef(false);
  const result = useMemo(
    () => buildGameResult(session, { id: `${gameId}-${Date.now()}`, gameId, topicId: topic?.id ?? null, now: Date.now() }),
    [session, gameId, topic],
  );
  const [outcome, setOutcome] = useState<{ newlyUnlocked: string[]; completed: boolean; levelUp: number | null; achievements: string[] } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const topics = useAsync(() => repos.topics.getAllTopics(), [repos]);

  useEffect(() => {
    if (saved.current) return;
    saved.current = true; // guards against StrictMode's double effect
    repos.progress
      .saveGameResult(result)
      .then(async (p) => {
        setOutcome({
          newlyUnlocked: p.unlockedTopicIds.filter((id) => !before.unlocked.includes(id)),
          completed: topic ? p.completedTopicIds.includes(topic.id) : false,
          levelUp: levelFromXp(p.xp).level > levelFromXp(before.xp).level ? levelFromXp(p.xp).level : null,
          achievements: p.achievementIds.filter((id) => !before.achievements.includes(id)),
        });
        await reload();
      })
      .catch((e: unknown) => setError(e instanceof Error ? e : new Error(String(e))));
  }, [repos, result, reload, topic, before]);

  const total = result.answers.length;
  const correct = result.answers.filter((a) => a.correct).length;
  const passed = topic ? result.accuracy >= topic.passingScore : null;
  const unlockedTitles = (topics.data ?? []).filter((t) => outcome?.newlyUnlocked.includes(t.id)).map((t) => t.title);

  return (
    <div>
      <PageHeader title="Round complete" intro={`${correct} of ${total} correct (${Math.round(result.accuracy * 100)}%)`} />
      <div className="card mb-5 p-5">
        <p>Score: <strong>{result.score}</strong></p>
        <p>XP earned: <strong>{result.xpEarned}</strong></p>
        {topic && passed !== null ? (
          <p className="mt-2 text-sm">
            {passed
              ? `You reached the ${Math.round(topic.passingScore * 100)}% needed to pass ${topic.title}.`
              : `You need ${Math.round(topic.passingScore * 100)}% to pass ${topic.title}. Try again.`}
          </p>
        ) : null}
        {outcome?.levelUp ? <p role="status" className="mt-2 text-sm font-medium">Level up: you're now level {outcome.levelUp}</p> : null}
        {outcome?.achievements.length ? (
          <p role="status" className="mt-2 text-sm font-medium">
            Achievement unlocked: {outcome.achievements.map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.title ?? id).join(', ')}
          </p>
        ) : null}
        {unlockedTitles.length ? <p role="status" className="mt-2 text-sm font-medium">Unlocked: {unlockedTitles.join(', ')}</p> : null}
        {error ? <p role="alert" className="mt-2 text-sm">Your result could not be saved: {error.message}</p> : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={onAgain}>Play again</button>
        <Link to={topic ? `/path/${topic.id}` : '/play'} className="btn">{topic ? 'Back to topic' : 'Other games'}</Link>
        <Link to="/dashboard" className="btn btn-quiet">Dashboard</Link>
      </div>
    </div>
  );
}
