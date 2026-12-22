-- Step 23: more notifications. Run after 10_push.sql (which must already be set up).
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
--
-- Adds to what 10_push.sql sends (task assigned, status changed, comments, leave, meetings, due soon):
--   * Task finished (moved to In review): the person who gave it AND the Founder / owner accounts,
--     "Finished, ready for review".
--   * Task approved: the person doing it, "Approved: <task>".
--   * Task done (Shared with client): the person doing it, whoever gave it, and the owner accounts.
--   * Task overdue: once, from 9:30 am the day after it was due, to the person doing it and whoever gave it.
--   * Content: the ideator hears when their idea needs revisions or is finalized, the writer when copywriting
--     opens for them, and the ideator again when the copy is completed.
-- Nobody is told about their own change.

-- Safety check: stop at once if this is not the live Shaff-tracker project (cpotplthflijyiewjdii).
do $guard$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'tasks' and column_name = 'assignee_role') then
    raise exception 'WRONG SUPABASE PROJECT: this database is not the live Shaff tracker (it has no tasks.assignee_role). Nothing was changed. Open https://supabase.com/dashboard/project/cpotplthflijyiewjdii/sql/new and run this file there.';
  end if;
end
$guard$;

/* ---------- Tasks: assigned, finished, approved, done, other status changes ---------- */

create or replace function public.tasks_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  who text := coalesce(public.person_name(me), 'Someone');
  line text := new.title || coalesce(nullif(' · ' || new.client, ' · '), '') || ' · due ' || to_char(new.due, 'DD Mon');
  owners uuid[] := array(select id from public.profiles where is_owner and status = 'approved');
  sendto uuid[] := '{}';
  ttl text; msg text; r record; u uuid;
begin
  -- Newly assigned to a person
  if new.owner_id is not null and new.owner_id is distinct from me
     and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    perform public.notify(new.owner_id, 'New task from ' || who, line, 'tasks/' || new.id, 'task-' || new.id);
  end if;
  -- Newly given to a whole role (no person picked)
  if new.owner_id is null and new.assignee_role is not null
     and (tg_op = 'INSERT' or new.assignee_role is distinct from old.assignee_role or old.owner_id is not null) then
    for r in select id from public.profiles where status = 'approved' and role_title = new.assignee_role and id is distinct from me loop
      perform public.notify(r.id, 'New task for ' || new.assignee_role || 's', line, 'tasks/' || new.id, 'task-' || new.id);
    end loop;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'In review' then
      ttl := 'Finished, ready for review: ' || new.title;
      msg := coalesce(public.person_name(new.owner_id), who) || ' finished it. Open it to approve or ask for changes.';
      sendto := array[new.created_by] || owners;
    elsif new.status = 'Approved' then
      ttl := 'Approved: ' || new.title;
      msg := who || ' approved it. Next: share it with the client.';
      sendto := array[new.owner_id, new.created_by];
    elsif new.status = 'Shared with client' then
      ttl := 'Done: ' || new.title;
      msg := who || ' shared it with the client.';
      sendto := array[new.owner_id, new.created_by] || owners;
    elsif old.status in ('In review', 'Approved') then
      ttl := 'Changes needed: ' || new.title;
      msg := who || ' moved it back to ' || new.status || '.';
      sendto := array[new.owner_id, new.created_by];
    else
      ttl := new.title || ': ' || new.status;
      msg := who || ' moved it from ' || old.status || '.';
      sendto := array[new.owner_id, new.created_by];
    end if;
    for u in select distinct x from unnest(sendto) as x where x is not null and x is distinct from me loop
      perform public.notify(u, ttl, msg, 'tasks/' || new.id, 'task-' || new.id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify after insert or update of owner_id, assignee_role, status on public.tasks
  for each row execute function public.tasks_notify();

/* ---------- Content: ideation stages and copywriting ---------- */
-- Ideation: Brainstorm, Under review, Revisions, Finalized. Copywriting: Open, In progress, Completed.
-- The ideator hears when their idea is sent back for revisions or finalized (by someone else); the writer
-- hears when copywriting opens for them (new copy, or the copy is reassigned to them); the ideator hears
-- when the copy is completed. Older status names (Sent to client ...) count the same.

create or replace function public.content_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  who text := coalesce(public.person_name(me), 'Someone');
  url text := 'content/' || case when new.kind = 'copy' then 'copy' else 'ideas' end || '/' || new.id;
  name text := coalesce(nullif(new.title, ''), 'Untitled entry');
  ttl text; target text; u uuid;
begin
  if new.kind = 'ideation' then
    if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('Revisions', 'Finalized') then
      ttl := case new.status when 'Revisions' then 'Idea needs revisions: ' else 'Idea finalized: ' end;
      target := new.author;
    end if;
  else
    if new.author <> '' and (tg_op = 'INSERT' or new.author is distinct from old.author) then
      ttl := 'Copywriting for you: '; target := new.author;
    elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('Completed', 'Sent to client') then
      ttl := 'Copy completed: ';
      select i.author into target from public.content_entries i where i.id = new.idea_id;
    end if;
  end if;
  if ttl is null or coalesce(target, '') = '' then return null; end if;
  for u in
    select p.id from public.profiles p
    where p.status = 'approved' and p.id is distinct from me and lower(trim(p.full_name)) = lower(trim(target))
  loop
    perform public.notify(u, ttl || name, coalesce(nullif(new.client, ''), new.format) || ' · ' || who || case when tg_op = 'INSERT' then ' opened it.' else ' moved it to ' || new.status || '.' end, url, 'content-' || new.id);
  end loop;
  return null;
end $$;
drop trigger if exists content_notify on public.content_entries;
create trigger content_notify after insert or update of status, author on public.content_entries
  for each row execute function public.content_notify();

/* ---------- Every 5 minutes: due soon, overdue, meeting soon, retry unsent ---------- */

alter table public.tasks add column if not exists overdue_pinged_for date;

create or replace function public.push_reminders()
returns void language plpgsql security definer set search_path = public as $$
declare
  r record; due_at timestamptz; who uuid;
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
    if r.owner_id is not null then
      perform public.notify(r.owner_id, case when r.due_time is null then 'Due today: ' else 'Due at ' || trim(lower(to_char(due_at at time zone 'Asia/Kolkata', 'FMHH12:MI am'))) || ': ' end || r.title,
        coalesce(nullif(r.client, ''), r.service) || ' · ' || r.status, 'tasks/' || r.id, 'due-' || r.id);
    elsif r.assignee_role is not null then
      for who in select id from public.profiles where status = 'approved' and role_title = r.assignee_role loop
        perform public.notify(who, 'Due today: ' || r.title, coalesce(nullif(r.client, ''), r.service) || ' · not picked up yet', 'tasks/' || r.id, 'due-' || r.id);
      end loop;
    end if;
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
      for who in select distinct x from unnest(array[r.owner_id, r.created_by]) as x where x is not null loop
        perform public.notify(who, 'Overdue: ' || r.title,
          'Was due ' || to_char(r.due, 'DD Mon') || ' · ' || coalesce(nullif(r.client, ''), r.service) || ' · ' || r.status
          || case when who = r.created_by and who is distinct from r.owner_id then ' · with ' || coalesce(public.person_name(r.owner_id), 'nobody yet') else '' end,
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
end $$;
revoke all on function public.push_reminders() from public, authenticated;

-- Tasks overdue before today are marked as already told, so the first run does not send a burst of old alerts.
update public.tasks set overdue_pinged_for = due
where overdue_pinged_for is null and due < (now() at time zone 'Asia/Kolkata')::date - 1;

-- Check: two rows, tasks_notify and content_notify, then reminders_on = true (the 5-minute job exists).
select tgname as trigger_name from pg_trigger where tgname in ('tasks_notify', 'content_notify');
select exists (select 1 from pg_extension where extname = 'pg_cron') as reminders_on;
