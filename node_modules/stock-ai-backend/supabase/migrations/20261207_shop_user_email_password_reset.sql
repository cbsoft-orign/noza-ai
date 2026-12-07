alter table public.users
  add column if not exists email text,
  add column if not exists password_reset_token_hash text,
  add column if not exists password_reset_expires_at timestamptz,
  add column if not exists password_reset_requested_at timestamptz;

create unique index if not exists users_email_lower_unique
  on public.users (lower(email))
  where email is not null;

create unique index if not exists users_password_reset_token_hash_unique
  on public.users (password_reset_token_hash)
  where password_reset_token_hash is not null;
