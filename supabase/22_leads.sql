-- Step 22: leads (Leads page). Founder and Developer only, like Clients and Proposals.
-- Run after 21_content_label.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Until this is run, leads are saved in the browser that entered them.
--
-- A lead is a possible client: who they are, where they came from, what they want, the stage
-- they are at and when to follow up. "Make client" on a won lead copies it into public.clients.
-- Access uses public.is_owner() (04_roles_access.sql): owner accounts, Founder and Developer.

-- Safety check: stop at once if this is not the live Shaff-tracker project (cpotplthflijyiewjdii).
do $guard$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'tasks' and column_name = 'assignee_role') then
    raise exception 'WRONG SUPABASE PROJECT: this database is not the live Shaff tracker (it has no tasks.assignee_role). Nothing was changed. Open https://supabase.com/dashboard/project/cpotplthflijyiewjdii/sql/new and run this file there.';
  end if;
end
$guard$;

create table if not exists public.leads (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 160),
  contact_person text not null default '' check (length(contact_person) <= 160),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 200),
  instagram text not null default '' check (length(instagram) <= 200),
  location text not null default '' check (length(location) <= 160),
  source text not null default 'Instagram'
    check (source in ('Instagram', 'Referral', 'Website', 'WhatsApp', 'Walk-in', 'Cold outreach', 'Ads', 'Other')),
  services text[] not null default '{}',
  budget numeric(12, 2) check (budget is null or budget >= 0),
  stage text not null default 'New'
    check (stage in ('New', 'Contacted', 'Meeting', 'Proposal sent', 'Negotiating', 'Won', 'Lost')),
  follow_up date,
  notes text not null default '' check (length(notes) <= 5000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_follow_up_idx on public.leads (follow_up);

drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

alter table public.leads enable row level security;

drop policy if exists "leads: read" on public.leads;
create policy "leads: read" on public.leads for select to authenticated
  using (public.is_owner());
drop policy if exists "leads: insert" on public.leads;
create policy "leads: insert" on public.leads for insert to authenticated
  with check (public.is_owner());
drop policy if exists "leads: update" on public.leads;
create policy "leads: update" on public.leads for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists "leads: delete" on public.leads;
create policy "leads: delete" on public.leads for delete to authenticated
  using (public.is_owner());

revoke all on public.leads from anon;
grant select, insert, update, delete on public.leads to authenticated;

-- Check: rls_on must be true.
select relname as table_name, relrowsecurity as rls_on from pg_class
where relname = 'leads' and relnamespace = 'public'::regnamespace;
