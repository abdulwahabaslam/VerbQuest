import type { AuthService } from '../../core/auth';
import type { CloudProgressStore, SupabaseTableClient } from './SupabaseProgressStore';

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
  progressStore: CloudProgressStore;
}

/** The only place that loads the Supabase library. It is fetched lazily, so local-only users never download it. */
export async function createSupabaseServices(config: SupabaseConfig): Promise<SupabaseServices> {
  const [{ createClient }, { SupabaseAuthService }, { SupabaseProgressStore }] = await Promise.all([
    import('@supabase/supabase-js'),
    import('./SupabaseAuthService'),
    import('./SupabaseProgressStore'),
  ]);
  const client = createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  // The client's generated query types are too deep for a structural check; SupabaseTableClient lists
  // exactly the calls SupabaseProgressStore makes, and the repository tests exercise them with a fake.
  const table = client as unknown as SupabaseTableClient;
  return { auth: new SupabaseAuthService(client.auth), progressStore: new SupabaseProgressStore(table) };
}
