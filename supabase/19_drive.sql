-- Step 19: Google Drive. Run once in a NEW, EMPTY query.
-- Attachments follow their task or content entry: you only see (and add to) items you can see.
-- drive_files: Drive files attached to a task or a content entry.
-- client_drive: each client's Drive folder.

create table if not exists public.drive_files (
  id bigint generated always as identity primary key,
  item_kind text not null check (item_kind in ('task', 'content')),
  item_id bigint not null,
  file_id text not null check (length(file_id) between 1 and 200),
  name text not null default '' check (length(name) <= 500),
  url text not null default '' check (length(url) <= 1000),
  mime text not null default '' check (length(mime) <= 200),
  added_by uuid references auth.users (id) on delete set null default auth.uid(),
  added_at timestamptz not null default now(),
  unique (item_kind, item_id, file_id)
);
create index if not exists drive_files_item_idx on public.drive_files (item_kind, item_id);
alter table public.drive_files enable row level security;

drop policy if exists "drive_files: read" on public.drive_files;
create policy "drive_files: read" on public.drive_files for select to authenticated
  using (case item_kind
    when 'task' then exists (select 1 from public.tasks t where t.id = drive_files.item_id)
    else exists (select 1 from public.content_entries c where c.id = drive_files.item_id) end);

drop policy if exists "drive_files: add" on public.drive_files;
create policy "drive_files: add" on public.drive_files for insert to authenticated
  with check (case item_kind
    when 'task' then exists (select 1 from public.tasks t where t.id = drive_files.item_id)
    else public.can_edit_content() and exists (select 1 from public.content_entries c where c.id = drive_files.item_id) end);

drop policy if exists "drive_files: remove" on public.drive_files;
create policy "drive_files: remove" on public.drive_files for delete to authenticated
  using (added_by = auth.uid() or public.can_assign() or public.can_edit_content());

revoke all on public.drive_files from anon;
grant select, insert, delete on public.drive_files to authenticated;

create table if not exists public.client_drive (
  client_key text primary key check (length(client_key) between 1 and 160),
  folder_id text not null check (length(folder_id) between 1 and 200),
  folder_name text not null default '' check (length(folder_name) <= 500),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.client_drive enable row level security;

drop policy if exists "client_drive: read" on public.client_drive;
create policy "client_drive: read" on public.client_drive for select to authenticated
  using (public.is_owner() or public.is_approved());

drop policy if exists "client_drive: write" on public.client_drive;
create policy "client_drive: write" on public.client_drive for all to authenticated
  using (public.is_owner() or public.can_edit_content())
  with check (public.is_owner() or public.can_edit_content());

revoke all on public.client_drive from anon;
grant select, insert, update, delete on public.client_drive to authenticated;
