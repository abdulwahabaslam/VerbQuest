/** Account access, independent of any provider. Implemented in src/data/supabase. */

export interface AuthUser {
  id: string;
  email: string | null;
  /** ISO time the account was created, when known. */
  createdAt?: string | null;
  /** What the learner agreed to at sign-up, as stored with the account. */
  consent?: SignUpRecord | null;
}

/** `recovery` means the user arrived from a password-reset link and should choose a new password. */
export type AuthChange = 'signed-in' | 'signed-out' | 'recovery' | 'updated';

/** Facts recorded with the account at sign-up (filled in by the consent step). */
export interface SignUpRecord {
  policyVersion?: string;
  policyAcceptedAt?: string;
  ageConfirmed?: boolean;
}

export interface SignUpResult {
  /** True when the account exists but the email address must be confirmed before signing in. */
  needsConfirmation: boolean;
}

export type AuthErrorCode =
  | 'invalid-credentials'
  | 'email-not-confirmed'
  | 'email-taken'
  | 'weak-password'
  | 'rate-limited'
  | 'session-expired'
  | 'network'
  | 'unknown';

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export interface AuthService {
  getUser(): Promise<AuthUser | null>;
  /** Calls `listener` whenever the session changes. Returns an unsubscribe function. */
  onChange(listener: (user: AuthUser | null, change: AuthChange) => void): () => void;
  signUp(email: string, password: string, record: SignUpRecord, confirmRedirect: string): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  /** Emails a reset link that returns to `redirectTo`. Resolves even if the address has no account. */
  requestPasswordReset(email: string, redirectTo: string): Promise<void>;
  /** Sets a new password for the signed-in (or recovering) user. */
  updatePassword(password: string): Promise<void>;
  /** Checks the signed-in user's password again before a destructive step. Throws invalid-credentials if wrong. */
  verifyPassword(password: string): Promise<void>;
  /**
   * Permanently deletes the signed-in user's account and synced progress. Done by a server-side step
   * (the browser has no permission to delete users). Does not sign out; the caller does that.
   */
  deleteAccount(): Promise<void>;
}

export const MIN_PASSWORD_LENGTH = 8;
