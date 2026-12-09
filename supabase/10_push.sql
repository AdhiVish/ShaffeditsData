-- Step 10: push notifications (phone app).
-- Run once in Supabase > SQL Editor. Then deploy the Edge Function "push" (supabase/functions/push)
-- with "Verify JWT" OFF, and add the secret VAPID_PRIVATE_KEY. See README "Notifications".
--
-- How it works: things that happen in the database (task assigned, comment, leave decided,
-- meeting set up, due soon) put a row in public.notifications. Each new row pings the
-- Edge Function, which sends it to every device that person turned notifications on for.

create extension if not exists pg_net;

-- Devices with notifications on (one row per browser / installed app).
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push: read own" on public.push_subscriptions;
create policy "push: read own" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;

-- The outbox. Readable by its owner (for an in-app list later).
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text not null default '',
  url text not null default '',
  tag text not null default '',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  devices integer
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unsent_idx on public.notifications (created_at) where sent_at is null;
alter table public.notifications enable row level security;
drop policy if exists "notifications: read own" on public.notifications;
create policy "notifications: read own" on public.notifications for select to authenticated using (user_id = auth.uid());
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

-- Newer Supabase projects need explicit grants for the Edge Function (service_role).
grant select, insert, update, delete on public.push_subscriptions, public.notifications to service_role;
grant select on public.profiles, public.tasks, public.meetings to service_role;

-- Save / remove this device.
create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_device text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Not allowed'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'Bad subscription'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;  -- a shared device moves to whoever signed in
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (auth.uid(), p_endpoint, left(p_p256dh, 200), left(p_auth, 100), left(coalesce(p_device, ''), 200));
end $$;

create or replace function public.drop_push(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke all on function public.save_push(text, text, text, text) from public;
revoke all on function public.drop_push(text) from public;
grant execute on function public.save_push(text, text, text, text) to authenticated;
grant execute on function public.drop_push(text) to authenticated;

-- Queue a notification and ping the Edge Function. Never breaks the action that caused it.
create or replace function public.notify(p_user uuid, p_title text, p_body text, p_url text, p_tag text default '')
returns void language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if p_user is null then return; end if;
  insert into public.notifications (user_id, title, body, url, tag)
  values (p_user, left(p_title, 120), left(coalesce(p_body, ''), 300), coalesce(p_url, ''), coalesce(p_tag, ''))
  returning id into nid;
  begin
    perform net.http_post(
      url := 'https://cpotplthflijyiewjdii.supabase.co/functions/v1/push',
      body := jsonb_build_object('id', nid),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then
    raise notice 'push ping failed: %', sqlerrm;  -- the 5-minute job retries unsent rows
  end;
end $$;
revoke all on function public.notify(uuid, text, text, text, text) from public, authenticated;

create or replace function public.test_push()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  perform public.notify(auth.uid(), 'Notifications are working', 'This is how tracker alerts will look on this device.', '', 'test');
end $$;
revoke all on function public.test_push() from public;
grant execute on function public.test_push() to authenticated;

-- Helpers
create or replace function public.person_name(p uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(full_name), ''), nullif(role_title, ''), 'Someone') from public.profiles where id = p;
$$;
revoke all on function public.person_name(uuid) from public, authenticated;

create or replace function public.ist(t timestamptz)
returns text language sql immutable as $$
  select trim(to_char(t at time zone 'Asia/Kolkata', 'Dy DD Mon, FMHH12:MI')) || lower(to_char(t at time zone 'Asia/Kolkata', ' am'));
$$;

/* ---------- Tasks: assigned, status changed ---------- */

alter table public.tasks add column if not exists due_pinged_for timestamptz;

create or replace function public.tasks_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  line text := new.title || coalesce(nullif(' · ' || new.client, ' · '), '') || ' · due ' || to_char(new.due, 'DD Mon');
  r record;
begin
  -- Newly assigned to a person
  if new.owner_id is not null and new.owner_id is distinct from me
     and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    perform public.notify(new.owner_id, 'New task from ' || coalesce(public.person_name(me), 'the team'), line, 'tasks/' || new.id, 'task-' || new.id);
  end if;
  -- Newly given to a whole role (no person picked)
  if new.owner_id is null and new.assignee_role is not null
     and (tg_op = 'INSERT' or new.assignee_role is distinct from old.assignee_role or old.owner_id is not null) then
    for r in select id from public.profiles where status = 'approved' and role_title = new.assignee_role and id is distinct from me loop
      perform public.notify(r.id, 'New task for ' || new.assignee_role || 's', line, 'tasks/' || new.id, 'task-' || new.id);
    end loop;
  end if;
  -- Status changed by someone else: tell the assignee and whoever created it
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.owner_id is distinct from me then
      perform public.notify(new.owner_id, new.title || ': ' || new.status, public.person_name(me) || ' moved it from ' || old.status || '.', 'tasks/' || new.id, 'task-' || new.id);
    end if;
    if new.created_by is distinct from me and new.created_by is distinct from new.owner_id then
      perform public.notify(new.created_by, new.title || ': ' || new.status, public.person_name(me) || ' moved it from ' || old.status || '.', 'tasks/' || new.id, 'task-' || new.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify after insert or update of owner_id, assignee_role, status on public.tasks
  for each row execute function public.tasks_notify();

/* ---------- Comments ---------- */

create or replace function public.comments_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select id, title, owner_id, created_by into t from public.tasks where id = new.task_id;
  if t.id is null then return null; end if;
  if t.owner_id is distinct from new.author_id then
    perform public.notify(t.owner_id, 'Comment on ' || t.title, public.person_name(new.author_id) || ': ' || new.body, 'tasks/' || t.id, 'task-' || t.id);
  end if;
  if t.created_by is distinct from new.author_id and t.created_by is distinct from t.owner_id then
    perform public.notify(t.created_by, 'Comment on ' || t.title, public.person_name(new.author_id) || ': ' || new.body, 'tasks/' || t.id, 'task-' || t.id);
  end if;
  return null;
end $$;
drop trigger if exists comments_notify on public.task_comments;
create trigger comments_notify after insert on public.task_comments
  for each row execute function public.comments_notify();

/* ---------- Leave: request → Founder, decision → teammate ---------- */

create or replace function public.leave_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  span text := to_char(new.start_date, 'DD Mon') || case when new.end_date > new.start_date then ' – ' || to_char(new.end_date, 'DD Mon') else '' end;
  r record;
begin
  if tg_op = 'INSERT' then
    for r in select id from public.profiles where is_owner and status = 'approved' loop
      perform public.notify(r.id, 'Leave request from ' || public.person_name(new.user_id), new.leave_type || ' leave · ' || span, 'attendance/requests', 'leave-' || new.id);
    end loop;
  elsif new.status is distinct from old.status and new.status in ('Approved', 'Denied') then
    perform public.notify(new.user_id, 'Leave ' || lower(new.status), span || coalesce(nullif(' · ' || new.decision_note, ' · '), ''), 'attendance/leave', 'leave-' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists leave_notify on public.leave_requests;
create trigger leave_notify after insert or update of status on public.leave_requests
  for each row execute function public.leave_notify();

/* ---------- Meetings: invited, moved ---------- */

alter table public.meetings add column if not exists pinged_for timestamptz;

create or replace function public.meetings_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  foreach a in array new.attendees loop
    continue when a is not distinct from new.created_by;
    if tg_op = 'INSERT' or not (a = any (old.attendees)) then
      perform public.notify(a, 'Meeting: ' || new.title, public.ist(new.starts_at) || ' · set up by ' || public.person_name(new.created_by), 'meetings', 'meet-' || new.id);
    elsif new.starts_at is distinct from old.starts_at then
      perform public.notify(a, 'Meeting moved: ' || new.title, 'Now ' || public.ist(new.starts_at), 'meetings', 'meet-' || new.id);
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists meetings_notify on public.meetings;
create trigger meetings_notify after insert or update of starts_at, attendees on public.meetings
  for each row execute function public.meetings_notify();

/* ---------- New sign-ups waiting for approval → Founder ---------- */

create or replace function public.profiles_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.status = 'pending' then
    for r in select id from public.profiles where is_owner and status = 'approved' and id <> new.id loop
      perform public.notify(r.id, 'New account to approve', coalesce(nullif(new.full_name, ''), new.email) || ' signed up.', 'team/approvals', 'approve-' || new.id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists profiles_notify on public.profiles;
create trigger profiles_notify after insert on public.profiles
  for each row execute function public.profiles_notify();

/* ---------- Every 5 minutes: due soon, meeting soon, retry unsent ---------- */

create or replace function public.push_reminders()
returns void language plpgsql security definer set search_path = public as $$
declare r record; due_at timestamptz; who uuid;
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

do $cron$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('push-reminders', '*/5 * * * *', 'select public.push_reminders()');
exception when others then
  raise notice 'pg_cron not available (%): due-soon reminders will not be sent.', sqlerrm;
end
$cron$;

select relname as table_name, relrowsecurity as rls_on from pg_class where relname in ('push_subscriptions', 'notifications');
