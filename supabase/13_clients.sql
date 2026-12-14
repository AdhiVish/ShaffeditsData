-- Step 13: clients (Clients page). Founder and Developer only, like Proposals.
-- Run after 12_proposals.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Until this is run, client details are saved in the browser that entered them.
--
-- Each row is one client's details (contact, services, fee, status, notes). The client's tasks,
-- content, proposals and calendar are not stored here: the app finds them by the client's name.
-- Access uses public.is_owner() (04_roles_access.sql): owner accounts, Founder and Developer.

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

-- Check: rls_on must be true.
select relname as table_name, relrowsecurity as rls_on from pg_class
where relname = 'clients' and relnamespace = 'public'::regnamespace;
