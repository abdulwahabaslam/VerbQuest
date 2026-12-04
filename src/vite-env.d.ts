/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://<ref>.supabase.co. Public. */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase anon (publishable) key. Public by design; access is limited by Row Level Security. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
