-- Step 32: everyone on a task can change its label and mark it Completed, or open it again.
-- Run after 31_one_status.sql, in a NEW, EMPTY query. Safe to run again. If 28a, 30 or 31 is ever run again, run this after it.
-- Still only for whoever gave the task and the people who assign work: approving, the due date, and who it is for.
-- No task is changed or deleted.
do $$ begin
  if to_regprocedure('public.task_delivery(text, text)') is null then
    raise exception 'Run 31_one_status.sql first. Nothing was changed.';
  end if;
end $$;

create or replace function public.task_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare me uuid := auth.uid(); p uuid[]; r text[];
  done constant text := 'Shared with client';
begin
  if tg_op = 'INSERT' then
    new.created_by := me;
  elsif me is not null and not public.can_assign() then
    if new.assignee_role is distinct from old.assignee_role or new.co_roles is distinct from old.co_roles then
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can change who a task is for';
    end if;
    if (new.owner_id is distinct from old.owner_id and (new.owner_id is distinct from me or old.owner_id is not null))
       or exists (select 1 from unnest(new.co_owner_ids) x where x is distinct from me and not x = any (old.co_owner_ids))
       or exists (select 1 from unnest(old.co_owner_ids) x where x is distinct from me and not x = any (new.co_owner_ids)) then
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can assign tasks to others';
    end if;
    if old.created_by is distinct from me then
      if new.status = 'Approved' and old.status <> 'Approved' then
        raise exception 'Only whoever gave this task can approve it';
      end if;
      if new.due is distinct from old.due or new.due_time is distinct from old.due_time then
        raise exception 'Only whoever gave this task can change when it is due';
      end if;
      if new.delivery is distinct from old.delivery and 'Delivered to client' in (new.delivery, old.delivery) then
        raise exception 'Only whoever gave this task can say it is delivered';
      end if;
      if new.status = done and old.status <> done then
        new.done_on := (now() at time zone 'Asia/Kolkata')::date;
        -- Completed is not the same as delivered, unless they picked the Delivered label.
        if new.delivery is null and new.label <> 'Deliverables' then new.delivery := 'Not delivered'; end if;
      elsif old.status = done and new.status <> done then
        new.done_on := null; new.delivery := null; -- opened again
      elsif new.done_on is distinct from old.done_on then
        raise exception 'Only whoever gave this task can change when it was finished';
      end if;
    end if;
  end if;
  select coalesce(array_agg(x order by o), '{}') into p from (
    select x, min(o) as o from unnest(array[new.owner_id] || new.co_owner_ids) with ordinality u(x, o)
    where exists (select 1 from public.profiles where id = x) group by x) s;
  new.owner_id := p[1]; new.co_owner_ids := coalesce(p[2:], '{}');
  select coalesce(array_agg(x order by o), '{}') into r from (
    select x, min(o) as o from unnest(array[new.assignee_role] || new.co_roles) with ordinality u(x, o)
    where x is not null group by x) s;
  new.assignee_role := r[1]; new.co_roles := coalesce(r[2:], '{}');
  return new;
end $fn$;

-- The same for ideas and copy: anyone can complete or reopen a copy; approving stays with people who assign work.
create or replace function public.content_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is null or new.kind <> 'copy' or public.can_assign() then return new; end if;
  if new.status = 'Approved' and (tg_op = 'INSERT' or old.status <> 'Approved') then
    raise exception 'Only someone who assigns work can approve copy';
  end if;
  return new;
end $fn$;
