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
