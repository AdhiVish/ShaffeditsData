-- Step 6: attendance (Punch in / Punch out), status while working, and calendars.
-- Run after 05_activity.sql. Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again.
--
-- Each punch-in starts a row; punch-out closes it. Several per day are fine (e.g. lunch).
-- While punched in, people set a status: Working, In a meeting, Break, Lunch, Personal time.
-- Each status change is kept, so the day can be split into work and time away.
-- Anyone still punched in at 6:30 pm (India time) is punched out automatically at 18:30.
-- Times come from the database clock and days follow India time, so nobody can fake them.
-- Everyone sees their own attendance. Only owner accounts (owner_emails) see everyone's:
-- not even the Developer.

create table if not exists public.attendance (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  punch_in timestamptz not null default now(),
  punch_out timestamptz,
  check (punch_out is null or punch_out >= punch_in)
);
-- True when the app punched them out automatically at 6:30 pm because they forgot.
alter table public.attendance add column if not exists auto_out boolean not null default false;

create index if not exists attendance_user_day_idx on public.attendance (user_id, day desc);
create index if not exists attendance_day_idx on public.attendance (day desc);
-- At most one open punch per person.
create unique index if not exists attendance_one_open_idx on public.attendance (user_id) where punch_out is null;

alter table public.attendance enable row level security;

-- True only for the owner account(s), not for the Developer.
create or replace function public.is_true_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_owner and status = 'approved' from public.profiles where id = auth.uid()), false);
$$;
revoke all on function public.is_true_owner() from public;
grant execute on function public.is_true_owner() to authenticated;

drop policy if exists "attendance: own or owner" on public.attendance;
create policy "attendance: own or owner" on public.attendance
  for select to authenticated
  using (user_id = auth.uid() or public.is_true_owner());

-- The browser may only read. Punching goes through the functions below.
revoke all on public.attendance from anon, authenticated;
grant select on public.attendance to authenticated;

-- Status while punched in. One row per stretch of time in a status.
create table if not exists public.attendance_status (
  id bigint generated always as identity primary key,
  attendance_id bigint not null references public.attendance (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('Working', 'In a meeting', 'Break', 'Lunch', 'Personal time')),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists attendance_status_att_idx on public.attendance_status (attendance_id);
create index if not exists attendance_status_user_idx on public.attendance_status (user_id, started_at desc);
create unique index if not exists attendance_status_one_open_idx on public.attendance_status (user_id) where ended_at is null;

alter table public.attendance_status enable row level security;
drop policy if exists "status: own or owner" on public.attendance_status;
create policy "status: own or owner" on public.attendance_status
  for select to authenticated
  using (user_id = auth.uid() or public.is_true_owner());
revoke all on public.attendance_status from anon, authenticated;
grant select on public.attendance_status to authenticated;

-- Auto punch-out: closes every punch still open after 6:30 pm India time, at exactly 18:30.
-- Someone who punched in after 6:30 pm is closed at midnight instead. Safe to call any time.
create or replace function public.auto_punch_out()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  with due as (
    select id,
      case when punch_in < ((day + time '18:30') at time zone 'Asia/Kolkata')
        then ((day + time '18:30') at time zone 'Asia/Kolkata')
        else ((day + 1)::timestamp at time zone 'Asia/Kolkata') end as out_at
    from public.attendance
    where punch_out is null
      and ((punch_in < ((day + time '18:30') at time zone 'Asia/Kolkata') and now() >= ((day + time '18:30') at time zone 'Asia/Kolkata'))
        or now() >= ((day + 1)::timestamp at time zone 'Asia/Kolkata'))
  ), closed as (
    update public.attendance a set punch_out = due.out_at, auto_out = true
    from due where a.id = due.id
    returning a.id, a.punch_out
  ), st as (
    update public.attendance_status s set ended_at = greatest(s.started_at, closed.punch_out)
    from closed where s.attendance_id = closed.id and s.ended_at is null
    returning 1
  )
  select count(*) into n from closed;
  return n;
end;
$$;
revoke all on function public.auto_punch_out() from public;
grant execute on function public.auto_punch_out() to authenticated;

-- Punch in (starts as Working). Any forgotten punch is auto-closed first.
create or replace function public.punch_in()
returns public.attendance
language plpgsql
security definer
set search_path = public
as $$
declare r public.attendance;
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Not allowed'; end if;
  perform public.auto_punch_out();
  select * into r from public.attendance where user_id = auth.uid() and punch_out is null;
  if found then return r; end if;
  insert into public.attendance (user_id) values (auth.uid()) returning * into r;
  insert into public.attendance_status (attendance_id, user_id, status) values (r.id, auth.uid(), 'Working');
  return r;
end;
$$;

-- Change status while punched in.
create or replace function public.set_work_status(p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare a bigint;
begin
  select id into a from public.attendance where user_id = auth.uid() and punch_out is null;
  if a is null then raise exception 'Punch in first'; end if;
  if exists (select 1 from public.attendance_status where user_id = auth.uid() and ended_at is null and status = p_status) then return; end if;
  update public.attendance_status set ended_at = now() where user_id = auth.uid() and ended_at is null;
  insert into public.attendance_status (attendance_id, user_id, status) values (a, auth.uid(), p_status);
end;
$$;

-- Punch out.
create or replace function public.punch_out()
returns public.attendance
language plpgsql
security definer
set search_path = public
as $$
declare r public.attendance;
begin
  update public.attendance set punch_out = now()
  where user_id = auth.uid() and punch_out is null
  returning * into r;
  update public.attendance_status set ended_at = now() where user_id = auth.uid() and ended_at is null;
  return r;
end;
$$;

revoke all on function public.set_work_status(text) from public;
grant execute on function public.set_work_status(text) to authenticated;
revoke all on function public.punch_in() from public;
revoke all on function public.punch_out() from public;
grant execute on function public.punch_in() to authenticated;
grant execute on function public.punch_out() to authenticated;

-- Run the auto punch-out every 15 minutes on the server (pg_cron). If pg_cron is not
-- available the app still runs it whenever someone opens the app.
do $cron$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('auto-punch-out', '*/15 * * * *', 'select public.auto_punch_out()');
exception when others then
  raise notice 'pg_cron not available (%). The app will close forgotten punches when opened.', sqlerrm;
end
$cron$;

select relname as table_name, relrowsecurity as rls_on from pg_class where relname in ('attendance', 'attendance_status');
