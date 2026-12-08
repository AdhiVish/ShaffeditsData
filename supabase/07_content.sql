-- Step 7: the Content tab (ideation and copywriting) in the database, run by the Content Manager.
-- Run after 06_attendance.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
--
-- Everyone approved can READ content, so designers and editors see the ideas and copy they work from.
-- Only the Content Manager and full access (Founder, Developer) can add, edit, move or delete it.

create table if not exists public.content_entries (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('ideation', 'copy')),
  title text not null default '' check (length(title) <= 200),
  client text not null default '' check (length(client) <= 120),
  format text not null default '',
  platform text not null default '',
  author text not null default '' check (length(author) <= 80),
  publish_date date,
  status text not null default '',
  body text not null default '' check (length(body) <= 20000),
  links text[] not null default '{}',
  idea_id bigint references public.content_entries (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_kind_idx on public.content_entries (kind, publish_date);
create index if not exists content_idea_idx on public.content_entries (idea_id);

drop trigger if exists content_touch on public.content_entries;
create trigger content_touch before update on public.content_entries
  for each row execute function public.touch_updated_at();

-- Content Manager or full access.
create or replace function public.can_edit_content()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_owner() or coalesce(public.my_role() = 'Content Manager', false);
$$;
revoke all on function public.can_edit_content() from public;
grant execute on function public.can_edit_content() to authenticated;

alter table public.content_entries enable row level security;

drop policy if exists "content: read" on public.content_entries;
create policy "content: read" on public.content_entries for select to authenticated
  using (public.is_approved());
drop policy if exists "content: insert" on public.content_entries;
create policy "content: insert" on public.content_entries for insert to authenticated
  with check (public.can_edit_content());
drop policy if exists "content: update" on public.content_entries;
create policy "content: update" on public.content_entries for update to authenticated
  using (public.can_edit_content()) with check (public.can_edit_content());
drop policy if exists "content: delete" on public.content_entries;
create policy "content: delete" on public.content_entries for delete to authenticated
  using (public.can_edit_content());

revoke all on public.content_entries from anon;
grant select, insert, update, delete on public.content_entries to authenticated;

select 'content_entries' as table_name, relrowsecurity as rls_on from pg_class where relname = 'content_entries';
