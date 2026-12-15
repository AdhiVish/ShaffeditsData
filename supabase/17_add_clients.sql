-- Add the agency's clients (names only; fill in details on the Clients page). Safe to run again: existing names are skipped.
insert into public.clients (name)
values ('Shaff Edits'), ('Lspace'), ('NRE')
on conflict ((lower(trim(name)))) do nothing;
