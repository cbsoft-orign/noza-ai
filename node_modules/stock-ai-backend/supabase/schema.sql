create extension if not exists pg_trgm;
create extension if not exists fuzzystrmatch;

create table if not exists shops (
  id uuid primary key default gen_random_uuid(),
  phone text unique not null,
  name text,
  village text,
  created_at timestamptz default now(),
  plan text check (plan in ('free', 'daily', 'monthly')) default 'free',
  credits integer default 20,
  status text check (status in ('active', 'suspended')) default 'active',
  plan_expires_at timestamptz,
  suspended_reason text
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  name text not null,
  name_kv text,
  buying_price numeric(12,2) default 0,
  selling_price numeric(12,2) default 0,
  quantity numeric(12,2) default 0,
  unit text check (unit in ('kg', 'g', 'l', 'ml', 'piece', 'pack', 'bottle', 'bag', 'bunch', 'crate', 'tray', 'loaf', 'slice', 'cup', 'dozen', 'box', 'pair')) default 'kg',
  parent_id uuid references products(id),
  low_stock_threshold numeric(12,2) default 0
);

create index if not exists idx_products_name_trgm on products using gin (name gin_trgm_ops);
create index if not exists idx_products_shop_id on products(shop_id);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  product_id uuid references products(id),
  quantity_sold numeric(12,2) not null,
  selling_price_at_time numeric(12,2),
  buying_price_at_time numeric(12,2),
  profit numeric(12,2),
  created_at timestamptz default now(),
  sold_by text check (sold_by in ('owner', 'worker')) default 'owner'
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  phone text not null,
  role text check (role in ('owner', 'worker')) default 'owner',
  name text
);

create table if not exists daily_reports (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  date date not null,
  total_sales numeric(12,2) default 0,
  total_profit numeric(12,2) default 0,
  total_items_sold numeric(12,2) default 0,
  stock_value numeric(12,2) default 0
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  amount numeric(12,2),
  type text check (type in ('200_daily', '5000_monthly')),
  status text check (status in ('pending', 'paid', 'rejected')) default 'pending',
  momo_ref text,
  created_at timestamptz default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  review_note text,
  currency text not null default 'RWF',
  provider text check (provider is null or provider = 'pawapay'),
  provider_deposit_id text,
  provider_status text,
  provider_transaction_id text,
  payer_phone text,
  correspondent text,
  credits_granted integer not null default 0,
  duration_days integer not null default 0
);

create unique index if not exists payments_provider_deposit_id_unique
  on payments(provider_deposit_id)
  where provider_deposit_id is not null;

create unique index if not exists payments_one_pending_pawapay_per_shop
  on payments(shop_id)
  where provider = 'pawapay' and status = 'pending';

create or replace function public.complete_pawapay_payment(
  p_payment_id uuid,
  p_deposit_id text,
  p_amount numeric,
  p_currency text,
  p_provider_transaction_id text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  payment_row public.payments%rowtype;
begin
  select *
    into payment_row
    from public.payments
   where id = p_payment_id
     and provider = 'pawapay'
     and provider_deposit_id = p_deposit_id
   for update;

  if not found then
    return 'NOT_FOUND';
  end if;

  if payment_row.status = 'paid' then
    return 'ALREADY_PAID';
  end if;

  if payment_row.status <> 'pending' then
    return 'NOT_PENDING';
  end if;

  if payment_row.amount is distinct from p_amount
     or payment_row.currency is distinct from p_currency then
    update public.payments
       set status = 'rejected',
           provider_status = 'COMPLETED_MISMATCH',
           reviewed_at = now(),
           reviewed_by = 'PawaPay',
           review_note = 'PawaPay amount or currency did not match the recorded request.'
     where id = payment_row.id;
    return 'MISMATCH';
  end if;

  perform 1
    from public.shops
   where id = payment_row.shop_id
   for update;

  if not found then
    raise exception 'Shop for PawaPay payment % was not found', payment_row.id;
  end if;

  update public.shops
     set plan = case
           when payment_row.type = '5000_monthly' then 'monthly'
           else 'daily'
         end,
         credits = coalesce(credits, 0) + payment_row.credits_granted,
         plan_expires_at = greatest(coalesce(plan_expires_at, now()), now())
           + make_interval(days => payment_row.duration_days)
   where id = payment_row.shop_id;

  update public.payments
     set status = 'paid',
         provider_status = 'COMPLETED',
         provider_transaction_id = nullif(p_provider_transaction_id, ''),
         reviewed_at = now(),
         reviewed_by = 'PawaPay',
         review_note = 'Payment confirmed by PawaPay.'
   where id = payment_row.id;

  return 'PAID';
end;
$$;

revoke all on function public.complete_pawapay_payment(uuid, text, numeric, text, text)
  from public, anon, authenticated;
grant execute on function public.complete_pawapay_payment(uuid, text, numeric, text, text)
  to service_role;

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
