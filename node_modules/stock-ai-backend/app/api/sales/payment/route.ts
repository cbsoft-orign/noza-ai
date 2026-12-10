import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { isDiscreteProductUnit } from '@/lib/product-units';
import { ensureActiveShop, readShopSession } from '@/lib/shop-session';
import { resolveSaleAttribution } from '@/lib/sale-attribution';
import { normalizePhone } from '@/lib/store';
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

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function GET(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return respond({ ok: false, message: 'Session expired. Please sign in again.' }, 401);
  if (!supabase) return respond({ ok: false, message: 'Database not configured.' }, 503);
  const transactionId = request.nextUrl.searchParams.get('id') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(transactionId)) {
    return respond({ ok: false, message: 'Invalid payment request.' }, 400);
  }
  const { data: transaction, error } = await supabase
    .from('shop_mobile_transactions')
    .select('id, deposit_id, status, provider_status')
    .eq('id', transactionId)
    .eq('shop_id', session.shopId)
    .maybeSingle();
  if (error) {
    console.error('POS payment status lookup failed', error);
    return respond({ ok: false, message: 'Could not load payment status.' }, 500);
  }
  if (!transaction) return respond({ ok: false, message: 'Payment request not found.' }, 404);
  if (transaction.status === 'pending') {
    try {
      await syncPawaPayPayment(String(transaction.deposit_id));
    } catch (syncError) {
      console.error('POS payment reconciliation failed', syncError);
    }
  }
  const { data: latest, error: latestError } = await supabase
    .from('shop_mobile_transactions')
    .select('status, provider_status')
    .eq('id', transactionId)
    .eq('shop_id', session.shopId)
    .single();
  if (latestError) {
    console.error('POS payment status refresh failed', latestError);
    return respond({ ok: false, message: 'Could not refresh payment status.' }, 500);
  }
  return respond({ ok: true, status: latest.status, provider_status: latest.provider_status });
}

export async function POST(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return respond({ ok: false, message: 'Session expired. Please sign in again.' }, 401);
  if (!supabase) return respond({ ok: false, message: 'Database not configured.' }, 503);
  const activeCheck = await ensureActiveShop(session.shopId);
  if (!activeCheck.ok) return activeCheck.response;

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return respond({ ok: false, message: 'Invalid payment request.' }, 400);
    }
    body = Object.fromEntries(Object.entries(parsed));
  } catch {
    return respond({ ok: false, message: 'Invalid payment request.' }, 400);
  }
  const productId = String(body.product_id ?? '');
  const quantity = Number(body.quantity);
  const phone = normalizePhone(String(body.phone ?? ''));
  const correspondent = String(body.provider ?? '');
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (
    !idPattern.test(productId) ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    Math.round(quantity * 100) !== quantity * 100 ||
    !/^2507\d{8}$/.test(phone) ||
    !isPawaPayProvider(correspondent)
  ) {
    return respond({ ok: false, message: 'Enter valid sale and mobile-money details.' }, 400);
  }
  const { data: product, error: productError } = await supabase
    .from('products')
    .select('id, unit, selling_price')
    .eq('id', productId)
    .eq('shop_id', session.shopId)
    .maybeSingle();
  if (productError) {
    console.error('POS mobile sale product lookup failed', productError);
    return respond({ ok: false, message: 'Could not validate this product.' }, 500);
  }
  if (!product) return respond({ ok: false, message: 'Product not found.' }, 404);
  if (isDiscreteProductUnit(product.unit) && !Number.isInteger(quantity)) {
    return respond({ ok: false, message: `${product.unit} quantities must be whole numbers.` }, 400);
  }
  const attributionResult = await resolveSaleAttribution(session, body.sold_by, body.sold_by_user_id);
  if (!attributionResult.ok) {
    return respond({ ok: false, message: attributionResult.message }, attributionResult.status);
  }

  try {
    const [activeProviders, normalizedPayer] = await Promise.all([
      getPawaPayProviders('DEPOSIT'),
      predictPawaPayProvider(phone),
    ]);
    if (normalizedPayer !== phone) return respond({ ok: false, message: 'Phone number could not be verified.' }, 422);
    if (!activeProviders.some((item) => item.provider === correspondent)) {
      console.warn('Requested POS provider is absent from PawaPay active configuration', {
        requestedProvider: correspondent,
        configuredProviders: activeProviders.map((item) => item.provider),
      });
      return respond({ ok: false, message: 'This mobile-money provider is not enabled for Rwanda on this PawaPay account.' }, 503);
    }

    const depositId = randomUUID();
    const { data: result, error } = await supabase.rpc('start_shop_mobile_sale', {
      p_shop_id: session.shopId,
      p_product_id: product.id,
      p_quantity: quantity,
      p_sold_by: attributionResult.attribution.soldBy,
      p_phone: phone,
      p_correspondent: correspondent,
      p_deposit_id: depositId,
      p_sold_by_user_id: attributionResult.attribution.soldByUserId,
    });
    if (error) {
      console.error('POS mobile stock reservation failed', error);
      return respond({ ok: false, message: 'Could not reserve stock for this payment.' }, 500);
    }
    if (result === 'INSUFFICIENT_STOCK') return respond({ ok: false, message: 'Not enough available stock.' }, 409);
    if (result === 'INVALID_WORKER') return respond({ ok: false, message: 'Selected worker is no longer active.' }, 409);
    if (result !== 'CREATED') return respond({ ok: false, message: 'Could not start this payment.' }, 409);
    const { data: transaction, error: transactionError } = await supabase
      .from('shop_mobile_transactions')
      .select('id')
      .eq('deposit_id', depositId)
      .single();
    if (transactionError || !transaction) {
      console.error('POS mobile transaction lookup failed', transactionError);
      return respond({ ok: false, message: 'Could not load the payment request.' }, 500);
    }

    try {
      const initiation = await createPawaPayDeposit({
        depositId,
        amount: Math.round(Number(product.selling_price) * quantity * 100) / 100,
        phoneNumber: phone,
        provider: correspondent,
      });
      if (!initiation || typeof initiation !== 'object' || !('status' in initiation)) {
        throw new Error('PawaPay returned an invalid deposit response.');
      }
      const response = initiation as { depositId?: unknown; status: unknown };
      if (response.status === 'REJECTED') {
        const message = getPawaPayFailureMessage(initiation);
        const { error: rejectError } = await supabase.rpc('reject_shop_mobile_sale', {
          p_deposit_id: depositId, p_status: 'REJECTED',
        });
        if (rejectError) console.error('Failed PawaPay POS request could not release its stock reservation', rejectError);
        return respond({ ok: false, message }, 422);
      }
      if (
        response.depositId !== depositId ||
        (response.status !== 'ACCEPTED' && response.status !== 'DUPLICATE_IGNORED')
      ) {
        throw new Error(`Unexpected PawaPay deposit status: ${String(response.status)}`);
      }
      const { error: statusError } = await supabase.from('shop_mobile_transactions')
        .update({ provider_status: String(response.status) })
        .eq('deposit_id', depositId)
        .eq('status', 'pending');
      if (statusError) throw new Error(`PawaPay accepted the request but status could not be saved: ${statusError.message}`);
      return respond({ ok: true, transaction_id: transaction.id }, 202);
    } catch (error) {
      if (
        error instanceof PawaPayApiError &&
        getPawaPayResponseStatus(error.responseBody) === 'REJECTED'
      ) {
        const message = getPawaPayFailureMessage(error.responseBody);
        const { error: rejectError } = await supabase.rpc('reject_shop_mobile_sale', {
          p_deposit_id: depositId, p_status: 'REJECTED',
        });
        if (rejectError) console.error('Failed PawaPay POS request could not release its stock reservation', rejectError);
        return respond({ ok: false, message }, 422);
      }
      console.error('PawaPay POS payment initiation could not be confirmed', error);
      return respond({
        ok: true,
        transaction_id: transaction.id,
        status: 'pending',
        message: 'Payment request status is being checked.',
      }, 202);
    }
  } catch (error) {
    console.error('POS PawaPay payment could not be prepared', error);
    return respond({ ok: false, message: 'Could not start mobile-money payment.' }, 503);
  }
}
