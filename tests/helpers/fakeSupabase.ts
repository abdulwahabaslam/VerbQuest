import { PROGRESS_SCHEMA_VERSION, type UserProgress } from '../../src/core/types';
import type { SupabaseTableClient } from '../../src/data/supabase/SupabaseProgressStore';

// ---------------------------------------------------------------------------
// A fake Supabase client: an in-memory `progress` table behind the same query chain the real client uses.
// It applies the row-level rule (only the signed-in user's row), and can go offline or reject requests.
// ---------------------------------------------------------------------------

interface Row {
  user_id: string;
  revision: number;
  schema_version: number;
  data: unknown;
}

export class FakeSupabase {
  rows = new Map<string, Row>();
  /** auth.uid() for requests: the user whose session the client holds. */
  sessionUser: string | null = null;
  offline = false;
  failNext: { code: string; message: string; status: number } | null = null;
  requests: string[] = [];

  private respond<T>(method: string, run: () => { data: T | null; error?: { code: string; message: string } }) {
    this.requests.push(method);
    if (this.offline) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 });
    if (this.failNext) {
      const { status, ...error } = this.failNext;
      this.failNext = null;
      return Promise.resolve({ data: null, error, status });
    }
    const result = run();
    return Promise.resolve({ data: result.data, error: result.error ?? null, status: result.error ? 400 : 200 });
  }

  /** Row Level Security: a query only ever sees the session user's row. */
  private visible(userId: string): Row | undefined {
    return userId === this.sessionUser ? this.rows.get(userId) : undefined;
  }

  client(): SupabaseTableClient {
    return {
      from: () => ({
        select: () => ({
          eq: (_c: 'user_id', userId: string) => ({
            maybeSingle: () =>
              this.respond('select', () => {
                const row = this.visible(userId);
                return { data: row ? structuredClone({ revision: row.revision, schema_version: row.schema_version, data: row.data }) : null };
              }),
          }),
        }),
        insert: (row) => ({
          select: () => ({
            single: () =>
              this.respond('insert', () => {
                if (row.user_id !== this.sessionUser) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
                if (this.rows.has(row.user_id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
                this.rows.set(row.user_id, structuredClone(row));
                return { data: { revision: row.revision } };
              }),
          }),
        }),
        update: (values) => ({
          eq: (_c: 'user_id', userId: string) => ({
            eq: (_r: 'revision', expected: number) => ({
              select: () =>
                this.respond('update', () => {
                  const row = this.visible(userId);
                  if (!row || row.revision !== expected) return { data: [] };
                  Object.assign(row, structuredClone(values));
                  return { data: [{ revision: row.revision }] };
                }),
            }),
          }),
        }),
      }),
    };
  }

  /** What another device would do: write the row directly. */
  writeAsOtherDevice(userId: string, data: UserProgress, schemaVersion = PROGRESS_SCHEMA_VERSION) {
    const row = this.rows.get(userId);
    this.rows.set(userId, { user_id: userId, revision: (row?.revision ?? 0) + 1, schema_version: schemaVersion, data: structuredClone(data) });
  }

  cloudXp(userId: string) {
    return (this.rows.get(userId)?.data as UserProgress | undefined)?.xp;
  }
}

