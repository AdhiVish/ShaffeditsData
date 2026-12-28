-- Step 29: everyone on the team can change the label and status of an idea or copy (e.g. mark it Completed).
-- The text, title, dates and deleting stay with the content team. Run once in a NEW, EMPTY query. Safe to run again.
create or replace function public.set_content_status(p_id bigint, p_status text default null, p_label text default null)
returns void language plpgsql security definer set search_path = public as $fn$
declare k text; st text;
begin
  if not public.is_approved() then raise exception 'Not allowed'; end if;
  select kind into k from public.content_entries where id = p_id;
  if k is null then raise exception 'This entry is no longer here'; end if;
  if p_status is not null and not (p_status = any (case k
      when 'copy' then array['To write', 'Writing', 'In review', 'Approved', 'Sent to client']
      else array['Brainstorm', 'Under review', 'Revisions', 'Finalized'] end)) then
    raise exception 'Unknown status';
  end if;
  update public.content_entries set status = coalesce(p_status, status), label = coalesce(p_label, label) where id = p_id;
  -- The "Write copy" task of a copy always shows the same stage.
  if k = 'copy' and p_status is not null then
    st := case p_status when 'To write' then 'To do' when 'Writing' then 'In progress' when 'Sent to client' then 'Shared with client' else p_status end;
    update public.tasks set status = st, stage = null, label = '',
      done_on = case when st = 'Shared with client' then (now() at time zone 'Asia/Kolkata')::date end
    where content_id = p_id and status <> st;
  end if;
end $fn$;
revoke all on function public.set_content_status(bigint, text, text) from public, anon;
grant execute on function public.set_content_status(bigint, text, text) to authenticated;
