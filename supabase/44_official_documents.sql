-- Step 44: lets the Documents page save Experience and Relieving Letters.
-- Dashboard > SQL Editor > New query > paste > Run. Safe to run again. Needs 24_hr_documents.sql first.

alter table public.hr_documents drop constraint if exists hr_documents_template_check;
alter table public.hr_documents add constraint hr_documents_template_check
  check (template in ('offer', 'appointment', 'agreement', 'nda', 'confirmation', 'internship', 'experience', 'relieving', 'settings'));
