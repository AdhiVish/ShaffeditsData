-- Step 28a: a task can have more than one person and more than one role.
-- Run in a NEW, EMPTY query. Safe to run again. Then run 28b_shared_tasks_notify.sql.
-- The first person and role stay in owner_id and assignee_role; the others are kept in these two lists.
alter table public.tasks add column if not exists co_owner_ids uuid[] not null default '{}';
alter table public.tasks add column if not exists co_roles text[] not null default '{}';
alter table public.tasks drop constraint if exists tasks_co_check;
alter table public.tasks add constraint tasks_co_check check (cardinality(co_owner_ids) <= 30 and co_roles <@ array[
  'Web Developer & Search Marketing Specialist', 'Content & Social Media Coordinator', 'Video Editor',
  'Graphic Designer', 'Web Developer & Paid Social Intern', 'Content & Social Media Intern']);
grant update (co_owner_ids, co_roles) on public.tasks to authenticated;

-- Everyone on the task, and everyone with one of its roles, can see and edit it.
drop policy if exists "tasks: read" on public.tasks;
create policy "tasks: read" on public.tasks for select to authenticated
  using (public.is_owner() or (public.is_approved() and (owner_id = auth.uid() or created_by = auth.uid()
    or assignee_role = public.my_role() or auth.uid() = any (co_owner_ids) or public.my_role() = any (co_roles))));
drop policy if exists "tasks: update" on public.tasks;
create policy "tasks: update" on public.tasks for update to authenticated
  using (public.is_owner() or (public.is_approved() and (owner_id = auth.uid() or created_by = auth.uid()
    or assignee_role = public.my_role() or auth.uid() = any (co_owner_ids) or public.my_role() = any (co_roles))))
  with check (public.is_owner() or (public.is_approved() and (owner_id = auth.uid() or created_by = auth.uid()
    or assignee_role = public.my_role() or auth.uid() = any (co_owner_ids) or public.my_role() = any (co_roles))));
drop policy if exists "tasks: insert" on public.tasks;
create policy "tasks: insert" on public.tasks for insert to authenticated
  with check (public.can_assign() or (public.is_approved() and owner_id = auth.uid()
    and (assignee_role is null or assignee_role = public.my_role()) and co_owner_ids = '{}' and co_roles = '{}'));

-- People who cannot assign may only add themselves. Also keeps the lists tidy: no repeats, no deleted
-- accounts, and the next person moves up when the first one is taken off.
create or replace function public.task_guard()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare me uuid := auth.uid(); p uuid[]; r text[];
begin
  if tg_op = 'INSERT' then
    new.created_by := me;
  elsif not public.can_assign() then
    if new.assignee_role is distinct from old.assignee_role or new.co_roles is distinct from old.co_roles then
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can change who a task is for';
    end if;
    if (new.owner_id is distinct from old.owner_id and (new.owner_id is distinct from me or (me is not null and old.owner_id is not null)))
       or exists (select 1 from unnest(new.co_owner_ids) x where x is distinct from me and not x = any (old.co_owner_ids))
       or exists (select 1 from unnest(old.co_owner_ids) x where x is distinct from me and not x = any (new.co_owner_ids)) then
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can assign tasks to others';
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
end;
$fn$;
