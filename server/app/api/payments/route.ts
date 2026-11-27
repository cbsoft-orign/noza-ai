import { NextResponse, type NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase';
import { db, normalizePhone } from '@/lib/store';
import { getPlanByPaymentType } from '@/lib/plans';
import {
  getEffectiveShopStatus,
  readShopSession,
  suspendedShopResponse,
} from '@/lib/shop-session';

export async function GET(request: NextRequest) {
  const auth = readShopSession(request);
  if (!auth) {
    return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  }
  if (!supabase) {
    return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
  }

  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('shop_id', auth.shopId);

  if (error) {
    return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  }

  const items = (data ?? [])
    .map((item) => {
      const override = db.paymentOverrides?.[String(item.id)];
      return override ? { ...item, ...override } : item;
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
    const body = await request.json();
    const phone = normalizePhone(String(body.phone ?? auth.phone)) || auth.phone;
    const type = String(body.type ?? '200_daily');
    const rawRef = String(body.momo_ref ?? '').trim();
    const momoRef = rawRef || `MOMO-${Date.now()}`;

    if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
    const { data: shop } = await supabase.from('shops').select('*').eq('phone', phone).maybeSingle();
    if (!shop) {
      return NextResponse.json({ ok: false, message: 'Shop not found' }, { status: 404 });
    }
    if (shop.id !== auth.shopId || shop.phone !== auth.phone) {
      return NextResponse.json({ ok: false, message: 'Forbidden' }, { status: 403 });
    }
    if (getEffectiveShopStatus(shop) === 'suspended') {
      return suspendedShopResponse(shop);
    }

    const paymentType = type === '5000_monthly' ? '5000_monthly' : '200_daily';
    const configuredPlan = await getPlanByPaymentType(paymentType);
    if (!configuredPlan.active) {
      return NextResponse.json(
        { ok: false, message: `${configuredPlan.name} is currently unavailable.` },
        { status: 400 }
      );
    }
    const expectedAmount = configuredPlan.priceRwf;

    const { data: payment, error } = await supabase.from('payments').insert({
      shop_id: shop.id,
      amount: expectedAmount,
      type: paymentType,
      status: 'pending',
      momo_ref: momoRef,
    }).select('*').single();

    if (error || !payment) {
      return NextResponse.json({ ok: false, message: error?.message ?? 'Payment failed' }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      payment,
      pendingApproval: true,
      plan: shop.plan,
    });
  } catch (error) {
    console.error('Payment route failed', error);
    return NextResponse.json({ ok: false, error: 'Payment failed' }, { status: 500 });
  }
}
