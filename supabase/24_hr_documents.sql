-- Step 24: HR documents (Documents page: offer letters, appointment letters, agreements, NDAs).
-- Founder and Developer only: they hold salaries, PAN and home addresses.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Until this is run, documents are saved in the browser that made them.

create table if not exists public.hr_documents (
  id bigint generated always as identity primary key,
  template text not null check (template in ('offer', 'appointment', 'agreement', 'nda', 'confirmation', 'settings')),
  title text not null default '' check (length(title) <= 300),
  employee text not null default '' check (length(employee) <= 200),
  designation text not null default '' check (length(designation) <= 200),
  reference text not null default '' check (length(reference) <= 100),
  data jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists hr_documents_touch on public.hr_documents;
create trigger hr_documents_touch before update on public.hr_documents
  for each row execute function public.touch_updated_at();

alter table public.hr_documents enable row level security;

drop policy if exists "hr_documents: owners" on public.hr_documents;
create policy "hr_documents: owners" on public.hr_documents for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

revoke all on public.hr_documents from anon;
grant select, insert, update, delete on public.hr_documents to authenticated;
