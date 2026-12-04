/**
 * POST /api/delete-account — permanently deletes the caller's VerbQuest account.
 *
 * Runs on Vercel (server side), never in the browser. The caller proves who they are with their own
 * Supabase access token (Authorization: Bearer <token>); this function checks it with Supabase, then
 * deletes the user's progress row and their auth user using the project's secret key.
 *
 * Server-only environment variables (set in Vercel, never prefixed VITE_):
 *   SUPABASE_SECRET_KEY  the project's secret key (Supabase → Project Settings → API Keys)
 *   SUPABASE_URL         optional; falls back to VITE_SUPABASE_URL
 *
 * No CORS headers are sent, so other sites can't call this from a browser, and the bearer token is
 * never attached automatically the way a cookie would be.
 */
import { createClient } from '@supabase/supabase-js';

export interface AccountAdmin {
  /** The user id the token belongs to; null if the token is invalid or expired. Throws if Supabase can't be reached. */
  userFromToken(token: string): Promise<string | null>;
  deleteProgress(userId: string): Promise<void>;
  deleteUser(userId: string): Promise<void>;
}

export function supabaseAdmin(url: string, secretKey: string): AccountAdmin {
  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return {
    async userFromToken(token) {
      const { data, error } = await admin.auth.getUser(token);
      if (error) {
        if (error.status === 401 || error.status === 403) return null;
        throw new Error(`token check failed (${error.status ?? 'no status'})`);
      }
      return data.user?.id ?? null;
    },
    async deleteProgress(userId) {
      const { error } = await admin.from('progress').delete().eq('user_id', userId);
      if (error) throw new Error(`progress delete failed (${error.code ?? 'no code'})`);
    },
    async deleteUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new Error(`user delete failed (${error.status ?? 'no status'})`);
    },
  };
}

function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
}

export async function handleDeleteAccount(request: Request, admin: AccountAdmin | null): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method-not-allowed' }, { allow: 'POST' });
  if (!admin) return json(500, { error: 'not-configured' });

  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '');
  if (!match?.[1]) return json(401, { error: 'missing-token' });

  let userId: string | null;
  try {
    userId = await admin.userFromToken(match[1]);
  } catch (error) {
    console.error('delete-account:', error instanceof Error ? error.message : 'token check failed');
    return json(502, { error: 'auth-unavailable' });
  }
  if (!userId) return json(401, { error: 'invalid-session' });

  try {
    // The row would also go with the user (on delete cascade); deleting it first makes that explicit.
    await admin.deleteProgress(userId);
    await admin.deleteUser(userId);
  } catch (error) {
    // Log no personal data, only what failed.
    console.error('delete-account:', error instanceof Error ? error.message : 'delete failed');
    return json(500, { error: 'delete-failed' });
  }
  return json(200, { deleted: true });
}

function adminFromEnv(): AccountAdmin | null {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  return url && secretKey ? supabaseAdmin(url, secretKey) : null;
}

export default {
  fetch(request: Request): Promise<Response> {
    return handleDeleteAccount(request, adminFromEnv());
  },
};
