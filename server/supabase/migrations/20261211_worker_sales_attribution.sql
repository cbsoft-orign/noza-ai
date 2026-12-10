alter table public.sales
  add column if not exists sold_by_user_id uuid,
  add column if not exists sold_by_name text;

alter table public.shop_mobile_transactions
  add column if not exists sold_by_user_id uuid,
  add column if not exists sold_by_name text;

create index if not exists sales_sold_by_user_id_idx
  on public.sales(shop_id, sold_by_user_id)
  where sold_by_user_id is not null;

drop function if exists public.record_shop_cash_sale(uuid, uuid, numeric, text);
create function public.record_shop_cash_sale(
  p_shop_id uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_sold_by text,
  p_sold_by_user_id uuid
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
  if p_quantity <= 0 or p_sold_by not in ('owner', 'worker') then return null; end if;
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
    profit, sold_by, sold_by_user_id, sold_by_name, payment_method
  ) values (
    p_shop_id, p_product_id, p_quantity, product_row.selling_price, product_row.buying_price,
    p_quantity * (product_row.selling_price - product_row.buying_price), p_sold_by,
    seller_user_id, seller_name, 'cash'
  ) returning id into sale_id;
  return sale_id;
end;
$$;

drop function if exists public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid);
create function public.start_shop_mobile_sale(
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

drop function if exists public.confirm_customer_order(uuid, uuid, text, text);
create function public.confirm_customer_order(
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
  reserved_quantity numeric(12,2);
  seller_user_id uuid;
  seller_name text;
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
      shop_id, product_id, quantity_sold, selling_price_at_time, buying_price_at_time,
      profit, sold_by, sold_by_user_id, sold_by_name, payment_method, mobile_provider
    ) values (
      p_shop_id, product_row.id, order_quantity, (line->>'unit_price')::numeric, product_row.buying_price,
      order_quantity * ((line->>'unit_price')::numeric - product_row.buying_price),
      p_sold_by, seller_user_id, seller_name, order_row.payment_method, order_row.mobile_provider
    );
  end loop;

  update public.customer_orders
     set status = 'confirmed', reviewed_at = now(), reviewed_by = p_reviewed_by,
         stock_reserved_until = null
   where id = p_order_id;
  return 'CONFIRMED';
end;
$$;

revoke all on function public.record_shop_cash_sale(uuid, uuid, numeric, text, uuid) from public, anon, authenticated;
grant execute on function public.record_shop_cash_sale(uuid, uuid, numeric, text, uuid) to service_role;
revoke all on function public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_shop_mobile_sale(uuid, uuid, numeric, text, text, text, uuid, uuid) to service_role;
revoke all on function public.complete_shop_mobile_sale(uuid, numeric, text, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_shop_mobile_sale(uuid, numeric, text, text, text, text) to service_role;
revoke all on function public.confirm_customer_order(uuid, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.confirm_customer_order(uuid, uuid, text, text, uuid) to service_role;
