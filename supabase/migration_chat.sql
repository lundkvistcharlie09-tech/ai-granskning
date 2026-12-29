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
