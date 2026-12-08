-- Step 8: leave requests. Teammates apply; only the Founder's owner account(s) approve or deny.
-- Run after 07_content.sql. Dashboard > SQL Editor > New query > paste > Run. Safe to run again.

create table if not exists public.leave_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  leave_type text not null check (leave_type in ('Planned', 'Unplanned', 'Sick')),
  start_date date not null,
  end_date date not null,
  reason text not null check (length(trim(reason)) between 10 and 2000),
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Denied', 'Cancelled')),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  decision_note text not null default '' check (length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 60)
);
create index if not exists leave_user_idx on public.leave_requests (user_id, start_date desc);
create index if not exists leave_status_idx on public.leave_requests (status, start_date);

alter table public.leave_requests enable row level security;
-- Your own requests; owner accounts see everyone's.
drop policy if exists "leave: own or owner" on public.leave_requests;
create policy "leave: own or owner" on public.leave_requests for select to authenticated
  using (user_id = auth.uid() or public.is_true_owner());
revoke all on public.leave_requests from anon, authenticated;
grant select on public.leave_requests to authenticated;

-- Apply for leave.
create or replace function public.request_leave(p_type text, p_start date, p_end date, p_reason text)
returns public.leave_requests
language plpgsql
security definer
set search_path = public
as $$
declare r public.leave_requests;
begin
  if auth.uid() is null or not public.is_approved() then raise exception 'Not allowed'; end if;
  if p_start < (now() at time zone 'Asia/Kolkata')::date - 30 then raise exception 'Start date is too far in the past'; end if;
  if exists (select 1 from public.leave_requests where user_id = auth.uid() and status in ('Pending', 'Approved')
             and start_date <= p_end and end_date >= p_start) then
    raise exception 'You already have leave on some of these dates';
  end if;
  insert into public.leave_requests (user_id, leave_type, start_date, end_date, reason)
  values (auth.uid(), p_type, p_start, p_end, trim(p_reason)) returning * into r;
  return r;
end;
$$;

-- Withdraw your own request while it is still pending.
create or replace function public.cancel_leave(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.leave_requests set status = 'Cancelled'
  where id = p_id and user_id = auth.uid() and status = 'Pending';
end;
$$;

-- Approve or deny (owner accounts only).
create or replace function public.decide_leave(p_id bigint, p_approve boolean, p_note text default '')
returns public.leave_requests
language plpgsql
security definer
set search_path = public
as $$
declare r public.leave_requests;
begin
  if not public.is_true_owner() then raise exception 'Only the Founder can approve leave'; end if;
  update public.leave_requests
  set status = case when p_approve then 'Approved' else 'Denied' end,
      decided_by = auth.uid(), decided_at = now(), decision_note = left(coalesce(p_note, ''), 500)
  where id = p_id and status = 'Pending'
  returning * into r;
  if r.id is null then raise exception 'This request was already decided or withdrawn'; end if;
  return r;
end;
$$;

revoke all on function public.request_leave(text, date, date, text) from public;
revoke all on function public.cancel_leave(bigint) from public;
revoke all on function public.decide_leave(bigint, boolean, text) from public;
grant execute on function public.request_leave(text, date, date, text) to authenticated;
grant execute on function public.cancel_leave(bigint) to authenticated;
grant execute on function public.decide_leave(bigint, boolean, text) to authenticated;

select 'leave_requests' as table_name, relrowsecurity as rls_on from pg_class where relname = 'leave_requests';
