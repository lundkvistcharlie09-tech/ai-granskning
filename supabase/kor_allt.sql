-- AI-granskning: alla tillägg i databasen, i rätt ordning. Går att köra flera gånger.

-- ===== migration_chat.sql =====
-- Chatt mellan kund och ansvariga (Charlie, Felix) + mötesbokning. Kör i Supabase SQL-editorn.
create table if not exists chat_messages (
  id uuid default uuid_generate_v4() primary key,
  audit_id uuid references audits(id) on delete cascade not null,
  person text not null check (person in ('charlie', 'felix')),
  sender text not null check (sender in ('customer', 'staff')),
  kind text not null default 'text' check (kind in ('text', 'meeting')),
  body text not null,
  read_by_staff boolean not null default false,
  read_by_customer boolean not null default false,
  created_at timestamptz default now()
);
create index if not exists chat_messages_thread_idx on chat_messages (audit_id, person, created_at);
create index if not exists chat_messages_person_idx on chat_messages (person, created_at desc);
alter table chat_messages enable row level security;

create table if not exists meetings (
  id uuid default uuid_generate_v4() primary key,
  audit_id uuid references audits(id) on delete cascade not null,
  person text not null check (person in ('charlie', 'felix')),
  starts_at timestamptz not null,
  duration_min int not null default 30,
  reason text not null,
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_at timestamptz default now(),
  cancelled_at timestamptz
);
-- samma person kan inte dubbelbokas på samma tid
create unique index if not exists meetings_slot_uq on meetings (person, starts_at) where status = 'booked';
create index if not exists meetings_audit_idx on meetings (audit_id, starts_at);
alter table meetings enable row level security;

-- ===== migration_team.sql =====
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

-- ===== migration_groups.sql =====
-- Roller och chattgrupper i kundens team. Kör efter migration_team.sql, i Supabase SQL-editorn.
alter table team_members add column if not exists role text not null default 'member';

create table if not exists chat_groups (
  id uuid default uuid_generate_v4() primary key,
  audit_id uuid references audits(id) on delete cascade not null,
  name text not null,
  created_by text not null,            -- 'owner' eller en medarbetares id
  created_at timestamptz default now()
);
create index if not exists chat_groups_audit_idx on chat_groups (audit_id);

create table if not exists chat_group_members (
  id uuid default uuid_generate_v4() primary key,
  group_id uuid references chat_groups(id) on delete cascade not null,
  member_key text not null,            -- 'owner' eller en medarbetares id
  last_read_at timestamptz default now(),
  unique (group_id, member_key)
);

create table if not exists group_messages (
  id uuid default uuid_generate_v4() primary key,
  group_id uuid references chat_groups(id) on delete cascade not null,
  sender_key text not null,
  sender_name text not null,
  body text not null,
  created_at timestamptz default now()
);
create index if not exists group_messages_group_idx on group_messages (group_id, created_at);

alter table chat_groups enable row level security;
alter table chat_group_members enable row level security;
alter table group_messages enable row level security;

-- ===== migration_monitoring.sql =====
-- Löpande bevakning: kunder som valt att gå vidare efter de sju dagarna. Kör i Supabase SQL-editorn.
alter table audits add column if not exists monitoring_active boolean not null default false;
alter table audits add column if not exists monitoring_since timestamptz;

-- ===== migration_help_requests.sql =====
create table if not exists help_requests (
  id uuid default uuid_generate_v4() primary key,
  audit_id uuid references audits(id) on delete cascade not null,
  message text,
  status text default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz default now(),
  resolved_at timestamptz
);
create index if not exists help_requests_status_idx on help_requests (status, created_at desc);
alter table help_requests enable row level security;

-- ===== migration_finance.sql =====
create table if not exists finance_entries (
  id uuid default uuid_generate_v4() primary key,
  kind text not null check (kind in ('income', 'cost')),
  amount numeric(12,2) not null check (amount >= 0),
  description text,
  audit_id uuid references audits(id) on delete set null,
  entry_date date not null default current_date,
  created_at timestamptz default now()
);
create index if not exists finance_entries_date_idx on finance_entries (entry_date desc);
alter table finance_entries enable row level security;
