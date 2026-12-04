/**
 * Reads and writes the signed-in user's row in the `progress` table (see supabase/schema.sql).
 * Row Level Security on the server limits every query to the row where user_id = auth.uid();
 * the user_id sent here only has to match it.
 *
 * Each write bumps `revision`, and updates only succeed against the revision this device last saw,
 * so two devices can never overwrite each other's changes unnoticed.
 */

export interface CloudProgressRow {
  revision: number;
  /** Untrusted until checked by parseProgress. */
  schemaVersion: unknown;
  data: unknown;
}

export type CloudErrorKind = 'network' | 'conflict' | 'denied' | 'unknown';

export class CloudError extends Error {
  constructor(
    readonly kind: CloudErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'CloudError';
  }
}

export interface CloudProgressStore {
  fetch(userId: string): Promise<CloudProgressRow | null>;
  /** Creates the row; returns its revision. Throws CloudError('conflict') if a row already exists. */
  insert(userId: string, schemaVersion: number, data: unknown): Promise<number>;
  /** Replaces the row if it is still at `expectedRevision`; returns the new revision, or null if it has moved on. */
  update(userId: string, expectedRevision: number, schemaVersion: number, data: unknown): Promise<number | null>;
}

// The slice of the Supabase client used here, kept structural so tests can supply a fake.
interface PgError {
  message: string;
  code?: string;
}
interface PgResponse<T> {
  data: T | null;
  error: PgError | null;
  status?: number;
}
interface DbRow {
  revision: number;
  schema_version: unknown;
  data: unknown;
}

export interface SupabaseTableClient {
  from(table: 'progress'): {
    select(columns: string): {
      eq(column: 'user_id', value: string): { maybeSingle(): PromiseLike<PgResponse<DbRow>> };
    };
    insert(row: { user_id: string; revision: number; schema_version: number; data: unknown }): {
      select(columns: 'revision'): { single(): PromiseLike<PgResponse<{ revision: number }>> };
    };
    update(values: { revision: number; schema_version: number; data: unknown }): {
      eq(column: 'user_id', value: string): {
        eq(column: 'revision', value: number): {
          select(columns: 'revision'): PromiseLike<PgResponse<{ revision: number }[]>>;
        };
      };
    };
  };
}

function toCloudError(error: PgError, status: number | undefined): CloudError {
  if (status === 0 || /fetch|network/i.test(error.message)) return new CloudError('network', 'Can’t reach the server.');
  if (error.code === '23505') return new CloudError('conflict', 'The cloud copy already exists.');
  if (error.code === '42501' || status === 401 || status === 403) return new CloudError('denied', 'The server refused access.');
  return new CloudError('unknown', error.message);
}

async function run<T>(query: () => PromiseLike<PgResponse<T>>): Promise<T | null> {
  let res: PgResponse<T>;
  try {
    res = await query();
  } catch {
    throw new CloudError('network', 'Can’t reach the server.');
  }
  if (res.error) throw toCloudError(res.error, res.status);
  return res.data;
}

export class SupabaseProgressStore implements CloudProgressStore {
  constructor(private readonly client: SupabaseTableClient) {}

  async fetch(userId: string): Promise<CloudProgressRow | null> {
    const row = await run(() => this.client.from('progress').select('revision, schema_version, data').eq('user_id', userId).maybeSingle());
    if (!row) return null;
    if (!Number.isInteger(row.revision)) throw new CloudError('unknown', 'Cloud row has no revision.');
    return { revision: row.revision, schemaVersion: row.schema_version, data: row.data };
  }

  async insert(userId: string, schemaVersion: number, data: unknown): Promise<number> {
    const row = await run(() =>
      this.client.from('progress').insert({ user_id: userId, revision: 1, schema_version: schemaVersion, data }).select('revision').single(),
    );
    return row?.revision ?? 1;
  }

  async update(userId: string, expectedRevision: number, schemaVersion: number, data: unknown): Promise<number | null> {
    const next = expectedRevision + 1;
    const rows = await run(() =>
      this.client
        .from('progress')
        .update({ revision: next, schema_version: schemaVersion, data })
        .eq('user_id', userId)
        .eq('revision', expectedRevision)
        .select('revision'),
    );
    return rows && rows.length ? (rows[0]?.revision ?? next) : null;
  }
}
