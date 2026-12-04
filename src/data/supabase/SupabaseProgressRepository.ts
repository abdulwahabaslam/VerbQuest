import type { ProgressRepository } from '../../core/repositories';
import {
  ProgressDataError,
  hasProgress,
  mergeProgress,
  parseProgress,
  sameProgress,
  summarizeProgress,
} from '../../core/progress';
import type { CloudCopy, ConflictChoice, SyncService, SyncState } from '../../core/sync';
import { PROGRESS_SCHEMA_VERSION, type GameResult, type UserProgress } from '../../core/types';
import type { KeyValueStore, LocalProgressRepository } from '../../persistence';
import { CloudError, type CloudProgressStore } from './SupabaseProgressStore';

const META_KEY = 'sync';

/** What this device knows about the cloud copy. Stored next to the progress itself. */
interface SyncMeta {
  /** The account the progress on this device belongs to. */
  userId: string;
  /** Cloud revision this device's progress is based on; null when no cloud row is known yet. */
  revision: number | null;
  /** True while this device has changes the cloud doesn't. */
  pending: boolean;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface SupabaseProgressOptions {
  /** Wait after a change before uploading, so a burst of changes becomes one upload. */
  debounceMs?: number;
  /** Longest wait between retries after a failure. */
  maxRetryMs?: number;
  timers?: Timers;
  /** Subscribes to "the browser came back online". Returns an unsubscribe function. */
  onOnline?: (listener: () => void) => () => void;
  now?: () => Date;
}

const defaultTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const defaultOnOnline = (listener: () => void) => {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', listener);
  return () => window.removeEventListener('online', listener);
};

/**
 * Local-first progress for a signed-in learner. Every change is saved on this device first (so a failed
 * network never loses progress); the whole record is then uploaded to the learner's cloud row, with retries.
 * When signed out it behaves exactly like LocalProgressRepository.
 *
 * Cloud data is untrusted: it goes through the same validation and migration as an imported backup, and a
 * copy saved by a newer app version is never overwritten. When both copies changed, nothing is applied until
 * the learner chooses (see resolveConflict).
 */
export class SupabaseProgressRepository implements ProgressRepository, SyncService {
  private userId: string | null = null;
  /** False until the app has told sync who is signed in for the first time. */
  private started = false;
  private meta: SyncMeta | null = null;
  private metaLoaded = false;
  private metaWrite: Promise<unknown> = Promise.resolve();
  private state: SyncState = { kind: 'off' };
  private readonly stateListeners = new Set<(state: SyncState) => void>();
  private readonly progressListeners = new Set<(progress: UserProgress) => void>();
  /** Serialises sync operations (pull, push, conflict resolution). */
  private ops: Promise<unknown> = Promise.resolve();
  /** Bumped on every account change, so work started for an earlier account is dropped. */
  private generation = 0;
  private timer: unknown = null;
  private failures = 0;
  /** True once this session has compared the device with the cloud. Nothing is uploaded before that. */
  private reconciled = false;
  private conflict: { cloud: UserProgress; revision: number } | null = null;
  /** Revision of an unreadable cloud row, kept so the learner can choose to replace it. */
  private invalidRevision: number | null = null;
  private writes = 0;
  private readonly debounceMs: number;
  private readonly maxRetryMs: number;
  private readonly timers: Timers;
  private readonly now: () => Date;

  constructor(
    private readonly local: LocalProgressRepository,
    private readonly store: KeyValueStore,
    private readonly cloud: CloudProgressStore,
    options: SupabaseProgressOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? 1500;
    this.maxRetryMs = options.maxRetryMs ?? 60_000;
    this.timers = options.timers ?? defaultTimers;
    this.now = options.now ?? (() => new Date());
    (options.onOnline ?? defaultOnOnline)(() => {
      if (this.userId && this.state.kind === 'pending') this.scheduleSync(0);
    });
  }

  // ---- ProgressRepository: always local first --------------------------------------------------

  getProgress(): Promise<UserProgress> {
    return this.local.getProgress();
  }

  getUnlockedTopics(): Promise<string[]> {
    return this.local.getUnlockedTopics();
  }

  updateProgress(updater: (current: UserProgress) => UserProgress): Promise<UserProgress> {
    return this.write(() => this.local.updateProgress(updater));
  }

  saveGameResult(result: GameResult): Promise<UserProgress> {
    return this.write(() => this.local.saveGameResult(result));
  }

  replaceProgress(progress: UserProgress): Promise<UserProgress> {
    return this.write(() => this.local.replaceProgress(progress));
  }

  resetProgress(): Promise<UserProgress> {
    return this.write(() => this.local.resetProgress());
  }

  private async write(save: () => Promise<UserProgress>): Promise<UserProgress> {
    const userId = this.userId;
    // The progress on this device belongs to an account if someone is signed in, or if account data is still
    // here (before the session is known at startup, or after a sign-out with unsent changes).
    await this.loadMeta();
    const owner = userId ?? this.meta?.userId ?? null;
    // Mark pending before saving: if the page closes in between, the worst case is one extra upload.
    if (owner) await this.saveMeta({ userId: owner, revision: this.meta?.userId === owner ? this.meta.revision : null, pending: true });
    const result = await save();
    this.writes += 1;
    if (userId && this.userId === userId) {
      if (this.state.kind === 'synced' || this.state.kind === 'syncing') this.setState({ kind: 'pending', retryAt: null, reason: 'waiting' });
      this.scheduleSync(this.debounceMs);
    }
    return result;
  }

  // ---- SyncService -----------------------------------------------------------------------------

  getState(): SyncState {
    return this.state;
  }

  subscribe(listener: (state: SyncState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onProgressReplaced(listener: (progress: UserProgress) => void): () => void {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  }

  async setUser(userId: string | null): Promise<void> {
    await this.loadMeta();
    if (this.started && userId === this.userId) {
      if (userId && this.state.kind === 'pending') this.scheduleSync(0);
      return;
    }
    this.started = true;
    this.generation += 1;
    this.cancelTimer();
    this.reconciled = false;
    this.conflict = null;
    this.invalidRevision = null;
    this.failures = 0;
    this.userId = userId;

    if (userId === null) {
      // Signed out. The account's progress leaves this device, unless some of it hasn't reached the cloud yet.
      if (this.meta?.pending) return this.setState({ kind: 'signed-out-unsynced' });
      if (this.meta) await this.clearDevice();
      return this.setState({ kind: 'off' });
    }

    if (this.meta && this.meta.userId !== userId) {
      // Progress left by a different account. It must not be uploaded into this one.
      await this.clearDevice();
    }
    await this.enqueue(() => this.reconcile(this.generation));
  }

  async resolveConflict(choice: ConflictChoice): Promise<void> {
    await this.enqueue(async () => {
      const userId = this.userId;
      if (!userId) return;
      if (this.conflict) {
        const { cloud, revision } = this.conflict;
        this.conflict = null;
        if (choice === 'keep-cloud') {
          await this.adoptCloud(userId, cloud, revision);
          return;
        }
        if (choice === 'merge') {
          const merged = mergeProgress(await this.local.getProgress(), cloud);
          await this.local.replaceProgress({ ...merged, updatedAt: this.now().toISOString() });
          this.emitProgress(await this.local.getProgress());
        }
        await this.saveMeta({ userId, revision, pending: true });
        await this.push(this.generation);
        return;
      }
      if (this.invalidRevision !== null && choice === 'keep-device') {
        const revision = this.invalidRevision;
        this.invalidRevision = null;
        await this.saveMeta({ userId, revision, pending: true });
        this.setState({ kind: 'syncing' });
        await this.push(this.generation);
      }
    });
  }

  async flush(): Promise<boolean> {
    if (!this.userId) return true;
    this.cancelTimer();
    await this.enqueue(() => this.syncStep(this.generation));
    return this.state.kind === 'synced';
  }

  async forgetDevice(): Promise<void> {
    this.generation += 1;
    this.cancelTimer();
    this.userId = null;
    this.reconciled = false;
    this.conflict = null;
    this.invalidRevision = null;
    await this.enqueue(() => this.clearDevice());
    this.setState({ kind: 'off' });
  }

  async getCloudCopy(): Promise<CloudCopy | null> {
    return this.userId ? this.cloud.fetch(this.userId) : null;
  }

  /** Resolves when queued sync work is done (used by tests). */
  async idle(): Promise<void> {
    let current: Promise<unknown>;
    do {
      current = this.ops;
      await current;
    } while (current !== this.ops);
  }

  // ---- Internals -------------------------------------------------------------------------------

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.ops.then(task, task);
    this.ops = run.catch(() => undefined);
    return run;
  }

  private setState(state: SyncState): void {
    this.state = state;
    for (const listener of this.stateListeners) listener(state);
  }

  private emitProgress(progress: UserProgress): void {
    for (const listener of this.progressListeners) listener(progress);
  }

  private async loadMeta(): Promise<void> {
    if (this.metaLoaded) return;
    this.meta = (await this.store.get<SyncMeta>(META_KEY)) ?? null;
    this.metaLoaded = true;
  }

  private saveMeta(meta: SyncMeta | null): Promise<unknown> {
    this.meta = meta;
    this.metaWrite = this.metaWrite.then(() => (meta ? this.store.set(META_KEY, meta) : this.store.delete(META_KEY)));
    return this.metaWrite;
  }

  private async clearDevice(): Promise<void> {
    await this.local.clear();
    await this.saveMeta(null);
    this.emitProgress(await this.local.getProgress());
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
  }

  private scheduleSync(ms: number): void {
    this.cancelTimer();
    const generation = this.generation;
    this.timer = this.timers.set(() => {
      this.timer = null;
      void this.enqueue(() => this.syncStep(generation));
    }, ms);
  }

  private syncStep(generation: number): Promise<void> {
    return this.reconciled ? this.push(generation) : this.reconcile(generation);
  }

  private retryLater(generation: number, error: unknown): void {
    if (generation !== this.generation) return;
    this.failures += 1;
    const ms = Math.min(this.maxRetryMs, 2000 * 2 ** (this.failures - 1));
    const offline = error instanceof CloudError && error.kind === 'network';
    this.setState({
      kind: 'pending',
      retryAt: new Date(this.now().getTime() + ms).toISOString(),
      reason: offline ? 'offline' : 'error',
    });
    this.scheduleSync(ms);
  }

  private markSynced(): void {
    this.failures = 0;
    this.setState({ kind: 'synced', at: this.now().toISOString() });
  }

  private async adoptCloud(userId: string, cloud: UserProgress, revision: number): Promise<void> {
    await this.local.replaceProgress(cloud);
    await this.saveMeta({ userId, revision, pending: false });
    this.emitProgress(cloud);
    this.markSynced();
  }

  /** Compares this device with the cloud and decides what to do. Never uploads over cloud data it hasn't seen. */
  private async reconcile(generation: number): Promise<void> {
    const userId = this.userId;
    if (!userId || generation !== this.generation) return;
    if (this.state.kind !== 'pending') this.setState({ kind: 'syncing' });

    let row;
    try {
      row = await this.cloud.fetch(userId);
    } catch (error) {
      return this.retryLater(generation, error);
    }
    if (generation !== this.generation) return;

    const device = await this.local.getProgress();
    const meta = this.meta?.userId === userId ? this.meta : null;

    if (!row) {
      // Nothing in the cloud yet (new account, or the row was removed): upload this device's progress.
      this.reconciled = true;
      await this.saveMeta({ userId, revision: null, pending: true });
      return this.push(generation);
    }

    let cloud: UserProgress;
    try {
      cloud = parseProgress(row.data, row.schemaVersion, this.local.emptyProgress());
    } catch (error) {
      // Keep working locally; never overwrite a copy we can't read without asking.
      this.reconciled = true;
      if (error instanceof ProgressDataError && error.code === 'newer-schema') {
        return this.setState({ kind: 'blocked', reason: 'newer-schema' });
      }
      this.invalidRevision = row.revision;
      return this.setState({ kind: 'blocked', reason: 'invalid' });
    }

    this.reconciled = true;
    if (meta && meta.revision === row.revision) {
      // The cloud hasn't moved since this device last synced.
      return meta.pending ? this.push(generation) : this.markSynced();
    }
    if (sameProgress(device, cloud)) {
      await this.saveMeta({ userId, revision: row.revision, pending: false });
      return this.markSynced();
    }
    if (meta && meta.revision !== null && !meta.pending) {
      // Another device moved the cloud on and this one has nothing new: take the newer copy.
      return this.adoptCloud(userId, cloud, row.revision);
    }
    if (!meta || meta.revision === null) {
      // First sync of this account on this device.
      if (!hasProgress(device)) return this.adoptCloud(userId, cloud, row.revision);
      if (!hasProgress(cloud)) {
        await this.saveMeta({ userId, revision: row.revision, pending: true });
        return this.push(generation);
      }
    }
    // Both copies have changes of their own. Ask.
    this.conflict = { cloud, revision: row.revision };
    this.setState({ kind: 'conflict', device: summarizeProgress(device), cloud: summarizeProgress(cloud) });
  }

  /** Uploads this device's progress if it has changes the cloud doesn't. */
  private async push(generation: number): Promise<void> {
    const userId = this.userId;
    if (!userId || generation !== this.generation || !this.reconciled) return;
    if (this.conflict || this.state.kind === 'blocked') return;
    const meta = this.meta;
    if (!meta || meta.userId !== userId) return;
    if (!meta.pending) return this.markSynced();

    const writesBefore = this.writes;
    const progress = await this.local.getProgress();
    this.setState({ kind: 'syncing' });
    let revision: number | null;
    try {
      revision =
        meta.revision === null
          ? await this.cloud.insert(userId, PROGRESS_SCHEMA_VERSION, progress)
          : await this.cloud.update(userId, meta.revision, PROGRESS_SCHEMA_VERSION, progress);
    } catch (error) {
      if (error instanceof CloudError && error.kind === 'conflict') revision = null;
      else return this.retryLater(generation, error);
    }
    if (generation !== this.generation) return;
    if (revision === null) {
      // Another device wrote first. Look again; with changes on both sides the learner will be asked.
      this.reconciled = false;
      return this.reconcile(generation);
    }
    const changedMeanwhile = this.writes !== writesBefore;
    await this.saveMeta({ userId, revision, pending: changedMeanwhile });
    if (changedMeanwhile) {
      this.setState({ kind: 'pending', retryAt: null, reason: 'waiting' });
      this.scheduleSync(this.debounceMs);
    } else {
      this.markSynced();
    }
  }
}
