-- Step 21: a colour label on ideas and copy (Content > Label). Run once in a NEW, EMPTY query.
alter table public.content_entries add column if not exists label text not null default '';
alter table public.content_entries drop constraint if exists content_entries_label_len;
alter table public.content_entries add constraint content_entries_label_len check (length(label) <= 60);
