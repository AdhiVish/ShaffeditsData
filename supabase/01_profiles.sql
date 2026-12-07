-- Step 1: team list, profiles and sign-up.
-- Run in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again; it updates existing rows instead of duplicating them.
--
-- How it works:
--   * team_members is the list of emails allowed to use the tracker, with their role.
--   * When someone creates an account (on the sign-in page or in the dashboard),
--     a trigger checks the email is on that list and creates their profile.
--     Emails not on the list are refused, so strangers cannot sign up.
--   * To add a person later: add a row to the list below and run this file again.

-- 1. Who is on the team ---------------------------------------------------

create table if not exists public.team_members (
  email text primary key check (email = lower(email)),
  viewer text not null unique,       -- key the app uses: 'Owner' or the person's name
  display_name text not null,
  role_title text not null,
  is_owner boolean not null default false
);

alter table public.team_members enable row level security;
-- No policies: the browser cannot read or change this list. Edit it here.

insert into public.team_members (email, viewer, display_name, role_title, is_owner) values
  ('shafeeq@shaffedits.com',   'Owner',     'Shafeeq',   'Owner',             true),
  ('rukshanda@shaffedits.com', 'Rukshanda', 'Rukshanda', 'Content writer',    false),
  ('juhaina@shaffedits.com',   'Juhaina',   'Juhaina',   'Graphic designer',  false),
  ('adhi@shaffedits.com',      'Adhi',      'Adhi',      'Video editor',      false),
  ('shuaib@shaffedits.com',    'Shuaib',    'Shuaib',    'Developer',         false),
  ('sana@shaffedits.com',      'Sana',      'Sana',      'Meta ads manager',  false),
  ('rifa@shaffedits.com',      'Rifa',      'Rifa',      'Media coordinator', false)
on conflict (email) do update set
  viewer = excluded.viewer,
  display_name = excluded.display_name,
  role_title = excluded.role_title,
  is_owner = excluded.is_owner;

-- 2. Profiles (one per signed-up person) ----------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  viewer text not null unique,
  display_name text not null,
  role_title text not null,
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- True when the signed-in user is the owner. security definer avoids RLS recursion.
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_owner from public.profiles where id = auth.uid()), false);
$$;

revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

-- Everyone signed in can read their own profile; the owner can read all of them.
drop policy if exists "profiles: read own or owner reads all" on public.profiles;
create policy "profiles: read own or owner reads all"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_owner());

-- No insert/update/delete policies: profiles are created by the trigger below.

-- 3. Sign-up check: only team emails, and create their profile -------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.team_members;
begin
  select * into t from public.team_members where email = lower(new.email);
  if not found then
    raise exception 'not_on_team: % is not on the Shaff Edits team list', new.email;
  end if;

  insert into public.profiles (id, email, viewer, display_name, role_title, is_owner)
  values (new.id, t.email, t.viewer, t.display_name, t.role_title, t.is_owner)
  on conflict (id) do update set
    email = excluded.email,
    viewer = excluded.viewer,
    display_name = excluded.display_name,
    role_title = excluded.role_title,
    is_owner = excluded.is_owner;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4. Accounts created before this file was run, and role changes ----------

insert into public.profiles (id, email, viewer, display_name, role_title, is_owner)
select u.id, t.email, t.viewer, t.display_name, t.role_title, t.is_owner
from public.team_members t
join auth.users u on lower(u.email) = t.email
on conflict (id) do update set
  email = excluded.email,
  viewer = excluded.viewer,
  display_name = excluded.display_name,
  role_title = excluded.role_title,
  is_owner = excluded.is_owner;

-- Check: the team list, and who has signed up so far.
select t.email, t.display_name, t.is_owner, (p.id is not null) as has_account
from public.team_members t
left join public.profiles p on p.email = t.email
order by t.is_owner desc, t.display_name;
