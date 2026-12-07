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
      sold_by
    ) values (
      p_shop_id,
      product_row.id,
      order_quantity,
      (line->>'unit_price')::numeric,
      product_row.buying_price,
      order_quantity * ((line->>'unit_price')::numeric - product_row.buying_price),
      p_sold_by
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

revoke all on function public.confirm_customer_order(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.confirm_customer_order(uuid, uuid, text, text)
  to service_role;
