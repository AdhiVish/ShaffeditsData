-- Step 25: content workflow, service stages, stage history and live updates.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again. Nothing is deleted.
--
-- 1. Stage history: every status change of a task or a content entry is kept (who, when, from, to).
--    The content editor shows it under "Stage history".
-- 2. Ideation ends at Finalized: old "Moved to copywriting" ideas become Finalized (the app already reads them this way).
--    Copywriting keeps To write, Writing, In review, Approved, Sent to client.
-- 3. Live updates: tasks and content changes reach every open tracker at once (Supabase Realtime).
-- 4. Service stages: tasks get a stage (e.g. Video: Editing) and a link to the copy a "Write copy" task is for.
--    New services: SEO, Google Ads, Animation, Technical graphics (old "Google Ads & SEO" tasks keep working).

-- Safety check: stop at once if this is not the live Shaff-tracker project (cpotplthflijyiewjdii).
do $guard$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'tasks' and column_name = 'assignee_role') then
    raise exception 'WRONG SUPABASE PROJECT: this database is not the live Shaff tracker (it has no tasks.assignee_role). Nothing was changed. Open https://supabase.com/dashboard/project/cpotplthflijyiewjdii/sql/new and run this file there.';
  end if;
end
$guard$;

/* ---------- 1. Stage history ---------- */

create table if not exists public.status_history (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('task', 'content')),
  item_id bigint not null,
  from_status text,
  to_status text not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists status_history_item_idx on public.status_history (kind, item_id, changed_at);

alter table public.status_history enable row level security;
-- Anyone approved can read the history of what they can see; rows are only written by the triggers below.
drop policy if exists "history: read" on public.status_history;
create policy "history: read" on public.status_history for select to authenticated using (public.is_approved());
revoke all on public.status_history from anon, authenticated;
grant select on public.status_history to authenticated;

create or replace function public.log_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.status_history (kind, item_id, from_status, to_status, changed_by)
    values (case when tg_table_name = 'tasks' then 'task' else 'content' end, new.id,
            case when tg_op = 'INSERT' then null else old.status end, new.status, auth.uid());
  end if;
  return null;
end $$;
revoke all on function public.log_status() from public, authenticated;

drop trigger if exists tasks_log_status on public.tasks;
create trigger tasks_log_status after insert or update of status on public.tasks
  for each row execute function public.log_status();
drop trigger if exists content_log_status on public.content_entries;
create trigger content_log_status after insert or update of status on public.content_entries
  for each row execute function public.log_status();

/* ---------- 2. New status names (existing rows) ---------- */

update public.content_entries set status = 'Finalized' where kind = 'ideation' and status = 'Moved to copywriting';
update public.content_entries set status = 'Brainstorm' where kind = 'ideation' and coalesce(status, '') = '';
update public.content_entries set status = 'To write' where kind = 'copy' and coalesce(status, '') = '';

/* ---------- 3. Live updates ---------- */

do $rt$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks') then
      alter publication supabase_realtime add table public.tasks;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'content_entries') then
      alter publication supabase_realtime add table public.content_entries;
    end if;
  end if;
end
$rt$;

/* ---------- 4. Service stages and new services ---------- */

alter table public.tasks add column if not exists stage text;
alter table public.tasks add column if not exists content_id bigint references public.content_entries (id) on delete set null;
create index if not exists tasks_content_idx on public.tasks (content_id);
grant update (stage, content_id) on public.tasks to authenticated;

alter table public.tasks drop constraint if exists tasks_service_check;
alter table public.tasks add constraint tasks_service_check check (service in (
  'Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO',
  'SEO', 'Google Ads', 'Animation', 'Technical graphics'));

-- Link existing "Write copy" tasks to their copy (same idea title and client).
update public.tasks t set content_id = cp.id
from public.content_entries idea
join public.content_entries cp on cp.kind = 'copy' and cp.idea_id = idea.id
where t.content_id is null and t.service = 'Content'
  and t.title = 'Write copy: ' || coalesce(nullif(idea.title, ''), 'Untitled idea')
  and idea.kind = 'ideation' and coalesce(idea.client, '') = coalesce(t.client, '');

-- Check: live_tables should list content_entries and tasks; has_stage should be true.
select (select string_agg(tablename, ', ' order by tablename) from pg_publication_tables
        where pubname = 'supabase_realtime' and tablename in ('tasks', 'content_entries')) as live_tables,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'stage') as has_stage;
