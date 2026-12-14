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
     or coalesce(p_payment_method, '') not in ('cash', 'mtn_momo', 'airtel_money') then
    return null;
  end if;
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
      shop_id, product_id, quantity_sold, selling_price_at_time, buying_price_at_time,
      profit, sold_by, sold_by_user_id, sold_by_name, payment_method, mobile_provider
    ) values (
      p_shop_id, product_row.id, order_quantity, (line->>'unit_price')::numeric, product_row.buying_price,
      order_quantity * ((line->>'unit_price')::numeric - product_row.buying_price),
      p_sold_by, seller_user_id, seller_name, recorded_payment_method,
      case when order_row.status = 'payment_received' then order_row.mobile_provider else null end
    );
  end loop;

  update public.customer_orders
     set status = 'confirmed', payment_method = recorded_payment_method,
         payment_status = 'paid', mobile_provider = case
           when order_row.status = 'payment_received' then order_row.mobile_provider
           else null
         end,
         reviewed_at = now(), reviewed_by = p_reviewed_by, stock_reserved_until = null
   where id = p_order_id;
  return 'CONFIRMED';
end;
$$;

revoke all on function public.record_shop_cash_sale(uuid, uuid, numeric, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_shop_cash_sale(uuid, uuid, numeric, text, uuid, text)
  to service_role;
revoke all on function public.confirm_customer_order(uuid, uuid, text, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.confirm_customer_order(uuid, uuid, text, text, uuid, text)
  to service_role;
