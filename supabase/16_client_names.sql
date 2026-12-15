-- Step 16: the Content page shows one folder per client, so everyone on the team needs the client names.
-- Run after 13_clients.sql (and 14). Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Only the names: fees, contacts and notes stay Founder / Web Developer only (13_clients.sql).

-- Same column as 14_clients_hidden.sql, in case that one was not run yet.
alter table public.clients add column if not exists hidden boolean not null default false;

create or replace function public.client_names()
returns table (name text)
language sql
stable
security definer
set search_path = public
as $fn$
  select c.name from public.clients c
  where public.is_approved() and not coalesce(c.hidden, false)
  order by lower(c.name);
$fn$;
revoke all on function public.client_names() from public;
grant execute on function public.client_names() to authenticated;
