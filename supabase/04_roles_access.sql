-- Step 4: agency roles, who sees which tasks, and Google / Apple sign-in.
-- Run after 03_invites.sql. Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again.
--
-- Roles and what they can do (enforced here, not just in the app):
--   Founder                        sees and manages everything, approves accounts
--   Developer                      sees and manages everything, approves accounts
--   Content Manager                assigns tasks to anyone; sees tasks they assigned and their own
--   Video Editor, Graphic Designer,
--   Meta Ads Manager,
--   Social Media Intern            receive tasks; can only add tasks for themselves
--
-- A task can go to a role (everyone with that role sees it), to one person, or both.
-- The person who assigned it always sees it too.
--
-- Founder comes only from owner_emails (01_profiles.sql). Developer and Content Manager
-- can't be picked on the sign-up form: the Founder or Developer gives them, either under
-- "Add a team member" or with the role picker on the member's card in the Team tab.

-- 1. Who can do what -------------------------------------------------------------

-- Full access: the Founder (owner email) and the Developer.
-- Kept under its old name so every earlier rule (approvals, invites, tasks) picks it up.
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select status = 'approved' and (is_owner or role_title in ('Founder', 'Developer'))
                   from public.profiles where id = auth.uid()), false);
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

-- The signed-in person's role (approved accounts only).
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role_title from public.profiles where id = auth.uid() and status = 'approved';
$$;
revoke all on function public.my_role() from public;
grant execute on function public.my_role() to authenticated;

-- Can assign tasks to other people: full access, or the Content Manager.
create or replace function public.can_assign()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_owner() or coalesce(public.my_role() = 'Content Manager', false);
$$;
revoke all on function public.can_assign() from public;
grant execute on function public.can_assign() to authenticated;

-- Names and roles of approved team members, so people see who a task is with.
-- (Emails and phone numbers stay visible to full access only.)
create or replace function public.team_directory()
returns table (id uuid, full_name text, role_title text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.role_title from public.profiles p
  where public.is_approved() and p.status = 'approved' and not p.is_owner
  order by p.full_name;
$$;
revoke all on function public.team_directory() from public;
grant execute on function public.team_directory() to authenticated;

-- The Founder's role is now called Founder.
update public.profiles set role_title = 'Founder' where is_owner and role_title <> 'Founder';

-- 2. Added emails: the new roles ---------------------------------------------------
-- NOT VALID keeps emails added before this change; give them a new role in the Team tab.
alter table public.member_invites drop constraint if exists member_invites_role_title_check;
alter table public.member_invites add constraint member_invites_role_title_check
  check (role_title in ('VIDEO EDITOR', 'WEB DEVELOPER & SEARCH MARKETING SPECIALIST',
                        'CONTENT & SOCIAL MEDIA COORDINATOR', 'GRAPHIC DESIGNER',
                        'WEB DEVELOPER & PAID SOCIAL INTERN', 'CONTENT & SOCIAL MEDIA INTERN')) not valid;

-- 3. Tasks: assign to a role --------------------------------------------------------
alter table public.tasks add column if not exists assignee_role text
  check (assignee_role is null or assignee_role in ('VIDEO EDITOR', 'WEB DEVELOPER & SEARCH MARKETING SPECIALIST',
         'CONTENT & SOCIAL MEDIA COORDINATOR', 'GRAPHIC DESIGNER',
         'WEB DEVELOPER & PAID SOCIAL INTERN', 'CONTENT & SOCIAL MEDIA INTERN'));
create index if not exists tasks_role_idx on public.tasks (assignee_role);
create index if not exists tasks_created_by_idx on public.tasks (created_by);

-- Visible to: full access, the assigner, the person it is assigned to, and everyone with its role.
drop policy if exists "tasks: read" on public.tasks;
create policy "tasks: read" on public.tasks for select to authenticated
  using (public.is_owner() or (public.is_approved() and (
    owner_id = auth.uid() or created_by = auth.uid() or assignee_role = public.my_role())));

-- Adding: assigners can give work to anyone; everyone else only to themselves.
drop policy if exists "tasks: insert" on public.tasks;
create policy "tasks: insert" on public.tasks for insert to authenticated
  with check (public.can_assign() or (public.is_approved() and owner_id = auth.uid()
    and (assignee_role is null or assignee_role = public.my_role())));

-- Editing: anyone who can see the task (the trigger below stops reassigning).
drop policy if exists "tasks: update" on public.tasks;
create policy "tasks: update" on public.tasks for update to authenticated
  using (public.is_owner() or (public.is_approved() and (
    owner_id = auth.uid() or created_by = auth.uid() or assignee_role = public.my_role())))
  with check (public.is_owner() or (public.is_approved() and (
    owner_id = auth.uid() or created_by = auth.uid() or assignee_role = public.my_role())));

-- Deleting: full access, or whoever created the task.
drop policy if exists "tasks: delete" on public.tasks;
create policy "tasks: delete" on public.tasks for delete to authenticated
  using (public.is_owner() or created_by = auth.uid());

revoke update on public.tasks from authenticated;
grant update (title, client, service, owner_id, assignee_role, status, cadence, due, done_on, notes) on public.tasks to authenticated;

-- The assigner is always the signed-in person; people who can't assign can only
-- pick up a task for their role (assign it to themselves), not hand it to others.
create or replace function public.task_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    return new;
  end if;
  if not public.can_assign() then
    if new.assignee_role is distinct from old.assignee_role then
      raise exception 'Only the Founder, Developer or Content Manager can change who a task is for';
    end if;
    if new.owner_id is distinct from old.owner_id and new.owner_id is distinct from auth.uid() then
      raise exception 'Only the Founder, Developer or Content Manager can assign tasks to others';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before insert or update on public.tasks
  for each row execute function public.task_guard();

-- 4. Sign-up -------------------------------------------------------------------------
-- Same as 03_invites.sql, with the new roles and the name Google or Apple sends.
-- The sign-up form offers only roles that receive tasks; Developer and Content
-- Manager come from an added email or the role picker.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  em text := lower(new.email);
  is_own boolean := exists (select 1 from public.owner_emails where email = em);
  inv public.member_invites%rowtype;
  signup_roles text[] := array['VIDEO EDITOR', 'WEB DEVELOPER & SEARCH MARKETING SPECIALIST',
                               'CONTENT & SOCIAL MEDIA COORDINATOR', 'GRAPHIC DESIGNER',
                               'WEB DEVELOPER & PAID SOCIAL INTERN', 'CONTENT & SOCIAL MEDIA INTERN'];
  allowed_services text[] := array['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO'];
  nm text := left(trim(coalesce(nullif(m->>'full_name', ''), m->>'name', '')), 80);
  rl text := coalesce(m->>'role_title', '');
  ph text := left(trim(coalesce(m->>'phone', '')), 30);
  sv text[];
  st text := 'pending';
begin
  select * into inv from public.member_invites where email = em;

  if nm = '' then nm := split_part(em, '@', 1); end if;
  if not (rl = any (signup_roles)) then rl := 'Team member'; end if;
  select coalesce(array_agg(x), '{}') into sv
  from jsonb_array_elements_text(coalesce(m->'services', '[]'::jsonb)) as x
  where x = any (allowed_services);

  if is_own then
    rl := 'Founder';
    st := 'approved';
  elsif inv.email is not null then
    nm := inv.full_name;
    rl := inv.role_title;
    if inv.phone <> '' then ph := inv.phone; end if;
    if cardinality(inv.services) > 0 then sv := inv.services; end if;
    st := 'approved';
  end if;

  insert into public.profiles (id, email, full_name, role_title, phone, services, status, is_owner, reviewed_at)
  values (new.id, em, nm, rl, ph, sv, st, is_own, case when st = 'approved' then now() end)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Check: everyone's role, and the task rules in place.
select email, full_name, role_title, status from public.profiles order by is_owner desc, role_title, full_name;
