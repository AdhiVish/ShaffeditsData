-- Step 20: Content & Social Media Interns can ideate and write copy (edit the Content tab).
-- They still cannot assign tasks to others (can_assign is unchanged).
-- Run once in a NEW, EMPTY query.

create or replace function public.can_edit_content()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.is_owner()
    or coalesce(public.my_role() in ('Content & Social Media Coordinator', 'Content & Social Media Intern'), false);
$fn$;
revoke all on function public.can_edit_content() from public;
grant execute on function public.can_edit_content() to authenticated;
