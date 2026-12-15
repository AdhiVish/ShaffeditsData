-- Step 16: clients in the database, and their names for everyone on the Content page.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again. Includes 13_clients.sql and 14_clients_hidden.sql,
-- so run this one even if those two were never run.
-- Client details (contact, fee, notes) stay Founder / Web Developer only. Everyone approved can read the names.

create table if not exists public.clients (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 160),
  contact_person text not null default '' check (length(contact_person) <= 160),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 200),
  instagram text not null default '' check (length(instagram) <= 200),
  website text not null default '' check (length(website) <= 300),
  location text not null default '' check (length(location) <= 160),
  services text[] not null default '{}',
  monthly_fee numeric(12, 2) check (monthly_fee is null or monthly_fee >= 0),
  start_date date,
  status text not null default 'Active' check (status in ('Lead', 'Onboarding', 'Active', 'Paused', 'Ended')),
  notes text not null default '' check (length(notes) <= 5000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One record per client name (ignoring case and spaces at the ends).
create unique index if not exists clients_name_key on public.clients (lower(trim(name)));

drop trigger if exists clients_touch on public.clients;
create trigger clients_touch before update on public.clients
  for each row execute function public.touch_updated_at();

alter table public.clients enable row level security;

drop policy if exists "clients: read" on public.clients;
create policy "clients: read" on public.clients for select to authenticated
  using (public.is_owner());
drop policy if exists "clients: insert" on public.clients;
create policy "clients: insert" on public.clients for insert to authenticated
  with check (public.is_owner());
drop policy if exists "clients: update" on public.clients;
create policy "clients: update" on public.clients for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists "clients: delete" on public.clients;
create policy "clients: delete" on public.clients for delete to authenticated
  using (public.is_owner());

revoke all on public.clients from anon;
grant select, insert, update, delete on public.clients to authenticated;

-- Deleted clients that tasks or content still name are kept hidden (14_clients_hidden.sql).
alter table public.clients add column if not exists hidden boolean not null default false;

-- Names only, for the Content page's client cards.
create or replace function public.client_names()
returns table (name text)
language sql
stable
security definer
set search_path = public
as $fn$
  select c.name from public.clients c
  where public.is_approved() and not c.hidden
  order by lower(c.name);
$fn$;
revoke all on function public.client_names() from public;
grant execute on function public.client_names() to authenticated;
