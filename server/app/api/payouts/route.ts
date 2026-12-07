import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  createPawaPayPayout,
  getPawaPayFailureMessage,
  getPawaPayProviders,
  getPawaPayResponseStatus,
  isPawaPayProvider,
  PawaPayApiError,
  predictPawaPayRecipient,
  syncPawaPayPayout,
} from '@/lib/pawapay';
import { normalizePhone } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { forbiddenForWorkersResponse, isShopOwner, readShopSession } from '@/lib/shop-session';

function errorResponse(message: string, status: number) {
  const response = NextResponse.json({ ok: false, message }, { status });
  response.headers.set('Cache-Control', 'no-store, max-age=0');
  return response;
}

export async function GET(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return errorResponse('Session expired. Please sign in again.', 401);
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return errorResponse('Database not configured.', 503);

  const { data: pending, error: pendingError } = await supabase
    .from('shop_payout_requests')
    .select('payout_id')
    .eq('shop_id', session.shopId)
    .eq('status', 'pending');
  if (pendingError) {
    console.error('Payout status lookup failed', pendingError);
    return errorResponse('Could not load payout status.', 500);
  }
  await Promise.all((pending ?? []).map(async ({ payout_id }) => {
    try {
      await syncPawaPayPayout(String(payout_id));
    } catch (error) {
      console.error('PawaPay payout status reconciliation failed', error);
    }
  }));

  const [{ data: payouts, error }, { data: sales, error: salesError }, { data: holds, error: holdsError }] = await Promise.all([
    supabase.from('shop_payout_requests').select('id, amount, status, provider_status, failure_message, created_at, reviewed_at')
      .eq('shop_id', session.shopId).order('created_at', { ascending: false }).limit(50),
    supabase.from('sales').select('quantity_sold, selling_price_at_time')
      .eq('shop_id', session.shopId).in('payment_method', ['mtn_momo', 'airtel_money']),
    supabase.from('shop_payout_requests').select('amount')
      .eq('shop_id', session.shopId).in('status', ['pending', 'paid']),
  ]);
  if (error || salesError || holdsError) {
    console.error('Payout ledger lookup failed', error || salesError || holdsError);
    return errorResponse('Could not load payout balance.', 500);
  }
  const earned = (sales ?? []).reduce(
    (sum, sale) => sum + Number(sale.quantity_sold) * Number(sale.selling_price_at_time),
    0
  );
  const reservedAndPaid = (holds ?? []).reduce((sum, payout) => sum + Number(payout.amount), 0);
  return NextResponse.json({
    ok: true,
    balance: Math.max(0, Math.round((earned - reservedAndPaid) * 100) / 100),
    payouts: payouts ?? [],
  }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function POST(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return errorResponse('Session expired. Please sign in again.', 401);
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return errorResponse('Database not configured.', 503);

  let body: Record<string, unknown>;
  try {
    const parsedBody: unknown = await request.json();
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return errorResponse('Enter a valid payout amount.', 400);
    }
    body = Object.fromEntries(Object.entries(parsedBody));
  } catch {
    return errorResponse('Enter a valid payout amount.', 400);
  }
  const amount = Number(body.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return errorResponse('Enter a whole-number amount greater than zero.', 400);
  }

  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select('phone')
    .eq('id', session.shopId)
    .maybeSingle();
  if (shopError) {
    console.error('Payout owner lookup failed', shopError);
    return errorResponse('Could not verify the payout destination.', 500);
  }
  if (!shop) return errorResponse('Shop not found.', 404);
  const phone = normalizePhone(String(shop.phone ?? ''));
  if (!/^2507\d{8}$/.test(phone)) return errorResponse('The registered owner phone number is invalid.', 409);

  try {
    const recipient = await predictPawaPayRecipient(phone);
    if (recipient.phoneNumber !== phone) return errorResponse('PawaPay could not validate the registered owner phone number.', 422);
    if (!isPawaPayProvider(recipient.provider)) return errorResponse('PawaPay could not identify the owner mobile-money provider.', 422);
    const provider = recipient.provider;
    const providers = await getPawaPayProviders('PAYOUT');
    if (!providers.some((item) => item.provider === provider)) {
      return errorResponse('PawaPay payouts are not enabled for the owner’s mobile-money provider.', 503);
    }

    const payoutId = randomUUID();
    const { data: result, error } = await supabase.rpc('create_shop_payout', {
      p_shop_id: session.shopId,
      p_amount: amount,
      p_phone_number: phone,
      p_correspondent: provider,
      p_payout_id: payoutId,
    });
    if (error) {
      console.error('Payout balance reservation failed', error);
      return errorResponse('Could not reserve the payout amount.', 500);
    }
    if (result === 'INSUFFICIENT_BALANCE') return errorResponse('Payout exceeds your available mobile-money balance.', 409);
    if (result !== 'CREATED') return errorResponse('Could not create payout request.', 409);

    try {
      const initiation = await createPawaPayPayout({ payoutId, amount, phoneNumber: phone, provider });
      if (!initiation || typeof initiation !== 'object' || !('status' in initiation)) {
        throw new Error('PawaPay returned an invalid payout response.');
      }
      const response = initiation as { payoutId?: unknown; status: unknown };
      if (response.status === 'REJECTED') {
        const message = getPawaPayFailureMessage(initiation);
        await supabase.rpc('complete_shop_payout', {
          p_payout_id: payoutId, p_status: 'failed', p_provider_status: 'REJECTED',
          p_provider_transaction_id: '', p_failure_message: message,
        });
        return errorResponse(message, 422);
      }
      if (
        response.payoutId !== payoutId ||
        (response.status !== 'ACCEPTED' && response.status !== 'DUPLICATE_IGNORED')
      ) {
        throw new Error(`Unexpected PawaPay payout initiation status: ${String(response.status)}`);
      }
      const { error: updateError } = await supabase.rpc('complete_shop_payout', {
        p_payout_id: payoutId, p_status: 'pending', p_provider_status: String(response.status),
        p_provider_transaction_id: '', p_failure_message: '',
      });
      if (updateError) throw new Error(`Payout accepted but status could not be saved: ${updateError.message}`);
      return NextResponse.json({ ok: true, status: 'pending', message: 'Payout request sent to PawaPay.' }, { status: 202 });
    } catch (error) {
      if (
        error instanceof PawaPayApiError &&
        getPawaPayResponseStatus(error.responseBody) === 'REJECTED'
      ) {
        const message = getPawaPayFailureMessage(error.responseBody);
        await supabase.rpc('complete_shop_payout', {
          p_payout_id: payoutId, p_status: 'failed', p_provider_status: 'REJECTED',
          p_provider_transaction_id: '', p_failure_message: message,
        });
        return errorResponse(message, 422);
      }
      console.error('PawaPay payout initiation could not be confirmed', error);
      return NextResponse.json({
        ok: true, status: 'pending',
        message: 'Payout status is being checked. The reserved amount remains unavailable until confirmed.',
      }, { status: 202 });
    }
  } catch (error) {
    console.error('Shop payout request failed', error);
    return errorResponse('Could not start payout. Please try again later.', 503);
  }
}
