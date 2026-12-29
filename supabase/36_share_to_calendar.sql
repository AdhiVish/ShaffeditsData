-- Step 36: "Shared with client" puts the task on the client's content calendar and completes it.
-- Run after 11_client_calendar.sql and 32_everyone_can_complete_tasks.sql, whole, in a NEW, EMPTY query. Safe to run again.
-- No task or calendar post is changed by running this file.
--
--   * tasks.format: Reel, Carousel, Static or Story ('' = not a post, null = nobody has said yet).
--   * tasks.shared_at: when it went to the client through share_task_to_calendar(). The app shows it as Completed.
--   * calendar_items.task_id: the task a post belongs to. Its name and type always come from the task.
--   * share_task_to_calendar(): hi@shaffedits.com only, like every other calendar change. The post and the task are
--     saved together: if the post cannot be placed, the task is not completed.
--   * The client link (shared_calendar) is unchanged: it still gives no ids and only works while sharing is on.

do $$ begin
  if to_regprocedure('public.is_calendar_owner()') is null or to_regprocedure('public.create_client_calendar(text, date, int)') is null then
    raise exception 'Run 11_client_calendar.sql first. Nothing was changed.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'delivery') then
    raise exception 'Run 31_one_status.sql first. Nothing was changed.';
  end if;
end $$;

-- 1. Columns -----------------------------------------------------------------------------------

alter table public.tasks add column if not exists format text;
alter table public.tasks drop constraint if exists tasks_format_check;
alter table public.tasks add constraint tasks_format_check check (format in ('', 'Reel', 'Carousel', 'Static', 'Story'));
alter table public.tasks add column if not exists shared_at timestamptz;
grant update (format) on public.tasks to authenticated; -- shared_at is only set by the function below

alter table public.calendar_items add column if not exists task_id bigint references public.tasks (id) on delete set null;
create unique index if not exists calendar_items_task_key on public.calendar_items (task_id) where task_id is not null;

-- 2. Helpers (not callable from the app) ---------------------------------------------------------

-- "Sample Client A " and "sample client a" are the same client (clientKey in the app).
create or replace function public.calendar_key(p text)
returns text language sql immutable set search_path = public as $fn$
  select lower(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'));
$fn$;

-- Empties a task's post but keeps the place in the weekly plan.
create or replace function public.calendar_unplace(p_task bigint)
returns void language sql security definer set search_path = public as $fn$
  update public.calendar_items
  set task_id = null, title = '', caption = '', notes = '', post_date = null, reel_date = null, status = 'Planned'
  where task_id = p_task;
$fn$;

-- Puts a task's post in the month and week of its due date (days 1-7 = W1, 8-14 = W2, 15-21 = W3, the rest = W4).
-- An open place of the same type is used first, then a new one. A post that has to move keeps its caption, notes and status.
-- p_strict: say why it cannot be placed (sharing); otherwise leave everything as it is (a due date was edited).
create or replace function public.calendar_place(p_task bigint, p_strict boolean)
returns bigint language plpgsql security definer set search_path = public as $fn$
declare
  t public.tasks; cal public.client_calendars; old public.calendar_items;
  typ text; m int; w int; target bigint; free_slot int; span text;
begin
  select * into t from public.tasks where id = p_task;
  typ := case t.format when 'Story' then 'Stories' else t.format end;
  if coalesce(typ, '') = '' then return null; end if;

  -- Locked, so two tasks shared at once cannot take the same place.
  select * into cal from public.client_calendars c
  where public.calendar_key(c.client_name) = public.calendar_key(t.client)
    and t.due >= c.start_month and t.due < c.start_month + make_interval(months => c.months)
  order by c.start_month desc, c.id desc limit 1 for update;
  if not found then
    if not p_strict then return null; end if;
    select string_agg(to_char(c.start_month, 'FMMon YYYY') || ' to ' || to_char(c.start_month + make_interval(months => c.months - 1), 'FMMon YYYY'), ', ' order by c.start_month)
      into span from public.client_calendars c where public.calendar_key(c.client_name) = public.calendar_key(t.client);
    if span is not null then
      raise exception 'The calendar for % covers %, but this task is due %. Change the due date, or add a calendar for that month.', trim(t.client), span, to_char(t.due, 'FMDD Mon YYYY');
    end if;
    target := public.create_client_calendar(t.client, t.due, 3);
    select * into cal from public.client_calendars where id = target;
    target := null;
  end if;

  m := (extract(year from t.due)::int - extract(year from cal.start_month)::int) * 12
     + extract(month from t.due)::int - extract(month from cal.start_month)::int + 1;
  w := least(4, (extract(day from t.due)::int - 1) / 7 + 1);

  select * into old from public.calendar_items where task_id = p_task;
  if old.id is not null and old.calendar_id = cal.id and old.month_no = m and old.week_no = w then
    update public.calendar_items set post_date = t.due where id = old.id;
    return old.id;
  end if;

  -- A post already typed in with this name is that post.
  select id into target from public.calendar_items
  where calendar_id = cal.id and month_no = m and week_no = w and task_id is null and lower(trim(title)) = lower(trim(t.title))
  order by slot limit 1;
  if target is null then
    select id into target from public.calendar_items
    where calendar_id = cal.id and month_no = m and week_no = w and task_id is null and content_type = typ
      and title = '' and caption = '' and notes = '' and post_date is null and reel_date is null and status = 'Planned'
    order by slot limit 1;
  end if;
  if target is null then
    select min(s) into free_slot from generate_series(1, 10) s
    where not exists (select 1 from public.calendar_items where calendar_id = cal.id and month_no = m and week_no = w and slot = s);
    if free_slot is not null then
      insert into public.calendar_items (calendar_id, month_no, week_no, slot, content_type)
      values (cal.id, m, w, free_slot, typ) returning id into target;
    else -- the week is full: use an open place of another type
      select id into target from public.calendar_items
      where calendar_id = cal.id and month_no = m and week_no = w and task_id is null
        and title = '' and caption = '' and notes = '' and post_date is null and reel_date is null and status = 'Planned'
      order by slot limit 1;
    end if;
  end if;
  if target is null then
    if not p_strict then return null; end if;
    raise exception 'Week % of % already has 10 posts. Delete one on the calendar, or change the due date.', w, to_char(t.due, 'FMMonth YYYY');
  end if;

  if old.id is not null then perform public.calendar_unplace(p_task); end if;
  update public.calendar_items set
    task_id = p_task, post_date = t.due,
    reel_date = coalesce(old.reel_date, reel_date),
    caption = coalesce(nullif(old.caption, ''), caption),
    notes = coalesce(nullif(old.notes, ''), notes),
    status = coalesce(old.status, status)
  where id = target;
  return target;
end $fn$;

-- 3. The post follows its task --------------------------------------------------------------------

-- However a linked post is saved, its name and type are the task's.
create or replace function public.calendar_item_from_task()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare t public.tasks;
begin
  if new.task_id is null then return new; end if;
  select * into t from public.tasks where id = new.task_id;
  if found then
    new.title := coalesce(nullif(trim(t.title), ''), new.title);
    new.content_type := coalesce(case t.format when 'Story' then 'Stories' else nullif(t.format, '') end, new.content_type);
  end if;
  return new;
end $fn$;
drop trigger if exists calendar_items_from_task on public.calendar_items;
create trigger calendar_items_from_task before insert or update on public.calendar_items
  for each row execute function public.calendar_item_from_task();

-- Reopened, or moved to another client: it is no longer shared. (Named to run after task_guard.)
create or replace function public.task_unshare()
returns trigger language plpgsql set search_path = public as $fn$
begin
  if new.status <> 'Shared with client' or new.delivery = 'Not delivered'
     or lower(regexp_replace(trim(new.client), '\s+', ' ', 'g')) <> lower(regexp_replace(trim(old.client), '\s+', ' ', 'g')) then
    new.shared_at := null;
  end if;
  return new;
end $fn$;
drop trigger if exists tasks_zz_unshare on public.tasks;
create trigger tasks_zz_unshare before update on public.tasks
  for each row when (old.shared_at is not null) execute function public.task_unshare();

create or replace function public.calendar_follow_task()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare it public.calendar_items;
begin
  select * into it from public.calendar_items where task_id = new.id;
  if not found then return null; end if;
  if public.calendar_key(new.client) <> public.calendar_key(old.client) or new.format = '' then
    perform public.calendar_unplace(new.id); -- never leave it on another client's page
    return null;
  end if;
  if new.title is distinct from old.title or new.format is distinct from old.format then
    update public.calendar_items set updated_at = now() where id = it.id; -- the trigger above fills in the name and type
  end if;
  -- A posting date the owner set by hand stays.
  if new.due is distinct from old.due and it.post_date = old.due then perform public.calendar_place(new.id, false); end if;
  return null;
end $fn$;
drop trigger if exists tasks_calendar_follow on public.tasks;
create trigger tasks_calendar_follow after update of title, client, due, format on public.tasks
  for each row execute function public.calendar_follow_task();

-- 4. Share a task with the client --------------------------------------------------------------------

-- p_format: Reel, Carousel, Static or Story; '' for work that is not a post (a website, an ad campaign): it is
-- completed and nothing is added to the calendar. Gives back where to go; calendar_id is null if the client has no calendar.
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
    update public.calendar_items set status = case when status in ('Planned', 'In progress') then 'Ready for review' else status end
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

revoke all on function public.calendar_key(text), public.calendar_unplace(bigint), public.calendar_place(bigint, boolean),
  public.calendar_item_from_task(), public.task_unshare(), public.calendar_follow_task(),
  public.share_task_to_calendar(bigint, text) from public, anon, authenticated;
grant execute on function public.share_task_to_calendar(bigint, text) to authenticated;

-- Check: all three must be true.
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'shared_at') as task_columns,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'calendar_items' and column_name = 'task_id') as post_link,
       has_function_privilege('authenticated', 'public.share_task_to_calendar(bigint, text)', 'execute') as can_share;
