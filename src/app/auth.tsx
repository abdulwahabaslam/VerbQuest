import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthService, AuthUser } from '../core/auth';

export type AuthValue =
  | { enabled: false }
  | {
      enabled: true;
      service: AuthService;
      /** False until the stored session has been checked. */
      ready: boolean;
      user: AuthUser | null;
      /** The user followed a password-reset link and should set a new password. */
      recovering: boolean;
      /** The stored session couldn't be read. Treat the user as unknown, not as signed out. */
      sessionError: boolean;
      clearRecovery(): void;
    };

const AuthContext = createContext<AuthValue>({ enabled: false });

export function useAuth(): AuthValue {
  return useContext(AuthContext);
}

/** Without a service (no Supabase settings in this build) accounts are switched off and the app is local-only. */
export function AuthProvider({ service, children }: { service: AuthService | null | undefined; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [sessionError, setSessionError] = useState(false);

  useEffect(() => {
    if (!service) return;
    let live = true;
    const unsubscribe = service.onChange((next, change) => {
      if (!live) return;
      setUser(next);
      setSessionError(false);
      if (change === 'recovery') setRecovering(true);
      if (change === 'signed-out') setRecovering(false);
    });
    service
      .getUser()
      .then((u) => live && setUser(u))
      .catch(() => live && setSessionError(true))
      .finally(() => live && setReady(true));
    return () => {
      live = false;
      unsubscribe();
    };
  }, [service]);

  const value: AuthValue = service
    ? { enabled: true, service, ready, user, recovering, sessionError, clearRecovery: () => setRecovering(false) }
    : { enabled: false };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
