import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PROGRESS_SCHEMA_VERSION, type GameResult, type UserProgress } from '../src/core/types';
import type { SyncState } from '../src/core/sync';
import { SupabaseProgressRepository, type Timers } from '../src/data/supabase/SupabaseProgressRepository';
import { SupabaseProgressStore } from '../src/data/supabase/SupabaseProgressStore';
import { FakeSupabase } from './helpers/fakeSupabase';
import { LocalProgressRepository, MemoryStore, createEmptyProgress, type KeyValueStore } from '../src/persistence';

class FakeTimers implements Timers {
  private pending = new Map<number, () => void>();
  private next = 1;
  delays: number[] = [];
  set(fn: () => void, ms: number) {
    const id = this.next++;
    this.pending.set(id, fn);
    this.delays.push(ms);
    return id;
  }
  clear(handle: unknown) {
    this.pending.delete(handle as number);
  }
  get count() {
    return this.pending.size;
  }
  /** Runs everything that's due (all of it: tests don't wait for real time). */
  runAll() {
    const due = [...this.pending.values()];
    this.pending.clear();
    for (const fn of due) fn();
  }
}

function setup(opts: { store?: KeyValueStore; fake?: FakeSupabase } = {}) {
  const store = opts.store ?? new MemoryStore();
  const fake = opts.fake ?? new FakeSupabase();
  const timers = new FakeTimers();
  let goOnline: () => void = () => {};
  const local = new LocalProgressRepository(store, { initialUnlockedTopicIds: ['t1'] });
  const repo = new SupabaseProgressRepository(local, store, new SupabaseProgressStore(fake.client()), {
    debounceMs: 10,
    timers,
    onOnline: (listener) => {
      goOnline = listener;
      return () => {};
    },
  });
  const states: SyncState['kind'][] = [];
  repo.subscribe((s) => states.push(s.kind));
  const replaced: UserProgress[] = [];
  repo.onProgressReplaced((p) => replaced.push(p));
  /** Lets scheduled uploads and retries run to completion. */
  const settle = async () => {
    for (let i = 0; i < 10 && timers.count; i++) {
      timers.runAll();
      await repo.idle();
    }
    await repo.idle();
  };
  return { store, fake, timers, local, repo, states, replaced, settle, online: () => goOnline() };
}

async function signIn(ctx: ReturnType<typeof setup>, userId: string) {
  ctx.fake.sessionUser = userId;
  await ctx.repo.setUser(userId);
  await ctx.settle();
}

function game(id: string, xp: number): GameResult {
  return {
    id,
    gameId: 'meaning-match',
    topicId: null,
    playedAt: new Date(Date.UTC(2026, 10, 1, 10, Number(id.replace(/\D/g, '')) || 0)).toISOString(),
    durationMs: 1000,
    answers: [{ verbId: 'verb_gehen', correct: true, questionType: 'meaning' }],
    accuracy: 1,
    score: xp,
    xpEarned: xp,
  };
}

const withXp = (xp: number, extra: Partial<UserProgress> = {}): UserProgress => ({
  ...createEmptyProgress(['t1']),
  xp,
  gameHistory: xp ? [game(`g${xp}`, xp)] : [],
  ...extra,
});

describe('SupabaseProgressRepository', () => {
  test('signed out, it is purely local and never calls the server', async () => {
    const ctx = setup();
    await ctx.repo.setUser(null);
    await ctx.repo.saveGameResult(game('g1', 15));
    await ctx.settle();
    assert.equal((await ctx.repo.getProgress()).xp, 15);
    assert.deepEqual(ctx.fake.requests, []);
    assert.equal(ctx.repo.getState().kind, 'off');
  });

  test('a new account uploads the progress made before signing in', async () => {
    const ctx = setup();
    await ctx.repo.saveGameResult(game('g1', 15));
    await signIn(ctx, 'alice');
    assert.equal(ctx.fake.cloudXp('alice'), 15);
    assert.equal(ctx.fake.rows.get('alice')?.schema_version, PROGRESS_SCHEMA_VERSION);
    assert.equal(ctx.repo.getState().kind, 'synced');
  });

  test('changes are saved on the device at once and uploaded shortly after', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    await ctx.repo.saveGameResult(game('g1', 20));
    assert.equal((await ctx.local.getProgress()).xp, 20, 'saved locally before any upload');
    assert.equal(ctx.repo.getState().kind, 'pending');
    await ctx.settle();
    assert.equal(ctx.fake.cloudXp('alice'), 20);
    assert.equal(ctx.fake.rows.get('alice')?.revision, 2);
    assert.equal(ctx.repo.getState().kind, 'synced');
  });

  test('a failed network loses nothing: it stays pending, retries with backoff, and uploads when back online', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    ctx.fake.offline = true;
    await ctx.repo.saveGameResult(game('g1', 30));
    ctx.timers.runAll();
    await ctx.repo.idle();
    const state = ctx.repo.getState();
    assert.equal(state.kind, 'pending');
    assert.equal(state.kind === 'pending' && state.reason, 'offline');
    ctx.timers.runAll();
    await ctx.repo.idle();
    assert.ok(ctx.timers.delays.at(-1)! > ctx.timers.delays.at(-2)!, 'retry delay grows');
    assert.equal((await ctx.repo.getProgress()).xp, 30);
    assert.notEqual(ctx.fake.cloudXp('alice'), 30);

    ctx.fake.offline = false;
    ctx.online();
    await ctx.settle();
    assert.equal(ctx.fake.cloudXp('alice'), 30);
    assert.equal(ctx.repo.getState().kind, 'synced');
  });

  test('an unsent change survives a page reload and is uploaded on the next start', async () => {
    const store = new MemoryStore();
    const fake = new FakeSupabase();
    const first = setup({ store, fake });
    await signIn(first, 'alice');
    fake.offline = true;
    await first.repo.saveGameResult(game('g1', 40));
    await first.settle();

    fake.offline = false;
    const second = setup({ store, fake });
    await signIn(second, 'alice');
    assert.equal(fake.cloudXp('alice'), 40);
  });

  test('signing in on an empty device loads the account copy', async () => {
    const ctx = setup();
    ctx.fake.writeAsOtherDevice('alice', withXp(90));
    await signIn(ctx, 'alice');
    assert.equal((await ctx.repo.getProgress()).xp, 90);
    assert.equal(ctx.replaced.at(-1)?.xp, 90, 'the UI is told to reload');
    assert.deepEqual(ctx.fake.requests, ['select'], 'nothing is uploaded');
  });

  test('when both sides have progress it asks first, and uploads nothing until answered', async () => {
    const ctx = setup();
    ctx.fake.writeAsOtherDevice('alice', withXp(90, { achievementIds: ['first-round'] }));
    await ctx.repo.saveGameResult(game('g1', 25));
    await signIn(ctx, 'alice');
    const state = ctx.repo.getState();
    assert.equal(state.kind, 'conflict');
    if (state.kind === 'conflict') {
      assert.equal(state.device.xp, 25);
      assert.equal(state.cloud.xp, 90);
    }
    await ctx.repo.saveGameResult(game('g2', 5));
    await ctx.settle();
    assert.equal(ctx.fake.cloudXp('alice'), 90, 'cloud untouched while the question is open');
    assert.equal(ctx.repo.getState().kind, 'conflict');

    await ctx.repo.resolveConflict('merge');
    await ctx.settle();
    const cloud = ctx.fake.rows.get('alice')?.data as UserProgress;
    assert.equal(cloud.xp, 90);
    assert.deepEqual(cloud.achievementIds.includes('first-round'), true);
    assert.deepEqual(cloud.gameHistory.map((g) => g.id).sort(), ['g1', 'g2', 'g90']);
    assert.equal((await ctx.repo.getProgress()).xp, 90);
    assert.equal(ctx.repo.getState().kind, 'synced');
  });

  test('conflict: keep-cloud replaces the device; keep-device replaces the cloud', async () => {
    const a = setup();
    a.fake.writeAsOtherDevice('alice', withXp(90));
    await a.repo.saveGameResult(game('g1', 25));
    await signIn(a, 'alice');
    await a.repo.resolveConflict('keep-cloud');
    await a.settle();
    assert.equal((await a.repo.getProgress()).xp, 90);
    assert.equal(a.fake.rows.get('alice')?.revision, 1);

    const b = setup();
    b.fake.writeAsOtherDevice('alice', withXp(90));
    await b.repo.saveGameResult(game('g1', 25));
    await signIn(b, 'alice');
    await b.repo.resolveConflict('keep-device');
    await b.settle();
    assert.equal(b.fake.cloudXp('alice'), 25);
  });

  test('another device saving first is noticed, never overwritten', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    ctx.fake.writeAsOtherDevice('alice', withXp(70));
    await ctx.repo.saveGameResult(game('g1', 10));
    await ctx.settle();
    assert.equal(ctx.fake.cloudXp('alice'), 70);
    assert.equal(ctx.repo.getState().kind, 'conflict');
  });

  test('a newer cloud copy from another device is taken over when this device has nothing new', async () => {
    const store = new MemoryStore();
    const fake = new FakeSupabase();
    const first = setup({ store, fake });
    await first.repo.saveGameResult(game('g1', 10));
    await signIn(first, 'alice');
    fake.writeAsOtherDevice('alice', withXp(55));

    const reloaded = setup({ store, fake });
    await signIn(reloaded, 'alice');
    assert.equal((await reloaded.repo.getProgress()).xp, 55);
    assert.equal(reloaded.repo.getState().kind, 'synced');
  });

  test('cloud data from a newer app version is never applied or overwritten', async () => {
    const ctx = setup();
    ctx.fake.writeAsOtherDevice('alice', withXp(500), PROGRESS_SCHEMA_VERSION + 1);
    await ctx.repo.saveGameResult(game('g1', 10));
    await signIn(ctx, 'alice');
    assert.deepEqual(ctx.repo.getState(), { kind: 'blocked', reason: 'newer-schema' });
    await ctx.repo.saveGameResult(game('g2', 5));
    await ctx.repo.resolveConflict('keep-device');
    await ctx.settle();
    assert.equal(ctx.fake.cloudXp('alice'), 500);
    assert.equal(ctx.fake.rows.get('alice')?.revision, 1);
    assert.equal((await ctx.repo.getProgress()).xp, 15, 'the device keeps working');
  });

  test('unreadable cloud data is not applied; the learner may replace it explicitly', async () => {
    const ctx = setup();
    ctx.fake.rows.set('alice', { user_id: 'alice', revision: 3, schema_version: 2, data: { xp: 'lots', verbStats: [] } });
    await ctx.repo.saveGameResult(game('g1', 10));
    await signIn(ctx, 'alice');
    assert.deepEqual(ctx.repo.getState(), { kind: 'blocked', reason: 'invalid' });
    assert.equal((await ctx.repo.getProgress()).xp, 10);
    await ctx.repo.resolveConflict('keep-device');
    await ctx.settle();
    assert.equal(ctx.fake.cloudXp('alice'), 10);
  });

  test('signing out removes the account progress from the device once it is in the cloud', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    await ctx.repo.saveGameResult(game('g1', 20));
    assert.equal(await ctx.repo.flush(), true);
    await ctx.repo.setUser(null);
    assert.equal((await ctx.repo.getProgress()).xp, 0);
    assert.equal(ctx.replaced.at(-1)?.xp, 0);
    assert.equal(ctx.fake.cloudXp('alice'), 20);
  });

  test('signed out with unsent changes (e.g. session expired offline), the device keeps them for the same account', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    ctx.fake.offline = true;
    await ctx.repo.saveGameResult(game('g1', 20));
    assert.equal(await ctx.repo.flush(), false);
    await ctx.repo.setUser(null);
    assert.equal(ctx.repo.getState().kind, 'signed-out-unsynced');
    assert.equal((await ctx.repo.getProgress()).xp, 20);

    ctx.fake.offline = false;
    await signIn(ctx, 'alice');
    assert.equal(ctx.fake.cloudXp('alice'), 20);
  });

  test('forgetDevice clears the device after the learner agreed to sign out', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    ctx.fake.offline = true;
    await ctx.repo.saveGameResult(game('g1', 20));
    await ctx.repo.forgetDevice();
    await ctx.repo.setUser(null);
    assert.equal((await ctx.repo.getProgress()).xp, 0);
    assert.equal(ctx.repo.getState().kind, 'off');
  });

  test('a different account never receives the previous account’s progress', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    await ctx.repo.saveGameResult(game('g1', 20));
    await ctx.settle();
    ctx.fake.sessionUser = 'bob';
    await ctx.repo.setUser('bob');
    await ctx.settle();
    assert.equal((await ctx.repo.getProgress()).xp, 0);
    assert.equal(ctx.fake.cloudXp('bob'), 0);
    assert.equal(ctx.fake.cloudXp('alice'), 20);
  });

  test('a refused request (row-level security) is retried, not treated as data', async () => {
    const ctx = setup();
    await signIn(ctx, 'alice');
    ctx.fake.failNext = { code: '42501', message: 'permission denied', status: 403 };
    await ctx.repo.saveGameResult(game('g1', 20));
    ctx.timers.runAll();
    await ctx.repo.idle();
    const state = ctx.repo.getState();
    assert.equal(state.kind === 'pending' && state.reason, 'error');
    await ctx.settle();
    assert.equal(ctx.fake.cloudXp('alice'), 20);
  });

  test('the fake enforces row-level security, so one user cannot read another’s row', async () => {
    const fake = new FakeSupabase();
    fake.writeAsOtherDevice('alice', withXp(90));
    fake.sessionUser = 'bob';
    const store = new SupabaseProgressStore(fake.client());
    assert.equal(await store.fetch('alice'), null);
    await assert.rejects(store.insert('alice', 2, {}), (e: Error) => e.name === 'CloudError');
  });
});

test('a change made before the session is known at startup is still uploaded', async () => {
  const store = new MemoryStore();
  const fake = new FakeSupabase();
  const first = setup({ store, fake });
  await signIn(first, 'alice');

  const next = setup({ store, fake });
  await next.repo.saveGameResult(game('g1', 12)); // auth hasn't reported the user yet
  await signIn(next, 'alice');
  assert.equal(fake.cloudXp('alice'), 12);
});
