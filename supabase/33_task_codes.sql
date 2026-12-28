-- Step 33: the next number for a code like Found47_Reel05_122026, counted over ideas, copy AND tasks of that client.
-- The app cannot count this alone, because teammates only see their own tasks. Gives back a number, nothing else.
-- Run once in a NEW, EMPTY query. Safe to run again. No task or idea is changed.
create or replace function public.next_code_number(p_client text, p_format text, p_except text default '')
returns integer language plpgsql stable security definer set search_path = public as $fn$
declare k text := lower(regexp_replace(coalesce(p_client, ''), '[^A-Za-z0-9]', '', 'g')); ideas int; top int;
begin
  if not public.is_approved() then raise exception 'Not allowed'; end if;
  if k = '' or p_format is null or p_format not in ('Reel', 'Carousel', 'Static', 'Story') then return null; end if;
  with mine as (
    select title, kind = 'ideation' and lower(format) = lower(p_format) as idea from public.content_entries
      where 'c' || id <> coalesce(p_except, '') and (lower(regexp_replace(client, '[^A-Za-z0-9]', '', 'g')) = k or lower(title) like k || '\_%')
    union all
    select title, false from public.tasks
      where 't' || id <> coalesce(p_except, '') and (lower(regexp_replace(client, '[^A-Za-z0-9]', '', 'g')) = k or lower(title) like k || '\_%')
  )
  select count(*) filter (where idea),
         max((select max(m[1]::int) from regexp_matches(title, p_format || 's?\s*[-_#:.]?\s*(\d{1,3})(?![0-9A-Za-z])', 'gi') m))
    into ideas, top from mine;
  return greatest(ideas, coalesce(top, 0)) + 1;
end $fn$;
revoke all on function public.next_code_number(text, text, text) from public, anon;
grant execute on function public.next_code_number(text, text, text) to authenticated;
