-- Step 40: adhi@shaffedits.com can LOOK at everything that was only for the Founder: everyone's attendance,
-- leave requests with their reasons, and client calendars. Looking only: nothing here can be changed with it.
-- Run whole, in a NEW, EMPTY query. Safe to run again.
-- To take it back:  create or replace function public.can_look_everywhere() returns boolean language sql stable as 'select false';
create or replace function public.can_look_everywhere()
returns boolean language sql stable security definer set search_path = public as $fn$
  select coalesce((select lower(u.email) = 'adhi@shaffedits.com' and u.email_confirmed_at is not null and p.status = 'approved'
    from auth.users u join public.profiles p on p.id = u.id where u.id = auth.uid()), false);
$fn$;
revoke all on function public.can_look_everywhere() from public, anon;
grant execute on function public.can_look_everywhere() to authenticated;

drop policy if exists "attendance: look" on public.attendance;
create policy "attendance: look" on public.attendance for select to authenticated using (public.can_look_everywhere());
drop policy if exists "status: look" on public.attendance_status;
create policy "status: look" on public.attendance_status for select to authenticated using (public.can_look_everywhere());
drop policy if exists "leave: look" on public.leave_requests;
create policy "leave: look" on public.leave_requests for select to authenticated using (public.can_look_everywhere());
drop policy if exists "calendars: look" on public.client_calendars;
create policy "calendars: look" on public.client_calendars for select to authenticated using (public.can_look_everywhere());
drop policy if exists "calendar items: look" on public.calendar_items;
create policy "calendar items: look" on public.calendar_items for select to authenticated using (public.can_look_everywhere());
notify pgrst, 'reload schema';
