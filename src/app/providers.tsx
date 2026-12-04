import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthService } from '../core/auth';
import type { Repositories } from '../core/repositories';
import type { SyncService } from '../core/sync';
import type { UserProgress } from '../core/types';

/** Everything the UI needs from the outside world, wired up in main.tsx. */
export interface AppServices {
  repositories: Repositories;
  exportProgress(): Promise<string>;
  importProgress(json: string): Promise<void>;
  /** Present only when this build has account settings; otherwise the app is local-only. */
  auth?: AuthService | null;
  /** Cloud sync for signed-in learners; absent when the app is local-only. */
  sync?: SyncService | null;
}

const ServicesContext = createContext<AppServices | null>(null);

export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices must be used inside ServicesProvider');
  return services;
}

export function useRepositories(): Repositories {
  return useServices().repositories;
}

interface ProgressValue {
  progress: UserProgress;
  update(updater: (current: UserProgress) => UserProgress): Promise<void>;
  reload(): Promise<void>;
  reset(): Promise<void>;
}

const ProgressContext = createContext<ProgressValue | null>(null);

export function useProgress(): ProgressValue {
  const value = useContext(ProgressContext);
  if (!value) throw new Error('useProgress must be used inside ProgressProvider');
  return value;
}

export function ProgressProvider({ children }: { children: ReactNode }) {
  const { repositories, sync } = useServices();
  const [progress, setProgress] = useState<UserProgress | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(async () => {
    setProgress(await repositories.progress.getProgress());
  }, [repositories]);

  useEffect(() => {
    setError(null);
    reload().catch((e: unknown) => setError(e instanceof Error ? e : new Error(String(e))));
  }, [reload, attempt]);

  // Sync can replace progress (cloud copy, merge, sign-out); show the new data when it does.
  useEffect(() => sync?.onProgressReplaced((next) => setProgress(next)), [sync]);

  const update = useCallback(
    async (updater: (current: UserProgress) => UserProgress) => {
      setProgress(await repositories.progress.updateProgress(updater));
    },
    [repositories],
  );

  const reset = useCallback(async () => {
    setProgress(await repositories.progress.resetProgress());
  }, [repositories]);

  const theme = progress?.preferences.theme ?? 'system';
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches));
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  if (error) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <h1 className="text-2xl font-medium">Can't open your saved progress</h1>
        <p className="mt-3 text-muted">
          VerbQuest stores progress in your browser's IndexedDB, and it isn't available right now. Private
          browsing windows often block it. Open VerbQuest in a normal window, then try again.
        </p>
        <p className="mt-3 text-sm text-muted">Details: {error.message}</p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      </main>
    );
  }

  if (!progress) {
    return (
      <p role="status" className="p-8 text-muted">
        Loading your progress…
      </p>
    );
  }

  return (
    <ProgressContext.Provider value={{ progress, update, reload, reset }}>{children}</ProgressContext.Provider>
  );
}
