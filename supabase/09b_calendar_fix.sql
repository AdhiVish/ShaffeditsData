-- Fix for "permission denied for table google_tokens" when connecting Google Calendar.
-- Lets the server function (service role) use the calendar tables. Safe to run again.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.google_tokens, public.calendar_events, public.meetings to service_role;
grant select on public.tasks, public.leave_requests, public.profiles to service_role;
grant update (meet_link) on public.meetings to service_role;

select table_name, string_agg(privilege_type, ', ' order by privilege_type) as service_role_can
from information_schema.role_table_grants
where grantee = 'service_role' and table_name in ('google_tokens', 'calendar_events', 'meetings')
group by table_name order by table_name;
