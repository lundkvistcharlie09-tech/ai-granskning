-- Löpande bevakning: kunder som valt att gå vidare efter de sju dagarna. Kör i Supabase SQL-editorn.
alter table audits add column if not exists monitoring_active boolean not null default false;
alter table audits add column if not exists monitoring_since timestamptz;
