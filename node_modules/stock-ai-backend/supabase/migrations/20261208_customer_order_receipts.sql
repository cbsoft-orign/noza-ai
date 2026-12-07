alter table public.customer_orders
  add column if not exists access_token_hash text;

create unique index if not exists idx_customer_orders_access_token_hash
  on public.customer_orders(access_token_hash)
  where access_token_hash is not null;
