-- Step 34: named people can set up meetings, without any of the coordinator's other access.
-- Run it whole in an EMPTY new query. Safe to run again.
create table if not exists public.meeting_makers (
  user_id uuid primary key references public.profiles (id) on delete cascade
);
alter table public.meeting_makers enable row level security;
revoke all on public.meeting_makers from anon, authenticated;

create or replace function public.can_make_meetings()
returns boolean language sql stable security definer set search_path = public as $fn$
  select public.is_approved() and (public.can_assign()
    or exists (select 1 from public.meeting_makers where user_id = auth.uid()));
$fn$;
revoke all on function public.can_make_meetings() from public;
grant execute on function public.can_make_meetings() to authenticated;

drop policy if exists "meetings: insert" on public.meetings;
create policy "meetings: insert" on public.meetings for insert to authenticated
  with check (public.can_make_meetings());

-- Ruks. Stops with a message, changing nothing, unless exactly one approved account matches.
do $fn$
declare n int;
begin
  select count(*) into n from public.profiles
    where status = 'approved' and (full_name ilike 'ruks%' or email ilike 'ruks%');
  if n <> 1 then raise exception 'Found % approved accounts for Ruks, expected 1. Nothing was changed.', n; end if;
  insert into public.meeting_makers (user_id)
    select id from public.profiles
      where status = 'approved' and (full_name ilike 'ruks%' or email ilike 'ruks%')
    on conflict do nothing;
end $fn$;
