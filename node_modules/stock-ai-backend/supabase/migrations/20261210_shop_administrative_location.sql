alter table shops
  add column if not exists district_id text,
  add column if not exists sector_id text,
  add column if not exists cell_id text,
  add column if not exists village_id text,
  add column if not exists district text,
  add column if not exists sector text,
  add column if not exists cell text;

create table if not exists shop_custom_villages (
  id uuid primary key default gen_random_uuid(),
  cell_id text not null,
  name text not null check (length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now()
);

create unique index if not exists shop_custom_villages_cell_name_unique
  on shop_custom_villages (cell_id, lower(name));
