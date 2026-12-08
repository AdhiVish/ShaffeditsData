-- Step 9: Google Calendar sync and meetings.
-- Run after 08_leave.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
--
-- Each teammate connects their own @shaffedits.com Google Calendar once. Their Google
-- permission (refresh token) is kept in google_tokens, which the browser can never read:
-- only the "gcal" server function (supabase/functions/gcal) uses it.

-- 1. Google permission per person (server-only) ---------------------------------------
create table if not exists public.google_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  google_email text not null default '',
  refresh_token text not null,
  connected_at timestamptz not null default now()
);
alter table public.google_tokens enable row level security;
revoke all on public.google_tokens from anon, authenticated;   -- no policies: browser has no access

-- Is my calendar connected? (and to which Google account)
create or replace function public.my_calendar()
returns table (connected boolean, google_email text)
language sql
stable
security definer
set search_path = public
as $$
  select true, g.google_email from public.google_tokens g where g.user_id = auth.uid()
  union all
  select false, '' where not exists (select 1 from public.google_tokens where user_id = auth.uid())
$$;
revoke all on function public.my_calendar() from public;
grant execute on function public.my_calendar() to authenticated;

-- Who on the team has connected (names only), so assigners know who will get calendar events.
create or replace function public.calendar_connected_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select user_id from public.google_tokens where public.is_approved();
$$;
revoke all on function public.calendar_connected_ids() from public;
grant execute on function public.calendar_connected_ids() to authenticated;

-- 2. Which Google event belongs to which task / meeting / leave (server-only) ---------
create table if not exists public.calendar_events (
  source text not null check (source in ('task', 'meeting', 'leave')),
  source_id bigint not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id text not null,
  meet_link text not null default '',
  updated_at timestamptz not null default now(),
  primary key (source, source_id, user_id)
);
alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from anon, authenticated;

-- 3. Tasks get an optional time and a reminder ------------------------------------------
alter table public.tasks add column if not exists due_time time;
alter table public.tasks add column if not exists reminder_minutes integer not null default 30
  check (reminder_minutes in (0, 10, 30, 60, 120, 1440));
grant update (due_time, reminder_minutes) on public.tasks to authenticated;

-- 4. Meetings ------------------------------------------------------------------------
create table if not exists public.meetings (
  id bigint generated always as identity primary key,
  title text not null check (length(trim(title)) between 1 and 200),
  agenda text not null default '' check (length(agenda) <= 5000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  attendees uuid[] not null default '{}',
  with_meet boolean not null default true,
  meet_link text not null default '',
  reminder_minutes integer not null default 10 check (reminder_minutes in (0, 10, 30, 60, 120, 1440)),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '12 hours')
);
create index if not exists meetings_start_idx on public.meetings (starts_at);

alter table public.meetings enable row level security;
-- See a meeting if you are invited, you set it up, or you have full access.
drop policy if exists "meetings: read" on public.meetings;
create policy "meetings: read" on public.meetings for select to authenticated
  using (public.is_approved() and (auth.uid() = any (attendees) or created_by = auth.uid() or public.is_owner()));
-- The Founder, Developer and Content Manager set up meetings.
drop policy if exists "meetings: insert" on public.meetings;
create policy "meetings: insert" on public.meetings for insert to authenticated
  with check (public.can_assign());
drop policy if exists "meetings: update" on public.meetings;
create policy "meetings: update" on public.meetings for update to authenticated
  using (created_by = auth.uid() or public.is_owner()) with check (created_by = auth.uid() or public.is_owner());
drop policy if exists "meetings: delete" on public.meetings;
create policy "meetings: delete" on public.meetings for delete to authenticated
  using (created_by = auth.uid() or public.is_owner());

revoke all on public.meetings from anon;
grant select, insert, delete on public.meetings to authenticated;
revoke update on public.meetings from authenticated;
grant update (title, agenda, starts_at, ends_at, attendees, with_meet, reminder_minutes) on public.meetings to authenticated;

-- The creator is always the signed-in person.
create or replace function public.meeting_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.meet_link := ''; end if;
  return new;
end;
$$;
drop trigger if exists meetings_guard on public.meetings;
create trigger meetings_guard before insert on public.meetings
  for each row execute function public.meeting_guard();

-- The server function (service role) needs these explicitly on newer projects.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.google_tokens, public.calendar_events, public.meetings to service_role;
grant select on public.tasks, public.leave_requests, public.profiles to service_role;

select relname as table_name, relrowsecurity as rls_on from pg_class
where relname in ('google_tokens', 'calendar_events', 'meetings') order by relname;
