import type { ProgressSummary } from '../progress/schema';
import type { UserProgress } from '../types';

/**
 * State of the cloud copy of the signed-in learner's progress. Progress is always saved on the
 * device first; this describes whether the cloud has caught up.
 */
export type SyncState =
  /** Not signed in (or accounts are off): progress lives on this device only. */
  | { kind: 'off' }
  | { kind: 'syncing' }
  | { kind: 'synced'; at: string }
  /** Changes are saved on this device but not yet in the cloud; retries are scheduled. */
  | { kind: 'pending'; retryAt: string | null; reason: 'offline' | 'error' | 'waiting' }
  /** Both copies changed independently. Nothing is uploaded until the learner chooses. */
  | { kind: 'conflict'; device: ProgressSummary; cloud: ProgressSummary }
  /** The cloud copy can't be used. `newer-schema`: saved by a newer app, never overwritten. `invalid`: unreadable. */
  | { kind: 'blocked'; reason: 'newer-schema' | 'invalid' }
  /** Signed out while changes were still waiting to upload; they stay on this device until the same account signs in. */
  | { kind: 'signed-out-unsynced' };

export type ConflictChoice = 'merge' | 'keep-cloud' | 'keep-device';

export interface SyncService {
  getState(): SyncState;
  /** Listener for state changes. Returns an unsubscribe function. */
  subscribe(listener: (state: SyncState) => void): () => void;
  /** Called when sync replaced this device's progress (cloud pull, merge, sign-out), so the UI reloads it. */
  onProgressReplaced(listener: (progress: UserProgress) => void): () => void;
  /** Tells sync who is signed in. null = signed out: the account's progress is removed from this device once it is safely in the cloud. */
  setUser(userId: string | null): Promise<void>;
  /** Applies the learner's answer to a conflict (or, for an unreadable cloud copy, 'keep-device'). */
  resolveConflict(choice: ConflictChoice): Promise<void>;
  /** Uploads now if anything is waiting. Resolves true when the cloud has everything. */
  flush(): Promise<boolean>;
  /** Removes the signed-in account's progress from this device (used on sign-out, after the learner agreed). */
  forgetDevice(): Promise<void>;
  /** The account's cloud copy exactly as stored (for "download my data"); null when there is none or nobody is signed in. */
  getCloudCopy(): Promise<CloudCopy | null>;
}

export interface CloudCopy {
  revision: number;
  schemaVersion: unknown;
  data: unknown;
}
