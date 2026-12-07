alter table public.users
  add column if not exists password_salt text,
  add column if not exists password_hash text;
