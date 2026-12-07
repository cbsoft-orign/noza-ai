alter table shops
  add column if not exists status text check (status in ('active', 'suspended')) default 'active',
  add column if not exists plan_expires_at timestamptz,
  add column if not exists suspended_reason text;

alter table payments
  drop constraint if exists payments_status_check;

alter table payments
  add constraint payments_status_check check (status in ('pending', 'paid', 'rejected'));

alter table payments
  add column if not exists created_at timestamptz default now(),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by text,
  add column if not exists review_note text;

create table if not exists usage_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete set null,
  channel text check (channel in ('voice_transcribe', 'voice_command', 'whatsapp', 'api')) not null,
  status text check (status in ('success', 'fallback', 'error')) not null,
  latency_ms integer default 0,
  detail text,
  created_at timestamptz default now()
);

create index if not exists idx_usage_events_created_at on usage_events(created_at desc);

create table if not exists admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

create index if not exists idx_admin_audit_logs_created_at on admin_audit_logs(created_at desc);

create table if not exists admin_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);
