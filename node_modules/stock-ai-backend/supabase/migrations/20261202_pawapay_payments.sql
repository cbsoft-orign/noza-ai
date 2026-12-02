alter table public.payments
  add column if not exists currency text not null default 'RWF',
  add column if not exists provider text,
  add column if not exists provider_deposit_id text,
  add column if not exists provider_status text,
  add column if not exists provider_transaction_id text,
  add column if not exists payer_phone text,
  add column if not exists correspondent text,
  add column if not exists credits_granted integer not null default 0,
  add column if not exists duration_days integer not null default 0;

alter table public.payments
  drop constraint if exists payments_provider_check;

alter table public.payments
  add constraint payments_provider_check
  check (provider is null or provider = 'pawapay');

create unique index if not exists payments_provider_deposit_id_unique
  on public.payments(provider_deposit_id)
  where provider_deposit_id is not null;

create unique index if not exists payments_one_pending_pawapay_per_shop
  on public.payments(shop_id)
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
           else 'daily'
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
