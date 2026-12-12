-- Step 11: client content calendars. OWNER ONLY: hi@shaffedits.com.
-- Run after 07_content.sql (it reuses touch_updated_at). Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again, and safe to run over the earlier version of this file (it replaces those rules).
--
-- Who can use it (enforced here, in the database, not just hidden in the app):
--   * Only the signed-in account hi@shaffedits.com can read, create, edit or delete calendars and posts.
--     The check reads the email from auth.users AND from the sign-in token, needs a confirmed email
--     and an approved owner profile. Other Founders, the Developer, the Content Manager, every other
--     member and anyone not signed in get no rows and cannot change anything.
--   * Clients have no account. If (and only if) the owner switches on "Share with client" for one
--     calendar, shared_calendar(token) returns that calendar's client-facing fields (no ids, no
--     reel dates, no staff details). Sharing is off by default and "Stop sharing" cuts it off.
--
-- Layout: 3, 6, 9 or 12 months (the owner picks, and can change it later) x 4 weeks, 5 posts a week
-- to start (Reel, Static, Reel, Carousel, Stories);
-- the owner can add up to 10 posts in a week and delete any post.

-- 1. Who is the calendar owner ------------------------------------------------------------

create or replace function public.is_calendar_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select lower(u.email) = 'hi@shaffedits.com'
       and u.email_confirmed_at is not null
       and lower(coalesce(auth.jwt() ->> 'email', '')) = 'hi@shaffedits.com'
       and p.status = 'approved'
       and p.is_owner
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = auth.uid()
  ), false);
$$;
revoke all on function public.is_calendar_owner() from public, anon;
grant execute on function public.is_calendar_owner() to authenticated;

-- 2. Tables ----------------------------------------------------------------------------------

create table if not exists public.client_calendars (
  id bigint generated always as identity primary key,
  client_name text not null check (length(trim(client_name)) between 1 and 120),
  start_month date not null check (extract(day from start_month) = 1),
  share_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  share_enabled boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.calendar_items (
  id bigint generated always as identity primary key,
  calendar_id bigint not null references public.client_calendars (id) on delete cascade,
  month_no int not null,
  week_no int not null check (week_no between 1 and 4),
  slot int not null,
  content_type text not null check (content_type in ('Reel', 'Static', 'Carousel', 'Stories')),
  title text not null default '' check (length(title) <= 200),
  post_date date,
  notes text not null default '' check (length(notes) <= 2000),
  status text not null default 'Planned'
    check (status in ('Planned', 'In progress', 'Ready for review', 'Approved', 'Posted')),
  updated_at timestamptz not null default now(),
  unique (calendar_id, month_no, week_no, slot)
);

-- Reel date (shoot / edit day, internal) and the post caption. Added here so an earlier install gets them too.
alter table public.calendar_items add column if not exists reel_date date;
alter table public.calendar_items add column if not exists caption text not null default '';
alter table public.calendar_items drop constraint if exists calendar_items_caption_check;
alter table public.calendar_items add constraint calendar_items_caption_check check (length(caption) <= 2200);
-- Calendar length: 3, 6, 9 or 12 months (was always 3). Changed only through set_calendar_months().
alter table public.client_calendars add column if not exists months int not null default 3;
alter table public.client_calendars drop constraint if exists client_calendars_months_check;
alter table public.client_calendars add constraint client_calendars_months_check check (months in (3, 6, 9, 12));
alter table public.calendar_items drop constraint if exists calendar_items_month_no_check;
alter table public.calendar_items add constraint calendar_items_month_no_check check (month_no between 1 and 12);
-- Up to 10 posts in a week (was 5).
alter table public.calendar_items drop constraint if exists calendar_items_slot_check;
alter table public.calendar_items add constraint calendar_items_slot_check check (slot between 1 and 10);

create index if not exists calendar_items_post_date_idx on public.calendar_items (calendar_id, post_date);

drop trigger if exists client_calendars_touch on public.client_calendars;
create trigger client_calendars_touch before update on public.client_calendars
  for each row execute function public.touch_updated_at();
drop trigger if exists calendar_items_touch on public.calendar_items;
create trigger calendar_items_touch before update on public.calendar_items
  for each row execute function public.touch_updated_at();

-- 3. Row Level Security: owner only --------------------------------------------------------

alter table public.client_calendars enable row level security;
alter table public.calendar_items enable row level security;

-- Rules from the earlier version of this file (all approved members could read; Content Manager could edit).
drop policy if exists "calendars: read" on public.client_calendars;
drop policy if exists "calendars: update" on public.client_calendars;
drop policy if exists "calendars: delete" on public.client_calendars;
drop policy if exists "calendar items: read" on public.calendar_items;
drop policy if exists "calendar items: insert" on public.calendar_items;
drop policy if exists "calendar items: update" on public.calendar_items;

drop policy if exists "calendars: owner only" on public.client_calendars;
create policy "calendars: owner only" on public.client_calendars for all to authenticated
  using (public.is_calendar_owner()) with check (public.is_calendar_owner());
drop policy if exists "calendar items: owner only" on public.calendar_items;
create policy "calendar items: owner only" on public.calendar_items for all to authenticated
  using (public.is_calendar_owner()) with check (public.is_calendar_owner());

revoke all on public.client_calendars, public.calendar_items from anon, authenticated;
-- New calendars come only from create_client_calendar(); the link token only from new_calendar_link().
grant select, delete on public.client_calendars to authenticated;
grant update (client_name, start_month, share_enabled) on public.client_calendars to authenticated;
grant select, insert, update, delete on public.calendar_items to authenticated;

-- 4. Functions ---------------------------------------------------------------------------------

-- New calendar with the weekly plan (Reel, Static, Reel, Carousel, Stories) in every week of every month.
-- The earlier two-argument version is replaced (keeping both would make the call ambiguous).
drop function if exists public.create_client_calendar(text, date);
create or replace function public.create_client_calendar(p_client text, p_start date, p_months int default 3)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare new_id bigint;
begin
  if not public.is_calendar_owner() then raise exception 'Not allowed'; end if;
  if p_months is null or p_months not in (3, 6, 9, 12) then raise exception 'Length must be 3, 6, 9 or 12 months'; end if;
  insert into public.client_calendars (client_name, start_month, months)
  values (trim(p_client), date_trunc('month', p_start)::date, p_months)
  returning id into new_id;
  insert into public.calendar_items (calendar_id, month_no, week_no, slot, content_type)
  select new_id, m, w, s, (array['Reel', 'Static', 'Reel', 'Carousel', 'Stories'])[s]
  from generate_series(1, p_months) m, generate_series(1, 4) w, generate_series(1, 5) s;
  return new_id;
end;
$$;
revoke all on function public.create_client_calendar(text, date, int) from public, anon;
grant execute on function public.create_client_calendar(text, date, int) to authenticated;

-- Change a calendar's length. Longer: the new months get the weekly plan. Shorter: posts in the
-- months that drop off are deleted (the app asks first).
create or replace function public.set_calendar_months(p_id bigint, p_months int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_calendar_owner() then raise exception 'Not allowed'; end if;
  if p_months is null or p_months not in (3, 6, 9, 12) then raise exception 'Length must be 3, 6, 9 or 12 months'; end if;
  update public.client_calendars set months = p_months where id = p_id;
  if not found then raise exception 'Calendar not found'; end if;
  delete from public.calendar_items where calendar_id = p_id and month_no > p_months;
  insert into public.calendar_items (calendar_id, month_no, week_no, slot, content_type)
  select p_id, m, w, s, (array['Reel', 'Static', 'Reel', 'Carousel', 'Stories'])[s]
  from generate_series(1, p_months) m, generate_series(1, 4) w, generate_series(1, 5) s
  where not exists (select 1 from public.calendar_items i where i.calendar_id = p_id and i.month_no = m)
  on conflict (calendar_id, month_no, week_no, slot) do nothing;
end;
$$;
revoke all on function public.set_calendar_months(bigint, int) from public, anon;
grant execute on function public.set_calendar_months(bigint, int) to authenticated;

-- Replace a calendar's client link; the old one stops working at once.
create or replace function public.new_calendar_link(p_id bigint)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare t text := replace(gen_random_uuid()::text, '-', '');
begin
  if not public.is_calendar_owner() then raise exception 'Not allowed'; end if;
  update public.client_calendars set share_token = t where id = p_id;
  if not found then raise exception 'Calendar not found'; end if;
  return t;
end;
$$;
revoke all on function public.new_calendar_link(bigint) from public, anon;
grant execute on function public.new_calendar_link(bigint) to authenticated;

-- What a client sees through a shared link: no ids, no reel dates, no staff details.
-- Null when the link is wrong or the owner has not switched sharing on.
create or replace function public.shared_calendar(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'client_name', c.client_name,
    'start_month', c.start_month,
    'months', c.months,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month_no', i.month_no, 'week_no', i.week_no, 'slot', i.slot, 'content_type', i.content_type,
        'title', i.title, 'post_date', i.post_date, 'caption', i.caption, 'notes', i.notes, 'status', i.status)
        order by i.month_no, i.week_no, i.slot)
      from public.calendar_items i where i.calendar_id = c.id), '[]'::jsonb))
  from public.client_calendars c
  where length(coalesce(p_token, '')) >= 32 and c.share_token = p_token and c.share_enabled;
$$;
revoke all on function public.shared_calendar(text) from public;
grant execute on function public.shared_calendar(text) to anon, authenticated;

-- 5. Check -------------------------------------------------------------------------------------
-- rls_on must be true for both tables. owner_account shows whether hi@shaffedits.com exists yet and
-- is set up: it should say 'ready'. If it says 'missing', sign up / sign in with that account now.
select relname as table_name, relrowsecurity as rls_on from pg_class
where relname in ('client_calendars', 'calendar_items') and relnamespace = 'public'::regnamespace;
select coalesce((
  select case when p.id is null then 'no profile: run 01_profiles.sql'
              when u.email_confirmed_at is null then 'email not confirmed'
              when p.status <> 'approved' or not p.is_owner then 'profile is not an approved owner'
              else 'ready' end
  from auth.users u left join public.profiles p on p.id = u.id
  where lower(u.email) = 'hi@shaffedits.com'), 'missing') as owner_account;
