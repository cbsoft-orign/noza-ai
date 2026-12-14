import { NextResponse, type NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { db, normalizePhone } from '@/lib/store';
import { findPlanByIdentifier, getPaymentPlans, getPlanPaymentType } from '@/lib/plans';
import {
  getEffectiveShopStatus,
  forbiddenForWorkersResponse,
  isShopOwner,
  readShopSession,
  suspendedShopResponse,
} from '@/lib/shop-session';
import {
  createPawaPayDeposit,
  getPawaPayFailureMessage,
  getPawaPayProviders,
  getPawaPayResponseStatus,
  isPawaPayProvider,
  markPawaPayInitiationRejected,
  PawaPayApiError,
  predictPawaPayProvider,
  syncPawaPayPayment,
} from '@/lib/pawapay';

const PaymentSchema = z
  .object({
    type: z.string().trim().min(1).max(64).optional(),
    planId: z.string().trim().min(1).max(64).optional(),
    phone: z.string().trim().min(1).max(32),
    provider: z.string(),
  })
  .refine((data) => Boolean(data.type || data.planId), {
    message: 'Select a payment plan.',
  });

export async function GET(request: NextRequest) {
  const auth = readShopSession(request);
  if (!auth) {
    return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  }
  if (!isShopOwner(auth)) return forbiddenForWorkersResponse();
  if (!supabase) {
    return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
  }

  const { data: pendingPawaPayments, error: pendingError } = await supabase
    .from('payments')
    .select('provider_deposit_id')
    .eq('shop_id', auth.shopId)
    .eq('provider', 'pawapay')
    .eq('status', 'pending');

  if (pendingError) {
    return NextResponse.json({ ok: false, message: pendingError.message }, { status: 500 });
  }

  await Promise.all((pendingPawaPayments ?? []).map(async (payment) => {
    if (!payment.provider_deposit_id) return;
    try {
      await syncPawaPayPayment(String(payment.provider_deposit_id));
    } catch (error) {
      console.error('PawaPay status reconciliation failed', error);
    }
  }));

  const [{ data, error }, plans] = await Promise.all([
    supabase
      .from('payments')
      .select('*')
      .eq('shop_id', auth.shopId),
    getPaymentPlans(),
  ]);

  if (error) {
    return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  }

  const items = (data ?? [])
    .map((item) => {
      const override = db.paymentOverrides?.[String(item.id)];
      const merged = override ? { ...item, ...override } : item;
      const matchedPlan = findPlanByIdentifier(plans, String(merged.type ?? ''));
      return {
        ...merged,
        plan_name: matchedPlan?.name ?? null,
      };
    })
    .sort((a, b) =>
      String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))
    );
  return NextResponse.json({ ok: true, items });
}

export async function POST(request: NextRequest) {
  try {
    const auth = readShopSession(request);
    if (!auth) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
    if (!isShopOwner(auth)) return forbiddenForWorkersResponse();
    if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
    const parsed = PaymentSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: 'Choose a supported mobile-money provider and enter a valid phone number.' },
        { status: 400 }
      );
    }
    const requestedPlanKey = (parsed.data.planId ?? parsed.data.type ?? '').trim();
    const { provider: requestedProvider } = parsed.data;
    if (!isPawaPayProvider(requestedProvider)) {
      return NextResponse.json(
        { ok: false, message: 'Choose a supported mobile-money provider and enter a valid phone number.' },
        { status: 400 }
      );
    }
    const provider = requestedProvider;
    const phone = normalizePhone(parsed.data.phone);
    if (!/^2507\d{8}$/.test(phone)) {
      return NextResponse.json({ ok: false, message: 'Enter a valid Rwanda mobile number.' }, { status: 400 });
    }

    const { data: shop, error: shopError } = await supabase
      .from('shops')
      .select('*')
      .eq('id', auth.shopId)
      .maybeSingle();
    if (shopError) {
      return NextResponse.json({ ok: false, message: shopError.message }, { status: 500 });
    }
    if (!shop) {
      return NextResponse.json({ ok: false, message: 'Shop not found' }, { status: 404 });
    }
    if (shop.phone !== auth.phone) {
      return NextResponse.json({ ok: false, message: 'Forbidden' }, { status: 403 });
    }
    if (getEffectiveShopStatus(shop) === 'suspended') {
      return suspendedShopResponse(shop);
    }

    const plans = await getPaymentPlans();
    const configuredPlan = findPlanByIdentifier(plans, requestedPlanKey);
    if (!configuredPlan) {
      return NextResponse.json(
        { ok: false, message: 'Selected payment plan was not found.' },
        { status: 400 }
      );
    }
    if (!configuredPlan.active) {
      return NextResponse.json(
        { ok: false, message: `${configuredPlan.name || 'This plan'} is currently unavailable.` },
        { status: 400 }
      );
    }
    if (configuredPlan.id === 'free' || configuredPlan.priceRwf <= 0) {
      return NextResponse.json(
        { ok: false, message: `${configuredPlan.name || 'This plan'} does not require mobile-money payment.` },
        { status: 400 }
      );
    }
    const type = getPlanPaymentType(configuredPlan) ?? configuredPlan.id;
    const expectedAmount = configuredPlan.priceRwf;

    const activeProviders = await getPawaPayProviders();
    if (!activeProviders.some((item) => item.provider === provider)) {
      return NextResponse.json(
        { ok: false, message: 'That mobile-money provider is not enabled for Rwanda on this PawaPay account.' },
        { status: 400 }
      );
    }
    const payerPhone = await predictPawaPayProvider(phone);
    const depositId = randomUUID();

    const { data: payment, error } = await supabase.from('payments').insert({
      shop_id: shop.id,
      amount: expectedAmount,
      type,
      status: 'pending',
      momo_ref: depositId,
      currency: 'RWF',
      provider: 'pawapay',
      provider_deposit_id: depositId,
      provider_status: 'INITIATING',
      payer_phone: payerPhone,
      correspondent: provider,
      credits_granted: configuredPlan.credits,
      duration_days: configuredPlan.durationDays,
    }).select('*').single();

    if (error || !payment) {
      if (error?.code === '23505') {
        return NextResponse.json(
          { ok: false, message: 'A mobile-money payment is already pending. Check its status before starting another.' },
          { status: 409 }
        );
      }
      if (error?.code === '23514' || error?.message?.includes('payments_type_check')) {
        return NextResponse.json(
          { ok: false, message: 'Database migration required to accept custom payment plans.' },
          { status: 503 }
        );
      }
      return NextResponse.json({ ok: false, message: error?.message ?? 'Payment failed' }, { status: 500 });
    }

    try {
      const initiation = await createPawaPayDeposit({
        depositId,
        amount: expectedAmount,
        phoneNumber: payerPhone,
        provider,
      });
      if (!initiation || typeof initiation !== 'object' || !('status' in initiation)) {
        throw new Error('PawaPay returned an invalid deposit response.');
      }

      const response = initiation as { depositId?: unknown; status: unknown };
      if (response.status === 'REJECTED') {
        const message = getPawaPayFailureMessage(initiation);
        await markPawaPayInitiationRejected(String(payment.id), 'REJECTED', message);
        return NextResponse.json({ ok: false, message }, { status: 422 });
      }
      if (
        response.depositId !== depositId ||
        (response.status !== 'ACCEPTED' && response.status !== 'DUPLICATE_IGNORED')
      ) {
        throw new Error(`Unexpected PawaPay initiation status: ${String(response.status)}`);
      }

      const { error: updateError } = await supabase
        .from('payments')
        .update({ provider_status: String(response.status) })
        .eq('id', payment.id)
        .eq('status', 'pending');
      if (updateError) {
        throw new Error(`Payment was accepted but its status could not be saved: ${updateError.message}`);
      }
    } catch (error) {
      if (
        error instanceof PawaPayApiError &&
        getPawaPayResponseStatus(error.responseBody) === 'REJECTED'
      ) {
        const message = getPawaPayFailureMessage(error.responseBody);
        await markPawaPayInitiationRejected(String(payment.id), 'REJECTED', message);
        return NextResponse.json({ ok: false, message }, { status: 422 });
      }
      console.error('PawaPay deposit initiation could not be confirmed', error);
      return NextResponse.json({
        ok: true,
        payment,
        pendingPayment: true,
        providerAccepted: false,
        message: 'Payment request status is being checked. Do not start another payment while this one is pending.',
        plan: shop.plan,
      }, { status: 202 });
    }

    return NextResponse.json({
      ok: true,
      payment,
      pendingPayment: true,
      providerAccepted: true,
      message: `Payment request sent to ${provider === 'MTN_MOMO_RWA' ? 'MTN' : 'Airtel'}. Approve it on your phone; your plan activates after PawaPay confirms collection.`,
      plan: shop.plan,
    });
  } catch (error) {
    console.error('Payment route failed', error);
    return NextResponse.json({ ok: false, error: 'Payment failed' }, { status: 500 });
  }
}

