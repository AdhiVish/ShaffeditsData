-- Step 2: shared tasks and task comments.
-- Run after 01_profiles.sql. Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again.
--
-- Who can do what (enforced here, not just in the app):
--   * Owner: sees, creates, edits, reassigns and deletes every task and comment.
--   * Approved members: see and edit only tasks assigned to them, can add tasks
--     for themselves, and cannot reassign a task to someone else.
--   * Comments: anyone who can see the task can read and add comments; you can
--     delete your own, the owner can delete any. Author name comes from the profile.
--   * Pending or rejected accounts see nothing.

-- Helpers ------------------------------------------------------------------------

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select status = 'approved' from public.profiles where id = auth.uid()), false);
$$;

revoke all on function public.is_approved() from public;
grant execute on function public.is_approved() to authenticated;

-- Tasks --------------------------------------------------------------------------

create table if not exists public.tasks (
  id bigint generated always as identity primary key,
  title text not null default '' check (length(title) <= 200),
  client text not null default '' check (length(client) <= 120),
  service text not null default 'Content'
    check (service in ('Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO')),
  owner_id uuid references public.profiles (id) on delete set null,   -- null = unassigned
  status text not null default 'To do'
    check (status in ('To do', 'In progress', 'In review', 'Approved', 'Shared with client')),
  cadence text not null default 'Weekly' check (cadence in ('Daily', 'Weekly', 'Monthly')),
  due date not null default (current_date + 3),
  done_on date,                                                        -- set when shared with client
  notes text not null default '' check (length(notes) <= 20000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tasks_owner_idx on public.tasks (owner_id);
create index if not exists tasks_due_idx on public.tasks (due);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();

alter table public.tasks enable row level security;

drop policy if exists "tasks: read" on public.tasks;
create policy "tasks: read" on public.tasks for select to authenticated
  using (public.is_owner() or (public.is_approved() and owner_id = auth.uid()));

drop policy if exists "tasks: insert" on public.tasks;
create policy "tasks: insert" on public.tasks for insert to authenticated
  with check (public.is_owner() or (public.is_approved() and owner_id = auth.uid()));

drop policy if exists "tasks: update" on public.tasks;
create policy "tasks: update" on public.tasks for update to authenticated
  using (public.is_owner() or (public.is_approved() and owner_id = auth.uid()))
  with check (public.is_owner() or (public.is_approved() and owner_id = auth.uid()));

drop policy if exists "tasks: delete" on public.tasks;
create policy "tasks: delete" on public.tasks for delete to authenticated
  using (public.is_owner() or (public.is_approved() and owner_id = auth.uid()));

grant select, insert, delete on public.tasks to authenticated;
-- Only these columns can be changed from the app.
revoke update on public.tasks from authenticated;
grant update (title, client, service, owner_id, status, cadence, due, done_on, notes) on public.tasks to authenticated;

-- Task comments ------------------------------------------------------------------

create table if not exists public.task_comments (
  id bigint generated always as identity primary key,
  task_id bigint not null references public.tasks (id) on delete cascade,
  parent_id bigint references public.task_comments (id) on delete cascade,  -- reply to
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  body text not null check (length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists task_comments_task_idx on public.task_comments (task_id);

-- Author is always the signed-in person; the name comes from their profile.
create or replace function public.comment_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();
  new.author_name := coalesce((select full_name from public.profiles where id = auth.uid()), '');
  return new;
end;
$$;

drop trigger if exists task_comments_author on public.task_comments;
create trigger task_comments_author before insert on public.task_comments
  for each row execute function public.comment_author();

alter table public.task_comments enable row level security;

-- You can see/add comments on tasks you can see (tasks policies apply inside the subquery).
drop policy if exists "comments: read" on public.task_comments;
create policy "comments: read" on public.task_comments for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));

drop policy if exists "comments: insert" on public.task_comments;
create policy "comments: insert" on public.task_comments for insert to authenticated
  with check (public.is_approved() and exists (select 1 from public.tasks t where t.id = task_id));

drop policy if exists "comments: delete" on public.task_comments;
create policy "comments: delete" on public.task_comments for delete to authenticated
  using (public.is_owner() or author_id = auth.uid());

grant select, insert, delete on public.task_comments to authenticated;

-- Check: both tables exist and have row level security on.
select relname as table_name, relrowsecurity as rls_on
from pg_class
where relnamespace = 'public'::regnamespace and relname in ('tasks', 'task_comments');
