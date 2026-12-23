-- Step 26: colour labels on tasks and client logos (Tasks page). Run once in a NEW, EMPTY query. Safe to run again.
alter table public.tasks add column if not exists label text not null default '';
alter table public.tasks drop constraint if exists tasks_label_len;
alter table public.tasks add constraint tasks_label_len check (length(label) <= 60);
grant update (label) on public.tasks to authenticated;

create table if not exists public.client_logos (
  client_key text primary key check (length(client_key) between 1 and 160),
  logo text not null check (logo like 'data:image/%' and length(logo) <= 200000),
  updated_at timestamptz not null default now()
);
alter table public.client_logos enable row level security;
drop policy if exists "logos: read" on public.client_logos;
create policy "logos: read" on public.client_logos for select to authenticated using (public.is_approved());
drop policy if exists "logos: add" on public.client_logos;
create policy "logos: add" on public.client_logos for insert to authenticated with check (public.can_edit_content());
drop policy if exists "logos: change" on public.client_logos;
create policy "logos: change" on public.client_logos for update to authenticated using (public.can_edit_content()) with check (public.can_edit_content());
revoke all on public.client_logos from anon;
grant select, insert, update on public.client_logos to authenticated;
