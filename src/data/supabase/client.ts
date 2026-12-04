import type { AuthService } from '../../core/auth';

/** Public, browser-safe settings. Only the project URL and the anon (publishable) key belong here. */
export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

/** Returns a config only when both values are present, so a build without them stays local-only. */
export function readSupabaseConfig(env: Record<string, string | undefined>): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  return url && anonKey ? { url, anonKey } : null;
}

export interface SupabaseServices {
  auth: AuthService;
}

/** The only place that loads the Supabase library. It is fetched lazily, so local-only users never download it. */
export async function createSupabaseServices(config: SupabaseConfig): Promise<SupabaseServices> {
  const [{ createClient }, { SupabaseAuthService }] = await Promise.all([
    import('@supabase/supabase-js'),
    import('./SupabaseAuthService'),
  ]);
  const client = createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  return { auth: new SupabaseAuthService(client.auth) };
}
