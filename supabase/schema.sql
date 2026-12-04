-- VerbQuest: cloud copy of each learner's progress.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run. Safe to run again.
--
-- One row per user. The browser only ever uses the anon key plus the user's own session, so
-- Row Level Security below is what keeps every learner to their own row.

create table if not exists public.progress (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  -- Bumped by every write. The app updates only "where revision = what I last saw", so two devices
  -- can't silently overwrite each other.
  revision       bigint      not null default 1 check (revision > 0),
  -- UserProgress schemaVersion of `data`. The app refuses to overwrite a newer one.
  schema_version integer     not null check (schema_version > 0),
  data           jsonb       not null check (jsonb_typeof(data) = 'object'),
  updated_at     timestamptz not null default now(),
  -- Progress is small (history is capped at 500 games); this stops the table being used as free storage.
  constraint progress_data_size check (pg_column_size(data) < 2000000)
);

-- Server-side guards: keep updated_at honest and never let a row go back to an older schema.
create or replace function public.progress_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id then
      raise exception 'user_id cannot change';
    end if;
    if new.schema_version < old.schema_version then
      raise exception 'progress was saved by a newer app version (schema %), refusing schema %',
        old.schema_version, new.schema_version;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists progress_before_write on public.progress;
create trigger progress_before_write
  before insert or update on public.progress
  for each row execute function public.progress_before_write();

-- Row Level Security: a user can read, insert, update and delete only the row where user_id = auth.uid().
alter table public.progress enable row level security;

revoke all on public.progress from anon;
revoke all on public.progress from authenticated;
grant select, insert, update, delete on public.progress to authenticated;

drop policy if exists "progress: read own row" on public.progress;
create policy "progress: read own row" on public.progress
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "progress: insert own row" on public.progress;
create policy "progress: insert own row" on public.progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "progress: update own row" on public.progress;
create policy "progress: update own row" on public.progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "progress: delete own row" on public.progress;
create policy "progress: delete own row" on public.progress
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Check after running (should list the four policies, all for role "authenticated"):
--   select policyname, cmd, roles from pg_policies where tablename = 'progress';
