-- Step 15b (part 2 of 2): sign-up with the website titles. Run after 15a_website_roles.sql. Safe to run again.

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

-- Done. Now run the check query from the top of this file. Anyone still on an old name or Team member: pick their title in Team.
