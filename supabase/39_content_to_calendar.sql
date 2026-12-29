-- Step 39: moving an idea to copywriting puts it on the client's calendar, in Week 1, 2, 3 or 4.
-- Run after 36, 37 and 38, whole, in a NEW, EMPTY query. Safe to run again. No existing entry or post is changed.
-- The content team places posts through place_content_on_calendar() only; they still cannot open or read the calendars.
do $$ begin
  if to_regprocedure('public.calendar_place(bigint, boolean)') is null then
    raise exception 'Run 36_share_to_calendar.sql first. Nothing was changed.';
  end if;
end $$;

alter table public.content_entries add column if not exists calendar_week int;
alter table public.content_entries drop constraint if exists content_entries_calendar_week_check;
alter table public.content_entries add constraint content_entries_calendar_week_check check (calendar_week between 1 and 4);
alter table public.content_entries add column if not exists calendar_month date;
alter table public.calendar_items add column if not exists content_id bigint references public.content_entries (id) on delete set null;
create unique index if not exists calendar_items_content_key on public.calendar_items (content_id) where content_id is not null;

-- Takes a copy off the calendar but keeps the place in the weekly plan. A post that a task was shared to stays.
create or replace function public.calendar_unplace_content(p_copy bigint)
returns void language sql security definer set search_path = public as $fn$
  update public.calendar_items set content_id = null where content_id = p_copy and task_id is not null;
  update public.calendar_items
  set content_id = null, title = '', caption = '', notes = '', post_date = null, reel_date = null, status = 'Planned'
  where content_id = p_copy;
$fn$;

-- p_week null takes it off the calendar. p_month: any day in the month; empty = the publish date's month, or this month.
create or replace function public.place_content_on_calendar(p_copy bigint, p_week int, p_month date default null)
returns jsonb language plpgsql security definer set search_path = public as $fn$
declare
  c public.content_entries; cal public.client_calendars; old public.calendar_items;
  typ text; mon date; this date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date; m int; target bigint; free_slot int; span text; pd date;
begin
  if not public.can_edit_content() then raise exception 'Only the content team can put content on the calendar'; end if;
  select * into c from public.content_entries where id = p_copy and kind = 'copy' for update;
  if not found then raise exception 'This copy is no longer here'; end if;
  select * into old from public.calendar_items where content_id = p_copy;
  if old.task_id is not null then
    raise exception 'This post was already shared with the client from its task. Change the due date of the task to move it';
  end if;
  if p_week is null then
    perform public.calendar_unplace_content(p_copy);
    update public.content_entries set calendar_week = null, calendar_month = null where id = p_copy;
    return jsonb_build_object('calendar_id', null, 'month', null, 'month_no', null, 'week_no', null);
  end if;
  if p_week not between 1 and 4 then raise exception 'Choose Week 1, 2, 3 or 4'; end if;
  if trim(c.client) = '' then raise exception 'Choose the client first'; end if;
  if trim(c.title) = '' then raise exception 'Give it a title first'; end if;
  typ := case c.format when 'Story' then 'Stories' else c.format end;
  if typ not in ('Reel', 'Static', 'Carousel', 'Stories') then raise exception 'Choose the format first'; end if;
  mon := date_trunc('month', coalesce(p_month, c.publish_date, (now() at time zone 'Asia/Kolkata')::date))::date;

  -- One at a time per client, so two people cannot take the same place or make two calendars.
  perform pg_advisory_xact_lock(hashtext('client-calendar:' || public.calendar_key(c.client)));
  select * into cal from public.client_calendars x
  where public.calendar_key(x.client_name) = public.calendar_key(c.client)
    and mon >= x.start_month and mon < x.start_month + make_interval(months => x.months)
  order by x.start_month desc, x.id desc limit 1 for update;
  if not found then
    select string_agg(to_char(x.start_month, 'FMMon YYYY') || ' to ' || to_char(x.start_month + make_interval(months => x.months - 1), 'FMMon YYYY'), ', ' order by x.start_month)
      into span from public.client_calendars x where public.calendar_key(x.client_name) = public.calendar_key(c.client);
    if span is not null then
      raise exception 'The calendar for % covers %, not %. Change the publish date, or ask the Founder to make the calendar longer', trim(c.client), span, to_char(mon, 'FMMonth YYYY');
    end if;
    -- A new calendar starts this month when that still covers the chosen one, so this month's posts fit too.
    insert into public.client_calendars (client_name, start_month, months)
    values (trim(c.client), case when mon > this and mon < this + interval '3 months' then this else mon end, 3) returning * into cal;
    insert into public.calendar_items (calendar_id, month_no, week_no, slot, content_type)
    select cal.id, a, w, s, (array['Reel', 'Static', 'Reel', 'Carousel', 'Stories'])[s]
    from generate_series(1, 3) a, generate_series(1, 4) w, generate_series(1, 5) s;
  end if;
  m := (extract(year from mon)::int - extract(year from cal.start_month)::int) * 12
     + extract(month from mon)::int - extract(month from cal.start_month)::int + 1;
  -- The posting day is filled in only when the publish date is really in the chosen week.
  pd := case when date_trunc('month', c.publish_date)::date = mon and least(4, (extract(day from c.publish_date)::int - 1) / 7 + 1) = p_week then c.publish_date end;

  if old.id is not null and old.calendar_id = cal.id and old.month_no = m and old.week_no = p_week then
    target := old.id;
  else
    -- A post already typed in with this name is that post; then an open place of the same type; then a new one.
    select id into target from public.calendar_items
    where calendar_id = cal.id and month_no = m and week_no = p_week and content_id is null and task_id is null and lower(trim(title)) = lower(trim(c.title))
    order by slot limit 1;
    if target is null then
      select id into target from public.calendar_items
      where calendar_id = cal.id and month_no = m and week_no = p_week and content_id is null and task_id is null and content_type = typ
        and title = '' and caption = '' and notes = '' and post_date is null and reel_date is null and status = 'Planned'
      order by slot limit 1;
    end if;
    if target is null then
      select min(s) into free_slot from generate_series(1, 10) s
      where not exists (select 1 from public.calendar_items where calendar_id = cal.id and month_no = m and week_no = p_week and slot = s);
      if free_slot is not null then
        insert into public.calendar_items (calendar_id, month_no, week_no, slot, content_type)
        values (cal.id, m, p_week, free_slot, typ) returning id into target;
      else
        select id into target from public.calendar_items
        where calendar_id = cal.id and month_no = m and week_no = p_week and content_id is null and task_id is null
          and title = '' and caption = '' and notes = '' and post_date is null and reel_date is null and status = 'Planned'
        order by slot limit 1;
      end if;
    end if;
    if target is null then
      raise exception 'Week % of % already has 10 posts. Choose another week', p_week, to_char(mon, 'FMMonth YYYY');
    end if;
    if old.id is not null then perform public.calendar_unplace_content(p_copy); end if;
  end if;
  update public.calendar_items set
    content_id = p_copy, title = trim(c.title), content_type = typ,
    post_date = case when pd is not null then pd when old.id is null or old.id = target then post_date end,
    reel_date = coalesce(old.reel_date, reel_date), caption = coalesce(nullif(old.caption, ''), caption),
    notes = coalesce(nullif(old.notes, ''), notes), status = coalesce(old.status, status)
  where id = target;
  update public.content_entries set calendar_week = p_week, calendar_month = mon where id = p_copy;
  return jsonb_build_object('calendar_id', cal.id, 'month', mon, 'month_no', m, 'week_no', p_week);
end $fn$;

-- The post keeps the name and type of its copy, however it is saved (a shared task's name comes first: step 36).
create or replace function public.calendar_item_from_content()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare c public.content_entries;
begin
  if new.content_id is null or new.task_id is not null then return new; end if;
  select * into c from public.content_entries where id = new.content_id;
  if found then
    new.title := coalesce(nullif(trim(c.title), ''), new.title);
    new.content_type := case when c.format = 'Story' then 'Stories' when c.format in ('Reel', 'Static', 'Carousel') then c.format else new.content_type end;
  end if;
  return new;
end $fn$;
drop trigger if exists calendar_items_from_content on public.calendar_items;
create trigger calendar_items_from_content before insert or update on public.calendar_items
  for each row execute function public.calendar_item_from_content();

-- Renamed or another format: the post follows. Another client: it comes off, so it is never on the wrong client's page.
create or replace function public.calendar_follow_content()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if tg_op = 'DELETE' then perform public.calendar_unplace_content(old.id); return old; end if;
  if public.calendar_key(new.client) <> public.calendar_key(old.client) then
    perform public.calendar_unplace_content(old.id);
    new.calendar_week := null; new.calendar_month := null;
  end if;
  return new;
end $fn$;
drop trigger if exists content_calendar_leave on public.content_entries;
create trigger content_calendar_leave before delete or update of client on public.content_entries
  for each row when (old.kind = 'copy') execute function public.calendar_follow_content();

create or replace function public.calendar_rename_content()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  update public.calendar_items set updated_at = now() where content_id = new.id; -- the trigger above fills in the name and type
  return null;
end $fn$;
drop trigger if exists content_calendar_rename on public.content_entries;
create trigger content_calendar_rename after update of title, format on public.content_entries
  for each row when (new.kind = 'copy') execute function public.calendar_rename_content();

-- A task with the same name is shared with the client: one post, not two.
create or replace function public.calendar_one_post()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare twin public.calendar_items; mon date;
begin
  if new.content_id is null then
    select i.* into twin from public.calendar_items i where i.calendar_id = new.calendar_id and i.id <> new.id
      and i.content_id is not null and i.task_id is null and lower(trim(i.title)) = lower(trim(new.title)) limit 1;
    if twin.id is null then return null; end if;
    perform public.calendar_unplace_content(twin.content_id);
    update public.calendar_items set content_id = twin.content_id, reel_date = coalesce(reel_date, twin.reel_date),
      caption = coalesce(nullif(caption, ''), twin.caption), notes = coalesce(nullif(notes, ''), twin.notes) where id = new.id;
  end if;
  select (start_month + make_interval(months => new.month_no - 1))::date into mon from public.client_calendars where id = new.calendar_id;
  update public.content_entries set calendar_week = new.week_no, calendar_month = mon where id = coalesce(new.content_id, twin.content_id);
  return null;
end $fn$;
drop trigger if exists calendar_items_one_post on public.calendar_items;
create trigger calendar_items_one_post after update on public.calendar_items
  for each row when (new.task_id is not null and old.task_id is distinct from new.task_id) execute function public.calendar_one_post();

-- The post was deleted on the calendar: the copy no longer says it is there.
create or replace function public.calendar_post_deleted()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  update public.content_entries set calendar_week = null, calendar_month = null where id = old.content_id;
  return null;
end $fn$;
drop trigger if exists calendar_items_deleted on public.calendar_items;
create trigger calendar_items_deleted after delete on public.calendar_items
  for each row when (old.content_id is not null) execute function public.calendar_post_deleted();

revoke all on function public.calendar_unplace_content(bigint), public.place_content_on_calendar(bigint, int, date), public.calendar_item_from_content(),
  public.calendar_follow_content(), public.calendar_rename_content(), public.calendar_one_post(), public.calendar_post_deleted() from public, anon, authenticated;
grant execute on function public.place_content_on_calendar(bigint, int, date) to authenticated;
notify pgrst, 'reload schema';
