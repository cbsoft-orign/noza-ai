alter table shops
  add column if not exists province_id text,
  add column if not exists province text;
