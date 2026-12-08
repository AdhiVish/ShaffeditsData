-- Step 5: sign-in / sign-out times for every member (Team > Activity).
-- Run after 04_roles_access.sql. Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again.
--
-- One row per visit: when someone signs in, while the tracker stays open, and when they
-- sign out. Times are set by the database clock, so nobody can fake them from the browser.
-- If someone closes the tab instead of signing out, "last seen" shows roughly when they left.
-- Founder and Developer see everyone's rows; everyone else sees only their own.

create table if not exists public.member_sessions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  device text not null default '' check (length(device) <= 40)
);

create index if not exists member_sessions_user_idx on public.member_sessions (user_id, started_at desc);
create index if not exists member_sessions_started_idx on public.member_sessions (started_at desc);

alter table public.member_sessions enable row level security;

drop policy if exists "sessions: read own or full access" on public.member_sessions;
create policy "sessions: read own or full access" on public.member_sessions
  for select to authenticated
  using (user_id = auth.uid() or public.is_owner());

-- The browser may only read. Rows change only through the three functions below.
revoke all on public.member_sessions from anon, authenticated;
grant select on public.member_sessions to authenticated;

-- Signed in: start a visit. Returns its id.
create or replace function public.session_start(p_device text default '')
returns bigint
language sql
security definer
set search_path = public
as $$
  insert into public.member_sessions (user_id, device)
  select auth.uid(), left(coalesce(p_device, ''), 40)
  where auth.uid() is not null and public.is_approved()
  returning id;
$$;

-- Still here (called every couple of minutes while the tracker is open).
create or replace function public.session_ping(p_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
  update public.member_sessions set last_seen_at = now()
  where id = p_id and user_id = auth.uid() and ended_at is null;
$$;

-- Signed out.
create or replace function public.session_end(p_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
  update public.member_sessions set last_seen_at = now(), ended_at = now()
  where id = p_id and user_id = auth.uid() and ended_at is null;
$$;

revoke all on function public.session_start(text) from public;
revoke all on function public.session_ping(bigint) from public;
revoke all on function public.session_end(bigint) from public;
grant execute on function public.session_start(text) to authenticated;
grant execute on function public.session_ping(bigint) to authenticated;
grant execute on function public.session_end(bigint) to authenticated;

select 'member_sessions' as table_name, relrowsecurity as rls_on
from pg_class where relname = 'member_sessions';
