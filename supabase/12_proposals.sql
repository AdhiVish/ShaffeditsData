-- Step 12: client proposals (Proposals page). Founder and Developer only, for now.
-- Run after 11_client_calendar.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Until this is run, proposals are saved in the browser that made them.
--
-- Access uses public.is_owner() (04_roles_access.sql): owner accounts, Founder and Developer.
-- To make it Founder only later, swap public.is_owner() for public.is_true_owner() below
-- and change canSeeProposals() in src/app/proposalData.ts.

create table if not exists public.proposals (
  id bigint generated always as identity primary key,
  client text not null default '' check (length(client) <= 160),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 4000000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists proposals_updated_idx on public.proposals (updated_at desc);

drop trigger if exists proposals_touch on public.proposals;
create trigger proposals_touch before update on public.proposals
  for each row execute function public.touch_updated_at();

alter table public.proposals enable row level security;

drop policy if exists "proposals: read" on public.proposals;
create policy "proposals: read" on public.proposals for select to authenticated
  using (public.is_owner());
drop policy if exists "proposals: insert" on public.proposals;
create policy "proposals: insert" on public.proposals for insert to authenticated
  with check (public.is_owner());
drop policy if exists "proposals: update" on public.proposals;
create policy "proposals: update" on public.proposals for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists "proposals: delete" on public.proposals;
create policy "proposals: delete" on public.proposals for delete to authenticated
  using (public.is_owner());

revoke all on public.proposals from anon;
grant select, insert, update, delete on public.proposals to authenticated;
