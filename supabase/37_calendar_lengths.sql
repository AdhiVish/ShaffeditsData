-- Step 37: a client calendar can be any length from 1 to 12 months (was 3, 6, 9 or 12).
-- Run after 11_client_calendar.sql, whole, in a NEW, EMPTY query. Safe to run again. No calendar or post is changed.
alter table public.client_calendars drop constraint if exists client_calendars_months_check;
alter table public.client_calendars add constraint client_calendars_months_check check (months between 1 and 12);

create or replace function public.create_client_calendar(p_client text, p_start date, p_months int default 3)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare new_id bigint;
begin
  if not public.is_calendar_owner() then raise exception 'Not allowed'; end if;
  if p_months is null or p_months not between 1 and 12 then raise exception 'Length must be 1 to 12 months'; end if;
  insert into public.client_calendars (client_name, start_month, months)
  values (trim(p_client), date_trunc('month', p_start)::date, p_months)
  returning id into new_id;
  insert into public.calendar_items (calendar_id, month_no, week_no, slot, content_type)
  select new_id, m, w, s, (array['Reel', 'Static', 'Reel', 'Carousel', 'Stories'])[s]
  from generate_series(1, p_months) m, generate_series(1, 4) w, generate_series(1, 5) s;
  return new_id;
end;
$$;

create or replace function public.set_calendar_months(p_id bigint, p_months int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_calendar_owner() then raise exception 'Not allowed'; end if;
  if p_months is null or p_months not between 1 and 12 then raise exception 'Length must be 1 to 12 months'; end if;
  update public.client_calendars set months = p_months where id = p_id;
  if not found then raise exception 'Calendar not found'; end if;
  delete from public.calendar_items where calendar_id = p_id and month_no > p_months;
  insert into public.calendar_items (calendar_id, month_no, week_no, slot, content_type)
  select p_id, m, w, s, (array['Reel', 'Static', 'Reel', 'Carousel', 'Stories'])[s]
  from generate_series(1, p_months) m, generate_series(1, 4) w, generate_series(1, 5) s
  where not exists (select 1 from public.calendar_items i where i.calendar_id = p_id and i.month_no = m)
  on conflict (calendar_id, month_no, week_no, slot) do nothing;
end;
$$;

-- Check: must say true.
select pg_get_constraintdef(oid) like '%>= 1%' as any_length from pg_constraint where conname = 'client_calendars_months_check';
