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
alter table public.shop_mobile_transactions enable row level security;
revoke all on table public.shop_mobile_transactions from anon, authenticated;
grant all on table public.shop_mobile_transactions to service_role;

create or replace function public.record_shop_cash_sale(
  p_shop_id uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_sold_by text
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
begin
  if p_quantity <= 0 or p_sold_by not in ('owner', 'worker') then return null; end if;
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
    profit, sold_by, payment_method
  ) values (
    p_shop_id, p_product_id, p_quantity, product_row.selling_price, product_row.buying_price,
    p_quantity * (product_row.selling_price - product_row.buying_price), p_sold_by, 'cash'
  ) returning id into sale_id;
  return sale_id;
end;
$$;

create or replace function public.start_shop_mobile_sale(
  p_shop_id uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_sold_by text,
  p_phone text,
  p_correspondent text,
  p_deposit_id uuid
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
begin
  if p_quantity <= 0 or p_sold_by not in ('owner', 'worker')
     or p_correspondent not in ('MTN_MOMO_RWA', 'AIRTEL_RWA') then return 'INVALID_REQUEST'; end if;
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
    shop_id, product_id, quantity, sold_by, amount, payer_phone, correspondent, deposit_id, provider_status
  ) values (
    p_shop_id, p_product_id, p_quantity, p_sold_by, total_amount, p_phone, p_correspondent, p_deposit_id, 'INITIATING'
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
    profit, sold_by, payment_method, mobile_provider
  ) values (
    transaction_row.shop_id, product_row.id, transaction_row.quantity, product_row.selling_price,
    product_row.buying_price, transaction_row.quantity * (product_row.selling_price - product_row.buying_price),
    transaction_row.sold_by,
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

create or replace function public.confirm_customer_order(
  p_order_id uuid,
  p_shop_id uuid,
  p_reviewed_by text,
  p_sold_by text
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
begin
  select * into order_row
    from public.customer_orders
   where id = p_order_id and shop_id = p_shop_id
   for update;
  if not found then return 'NOT_FOUND'; end if;
  if p_sold_by not in ('owner', 'worker') then raise exception 'Invalid staff role'; end if;

  if order_row.payment_method = 'cash' then
    if order_row.status <> 'pending' then return 'NOT_PENDING'; end if;
  elsif order_row.status <> 'payment_received' or order_row.payment_status <> 'paid' then
    return 'PAYMENT_REQUIRED';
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
      shop_id, product_id, quantity_sold, selling_price_at_time, buying_price_at_time, profit, sold_by,
      payment_method, mobile_provider
    ) values (
      p_shop_id, product_row.id, order_quantity, (line->>'unit_price')::numeric, product_row.buying_price,
      order_quantity * ((line->>'unit_price')::numeric - product_row.buying_price), p_sold_by,
      order_row.payment_method, order_row.mobile_provider
    );
  end loop;

  update public.customer_orders
     set status = 'confirmed', reviewed_at = now(), reviewed_by = p_reviewed_by,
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
revoke all on function public.record_shop_cash_sale(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.record_shop_cash_sale(uuid, uuid, numeric, text) to service_role;
revoke all on function public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid) to service_role;
revoke all on function public.complete_shop_mobile_sale(uuid, numeric, text, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_shop_mobile_sale(uuid, numeric, text, text, text, text) to service_role;
revoke all on function public.reject_shop_mobile_sale(uuid, text) from public, anon, authenticated;
grant execute on function public.reject_shop_mobile_sale(uuid, text) to service_role;
revoke all on function public.confirm_customer_order(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.confirm_customer_order(uuid, uuid, text, text) to service_role;
revoke all on function public.create_shop_payout(uuid, numeric, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_shop_payout(uuid, numeric, text, text, uuid) to service_role;
revoke all on function public.complete_shop_payout(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_shop_payout(uuid, text, text, text, text) to service_role;
