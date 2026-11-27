import { NextResponse, type NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase';
import { readShopSession } from '@/lib/shop-session';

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

  const items = (data ?? []).sort((a, b) =>
    String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))
  );
  return NextResponse.json({ ok: true, items });
}

export async function POST(request: NextRequest) {
  try {
    const auth = readShopSession(request);
    if (!auth) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
    const body = await request.json();
    const phone = String(body.phone ?? '');
    const type = String(body.type ?? '200_daily');
    const momoRef = String(body.momo_ref ?? `MOMO-${Date.now()}`).trim();

    if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
    const { data: shop } = await supabase.from('shops').select('*').eq('phone', phone).maybeSingle();
    if (!shop) {
      return NextResponse.json({ ok: false, message: 'Shop not found' }, { status: 404 });
    }
    if (shop.id !== auth.shopId || shop.phone !== auth.phone) {
      return NextResponse.json({ ok: false, message: 'Forbidden' }, { status: 403 });
    }
    if (shop.status === 'suspended') {
      return NextResponse.json(
        { ok: false, message: shop.suspended_reason || 'This shop account is suspended.' },
        { status: 403 }
      );
    }

    const paymentType = type === '5000_monthly' ? '5000_monthly' : '200_daily';
    const expectedAmount = paymentType === '5000_monthly' ? 5000 : 200;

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
