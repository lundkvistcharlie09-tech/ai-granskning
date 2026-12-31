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
