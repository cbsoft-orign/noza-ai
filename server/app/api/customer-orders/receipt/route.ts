import { createHash, randomUUID } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  createPawaPayDeposit,
  getPawaPayFailureMessage,
  getPawaPayProviders,
  getPawaPayResponseStatus,
  isPawaPayProvider,
  PawaPayApiError,
  predictPawaPayProvider,
  syncPawaPayPayment,
} from '@/lib/pawapay';
import { supabase } from '@/lib/supabase';

const ACCESS_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function noStoreJson(payload: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(payload, { status });
  response.headers.set('Cache-Control', 'no-store, max-age=0');
  return response;
}

export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!ACCESS_TOKEN_PATTERN.test(token)) {
    return noStoreJson({ ok: false, message: 'Order access token is invalid.' }, 401);
  }
  if (!supabase) {
    return noStoreJson({ ok: false, message: 'Order status is temporarily unavailable.' }, 503);
  }

  const accessTokenHash = createHash('sha256').update(token).digest('hex');
  let { data: order, error } = await supabase
    .from('customer_orders')
    .select('id, customer_name, items, total_amount, status, payment_method, payment_status, provider_status, provider_transaction_id, provider_deposit_id, created_at, reviewed_at, shops(name, village)')
    .eq('access_token_hash', accessTokenHash)
    .maybeSingle();
  if (error) {
    console.error('Customer order receipt lookup failed', error);
    return noStoreJson({ ok: false, message: 'Could not load order status.' }, 500);
  }
  if (!order) {
    return noStoreJson({ ok: false, message: 'Order was not found.' }, 404);
  }
  if (order.status === 'payment_pending' && order.provider_deposit_id) {
    try {
      await syncPawaPayPayment(String(order.provider_deposit_id));
    } catch (syncError) {
      console.error('Customer order status reconciliation failed', syncError);
    }
    const refreshed = await supabase
      .from('customer_orders')
      .select('id, customer_name, items, total_amount, status, payment_method, payment_status, provider_status, provider_transaction_id, provider_deposit_id, created_at, reviewed_at, shops(name, village)')
      .eq('access_token_hash', accessTokenHash)
      .maybeSingle();
    if (refreshed.error) {
      console.error('Customer order status refresh failed', refreshed.error);
      return noStoreJson({ ok: false, message: 'Could not refresh order status.' }, 500);
    }
    order = refreshed.data;
    if (!order) return noStoreJson({ ok: false, message: 'Order was not found.' }, 404);
  }
  if (order.status === 'pending') {
    return noStoreJson({ ok: true, status: 'pending', payment_method: order.payment_method });
  }
  if (order.status === 'awaiting_payment' || order.status === 'payment_pending') {
    return noStoreJson({
      ok: true,
      status: order.status,
      payment_method: order.payment_method,
      payment_status: order.payment_status,
      provider_status: order.provider_status,
    });
  }
  if (order.status === 'payment_received') {
    return noStoreJson({ ok: true, status: 'payment_received', payment_method: order.payment_method });
  }
  if (order.status === 'rejected') {
    return noStoreJson({ ok: true, status: 'rejected' });
  }
  if (order.status !== 'confirmed') {
    return noStoreJson({ ok: false, message: 'Order status is unavailable.' }, 409);
  }

  const shop = Array.isArray(order.shops) ? order.shops[0] : order.shops;
  return noStoreJson({
    ok: true,
    status: 'confirmed',
    invoice: {
      invoice_number: `NOZA-${order.id.slice(0, 8).toUpperCase()}`,
      shop: {
        name: shop?.name || 'Local shop',
        village: shop?.village || '',
      },
      customer_name: order.customer_name || '',
      items: order.items,
      total_amount: Number(order.total_amount),
      issued_at: order.reviewed_at || order.created_at,
      payment_method: order.payment_method,
      provider_transaction_id: order.provider_transaction_id,
    },
  });
}

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!ACCESS_TOKEN_PATTERN.test(token)) {
    return noStoreJson({ ok: false, message: 'Order access token is invalid.' }, 401);
  }
  if (!supabase) {
    return noStoreJson({ ok: false, message: 'Mobile-money payments are temporarily unavailable.' }, 503);
  }

  const accessTokenHash = createHash('sha256').update(token).digest('hex');
  const { data: order, error: orderError } = await supabase
    .from('customer_orders')
    .select('id, status, payment_status, total_amount, payer_phone, mobile_provider, currency, provider_deposit_id, stock_reserved_until')
    .eq('access_token_hash', accessTokenHash)
    .maybeSingle();
  if (orderError) {
    console.error('Customer order payment lookup failed', orderError);
    return noStoreJson({ ok: false, message: 'Could not start payment.' }, 500);
  }
  if (!order) return noStoreJson({ ok: false, message: 'Order was not found.' }, 404);
  if (order.status !== 'awaiting_payment' || !['unpaid', 'rejected'].includes(order.payment_status)) {
    return noStoreJson({ ok: false, message: 'This order is not ready for payment.' }, 409);
  }
  if (order.stock_reserved_until && Date.parse(order.stock_reserved_until) <= Date.now()) {
    const { error } = await supabase
      .from('customer_orders')
      .update({ status: 'pending', stock_reserved_until: null })
      .eq('id', order.id)
      .eq('status', 'awaiting_payment')
      .in('payment_status', ['unpaid', 'rejected']);
    if (error) {
      console.error('Expired customer order approval could not be reset', error);
      return noStoreJson({ ok: false, message: 'Could not refresh this order’s approval.' }, 500);
    }
    return noStoreJson({ ok: false, message: 'Stock approval expired. The shop must approve this order again.' }, 409);
  }
  if (!isPawaPayProvider(order.mobile_provider) || !/^2507\d{8}$/.test(String(order.payer_phone ?? ''))) {
    return noStoreJson({ ok: false, message: 'The order is missing valid mobile-money details.' }, 409);
  }

  try {
    const activeProviders = await getPawaPayProviders('DEPOSIT');
    if (!activeProviders.some((item) => item.provider === order.mobile_provider)) {
      console.warn('Requested customer order provider is absent from PawaPay active configuration', {
        requestedProvider: order.mobile_provider,
        configuredProviders: activeProviders.map((item) => item.provider),
      });
      return noStoreJson({ ok: false, message: 'This mobile-money provider is not enabled for Rwanda on this PawaPay account.' }, 503);
    }
    const payerPhone = await predictPawaPayProvider(String(order.payer_phone));
    const depositId = randomUUID();
    const { data: updatedOrder, error: updateError } = await supabase
      .from('customer_orders')
      .update({
        status: 'payment_pending',
        payment_status: 'pending',
        provider_deposit_id: depositId,
        provider_status: 'INITIATING',
        payer_phone: payerPhone,
        currency: 'RWF',
        stock_reserved_until: null,
      })
      .eq('id', order.id)
      .eq('status', 'awaiting_payment')
      .in('payment_status', ['unpaid', 'rejected'])
      .select('id')
      .maybeSingle();
    if (updateError) {
      console.error('Customer order payment initialization failed', updateError);
      return noStoreJson({ ok: false, message: 'Could not start payment.' }, 500);
    }
    if (!updatedOrder) return noStoreJson({ ok: false, message: 'This order is no longer ready for payment.' }, 409);

    try {
      const initiation = await createPawaPayDeposit({
        depositId,
        amount: Number(order.total_amount),
        phoneNumber: payerPhone,
        provider: order.mobile_provider,
      });
      if (!initiation || typeof initiation !== 'object' || !('status' in initiation)) {
        throw new Error('PawaPay returned an invalid deposit response.');
      }
      const response = initiation as { depositId?: unknown; status: unknown };
      if (response.status === 'REJECTED') {
        const message = getPawaPayFailureMessage(initiation);
        const { error: rejectedError } = await supabase.from('customer_orders')
          .update({ status: 'awaiting_payment', payment_status: 'rejected', provider_status: 'REJECTED' })
          .eq('id', order.id)
          .eq('provider_deposit_id', depositId);
        if (rejectedError) throw new Error(`Could not save rejected customer payment: ${rejectedError.message}`);
        return noStoreJson({ ok: false, message }, 422);
      }
      if (
        response.depositId !== depositId ||
        (response.status !== 'ACCEPTED' && response.status !== 'DUPLICATE_IGNORED')
      ) {
        throw new Error(`Unexpected PawaPay initiation status: ${String(response.status)}`);
      }
      const { error: statusError } = await supabase.from('customer_orders')
        .update({ provider_status: String(response.status) })
        .eq('id', order.id)
        .eq('provider_deposit_id', depositId);
      if (statusError) throw new Error(`Could not save accepted customer payment: ${statusError.message}`);
      return noStoreJson({ ok: true, status: 'payment_pending', provider_status: String(response.status) }, 202);
    } catch (error) {
      if (
        error instanceof PawaPayApiError &&
        getPawaPayResponseStatus(error.responseBody) === 'REJECTED'
      ) {
        const message = getPawaPayFailureMessage(error.responseBody);
        const { error: rejectedError } = await supabase.from('customer_orders')
          .update({ status: 'awaiting_payment', payment_status: 'rejected', provider_status: 'REJECTED' })
          .eq('id', order.id)
          .eq('provider_deposit_id', depositId);
        if (rejectedError) throw new Error(`Could not save rejected customer payment: ${rejectedError.message}`);
        return noStoreJson({ ok: false, message }, 422);
      }
      console.error('PawaPay customer payment initiation could not be confirmed', error);
      return noStoreJson({
        ok: true,
        status: 'payment_pending',
        provider_status: 'INITIATING',
        message: 'Payment request status is being checked.',
      }, 202);
    }
  } catch (error) {
    console.error('Customer order PawaPay initialization failed', error);
    return noStoreJson({ ok: false, message: 'Could not start mobile-money payment.' }, 503);
  }
}
