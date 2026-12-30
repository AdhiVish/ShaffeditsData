-- Step 42: leads (Leads page), now with a website. Founder and Developer only.
-- Includes all of 22_leads.sql, so it works whether or not that was run. No existing lead is changed.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Leads typed in before this are in the browser they were typed in; the app copies them here when Leads is next opened there.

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

-- The website, new in this step.
alter table public.leads add column if not exists website text not null default '' check (length(website) <= 300);
notify pgrst, 'reload schema';

-- Check: one row, rls_on and has_website both true, rules 4.
select c.relname as table_name, c.relrowsecurity as rls_on,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name = 'website') as has_website,
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'leads') as rules
from pg_class c where c.relname = 'leads' and c.relnamespace = 'public'::regnamespace;
