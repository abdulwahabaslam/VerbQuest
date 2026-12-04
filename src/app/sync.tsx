import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { CloudOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ProgressSummary } from '../core/progress';
import type { ConflictChoice, SyncService, SyncState } from '../core/sync';
import { useAuth } from './auth';
import { useServices } from './providers';

const OFF: SyncState = { kind: 'off' };
const noop = () => () => {};

export function useSyncState(): SyncState {
  const { sync } = useServices();
  return useSyncExternalStore(
    sync ? (listener) => sync.subscribe(listener) : noop,
    () => sync?.getState() ?? OFF,
  );
}

/** Tells sync who is signed in. Does nothing until the session is known, so a read error never signs anyone out. */
export function SyncBridge() {
  const auth = useAuth();
  const { sync } = useServices();
  const userId = auth.enabled && auth.ready && !auth.sessionError ? (auth.user?.id ?? null) : undefined;
  useEffect(() => {
    if (sync && userId !== undefined) void sync.setUser(userId);
  }, [sync, userId]);
  return null;
}

function Summary({ title, s }: { title: string; s: ProgressSummary }) {
  return (
    <div className="rounded-md border border-line p-3">
      <h3 className="text-sm font-medium">{title}</h3>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-sm tabular-nums text-muted">
        <dt>XP</dt>
        <dd className="text-ink">{s.xp}</dd>
        <dt>Games</dt>
        <dd className="text-ink">{s.gamesPlayed}</dd>
        <dt>Verbs practised</dt>
        <dd className="text-ink">{s.verbsPractised}</dd>
        <dt>Last played</dt>
        <dd className="text-ink">{s.lastPlayedAt ? new Date(s.lastPlayedAt).toLocaleDateString() : 'never'}</dd>
      </dl>
    </div>
  );
}

function Notice({ title, children, tone = 'signal' }: { title: string; children: ReactNode; tone?: 'signal' | 'warn' }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus here when the notice appears, so keyboard and screen reader users find the decision.
  useEffect(() => heading.current?.focus(), []);
  return (
    <section aria-labelledby="sync-notice" className={`card mb-6 p-5 ${tone === 'warn' ? 'border-warn/60' : 'border-signal/70'}`}>
      <h2 id="sync-notice" ref={heading} tabIndex={-1} className="text-xl font-medium outline-none">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ConflictNotice({ sync, state }: { sync: SyncService; state: Extract<SyncState, { kind: 'conflict' }> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = async (choice: ConflictChoice, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      await sync.resolveConflict(choice);
    } catch {
      setError('That didn\u2019t work. Your progress on this device is unchanged. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Notice title="Your account and this device have different progress">
      <p className="mt-2 max-w-prose text-muted">
        You practised on another device and here since they last matched. Choose what to keep. Nothing is uploaded
        until you do, and you can keep practising meanwhile.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Summary title="This device" s={state.device} />
        <Summary title="Your account" s={state.cloud} />
      </div>
      <p className="mt-4 max-w-prose text-sm text-muted">
        Combining keeps the higher XP, the best score per topic, the latest review of each verb, every achievement
        and the games from both.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => choose('merge')}>
          Combine both
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => choose('keep-cloud', 'Replace this device\u2019s progress with your account\u2019s copy?')}
        >
          Use my account's copy
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => choose('keep-device', 'Replace your account\u2019s copy with this device\u2019s progress?')}
        >
          Use this device's copy
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-warn">
          {error}
        </p>
      ) : null}
    </Notice>
  );
}

/** Decisions and problems the learner needs to know about. The small status indicator comes separately. */
export function SyncNotice() {
  const { sync } = useServices();
  const state = useSyncState();
  if (!sync) return null;

  if (state.kind === 'conflict') return <ConflictNotice sync={sync} state={state} />;
  if (state.kind === 'blocked' && state.reason === 'newer-schema') {
    return (
      <Notice title="Update VerbQuest to sync" tone="warn">
        <p className="mt-2 max-w-prose text-muted">
          Your account's progress was saved by a newer version of VerbQuest. Reload the page to get it. Until then,
          your progress is saved on this device only, and your account's copy is left untouched.
        </p>
        <button type="button" className="btn btn-primary mt-4" onClick={() => window.location.reload()}>
          Reload
        </button>
      </Notice>
    );
  }
  if (state.kind === 'blocked') {
    return (
      <Notice title="Your account's progress can't be read" tone="warn">
        <p className="mt-2 max-w-prose text-muted">
          The copy stored in your account is damaged. Your progress is saved on this device. You can replace the
          account copy with this device's progress.
        </p>
        <button
          type="button"
          className="btn mt-4"
          onClick={() => {
            if (window.confirm('Replace your account\u2019s copy with this device\u2019s progress?')) void sync.resolveConflict('keep-device');
          }}
        >
          Replace with this device's progress
        </button>
      </Notice>
    );
  }
  if (state.kind === 'signed-out-unsynced') {
    return (
      <Notice title="Some progress hasn't reached your account" tone="warn">
        <p className="mt-2 max-w-prose text-muted">
          You were signed out before your latest progress was uploaded. It's still on this device. Sign in again to
          save it to your account.
        </p>
        <Link to="/account/sign-in" className="btn btn-primary mt-4">
          Sign in
        </Link>
      </Notice>
    );
  }
  return null;
}

function statusText(state: SyncState): { text: string; retry: boolean } | null {
  switch (state.kind) {
    case 'pending':
      // 'waiting' is the short pause before an upload; showing it would flicker after every round.
      if (state.reason === 'offline') return { text: 'Not synced: you’re offline. Progress is saved on this device.', retry: true };
      if (state.reason === 'error') return { text: 'Not synced: the server didn’t respond. Retrying.', retry: true };
      return null;
    case 'conflict':
      return { text: 'Not synced: choose which progress to keep.', retry: false };
    case 'blocked':
      return { text: 'Not synced: see the message below.', retry: false };
    case 'signed-out-unsynced':
      return { text: 'Not synced: sign in to upload your latest progress.', retry: false };
    default:
      return null;
  }
}

/**
 * Small "not synced" indicator. The live region stays mounted so screen readers hear when syncing
 * stops or recovers; it is empty (and invisible) while everything is in the cloud.
 */
export function SyncStatus() {
  const { sync } = useServices();
  const state = useSyncState();
  const [trying, setTrying] = useState(false);
  if (!sync) return null;
  const status = statusText(state);
  return (
    <div role="status" aria-live="polite" className={status ? 'mb-4 flex justify-end' : 'sr-only'}>
      {status ? (
        <p className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-muted">
          <CloudOff size={16} aria-hidden className="text-warn" />
          <span>{status.text}</span>
          {status.retry ? (
            <button
              type="button"
              className="font-medium text-ink underline underline-offset-2"
              disabled={trying}
              onClick={() => {
                setTrying(true);
                void sync.flush().finally(() => setTrying(false));
              }}
            >
              {trying ? 'Trying…' : 'Try now'}
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
