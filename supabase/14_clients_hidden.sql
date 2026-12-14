-- Step 14: deleting clients that tasks or content still name. Run after 13_clients.sql.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
--
-- A client deleted from the Clients page while tasks, content or proposals still use its name is
-- kept as a hidden row (details cleared), so the name does not come back as "Not saved".
-- Its tasks, content and proposals are not changed. Adding the client again un-hides it.
-- Until this is run, such deletes are remembered only in the browser that made them.

alter table public.clients add column if not exists hidden boolean not null default false;

-- Check: should return one row, hidden | boolean.
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'clients' and column_name = 'hidden';
