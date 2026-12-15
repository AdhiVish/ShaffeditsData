-- Step 15: roles = the team titles on the Shaff Edits website, and each person on their own title.
-- Run after 14_clients_hidden.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- (If you ever re-run 01-04, run this file again afterwards: they still use the old names.)
--
-- Title                                         What it can do (enforced here, not just in the app)
--   Founder & Creative Director                 owner account: sees and manages everything, approves accounts
--   Web Developer & Search Marketing Specialist sees and manages everything, approves accounts
--   Content & Social Media Coordinator          assigns tasks to anyone; edits the Content tab
--   Video Editor, Graphic Designer,
--   Web Developer & Paid Social Intern,
--   Content & Social Media Intern               receive tasks; can only add tasks for themselves
--
-- Old name                  -> new title
--   Founder                 -> Founder & Creative Director (or the owner email's own title, see 1.)
--   Developer               -> Web Developer & Search Marketing Specialist
--   Content Manager         -> Content & Social Media Coordinator
--   Meta Ads Manager        -> Web Developer & Paid Social Intern
--   Social Media Intern     -> Content & Social Media Intern
--   ALL-CAPS titles         -> the same title in normal case
--
-- Titles are always compared whole: "Web Developer & Paid Social Intern" never counts as full access.

-- 0. Before: everyone's role now (for comparison with the check at the end).
select email, full_name, role_title, status, is_owner from public.profiles order by is_owner desc, role_title, full_name;

-- 1. Owner emails get their person's title -------------------------------------------
alter table public.owner_emails add column if not exists role_title text not null default 'Founder & Creative Director';
update public.owner_emails set role_title = 'Founder & Creative Director' where email = 'hi@shaffedits.com';              -- Shafeeq
update public.owner_emails set role_title = 'Founder & Creative Director' where email = 'shaffedits.dev@gmail.com';       -- company login

-- 2. Take off the old role lists so the names can change ------------------------------
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.tasks'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%assignee_role%' loop
    execute format('alter table public.tasks drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint
           where conrelid = 'public.member_invites'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role_title%' loop
    execute format('alter table public.member_invites drop constraint %I', c.conname);
  end loop;
end $$;

-- 3. Rename ---------------------------------------------------------------------------
create or replace function public.website_role(r text)
returns text
language sql
immutable
set search_path = public
as $$
  select case lower(trim(coalesce(r, '')))
    when 'founder' then 'Founder & Creative Director'
    when 'founder & creative director' then 'Founder & Creative Director'
    when 'developer' then 'Web Developer & Search Marketing Specialist'
    when 'web developer & search marketing specialist' then 'Web Developer & Search Marketing Specialist'
    when 'content manager' then 'Content & Social Media Coordinator'
    when 'content & social media coordinator' then 'Content & Social Media Coordinator'
    when 'video editor' then 'Video Editor'
    when 'graphic designer' then 'Graphic Designer'
    when 'meta ads manager' then 'Web Developer & Paid Social Intern'
    when 'web developer & paid social intern' then 'Web Developer & Paid Social Intern'
    when 'social media intern' then 'Content & Social Media Intern'
    when 'content & social media intern' then 'Content & Social Media Intern'
    else r end;
$$;

update public.profiles set role_title = public.website_role(role_title)
  where not is_owner and role_title is distinct from public.website_role(role_title);
update public.tasks set assignee_role = public.website_role(assignee_role)
  where assignee_role is not null and assignee_role is distinct from public.website_role(assignee_role);
update public.member_invites set role_title = public.website_role(role_title)
  where role_title is distinct from public.website_role(role_title);

-- Owner accounts: their owner email's title.
update public.profiles p set role_title = o.role_title
  from public.owner_emails o where p.is_owner and lower(p.email) = o.email and p.role_title is distinct from o.role_title;

-- 4. Each person on their own website title.
-- Adhi: by email only (this title has full access, so never by name).
update public.profiles set role_title = 'Web Developer & Search Marketing Specialist'
  where lower(email) = 'adhi@shaffedits.com' and not is_owner
    and role_title is distinct from 'Web Developer & Search Marketing Specialist';
-- Not signed up yet? Then signing up with adhi@shaffedits.com gives this title straight away (step 5 adds the role list back).
insert into public.member_invites (email, full_name, role_title)
  select 'adhi@shaffedits.com', 'Adhi', 'Web Developer & Search Marketing Specialist'
  where not exists (select 1 from public.profiles where lower(email) = 'adhi@shaffedits.com')
on conflict (email) do update set role_title = excluded.role_title;
-- Everyone else: approved accounts that aren't owners, matched by first name. Shafeeq is hi@ (owner email above).
update public.profiles p set role_title = m.title
  from (values ('rukshandha', 'Video Editor'),
               ('ruks',       'Video Editor'),
               ('ruksh',      'Video Editor'),
               ('juhainah',   'Content & Social Media Coordinator'),
               ('sadeeya',    'Graphic Designer'),
               ('shoaib',     'Web Developer & Paid Social Intern'),
               ('sanah',      'Content & Social Media Intern'),
               ('rifa',       'Content & Social Media Intern')) as m(first, title)
  where not p.is_owner
    -- Receive-only titles: approved or waiting accounts. The Coordinator (can assign): approved only.
    and (p.status = 'approved' or (p.status = 'pending' and m.title <> 'Content & Social Media Coordinator'))
    and split_part(lower(trim(p.full_name)), ' ', 1) = m.first
    and p.role_title is distinct from m.title;

-- 5. Put the role lists back with the new titles ----------------------------------------
alter table public.member_invites add constraint member_invites_role_title_check
  check (role_title in ('Web Developer & Search Marketing Specialist', 'Content & Social Media Coordinator',
                        'Video Editor', 'Graphic Designer',
                        'Web Developer & Paid Social Intern', 'Content & Social Media Intern')) not valid;
alter table public.tasks add constraint tasks_assignee_role_check
  check (assignee_role is null or assignee_role in ('Web Developer & Search Marketing Specialist', 'Content & Social Media Coordinator',
                        'Video Editor', 'Graphic Designer',
                        'Web Developer & Paid Social Intern', 'Content & Social Media Intern')) not valid;

-- 6. Who can do what, with the new titles ------------------------------------------------
-- Full access (kept under its old name so every earlier rule picks it up).
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select status = 'approved' and (is_owner or role_title in ('Founder & Creative Director', 'Web Developer & Search Marketing Specialist'))
                   from public.profiles where id = auth.uid()), false);
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

-- Can assign tasks to other people: full access, or the Content & Social Media Coordinator.
create or replace function public.can_assign()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_owner() or coalesce(public.my_role() = 'Content & Social Media Coordinator', false);
$$;
revoke all on function public.can_assign() from public;
grant execute on function public.can_assign() to authenticated;

-- Can edit the Content tab: full access, or the Content & Social Media Coordinator.
create or replace function public.can_edit_content()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_owner() or coalesce(public.my_role() = 'Content & Social Media Coordinator', false);
$$;
revoke all on function public.can_edit_content() from public;
grant execute on function public.can_edit_content() to authenticated;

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
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can change who a task is for';
    end if;
    if new.owner_id is distinct from old.owner_id and new.owner_id is distinct from auth.uid() then
      raise exception 'Only the Founder, the Web Developer or the Content & Social Media Coordinator can assign tasks to others';
    end if;
  end if;
  return new;
end;
$$;

-- 7. Sign-up: the form offers only roles that receive tasks; the Web Developer and the
--    Coordinator titles come from an added email or the role picker in the Team tab.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  em text := lower(new.email);
  own public.owner_emails%rowtype;
  inv public.member_invites%rowtype;
  signup_roles text[] := array['Video Editor', 'Graphic Designer',
                               'Web Developer & Paid Social Intern', 'Content & Social Media Intern'];
  allowed_services text[] := array['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO'];
  nm text := left(trim(coalesce(nullif(m->>'full_name', ''), m->>'name', '')), 80);
  rl text := public.website_role(coalesce(m->>'role_title', ''));
  ph text := left(trim(coalesce(m->>'phone', '')), 30);
  sv text[];
  st text := 'pending';
begin
  select * into own from public.owner_emails where email = em;
  select * into inv from public.member_invites where email = em;

  if nm = '' then nm := split_part(em, '@', 1); end if;
  if not (rl = any (signup_roles)) then rl := 'Team member'; end if;
  select coalesce(array_agg(x), '{}') into sv
  from jsonb_array_elements_text(coalesce(m->'services', '[]'::jsonb)) as x
  where x = any (allowed_services);

  if own.email is not null then
    rl := own.role_title;
    st := 'approved';
  elsif inv.email is not null then
    nm := inv.full_name;
    rl := inv.role_title;
    if inv.phone <> '' then ph := inv.phone; end if;
    if cardinality(inv.services) > 0 then sv := inv.services; end if;
    st := 'approved';
  end if;

  insert into public.profiles (id, email, full_name, role_title, phone, services, status, is_owner, reviewed_at)
  values (new.id, em, nm, rl, ph, sv, st, own.email is not null, case when st = 'approved' then now() end)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Check: everyone's role now. Anyone still on an old name or "Team member": pick their title in Team.
select email, full_name, role_title, status, is_owner from public.profiles order by is_owner desc, role_title, full_name;
