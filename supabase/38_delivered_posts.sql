-- Step 38: a post shared with the client says Delivered on the calendar (was Ready for review).
-- Run after 36_share_to_calendar.sql, whole, in a NEW, EMPTY query. Safe to run again.
-- Posts already shared from a task change from Ready for review to Delivered. Nothing else is changed.
alter table public.calendar_items drop constraint if exists calendar_items_status_check;
alter table public.calendar_items add constraint calendar_items_status_check
  check (status in ('Planned', 'In progress', 'Ready for review', 'Approved', 'Delivered', 'Posted'));

create or replace function public.share_task_to_calendar(p_task bigint, p_format text)
returns jsonb language plpgsql security definer set search_path = public as $fn$
declare t public.tasks; it public.calendar_items; cid bigint; item bigint;
begin
  if not public.is_calendar_owner() then raise exception 'Only hi@shaffedits.com can share to the client calendar'; end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'This task no longer exists'; end if;
  p_format := coalesce(p_format, '');
  if p_format <> '' and trim(t.client) = '' then raise exception 'Choose the client first'; end if;
  if p_format <> '' and trim(t.title) = '' then raise exception 'Give the task a name first'; end if;

  if t.format is distinct from p_format then update public.tasks set format = p_format where id = p_task; end if;
  if p_format <> '' then
    -- Shared before: it stays where it is.
    select id into item from public.calendar_items where task_id = p_task;
    if item is null then item := public.calendar_place(p_task, true); end if;
    update public.calendar_items set status = case when status = 'Posted' then status else 'Delivered' end
    where id = item returning * into it;
    if it.id is null then raise exception 'The post could not be added to the calendar'; end if;
    cid := it.calendar_id;
  else
    select c.id into cid from public.client_calendars c
    where public.calendar_key(c.client_name) = public.calendar_key(t.client)
    order by (t.due >= c.start_month and t.due < c.start_month + make_interval(months => c.months)) desc, c.start_month desc, c.id desc limit 1;
  end if;

  update public.tasks set status = 'Shared with client', delivery = 'Delivered to client', label = '',
    done_on = case when status = 'Shared with client' and done_on is not null then done_on else (now() at time zone 'Asia/Kolkata')::date end,
    shared_at = now()
  where id = p_task;
  return jsonb_build_object('calendar_id', cid, 'month_no', it.month_no, 'week_no', it.week_no);
end $fn$;

update public.calendar_items i set status = 'Delivered'
from public.tasks t where t.id = i.task_id and t.shared_at is not null and i.status = 'Ready for review';

-- Check: must say 0.
select count(*) as still_ready_for_review from public.calendar_items i join public.tasks t on t.id = i.task_id
where t.shared_at is not null and i.status = 'Ready for review';
