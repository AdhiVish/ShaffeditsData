-- Step 41: Salary page. Team pay, and every month's income and expenses. hi@shaffedits.com ONLY:
-- nobody else can read or change any of it, including Adhi and other full-access accounts.
-- Run after 40_look_everywhere.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.

-- Safety check: stop at once if this is not the live Shaff-tracker project (cpotplthflijyiewjdii).
do $guard$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'tasks' and column_name = 'assignee_role') then
    raise exception 'WRONG SUPABASE PROJECT: this database is not the live Shaff tracker (it has no tasks.assignee_role). Nothing was changed. Open https://supabase.com/dashboard/project/cpotplthflijyiewjdii/sql/new and run this file there.';
  end if;
end
$guard$;

create or replace function public.can_see_salary()
returns boolean language sql stable security definer set search_path = public as $fn$
  select coalesce((select lower(u.email) = 'hi@shaffedits.com' and u.email_confirmed_at is not null and p.is_owner and p.status = 'approved'
    from auth.users u join public.profiles p on p.id = u.id where u.id = auth.uid()), false);
$fn$;
revoke all on function public.can_see_salary() from public, anon;
grant execute on function public.can_see_salary() to authenticated;

-- Everyone who is paid: team members (profile_id) and people without an account (freelancers, models).
create table if not exists public.salary_people (
  id bigint generated always as identity primary key,
  profile_id uuid unique references auth.users (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 160),
  kind text not null default 'Full-time'
    check (kind in ('Full-time', 'Part-time', 'Freelancer', 'Full-time intern', 'Part-time intern')),
  monthly_pay numeric(12, 2) check (monthly_pay is null or monthly_pay >= 0),
  start_month date check (start_month is null or extract(day from start_month) = 1),
  active boolean not null default true,
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per amount, in the month it belongs to. The name is kept in the row, so past months stay
-- as they were when pay changes or a person or client is removed.
create table if not exists public.money_entries (
  id bigint generated always as identity primary key,
  month date not null check (extract(day from month) = 1),
  kind text not null check (kind in ('income', 'expense')),
  category text not null check (length(trim(category)) between 1 and 80),
  label text not null check (length(trim(label)) between 1 and 200),
  amount numeric(12, 2) not null check (amount >= 0),
  person_id bigint references public.salary_people (id) on delete set null,
  client_id bigint references public.clients (id) on delete set null,
  -- The day it was paid or received; empty = still to pay or receive.
  paid_on date,
  -- Copied into the next month by "Fill in" (rent, subscriptions).
  repeats boolean not null default false,
  -- Set on rows "Fill in" adds, so a salary or retainer is never added twice to a month.
  source_key text check (source_key is null or length(source_key) <= 400),
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (month, source_key)
);
create index if not exists money_entries_person_idx on public.money_entries (person_id);
create index if not exists money_entries_client_idx on public.money_entries (client_id);

drop trigger if exists salary_people_touch on public.salary_people;
create trigger salary_people_touch before update on public.salary_people
  for each row execute function public.touch_updated_at();
drop trigger if exists money_entries_touch on public.money_entries;
create trigger money_entries_touch before update on public.money_entries
  for each row execute function public.touch_updated_at();

alter table public.salary_people enable row level security;
alter table public.money_entries enable row level security;
drop policy if exists "salary people: founder only" on public.salary_people;
create policy "salary people: founder only" on public.salary_people for all to authenticated
  using (public.can_see_salary()) with check (public.can_see_salary());
drop policy if exists "money entries: founder only" on public.money_entries;
create policy "money entries: founder only" on public.money_entries for all to authenticated
  using (public.can_see_salary()) with check (public.can_see_salary());

revoke all on public.salary_people, public.money_entries from anon, authenticated;
grant select, insert, update, delete on public.salary_people, public.money_entries to authenticated;
notify pgrst, 'reload schema';

-- Check: rls_on must be true for both, with 1 rule each.
select c.relname as table_name, c.relrowsecurity as rls_on,
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as rules
from pg_class c where c.relname in ('salary_people', 'money_entries') and c.relnamespace = 'public'::regnamespace;
