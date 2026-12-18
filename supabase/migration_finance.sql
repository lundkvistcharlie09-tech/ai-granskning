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
