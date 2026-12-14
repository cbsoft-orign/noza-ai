create extension if not exists pg_trgm;
create extension if not exists fuzzystrmatch;

create table if not exists shops (
  id uuid primary key default gen_random_uuid(),
  phone text unique not null,
  name text,
  village text,
  province_id text,
  district_id text,
  sector_id text,
  cell_id text,
  village_id text,
  province text,
  district text,
  sector text,
  cell text,
  created_at timestamptz default now(),
  plan text check (plan is null or length(btrim(plan)) > 0) default 'free',
  credits integer default 20,
  status text check (status in ('active', 'suspended')) default 'active',
  plan_expires_at timestamptz,
  suspended_reason text
);

create table if not exists shop_custom_villages (
  id uuid primary key default gen_random_uuid(),
  cell_id text not null,
  name text not null check (length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now()
);

create unique index if not exists shop_custom_villages_cell_name_unique
  on shop_custom_villages (cell_id, lower(name));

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
  sold_by text check (sold_by in ('owner', 'worker')) default 'owner',
  sold_by_user_id uuid,
  sold_by_name text
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  phone text not null,
  email text,
  role text check (role in ('owner', 'worker')) default 'owner',
  name text,
  password_salt text,
  password_hash text,
  password_reset_token_hash text,
  password_reset_expires_at timestamptz,
  password_reset_requested_at timestamptz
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
  type text check (type is not null and length(btrim(type)) > 0),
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
           when payment_row.type = '200_daily' then 'daily'
           else payment_row.type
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

create table if not exists customer_orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  customer_name text,
  note text,
  items jsonb not null,
  total_amount numeric(12,2) not null,
  status text not null check (status in ('pending', 'confirmed', 'rejected')) default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  access_token_hash text
);

create index if not exists idx_customer_orders_pending
  on customer_orders(shop_id, created_at)
  where status = 'pending';

create unique index if not exists idx_customer_orders_access_token_hash
  on customer_orders(access_token_hash)
  where access_token_hash is not null;

alter table public.customer_orders enable row level security;
revoke all on table public.customer_orders from anon, authenticated;
grant all on table public.customer_orders to service_role;

drop function if exists public.confirm_customer_order(uuid, uuid, text, text);
drop function if exists public.confirm_customer_order(uuid, uuid, text, text, uuid);
create or replace function public.confirm_customer_order(
  p_order_id uuid,
  p_shop_id uuid,
  p_reviewed_by text,
  p_sold_by text,
  p_sold_by_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  order_row public.customer_orders%rowtype;
  line jsonb;
  product_row public.products%rowtype;
  order_quantity numeric(12,2);
  seller_user_id uuid;
  seller_name text;
begin
  select *
    into order_row
    from public.customer_orders
   where id = p_order_id
     and shop_id = p_shop_id
   for update;

  if not found then
    return 'NOT_FOUND';
  end if;
  if order_row.status <> 'pending' then
    return 'NOT_PENDING';
  end if;
  if p_sold_by not in ('owner', 'worker') then
    raise exception 'Invalid staff role';
  end if;
  if p_sold_by = 'worker' then
    select id, nullif(btrim(name), '')
      into seller_user_id, seller_name
      from public.users
     where id = p_sold_by_user_id and shop_id = p_shop_id and role = 'worker';
    if not found or seller_name is null then return 'INVALID_WORKER'; end if;
  end if;

  for line in
    select value
      from jsonb_array_elements(order_row.items)
     order by value->>'product_id'
  loop
    order_quantity := (line->>'quantity')::numeric;
    select *
      into product_row
      from public.products
     where id = (line->>'product_id')::uuid
       and shop_id = p_shop_id
     for update;

    if not found or product_row.quantity < order_quantity then
      return 'INSUFFICIENT_STOCK';
    end if;
  end loop;

  for line in
    select value
      from jsonb_array_elements(order_row.items)
     order by value->>'product_id'
  loop
    order_quantity := (line->>'quantity')::numeric;
    select *
      into product_row
      from public.products
     where id = (line->>'product_id')::uuid
       and shop_id = p_shop_id;

    update public.products
       set quantity = quantity - order_quantity
     where id = product_row.id
       and shop_id = p_shop_id;

    insert into public.sales (
      shop_id,
      product_id,
      quantity_sold,
      selling_price_at_time,
      buying_price_at_time,
      profit,
      sold_by,
      sold_by_user_id,
      sold_by_name
    ) values (
      p_shop_id,
      product_row.id,
      order_quantity,
      (line->>'unit_price')::numeric,
      product_row.buying_price,
      order_quantity * ((line->>'unit_price')::numeric - product_row.buying_price),
      p_sold_by,
      seller_user_id,
      seller_name
    );
  end loop;

  update public.customer_orders
     set status = 'confirmed',
         reviewed_at = now(),
         reviewed_by = p_reviewed_by
   where id = p_order_id;
  return 'CONFIRMED';
end;
$$;

revoke all on function public.confirm_customer_order(uuid, uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_customer_order(uuid, uuid, text, text, uuid)
  to service_role;

-- Shop mobile-money collections, payouts, and payment-aware sales.
alter table public.sales
  add column if not exists payment_method text not null default 'cash',
  add column if not exists mobile_provider text;

alter table public.sales
  drop constraint if exists sales_payment_method_check;
alter table public.sales
  add constraint sales_payment_method_check
  check (payment_method in ('cash', 'mtn_momo', 'airtel_money'));

alter table public.customer_orders
  add column if not exists payment_method text not null default 'cash',
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists payer_phone text,
  add column if not exists mobile_provider text,
  add column if not exists provider_deposit_id text,
  add column if not exists provider_status text,
  add column if not exists provider_transaction_id text,
  add column if not exists currency text not null default 'RWF',
  add column if not exists stock_reserved_until timestamptz;

alter table public.customer_orders
  drop constraint if exists customer_orders_status_check;
alter table public.customer_orders
  add constraint customer_orders_status_check
  check (status in ('pending', 'awaiting_payment', 'payment_pending', 'payment_received', 'confirmed', 'rejected'));
alter table public.customer_orders
  drop constraint if exists customer_orders_payment_method_check;
alter table public.customer_orders
  add constraint customer_orders_payment_method_check
  check (payment_method in ('cash', 'mtn_momo', 'airtel_money'));
alter table public.customer_orders
  drop constraint if exists customer_orders_payment_status_check;
alter table public.customer_orders
  add constraint customer_orders_payment_status_check
  check (payment_status in ('unpaid', 'pending', 'paid', 'rejected'));

create unique index if not exists customer_orders_provider_deposit_id_unique
  on public.customer_orders(provider_deposit_id)
  where provider_deposit_id is not null;

create table if not exists public.shop_mobile_transactions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id),
  quantity numeric(12,2) not null check (quantity > 0),
  sold_by text not null check (sold_by in ('owner', 'worker')),
  sold_by_user_id uuid,
  sold_by_name text,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'RWF',
  payer_phone text not null,
  correspondent text not null check (correspondent in ('MTN_MOMO_RWA', 'AIRTEL_RWA')),
  deposit_id uuid not null unique,
  provider_status text,
  provider_transaction_id text,
  status text not null check (status in ('pending', 'paid', 'rejected')) default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists shop_mobile_transactions_pending_idx
  on public.shop_mobile_transactions(shop_id, product_id)
  where status = 'pending';
create index if not exists sales_sold_by_user_id_idx
  on public.sales(shop_id, sold_by_user_id)
  where sold_by_user_id is not null;
alter table public.shop_mobile_transactions enable row level security;
revoke all on table public.shop_mobile_transactions from anon, authenticated;
grant all on table public.shop_mobile_transactions to service_role;

drop function if exists public.record_shop_cash_sale(uuid, uuid, numeric, text);
drop function if exists public.record_shop_cash_sale(uuid, uuid, numeric, text, uuid);
create or replace function public.record_shop_cash_sale(
  p_shop_id uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_sold_by text,
  p_sold_by_user_id uuid,
  p_payment_method text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  product_row public.products%rowtype;
  reserved_quantity numeric(12,2);
  sale_id uuid;
  seller_user_id uuid;
  seller_name text;
begin
  if p_quantity <= 0 or p_sold_by not in ('owner', 'worker')
     or coalesce(p_payment_method, '') not in ('cash', 'mtn_momo', 'airtel_money') then return null; end if;
  if p_sold_by = 'worker' then
    select id, nullif(btrim(name), '')
      into seller_user_id, seller_name
      from public.users
     where id = p_sold_by_user_id and shop_id = p_shop_id and role = 'worker';
    if not found or seller_name is null then return null; end if;
  end if;
  select * into product_row from public.products
   where id = p_product_id and shop_id = p_shop_id for update;
  if not found then return null; end if;

  select coalesce(sum((line->>'quantity')::numeric), 0)
    into reserved_quantity
    from public.customer_orders o
    cross join lateral jsonb_array_elements(o.items) line
   where o.shop_id = p_shop_id
     and o.status in ('awaiting_payment', 'payment_pending', 'payment_received')
     and (o.stock_reserved_until is null or o.stock_reserved_until > now())
     and line->>'product_id' = p_product_id::text;
  reserved_quantity := reserved_quantity + coalesce((
    select sum(quantity) from public.shop_mobile_transactions
     where shop_id = p_shop_id and product_id = p_product_id and status = 'pending'
  ), 0);
  if p_quantity > product_row.quantity - reserved_quantity then return null; end if;

  update public.products set quantity = quantity - p_quantity where id = p_product_id;
  insert into public.sales (
    shop_id, product_id, quantity_sold, selling_price_at_time, buying_price_at_time,
    profit, sold_by, sold_by_user_id, sold_by_name, payment_method, mobile_provider
  ) values (
    p_shop_id, p_product_id, p_quantity, product_row.selling_price, product_row.buying_price,
    p_quantity * (product_row.selling_price - product_row.buying_price), p_sold_by,
    seller_user_id, seller_name, p_payment_method, null
  ) returning id into sale_id;
  return sale_id;
end;
$$;

drop function if exists public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid);
create or replace function public.start_shop_mobile_sale(
  p_shop_id uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_sold_by text,
  p_phone text,
  p_correspondent text,
  p_deposit_id uuid,
  p_sold_by_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  product_row public.products%rowtype;
  reserved_quantity numeric(12,2);
  total_amount numeric(12,2);
  seller_user_id uuid;
  seller_name text;
begin
  if p_quantity <= 0 or p_sold_by not in ('owner', 'worker')
     or p_correspondent not in ('MTN_MOMO_RWA', 'AIRTEL_RWA') then return 'INVALID_REQUEST'; end if;
  if p_sold_by = 'worker' then
    select id, nullif(btrim(name), '')
      into seller_user_id, seller_name
      from public.users
     where id = p_sold_by_user_id and shop_id = p_shop_id and role = 'worker';
    if not found or seller_name is null then return 'INVALID_WORKER'; end if;
  end if;
  select * into product_row from public.products
   where id = p_product_id and shop_id = p_shop_id for update;
  if not found then return 'PRODUCT_NOT_FOUND'; end if;

  select coalesce(sum((line->>'quantity')::numeric), 0)
    into reserved_quantity
    from public.customer_orders o
    cross join lateral jsonb_array_elements(o.items) line
   where o.shop_id = p_shop_id
     and o.status in ('awaiting_payment', 'payment_pending', 'payment_received')
     and (o.stock_reserved_until is null or o.stock_reserved_until > now())
     and line->>'product_id' = p_product_id::text;
  reserved_quantity := reserved_quantity + coalesce((
    select sum(quantity) from public.shop_mobile_transactions
     where shop_id = p_shop_id and product_id = p_product_id and status = 'pending'
  ), 0);
  if p_quantity > product_row.quantity - reserved_quantity then return 'INSUFFICIENT_STOCK'; end if;

  total_amount := round(product_row.selling_price * p_quantity, 2);
  if total_amount <= 0 then return 'INVALID_AMOUNT'; end if;
  insert into public.shop_mobile_transactions(
    shop_id, product_id, quantity, sold_by, sold_by_user_id, sold_by_name,
    amount, payer_phone, correspondent, deposit_id, provider_status
  ) values (
    p_shop_id, p_product_id, p_quantity, p_sold_by, seller_user_id, seller_name,
    total_amount, p_phone, p_correspondent, p_deposit_id, 'INITIATING'
  );
  return 'CREATED';
end;
$$;

create or replace function public.complete_shop_mobile_sale(
  p_deposit_id uuid,
  p_amount numeric,
  p_currency text,
  p_phone text,
  p_correspondent text,
  p_provider_transaction_id text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  transaction_row public.shop_mobile_transactions%rowtype;
  product_row public.products%rowtype;
  reserved_quantity numeric(12,2);
begin
  select * into transaction_row from public.shop_mobile_transactions
   where deposit_id = p_deposit_id for update;
  if not found then return 'NOT_FOUND'; end if;
  if transaction_row.status = 'paid' then return 'ALREADY_PAID'; end if;
  if transaction_row.status <> 'pending' then return 'NOT_PENDING'; end if;
  if transaction_row.amount is distinct from p_amount
     or transaction_row.currency is distinct from p_currency
     or transaction_row.payer_phone is distinct from p_phone
     or transaction_row.correspondent is distinct from p_correspondent then
    update public.shop_mobile_transactions set status = 'rejected',
      provider_status = 'COMPLETED_MISMATCH', reviewed_at = now()
     where id = transaction_row.id;
    return 'MISMATCH';
  end if;
  select * into product_row from public.products
   where id = transaction_row.product_id and shop_id = transaction_row.shop_id for update;
  if not found then return 'INSUFFICIENT_STOCK'; end if;
  select coalesce(sum((line->>'quantity')::numeric), 0)
    into reserved_quantity
    from public.customer_orders o
    cross join lateral jsonb_array_elements(o.items) line
   where o.shop_id = transaction_row.shop_id
     and o.status in ('awaiting_payment', 'payment_pending', 'payment_received')
     and (o.stock_reserved_until is null or o.stock_reserved_until > now())
     and line->>'product_id' = product_row.id::text;
  reserved_quantity := reserved_quantity + coalesce((
    select sum(quantity) from public.shop_mobile_transactions
     where shop_id = transaction_row.shop_id
       and product_id = product_row.id
       and status = 'pending'
       and id <> transaction_row.id
  ), 0);
  if product_row.quantity - reserved_quantity < transaction_row.quantity then return 'INSUFFICIENT_STOCK'; end if;

  update public.products set quantity = quantity - transaction_row.quantity where id = product_row.id;
  insert into public.sales (
    shop_id, product_id, quantity_sold, selling_price_at_time, buying_price_at_time,
    profit, sold_by, sold_by_user_id, sold_by_name, payment_method, mobile_provider
  ) values (
    transaction_row.shop_id, product_row.id, transaction_row.quantity, product_row.selling_price,
    product_row.buying_price, transaction_row.quantity * (product_row.selling_price - product_row.buying_price),
    transaction_row.sold_by, transaction_row.sold_by_user_id, transaction_row.sold_by_name,
    case when transaction_row.correspondent = 'MTN_MOMO_RWA' then 'mtn_momo' else 'airtel_money' end,
    transaction_row.correspondent
  );
  update public.shop_mobile_transactions set status = 'paid', provider_status = 'COMPLETED',
    provider_transaction_id = nullif(p_provider_transaction_id, ''), reviewed_at = now()
   where id = transaction_row.id;
  return 'PAID';
end;
$$;

create or replace function public.reject_shop_mobile_sale(p_deposit_id uuid, p_status text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.shop_mobile_transactions
     set status = 'rejected', provider_status = p_status, reviewed_at = now()
   where deposit_id = p_deposit_id and status = 'pending';
  if not found then return 'NOT_PENDING'; end if;
  return 'REJECTED';
end;
$$;

create or replace function public.complete_customer_order_payment(
  p_order_id uuid,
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
  order_row public.customer_orders%rowtype;
begin
  select * into order_row
    from public.customer_orders
   where id = p_order_id and provider_deposit_id = p_deposit_id
   for update;
  if not found then return 'NOT_FOUND'; end if;
  if order_row.payment_status = 'paid' then return 'ALREADY_PAID'; end if;
  if order_row.status <> 'payment_pending' or order_row.payment_status <> 'pending' then return 'NOT_PENDING'; end if;
  if order_row.total_amount is distinct from p_amount or order_row.currency is distinct from p_currency then
    update public.customer_orders
       set status = 'awaiting_payment', payment_status = 'rejected',
           provider_status = 'COMPLETED_MISMATCH',
           stock_reserved_until = now() + interval '20 minutes'
     where id = order_row.id;
    return 'MISMATCH';
  end if;

  update public.customer_orders
     set status = 'payment_received',
         payment_status = 'paid',
         provider_status = 'COMPLETED',
         provider_transaction_id = nullif(p_provider_transaction_id, ''),
         stock_reserved_until = null
   where id = order_row.id;
  return 'PAID';
end;
$$;

create table if not exists public.shop_payout_requests (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  phone_number text not null,
  correspondent text not null check (correspondent in ('MTN_MOMO_RWA', 'AIRTEL_RWA')),
  payout_id uuid not null unique,
  status text not null check (status in ('pending', 'paid', 'failed')) default 'pending',
  provider_status text,
  provider_transaction_id text,
  failure_message text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists shop_payout_requests_shop_created_idx
  on public.shop_payout_requests(shop_id, created_at desc);
alter table public.shop_payout_requests enable row level security;
revoke all on table public.shop_payout_requests from anon, authenticated;
grant all on table public.shop_payout_requests to service_role;

create or replace function public.approve_customer_order(
  p_order_id uuid,
  p_shop_id uuid,
  p_reviewed_by text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  order_row public.customer_orders%rowtype;
  line jsonb;
  product_row public.products%rowtype;
  order_quantity numeric(12,2);
  reserved_quantity numeric(12,2);
  seller_user_id uuid;
  seller_name text;
begin
  select * into order_row
    from public.customer_orders
   where id = p_order_id and shop_id = p_shop_id
   for update;
  if not found or order_row.status <> 'pending' then return 'NOT_PENDING'; end if;
  if order_row.payment_method = 'cash' then return 'CASH_ORDER'; end if;

  for line in
    select value from jsonb_array_elements(order_row.items) order by value->>'product_id'
  loop
    order_quantity := (line->>'quantity')::numeric;
    select * into product_row
      from public.products
     where id = (line->>'product_id')::uuid and shop_id = p_shop_id
     for update;
    if not found then return 'INSUFFICIENT_STOCK'; end if;

    select coalesce(sum((reserved_line->>'quantity')::numeric), 0)
      into reserved_quantity
      from public.customer_orders reserved_order
      cross join lateral jsonb_array_elements(reserved_order.items) reserved_line
     where reserved_order.shop_id = p_shop_id
       and reserved_order.id <> order_row.id
       and reserved_order.status in ('awaiting_payment', 'payment_pending', 'payment_received')
       and (reserved_order.stock_reserved_until is null or reserved_order.stock_reserved_until > now())
       and reserved_line->>'product_id' = product_row.id::text;
    reserved_quantity := reserved_quantity + coalesce((
      select sum(quantity) from public.shop_mobile_transactions
       where shop_id = p_shop_id and product_id = product_row.id and status = 'pending'
    ), 0);
    if product_row.quantity - reserved_quantity < order_quantity then return 'INSUFFICIENT_STOCK'; end if;
  end loop;

  update public.customer_orders
     set status = 'awaiting_payment',
         stock_reserved_until = now() + interval '20 minutes',
         reviewed_at = now(),
         reviewed_by = p_reviewed_by
   where id = p_order_id;
  return 'APPROVED';
end;
$$;

drop function if exists public.confirm_customer_order(uuid, uuid, text, text, uuid);
create or replace function public.confirm_customer_order(
  p_order_id uuid,
  p_shop_id uuid,
  p_reviewed_by text,
  p_sold_by text,
  p_sold_by_user_id uuid,
  p_payment_method text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  order_row public.customer_orders%rowtype;
  line jsonb;
  product_row public.products%rowtype;
  order_quantity numeric(12,2);
  reserved_quantity numeric(12,2);
  seller_user_id uuid;
  seller_name text;
  recorded_payment_method text;
begin
  select * into order_row
    from public.customer_orders
   where id = p_order_id and shop_id = p_shop_id
   for update;
  if not found then return 'NOT_FOUND'; end if;
  if p_sold_by not in ('owner', 'worker') then raise exception 'Invalid staff role'; end if;
  if p_sold_by = 'worker' then
    select id, nullif(btrim(name), '')
      into seller_user_id, seller_name
      from public.users
     where id = p_sold_by_user_id and shop_id = p_shop_id and role = 'worker';
    if not found or seller_name is null then return 'INVALID_WORKER'; end if;
  end if;

  if order_row.status = 'payment_received' and order_row.payment_status = 'paid' then
    recorded_payment_method := order_row.payment_method;
  elsif order_row.status in ('pending', 'awaiting_payment', 'payment_pending')
        and coalesce(p_payment_method, '') in ('cash', 'mtn_momo', 'airtel_money') then
    recorded_payment_method := p_payment_method;
  else
    return 'NOT_PENDING';
  end if;

  for line in
    select value from jsonb_array_elements(order_row.items) order by value->>'product_id'
  loop
    order_quantity := (line->>'quantity')::numeric;
    select * into product_row
      from public.products
     where id = (line->>'product_id')::uuid and shop_id = p_shop_id
     for update;
    if not found then return 'INSUFFICIENT_STOCK'; end if;

    select coalesce(sum((reserved_line->>'quantity')::numeric), 0)
      into reserved_quantity
      from public.customer_orders reserved_order
      cross join lateral jsonb_array_elements(reserved_order.items) reserved_line
     where reserved_order.shop_id = p_shop_id
       and reserved_order.id <> order_row.id
       and reserved_order.status in ('awaiting_payment', 'payment_pending', 'payment_received')
       and (reserved_order.stock_reserved_until is null or reserved_order.stock_reserved_until > now())
       and reserved_line->>'product_id' = product_row.id::text;
    reserved_quantity := reserved_quantity + coalesce((
      select sum(quantity) from public.shop_mobile_transactions
       where shop_id = p_shop_id and product_id = product_row.id and status = 'pending'
    ), 0);
    if product_row.quantity - reserved_quantity < order_quantity then return 'INSUFFICIENT_STOCK'; end if;
  end loop;

  for line in
    select value from jsonb_array_elements(order_row.items) order by value->>'product_id'
  loop
    order_quantity := (line->>'quantity')::numeric;
    select * into product_row from public.products
     where id = (line->>'product_id')::uuid and shop_id = p_shop_id;
    update public.products set quantity = quantity - order_quantity where id = product_row.id;
    insert into public.sales (
      shop_id, product_id, quantity_sold, selling_price_at_time, buying_price_at_time, profit,
      sold_by, sold_by_user_id, sold_by_name, payment_method, mobile_provider
    ) values (
      p_shop_id, product_row.id, order_quantity, (line->>'unit_price')::numeric, product_row.buying_price,
      order_quantity * ((line->>'unit_price')::numeric - product_row.buying_price),
      p_sold_by, seller_user_id, seller_name, recorded_payment_method,
      case when order_row.status = 'payment_received' then order_row.mobile_provider else null end
    );
  end loop;

  update public.customer_orders
     set status = 'confirmed', payment_method = recorded_payment_method, payment_status = 'paid',
         mobile_provider = case when order_row.status = 'payment_received' then order_row.mobile_provider else null end,
         reviewed_at = now(), reviewed_by = p_reviewed_by,
         stock_reserved_until = null
   where id = p_order_id;
  return 'CONFIRMED';
end;
$$;

create or replace function public.create_shop_payout(
  p_shop_id uuid,
  p_amount numeric,
  p_phone_number text,
  p_correspondent text,
  p_payout_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  available_balance numeric(12,2);
begin
  perform 1 from public.shops where id = p_shop_id for update;
  if not found then return 'SHOP_NOT_FOUND'; end if;
  if p_amount <= 0 or p_correspondent not in ('MTN_MOMO_RWA', 'AIRTEL_RWA') then return 'INVALID_REQUEST'; end if;

  select coalesce(sum(s.quantity_sold * s.selling_price_at_time), 0)
       - coalesce((select sum(amount) from public.shop_payout_requests
                    where shop_id = p_shop_id and status in ('pending', 'paid')), 0)
    into available_balance
    from public.sales s
   where s.shop_id = p_shop_id and s.payment_method in ('mtn_momo', 'airtel_money');
  if p_amount > available_balance then return 'INSUFFICIENT_BALANCE'; end if;

  insert into public.shop_payout_requests(shop_id, amount, phone_number, correspondent, payout_id)
  values (p_shop_id, p_amount, p_phone_number, p_correspondent, p_payout_id);
  return 'CREATED';
end;
$$;

create or replace function public.complete_shop_payout(
  p_payout_id uuid,
  p_status text,
  p_provider_status text,
  p_provider_transaction_id text,
  p_failure_message text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  payout_row public.shop_payout_requests%rowtype;
begin
  select * into payout_row from public.shop_payout_requests where payout_id = p_payout_id for update;
  if not found then return 'NOT_FOUND'; end if;
  if payout_row.status in ('paid', 'failed') then return 'ALREADY_FINAL'; end if;
  if p_status not in ('paid', 'failed', 'pending') then return 'INVALID_STATUS'; end if;
  update public.shop_payout_requests
     set status = p_status,
         provider_status = p_provider_status,
         provider_transaction_id = nullif(p_provider_transaction_id, ''),
         failure_message = nullif(left(p_failure_message, 300), ''),
         reviewed_at = case when p_status in ('paid', 'failed') then now() else null end
   where id = payout_row.id;
  return 'UPDATED';
end;
$$;

revoke all on function public.approve_customer_order(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.approve_customer_order(uuid, uuid, text) to service_role;
revoke all on function public.complete_customer_order_payment(uuid, text, numeric, text, text) from public, anon, authenticated;
grant execute on function public.complete_customer_order_payment(uuid, text, numeric, text, text) to service_role;
revoke all on function public.record_shop_cash_sale(uuid, uuid, numeric, text, uuid, text) from public, anon, authenticated;
grant execute on function public.record_shop_cash_sale(uuid, uuid, numeric, text, uuid, text) to service_role;
revoke all on function public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid, uuid) to service_role;
revoke all on function public.complete_shop_mobile_sale(uuid, numeric, text, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_shop_mobile_sale(uuid, numeric, text, text, text, text) to service_role;
revoke all on function public.reject_shop_mobile_sale(uuid, text) from public, anon, authenticated;
grant execute on function public.reject_shop_mobile_sale(uuid, text) to service_role;
revoke all on function public.confirm_customer_order(uuid, uuid, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.confirm_customer_order(uuid, uuid, text, text, uuid, text) to service_role;
revoke all on function public.create_shop_payout(uuid, numeric, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_shop_payout(uuid, numeric, text, text, uuid) to service_role;
revoke all on function public.complete_shop_payout(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_shop_payout(uuid, text, text, text, text) to service_role;
