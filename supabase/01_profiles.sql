-- Step 1: team profiles for sign-in.
-- Run in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again; it updates existing rows instead of duplicating them.
--
-- Before running: create each person in Dashboard > Authentication > Users > Add user
-- (tick "Auto Confirm User"). The emails below must match those accounts exactly.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  viewer text not null unique,       -- key the app uses: 'Owner' or the person's name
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

-- No insert/update/delete policies: profiles are managed here in SQL only.

-- Link the accounts you created to their tracker role.
insert into public.profiles (id, email, viewer, display_name, role_title, is_owner)
select u.id, t.email, t.viewer, t.display_name, t.role_title, t.is_owner
from (values
  ('shafeeq@shaffedits.com',   'Owner',     'Shafeeq',   'Owner',             true),
  ('rukshanda@shaffedits.com', 'Rukshanda', 'Rukshanda', 'Content writer',    false),
  ('juhaina@shaffedits.com',   'Juhaina',   'Juhaina',   'Graphic designer',  false),
  ('adhi@shaffedits.com',      'Adhi',      'Adhi',      'Video editor',      false),
  ('shuaib@shaffedits.com',    'Shuaib',    'Shuaib',    'Developer',         false),
  ('sana@shaffedits.com',      'Sana',      'Sana',      'Meta ads manager',  false),
  ('rifa@shaffedits.com',      'Rifa',      'Rifa',      'Media coordinator', false)
) as t (email, viewer, display_name, role_title, is_owner)
join auth.users u on lower(u.email) = t.email
on conflict (id) do update set
  email = excluded.email,
  viewer = excluded.viewer,
  display_name = excluded.display_name,
  role_title = excluded.role_title,
  is_owner = excluded.is_owner;

-- Check: should list everyone you created.
select email, viewer, display_name, is_owner from public.profiles order by is_owner desc, display_name;
