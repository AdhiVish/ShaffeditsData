-- Step 28b: notifications for tasks shared by several people or roles. Run 28a first, then this in a
-- NEW, EMPTY query. Safe to run again. It replaces the task alerts of steps 10 and 23: do not run those after it.
alter table public.tasks add column if not exists overdue_pinged_for date;

-- Everyone on the task.
create or replace function public.task_people(p_owner uuid, p_co uuid[])
returns uuid[] language sql stable security definer set search_path = public as $fn$
  select coalesce(array_agg(id), '{}') from public.profiles where id = p_owner or id = any (p_co);
$fn$;
-- Everyone whose role the task is for, when nobody with that role has been picked yet.
create or replace function public.task_waiting(p_owner uuid, p_co uuid[], p_role text, p_roles text[])
returns uuid[] language sql stable security definer set search_path = public as $fn$
  select coalesce(array_agg(p.id), '{}') from public.profiles p
  where p.status = 'approved' and (p.role_title = p_role or p.role_title = any (p_roles))
    and not exists (select 1 from public.profiles q where (q.id = p_owner or q.id = any (p_co)) and q.role_title = p.role_title);
$fn$;
create or replace function public.task_names(p_people uuid[])
returns text language sql stable security definer set search_path = public as $fn$
  select string_agg(public.person_name(x), ' and ') from unnest(p_people) x;
$fn$;
revoke all on function public.task_people(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.task_waiting(uuid, uuid[], text, text[]) from public, anon, authenticated;
revoke all on function public.task_names(uuid[]) from public, anon, authenticated;

create or replace function public.tasks_notify()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  me uuid := auth.uid();
  who text := coalesce(public.person_name(me), 'Someone');
  line text := new.title || coalesce(nullif(' · ' || new.client, ' · '), '') || ' · due ' || to_char(new.due, 'DD Mon');
  owners uuid[] := array(select id from public.profiles where is_owner and status = 'approved');
  sendto uuid[] := '{}';
  people uuid[] := public.task_people(new.owner_id, new.co_owner_ids);
  waiting uuid[] := public.task_waiting(new.owner_id, new.co_owner_ids, new.assignee_role, new.co_roles);
  before uuid[] := '{}'; waited uuid[] := '{}';
  ttl text; msg text; r record; u uuid;
begin
  if tg_op = 'UPDATE' then
    before := public.task_people(old.owner_id, old.co_owner_ids);
    waited := public.task_waiting(old.owner_id, old.co_owner_ids, old.assignee_role, old.co_roles);
  end if;
  -- Newly added people
  for u in select unnest(people) except select unnest(before) loop
    if u is distinct from me then
      perform public.notify(u, 'New task from ' || who, line, 'tasks/' || new.id, 'task-' || new.id);
    end if;
  end loop;
  -- Newly given to a whole role (nobody picked from it)
  for r in select id, role_title from public.profiles
           where id = any (waiting) and not id = any (waited) and not id = any (before) and id is distinct from me loop
    perform public.notify(r.id, 'New task for ' || r.role_title || 's', line, 'tasks/' || new.id, 'task-' || new.id);
  end loop;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'In review' then
      ttl := 'Finished, ready for review: ' || new.title;
      msg := case when me = any (people) then who else coalesce(public.task_names(people), who) end || ' finished it. Open it to approve or ask for changes.';
      sendto := array[new.created_by] || owners;
      -- The others sharing the task hear it is finished too.
      for u in select unnest(people) except select unnest(sendto) loop
        if u is distinct from me then
          perform public.notify(u, 'In review: ' || new.title, who || ' marked it finished. It is in review now.', 'tasks/' || new.id, 'task-' || new.id);
        end if;
      end loop;
    elsif new.status = 'Approved' then
      ttl := 'Approved: ' || new.title;
      msg := who || ' approved it. Next: share it with the client.';
      sendto := people || new.created_by;
    elsif new.status = 'Shared with client' then
      ttl := 'Done: ' || new.title;
      msg := who || ' shared it with the client.';
      sendto := people || new.created_by || owners;
    elsif old.status in ('In review', 'Approved') then
      ttl := 'Changes needed: ' || new.title;
      msg := who || ' moved it back to ' || new.status || '.';
      sendto := people || new.created_by;
    else
      ttl := new.title || ': ' || new.status;
      msg := who || ' moved it from ' || old.status || '.';
      sendto := people || new.created_by;
    end if;
    for u in select distinct x from unnest(sendto) as x where x is not null and x is distinct from me loop
      perform public.notify(u, ttl, msg, 'tasks/' || new.id, 'task-' || new.id);
    end loop;
  end if;
  return null;
end $fn$;
drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify after insert or update of owner_id, assignee_role, co_owner_ids, co_roles, status on public.tasks
  for each row execute function public.tasks_notify();

create or replace function public.comments_notify()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare t record; u uuid;
begin
  select id, title, owner_id, co_owner_ids, created_by into t from public.tasks where id = new.task_id;
  if t.id is null then return null; end if;
  for u in select distinct x from unnest(public.task_people(t.owner_id, t.co_owner_ids) || t.created_by) x
           where x is not null and x is distinct from new.author_id loop
    perform public.notify(u, 'Comment on ' || t.title, public.person_name(new.author_id) || ': ' || new.body, 'tasks/' || t.id, 'task-' || t.id);
  end loop;
  return null;
end $fn$;

-- Old overdue tasks count as already told, so this does not send a burst of alerts.
update public.tasks set overdue_pinged_for = due
where overdue_pinged_for is null and due < (now() at time zone 'Asia/Kolkata')::date - 1;

create or replace function public.push_reminders()
returns void language plpgsql security definer set search_path = public as $fn$
declare
  r record; due_at timestamptz; who uuid; people uuid[];
  today date := (now() at time zone 'Asia/Kolkata')::date;
  clock time := (now() at time zone 'Asia/Kolkata')::time;
begin
  -- Tasks: at (due time - reminder) for timed tasks; 9:30 am on the due day for the rest.
  for r in
    select t.*, ((t.due + coalesce(t.due_time, time '18:30')) at time zone 'Asia/Kolkata') as due_ts
    from public.tasks t
    where t.status not in ('Approved', 'Shared with client') and t.due between current_date - 1 and current_date + 2
  loop
    due_at := r.due_ts;
    continue when r.due_pinged_for is not distinct from due_at;
    if r.due_time is not null then
      continue when now() < due_at - make_interval(mins => r.reminder_minutes) or now() > due_at;
    else
      continue when now() < ((r.due + time '09:30') at time zone 'Asia/Kolkata') or now() > due_at;
    end if;
    update public.tasks set due_pinged_for = due_at where id = r.id;
    people := public.task_people(r.owner_id, r.co_owner_ids);
    foreach who in array people loop
      perform public.notify(who, case when r.due_time is null then 'Due today: ' else 'Due at ' || trim(lower(to_char(due_at at time zone 'Asia/Kolkata', 'FMHH12:MI am'))) || ': ' end || r.title,
        coalesce(nullif(r.client, ''), r.service) || ' · ' || r.status, 'tasks/' || r.id, 'due-' || r.id);
    end loop;
    foreach who in array public.task_waiting(r.owner_id, r.co_owner_ids, r.assignee_role, r.co_roles) loop
        perform public.notify(who, 'Due today: ' || r.title, coalesce(nullif(r.client, ''), r.service) || ' · not picked up yet', 'tasks/' || r.id, 'due-' || r.id);
    end loop;
  end loop;

  -- Overdue: once per due date, from 9:30 am (India time) after the day it was due.
  if clock >= time '09:30' then
    for r in
      select t.* from public.tasks t
      where t.status not in ('In review', 'Approved', 'Shared with client')
        and t.due < today and t.due >= today - 14
        and t.overdue_pinged_for is distinct from t.due
    loop
      update public.tasks set overdue_pinged_for = r.due where id = r.id;
      people := public.task_people(r.owner_id, r.co_owner_ids);
      for who in select distinct x from unnest(people || r.created_by) as x where x is not null loop
        perform public.notify(who, 'Overdue: ' || r.title,
          'Was due ' || to_char(r.due, 'DD Mon') || ' · ' || coalesce(nullif(r.client, ''), r.service) || ' · ' || r.status
          || case when who = r.created_by and not who = any (people) then ' · with ' || coalesce(public.task_names(people), 'nobody yet') else '' end,
          'tasks/' || r.id, 'late-' || r.id);
      end loop;
    end loop;
  end if;

  -- Meetings: reminder_minutes before the start (0 = at the start).
  for r in select * from public.meetings m
           where m.starts_at between now() - interval '10 minutes' and now() + interval '1 day 1 hour'
             and m.pinged_for is distinct from m.starts_at
             and now() >= m.starts_at - make_interval(mins => m.reminder_minutes)
  loop
    update public.meetings set pinged_for = r.starts_at where id = r.id;
    for who in select distinct x from unnest(r.attendees || r.created_by) as x where x is not null loop
      perform public.notify(who, 'Starting ' || case when r.reminder_minutes = 0 then 'now' else 'soon' end || ': ' || r.title,
        public.ist(r.starts_at) || case when r.meet_link <> '' then ' · tap to open' else '' end, 'meetings', 'meet-' || r.id);
    end loop;
  end loop;

  -- Retry anything the instant ping missed (older than 2 minutes, younger than a day).
  if exists (select 1 from public.notifications where sent_at is null and created_at < now() - interval '2 minutes' and created_at > now() - interval '1 day') then
    perform net.http_post(url := 'https://cpotplthflijyiewjdii.supabase.co/functions/v1/push',
      body := '{"sweep": true}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb);
  end if;
end $fn$;
revoke all on function public.push_reminders() from public, anon, authenticated;
