-- Step 4: roles from the shaffedits.com team page, and Google / Apple sign-in.
-- Run after 03_invites.sql. Dashboard > SQL Editor > New query > paste > Run.
-- Safe to run again.
--
-- What changes:
--   * The role list now matches the website team page.
--   * Accounts made with "Continue with Google" (or Apple) get their name from
--     Google. They still wait for the owner's approval, unless the owner already
--     added their email under "Add a team member" (then they get straight in
--     with the role the owner chose).
--   * Existing accounts and added emails keep the role they already have.

-- Added emails: allow the new roles. NOT VALID keeps rows added before this change.
alter table public.member_invites drop constraint if exists member_invites_role_title_check;
alter table public.member_invites add constraint member_invites_role_title_check
  check (role_title in ('Video Editor', 'Web Developer & Search Marketing Specialist', 'Content & Social Media Coordinator',
                        'Graphic Designer', 'Web Developer & Paid Social Intern', 'Content & Social Media Intern')) not valid;

-- Sign-up: same as 03_invites.sql, with the new roles and Google's name field.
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
  roles text[] := array['Video Editor', 'Web Developer & Search Marketing Specialist', 'Content & Social Media Coordinator',
                        'Graphic Designer', 'Web Developer & Paid Social Intern', 'Content & Social Media Intern'];
  allowed_services text[] := array['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO'];
  nm text := left(trim(coalesce(nullif(m->>'full_name', ''), m->>'name', '')), 80);
  rl text := coalesce(m->>'role_title', '');
  ph text := left(trim(coalesce(m->>'phone', '')), 30);
  sv text[];
  st text := 'pending';
begin
  select * into inv from public.member_invites where email = em;

  if nm = '' then nm := split_part(em, '@', 1); end if;
  if not (rl = any (roles)) then rl := 'Team member'; end if;
  select coalesce(array_agg(x), '{}') into sv
  from jsonb_array_elements_text(coalesce(m->'services', '[]'::jsonb)) as x
  where x = any (allowed_services);

  if is_own then
    rl := 'Owner';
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

-- Check: the roles allowed for added emails.
select pg_get_constraintdef(oid) as allowed_roles
from pg_constraint where conname = 'member_invites_role_title_check';
