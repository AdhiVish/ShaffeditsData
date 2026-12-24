-- Step 27: reference links and images on tasks. Run once in a NEW, EMPTY query. Safe to run again.
-- They follow their task: you only see (and add to) tasks you can see, and they go when the task is deleted.
create table if not exists public.task_refs (
  id bigint generated always as identity primary key,
  task_id bigint not null references public.tasks (id) on delete cascade,
  kind text not null,
  url text not null,
  name text not null default '' check (length(name) <= 300),
  added_by uuid references public.profiles (id) on delete set null default auth.uid(),
  added_at timestamptz not null default now(),
  constraint task_refs_url check (
    (kind = 'link' and url ~* '^https?://' and length(url) <= 2000)
    or (kind = 'image' and url ~ '^data:image/(png|jpeg);base64,' and length(url) <= 620000))
);
create index if not exists task_refs_task_idx on public.task_refs (task_id);
alter table public.task_refs enable row level security;

drop policy if exists "task_refs: read" on public.task_refs;
create policy "task_refs: read" on public.task_refs for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));
drop policy if exists "task_refs: add" on public.task_refs;
create policy "task_refs: add" on public.task_refs for insert to authenticated
  with check (added_by = auth.uid() and (public.is_owner() or public.is_approved())
    and exists (select 1 from public.tasks t where t.id = task_id));
drop policy if exists "task_refs: remove" on public.task_refs;
create policy "task_refs: remove" on public.task_refs for delete to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id) and (added_by = auth.uid() or public.can_assign()));

revoke all on public.task_refs from anon, authenticated;
grant select, insert, delete on public.task_refs to authenticated;
