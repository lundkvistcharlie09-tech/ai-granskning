-- Team: kunden skickar en inbjudningslänk, den anställde godkänner och dyker då upp i listan.
-- Kör i Supabase SQL-editorn.
create table if not exists team_members (
  id uuid default uuid_generate_v4() primary key,
  audit_id uuid references audits(id) on delete cascade not null,
  name text,
  access_token text not null unique,
  accepted boolean not null default false,
  revoked boolean not null default false,
  created_at timestamptz default now(),
  accepted_at timestamptz,
  last_seen_at timestamptz
);
create index if not exists team_members_audit_idx on team_members (audit_id);
alter table team_members enable row level security;
