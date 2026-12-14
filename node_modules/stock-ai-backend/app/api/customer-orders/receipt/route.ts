import { createHash } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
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
  const { data: order, error } = await supabase
    .from('customer_orders')
    .select('id, customer_name, items, total_amount, status, payment_method, created_at, reviewed_at, shops(name, village)')
    .eq('access_token_hash', accessTokenHash)
    .maybeSingle();
  if (error) {
    console.error('Customer order receipt lookup failed', error);
    return noStoreJson({ ok: false, message: 'Could not load order status.' }, 500);
  }
  if (!order) {
    return noStoreJson({ ok: false, message: 'Order was not found.' }, 404);
  }
  if (order.status !== 'confirmed') {
    if (order.status === 'rejected') return noStoreJson({ ok: true, status: 'rejected' });
    if (['pending', 'awaiting_payment', 'payment_pending', 'payment_received'].includes(order.status)) {
      return noStoreJson({ ok: true, status: order.status, payment_method: order.payment_method });
    }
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
    },
  });
}

export async function POST() {
  return noStoreJson({
    ok: false,
    message: 'Mobile-money collection is not available. Shop staff will record the payment method when confirming the order.',
  }, 410);
}
