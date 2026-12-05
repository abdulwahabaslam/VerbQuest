import {
  AuthError,
  type AuthChange,
  type AuthErrorCode,
  type AuthService,
  type AuthUser,
  type SignUpRecord,
  type SignUpResult,
} from '../../core/auth';

/**
 * The slice of `supabase.auth` this app uses. Kept structural so tests can pass a fake
 * and nothing outside src/data needs the Supabase types.
 */
interface SupaUser {
  id: string;
  email?: string | null;
  identities?: unknown[] | null;
  created_at?: string;
  user_metadata?: Record<string, unknown> | null;
}
interface SupaSession {
  user: SupaUser;
  access_token?: string;
}
interface SupaError {
  message: string;
  code?: string;
  status?: number;
  name?: string;
}
type Result<T> = Promise<{ data: T; error: SupaError | null }>;

export interface SupabaseAuthLike {
  getSession(): Result<{ session: SupaSession | null }>;
  onAuthStateChange(cb: (event: string, session: SupaSession | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
  signUp(input: {
    email: string;
    password: string;
    options?: { emailRedirectTo?: string; data?: Record<string, unknown> };
  }): Result<{ user: SupaUser | null; session: SupaSession | null }>;
  signInWithPassword(input: { email: string; password: string }): Result<{ user: SupaUser | null; session: SupaSession | null }>;
  signOut(options?: { scope?: 'global' | 'local' | 'others' }): Promise<{ error: SupaError | null }>;
  resetPasswordForEmail(email: string, options?: { redirectTo?: string }): Result<unknown>;
  updateUser(input: { password: string }): Result<{ user: SupaUser | null }>;
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

function toUser(u: SupaUser): AuthUser {
  const m = u.user_metadata ?? {};
  const consent: SignUpRecord = {
    policyVersion: str(m.policy_version),
    policyAcceptedAt: str(m.policy_accepted_at),
    ageConfirmed: typeof m.age_confirmed === 'boolean' ? m.age_confirmed : undefined,
  };
  const hasConsent = Object.values(consent).some((v) => v !== undefined);
  return { id: u.id, email: u.email ?? null, createdAt: u.created_at ?? null, consent: hasConsent ? consent : null };
}

export interface SupabaseAuthOptions {
  /** Server-side endpoint that deletes the account (see api/delete-account.ts). */
  deleteEndpoint?: string;
  fetch?: typeof fetch;
}

const MESSAGES: Record<AuthErrorCode, string> = {
  'invalid-credentials': 'That email and password don\u2019t match an account.',
  'email-not-confirmed': 'Confirm your email address first. Check your inbox for the link we sent.',
  'email-taken': 'An account with this email already exists. Try signing in instead.',
  'weak-password': 'Choose a longer password that is harder to guess.',
  'rate-limited': 'Too many attempts. Wait a few minutes and try again.',
  'session-expired': 'Your session has ended. Sign in again and retry.',
  network: 'Can\u2019t reach the account server. Check your connection and try again.',
  unknown: 'Something went wrong. Try again in a moment.',
};

export function toAuthError(error: SupaError): AuthError {
  const code: AuthErrorCode = (() => {
    switch (error.code) {
      case 'invalid_credentials':
        return 'invalid-credentials';
      case 'email_not_confirmed':
        return 'email-not-confirmed';
      case 'user_already_exists':
      case 'email_exists':
        return 'email-taken';
      case 'weak_password':
        return 'weak-password';
      case 'over_request_rate_limit':
      case 'over_email_send_rate_limit':
        return 'rate-limited';
    }
    if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'network';
    if (error.status === 429) return 'rate-limited';
    return 'unknown';
  })();
  return new AuthError(code, MESSAGES[code]);
}

/** Network failures throw TypeError before Supabase can wrap them. */
async function call<T>(run: () => Promise<{ data: T; error: SupaError | null }>): Promise<T> {
  let res: { data: T; error: SupaError | null };
  try {
    res = await run();
  } catch {
    throw new AuthError('network', MESSAGES.network);
  }
  if (res.error) throw toAuthError(res.error);
  return res.data;
}

const CHANGES: Record<string, AuthChange> = {
  SIGNED_IN: 'signed-in',
  SIGNED_OUT: 'signed-out',
  PASSWORD_RECOVERY: 'recovery',
  USER_UPDATED: 'updated',
};

export class SupabaseAuthService implements AuthService {
  private readonly deleteEndpoint: string;
  private readonly fetchFn: typeof fetch;

  constructor(
    private readonly auth: SupabaseAuthLike,
    options: SupabaseAuthOptions = {},
  ) {
    this.deleteEndpoint = options.deleteEndpoint ?? '/api/delete-account';
    this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
  }

  async getUser(): Promise<AuthUser | null> {
    const { session } = await call(() => this.auth.getSession());
    return session ? toUser(session.user) : null;
  }

  onChange(listener: (user: AuthUser | null, change: AuthChange) => void): () => void {
    const { data } = this.auth.onAuthStateChange((event, session) => {
      const change = CHANGES[event];
      // Token refreshes and the initial session don't change who is signed in.
      if (change) listener(session ? toUser(session.user) : null, change);
    });
    return () => data.subscription.unsubscribe();
  }

  async signUp(email: string, password: string, record: SignUpRecord, confirmRedirect: string): Promise<SignUpResult> {
    const data = await call(() =>
      this.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: confirmRedirect,
          data: {
            policy_version: record.policyVersion ?? null,
            policy_accepted_at: record.policyAcceptedAt ?? null,
            age_confirmed: record.ageConfirmed ?? null,
          },
        },
      }),
    );
    // With confirmation on, Supabase hides whether the address was already registered
    // (no session either way), so both cases tell the user to check their inbox.
    return { needsConfirmation: data.session === null };
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    const data = await call(() => this.auth.signInWithPassword({ email: email.trim(), password }));
    if (!data.user) throw new AuthError('unknown', MESSAGES.unknown);
    return toUser(data.user);
  }

  async signOut(): Promise<void> {
    // 'local' ends this device's session without a network round trip, so signing out works offline.
    await call(async () => ({ data: null, error: (await this.auth.signOut({ scope: 'local' })).error }));
  }

  async requestPasswordReset(email: string, redirectTo: string): Promise<void> {
    await call(() => this.auth.resetPasswordForEmail(email.trim(), { redirectTo }));
  }

  async updatePassword(password: string): Promise<void> {
    await call(() => this.auth.updateUser({ password }));
  }

  async verifyPassword(password: string): Promise<void> {
    const { session } = await call(() => this.auth.getSession());
    const email = session?.user.email;
    if (!email) throw new AuthError('session-expired', MESSAGES['session-expired']);
    await call(() => this.auth.signInWithPassword({ email, password }));
  }

  async deleteAccount(): Promise<void> {
    const { session } = await call(() => this.auth.getSession());
    if (!session?.access_token) throw new AuthError('session-expired', MESSAGES['session-expired']);
    let response: Response;
    try {
      // The user's own access token proves who is asking; the server holds the only key that can delete users.
      response = await this.fetchFn(this.deleteEndpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
    } catch {
      throw new AuthError('network', MESSAGES.network);
    }
    if (response.ok) return;
    if (response.status === 401) throw new AuthError('session-expired', MESSAGES['session-expired']);
    if (response.status === 429) throw new AuthError('rate-limited', MESSAGES['rate-limited']);
    throw new AuthError('unknown', 'Your account couldn’t be deleted. Try again in a few minutes, or write to us if it keeps failing.');
  }
}
