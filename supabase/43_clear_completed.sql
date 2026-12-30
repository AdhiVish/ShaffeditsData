-- Step 43: a completed task is deleted for good 48 hours after it was completed.
-- Run once in a NEW, EMPTY query. Safe to run again (tasks already counting down keep their time).
--
-- * WARNING: this deletes data and cannot be undone. With a task go its notes, comments, reference links and images,
--   file links, alerts, status history and any kept copy. Weekly and monthly reports stop counting it.
-- * Tasks that are completed already get 48 hours from the moment you run this.
-- * Opening a task again within the 48 hours stops the countdown. "To be uploaded" is not completed yet, so it waits.
-- * Not deleted: ideas, copy, posts on client calendars, and the files themselves in Google Drive.
-- * To switch it off: select cron.unschedule('clear-completed-tasks');

-- 1. When it was completed (set only by the database) ------------------------------------------------
alter table public.tasks add column if not exists completed_at timestamptz;
create index if not exists tasks_completed_idx on public.tasks (completed_at) where completed_at is not null;

create or replace function public.task_completed_at()
returns trigger language plpgsql set search_path = public as $fn$
begin
  if new.status = 'Shared with client' and coalesce(new.label, '') <> 'To be uploaded' then
    new.completed_at := case when tg_op = 'UPDATE' then coalesce(old.completed_at, now()) else now() end;
  else
    new.completed_at := null;
  end if;
  return new;
end $fn$;
revoke all on function public.task_completed_at() from public, anon, authenticated;
drop trigger if exists tasks_zz_completed on public.tasks;
create trigger tasks_zz_completed before insert or update on public.tasks
  for each row execute function public.task_completed_at();

update public.tasks set completed_at = now()
where completed_at is null and status = 'Shared with client' and coalesce(label, '') <> 'To be uploaded';

-- 2. The highest code number used (Found47_Reel05 -> 5), so a deleted task's number is never given out again.
--    Only the client, the format and the number are kept.
create table if not exists public.code_numbers (
  client_key text not null, format text not null, top int not null, primary key (client_key, format)
);
alter table public.code_numbers enable row level security;
revoke all on public.code_numbers from anon, authenticated;

create or replace function public.next_code_number(p_client text, p_format text, p_except text default '')
returns integer language plpgsql stable security definer set search_path = public as $fn$
declare k text := lower(regexp_replace(coalesce(p_client, ''), '[^A-Za-z0-9]', '', 'g')); ideas int; top int; used int;
begin
  if not public.is_approved() then raise exception 'Not allowed'; end if;
  if k = '' or p_format is null or p_format not in ('Reel', 'Carousel', 'Static', 'Story') then return null; end if;
  with mine as (
    select title, kind = 'ideation' and lower(format) = lower(p_format) as idea from public.content_entries
      where 'c' || id <> coalesce(p_except, '') and (lower(regexp_replace(client, '[^A-Za-z0-9]', '', 'g')) = k or lower(title) like k || '\_%')
    union all
    select title, false from public.tasks
      where 't' || id <> coalesce(p_except, '') and (lower(regexp_replace(client, '[^A-Za-z0-9]', '', 'g')) = k or lower(title) like k || '\_%')
  )
  select count(*) filter (where idea),
         max((select max(m[1]::int) from regexp_matches(title, p_format || 's?\s*[-_#:.]?\s*(\d{1,3})(?![0-9A-Za-z])', 'gi') m))
    into ideas, top from mine;
  select c.top into used from public.code_numbers c where c.client_key = k and c.format = p_format;
  return greatest(ideas, coalesce(top, 0), coalesce(used, 0)) + 1;
end $fn$;
revoke all on function public.next_code_number(text, text, text) from public, anon;
grant execute on function public.next_code_number(text, text, text) to authenticated;

-- 3. Delete what was completed over 48 hours ago -------------------------------------------------------
create or replace function public.clear_completed_tasks()
returns integer language plpgsql security definer set search_path = public as $fn$
declare ids bigint[];
begin
  select array_agg(id) into ids from (
    select id from public.tasks
    where completed_at < now() - interval '48 hours' and status = 'Shared with client' and coalesce(label, '') <> 'To be uploaded'
    order by completed_at limit 500 for update skip locked) x;
  if ids is null then return 0; end if;

  insert into public.code_numbers as c (client_key, format, top)
  select k, f, max(m[1]::int)
  from public.tasks t
  cross join lateral (values (lower(regexp_replace(coalesce(t.client, ''), '[^A-Za-z0-9]', '', 'g'))),
                             (case when t.title like '%\_%' then lower(split_part(t.title, '_', 1)) else '' end)) as keys(k)
  cross join unnest(array['Reel', 'Carousel', 'Static', 'Story']) f
  cross join lateral regexp_matches(t.title, f || 's?\s*[-_#:.]?\s*(\d{1,3})(?![0-9A-Za-z])', 'gi') m
  where t.id = any (ids) and k ~ '^[a-z0-9]+$'
  group by k, f
  on conflict (client_key, format) do update set top = greatest(c.top, excluded.top);

  delete from public.tasks where id = any (ids); -- comments and references go with it

  if to_regclass('public.drive_files') is not null then
    delete from public.drive_files where item_kind = 'task' and item_id = any (ids);
  end if;
  if to_regclass('public.status_history') is not null then
    delete from public.status_history where kind = 'task' and item_id = any (ids);
  end if;
  if to_regclass('public.notifications') is not null then
    delete from public.notifications where url in (select 'tasks/' || x from unnest(ids) x);
  end if;
  if to_regclass('public.deleted_items') is not null then -- 30_loophole_fixes.sql keeps a copy of every deleted task
    delete from public.deleted_items where source = 'tasks' and item_id = any (ids);
  end if;
  return cardinality(ids);
end $fn$;
revoke all on function public.clear_completed_tasks() from public, anon, authenticated;

-- 4. Google Calendar events left by deleted tasks: the app asks for these and has Google remove them.
create or replace function public.leftover_task_events()
returns setof bigint language sql stable security definer set search_path = public as $fn$
  select distinct e.source_id from public.calendar_events e
  where e.source = 'task' and public.can_assign() and not exists (select 1 from public.tasks t where t.id = e.source_id)
  limit 20;
$fn$;
revoke all on function public.leftover_task_events() from public, anon;
grant execute on function public.leftover_task_events() to authenticated;

-- 5. Check every 15 minutes ---------------------------------------------------------------------------
do $cron$ begin
  perform cron.schedule('clear-completed-tasks', '*/15 * * * *', 'select public.clear_completed_tasks()');
end $cron$;
