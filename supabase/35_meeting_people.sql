-- Step 35: who can be invited to a meeting = the team directory plus the Founder.
-- The Founder still cannot be given tasks. Run it whole in an EMPTY new query. Safe to run again.
create or replace function public.meeting_people()
returns table (id uuid, full_name text, role_title text, founder boolean)
language sql stable security definer set search_path = public as $fn$
  select p.id, p.full_name, p.role_title, p.is_owner from public.profiles p
  where public.is_approved() and p.status = 'approved'
    and (not p.is_owner or lower(p.email) = 'hi@shaffedits.com')
  order by p.full_name;
$fn$;
revoke all on function public.meeting_people() from public;
grant execute on function public.meeting_people() to authenticated;
