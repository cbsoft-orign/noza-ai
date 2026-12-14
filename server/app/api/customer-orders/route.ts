import { createHash, randomBytes } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { isDiscreteProductUnit } from '@/lib/product-units';
import { supabase } from '@/lib/supabase';
import { ensureActiveShop, readShopSession } from '@/lib/shop-session';
import { resolveSaleAttribution } from '@/lib/sale-attribution';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_ORDER_LINES = 20;
const MAX_QUANTITY = 100000;
const ORDER_PAGE_SIZE = 50;
const ORDER_STATUSES = ['pending', 'awaiting_payment', 'payment_pending', 'payment_received', 'confirmed', 'rejected'];
const ORDER_FIELDS = 'id, customer_name, note, items, total_amount, created_at, payment_method, payment_status, status, mobile_provider';

async function validateStaffSession(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return { error: NextResponse.json({ ok: false, message: 'Please sign in to manage orders.' }, { status: 401 }) };
  if (!supabase) return { error: NextResponse.json({ ok: false, message: 'Database not configured.' }, { status: 503 }) };

  const activeCheck = await ensureActiveShop(session.shopId);
  if (!activeCheck.ok) return { error: activeCheck.response };

  if (session.role === 'worker') {
    const { data: worker, error } = await supabase
      .from('users')
      .select('id, role')
      .eq('shop_id', session.shopId)
      .eq('phone', session.phone)
      .maybeSingle();
    if (error) {
      console.error('Customer order staff validation failed', error);
      return { error: NextResponse.json({ ok: false, message: 'Could not verify staff access.' }, { status: 500 }) };
    }
    if (!worker || worker.role !== 'worker' || worker.id !== session.userId) {
      return { error: NextResponse.json({ ok: false, message: 'Staff access is no longer active.' }, { status: 401 }) };
    }
  }

  return { session };
}

export async function GET(request: NextRequest) {
  const auth = await validateStaffSession(request);
  if ('error' in auth) return auth.error;
  const url = new URL(request.url);
  if (url.searchParams.get('view') === 'history') {
    const page = Number(url.searchParams.get('page') ?? '1');
    const status = url.searchParams.get('status') ?? 'all';
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * ORDER_PAGE_SIZE > 1000000) {
      return NextResponse.json({ ok: false, message: 'Invalid order-history page.' }, { status: 400 });
    }
    if (status !== 'all' && !ORDER_STATUSES.includes(status)) {
      return NextResponse.json({ ok: false, message: 'Invalid order status filter.' }, { status: 400 });
    }
    if (
      (from && (Number.isNaN(Date.parse(from)) || new Date(from).toISOString() !== from)) ||
      (to && (Number.isNaN(Date.parse(to)) || new Date(to).toISOString() !== to)) ||
      (from && to && Date.parse(from) >= Date.parse(to))
    ) {
      return NextResponse.json({ ok: false, message: 'Invalid order date range.' }, { status: 400 });
    }

    let query = supabase!
      .from('customer_orders')
      .select(ORDER_FIELDS, { count: 'exact' })
      .eq('shop_id', auth.session.shopId);
    if (status !== 'all') query = query.eq('status', status);
    if (from) query = query.gte('created_at', from);
    if (to) query = query.lt('created_at', to);
    const start = (page - 1) * ORDER_PAGE_SIZE;
    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(start, start + ORDER_PAGE_SIZE - 1);
    if (error) {
      console.error('Customer order history failed', error);
      return NextResponse.json({ ok: false, message: 'Could not load saved orders.' }, { status: 500 });
    }
    const items = data ?? [];
    return NextResponse.json({
      ok: true,
      items,
      total: count ?? 0,
      page,
      has_more: start + items.length < (count ?? 0),
    });
  }

  const { data, error } = await supabase!
    .from('customer_orders')
    .select(ORDER_FIELDS)
    .eq('shop_id', auth.session.shopId)
    .in('status', ['pending', 'awaiting_payment', 'payment_pending', 'payment_received'])
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) {
    console.error('Customer order list failed', error);
    return NextResponse.json({ ok: false, message: 'Could not load customer orders.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, items: data ?? [] });
}

export async function POST(request: NextRequest) {
  if (!supabase) {
    return NextResponse.json({ ok: false, message: 'Ordering is temporarily unavailable.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    const parsedBody = await request.json();
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ ok: false, message: 'Invalid order request.' }, { status: 400 });
    }
    body = parsedBody;
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid order request.' }, { status: 400 });
  }

  const shopId = String(body.shop_id ?? '');
  const customerName = String(body.customer_name ?? '').trim();
  const note = String(body.note ?? '').trim();
  if (!UUID_PATTERN.test(shopId)) {
    return NextResponse.json({ ok: false, message: 'Shop not found.' }, { status: 404 });
  }
  if (customerName.length > 80 || note.length > 240) {
    return NextResponse.json({ ok: false, message: 'Name or note is too long.' }, { status: 400 });
  }
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > MAX_ORDER_LINES) {
    return NextResponse.json({ ok: false, message: 'Choose between 1 and 20 products.' }, { status: 400 });
  }

  const requestedItems: Array<{ product_id: string; quantity: number }> = [];
  const seenProductIds = new Set<string>();
  for (const rawItem of body.items) {
    if (!rawItem || typeof rawItem !== 'object') {
      return NextResponse.json({ ok: false, message: 'One or more order items are invalid.' }, { status: 400 });
    }
    const productId = String((rawItem as Record<string, unknown>).product_id ?? '');
    const quantity = Number((rawItem as Record<string, unknown>).quantity);
    if (!UUID_PATTERN.test(productId) || seenProductIds.has(productId)) {
      return NextResponse.json({ ok: false, message: 'One or more order items are invalid.' }, { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY || Math.round(quantity * 100) !== quantity * 100) {
      return NextResponse.json({ ok: false, message: 'Enter a valid quantity for each product.' }, { status: 400 });
    }
    seenProductIds.add(productId);
    requestedItems.push({ product_id: productId, quantity });
  }

  const activeCheck = await ensureActiveShop(shopId);
  if (!activeCheck.ok) return activeCheck.response;

  const { data: products, error: productsError } = await supabase
    .from('products')
    .select('id, name, quantity, selling_price, unit')
    .eq('shop_id', shopId)
    .in('id', requestedItems.map((item) => item.product_id));
  if (productsError) {
    console.error('Customer order product lookup failed', productsError);
    return NextResponse.json({ ok: false, message: 'Could not validate product availability.' }, { status: 500 });
  }
  if (!products || products.length !== requestedItems.length) {
    return NextResponse.json({ ok: false, message: 'A selected product is no longer available.' }, { status: 409 });
  }

  const productById = new Map(products.map((product) => [product.id, product]));
  const orderItems = [];
  let totalAmount = 0;
  for (const requested of requestedItems) {
    const product = productById.get(requested.product_id);
    if (!product) {
      return NextResponse.json({ ok: false, message: 'A selected product is no longer available.' }, { status: 409 });
    }
    if (isDiscreteProductUnit(product.unit) && !Number.isInteger(requested.quantity)) {
      return NextResponse.json({ ok: false, message: `${product.unit} quantities must be whole numbers.` }, { status: 400 });
    }
    if (requested.quantity > Number(product.quantity)) {
      return NextResponse.json({ ok: false, message: `${product.name} no longer has enough stock.` }, { status: 409 });
    }
    const unitPrice = Number(product.selling_price);
    const lineTotal = Math.round(unitPrice * requested.quantity * 100) / 100;
    totalAmount += lineTotal;
    orderItems.push({
      product_id: product.id,
      name: product.name,
      unit: product.unit,
      quantity: requested.quantity,
      unit_price: unitPrice,
      line_total: lineTotal,
    });
  }
  totalAmount = Math.round(totalAmount * 100) / 100;
  if (!Number.isFinite(totalAmount) || totalAmount > 9999999999.99) {
    return NextResponse.json({ ok: false, message: 'Order total is outside the supported range.' }, { status: 400 });
  }

  const accessToken = randomBytes(32).toString('base64url');
  const { error } = await supabase.from('customer_orders').insert({
    shop_id: shopId,
    customer_name: customerName || null,
    note: note || null,
    items: orderItems,
    total_amount: totalAmount,
    access_token_hash: createHash('sha256').update(accessToken).digest('hex'),
    payment_method: 'cash',
    mobile_provider: null,
    payer_phone: null,
  });
  if (error) {
    console.error('Customer order creation failed', error);
    return NextResponse.json({ ok: false, message: 'Could not submit your order. Please try again.' }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    message: 'Request sent. Please wait for shop staff to confirm your order.',
    access_token: accessToken,
  }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await validateStaffSession(request);
  if ('error' in auth) return auth.error;
  if (!supabase) {
    return NextResponse.json({ ok: false, message: 'Database not configured.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    const parsedBody = await request.json();
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ ok: false, message: 'Invalid order action.' }, { status: 400 });
    }
    body = parsedBody;
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid order action.' }, { status: 400 });
  }

  const orderId = String(body.order_id ?? '');
  const action = String(body.action ?? '');
  if (!UUID_PATTERN.test(orderId) || !['approve', 'confirm', 'reject'].includes(action)) {
    return NextResponse.json({ ok: false, message: 'Invalid order action.' }, { status: 400 });
  }
  const paymentMethod = String(body.payment_method ?? '');
  if (action === 'confirm' && !['cash', 'mtn_momo', 'airtel_money'].includes(paymentMethod)) {
    return NextResponse.json({ ok: false, message: 'Choose a supported payment method.' }, { status: 400 });
  }

  if (action === 'reject') {
    const { data, error } = await supabase
      .from('customer_orders')
      .update({
        status: 'rejected',
        reviewed_at: new Date().toISOString(),
        reviewed_by: auth.session.phone,
      })
      .eq('id', orderId)
      .eq('shop_id', auth.session.shopId)
      .in('status', ['pending', 'awaiting_payment'])
      .in('payment_status', ['unpaid', 'rejected'])
      .select('id')
      .maybeSingle();
    if (error) {
      console.error('Customer order rejection failed', error);
      return NextResponse.json({ ok: false, message: 'Could not reject this order.' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ ok: false, message: 'This order is no longer pending.' }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  if (action === 'approve') {
    const { data: result, error } = await supabase.rpc('approve_customer_order', {
      p_order_id: orderId,
      p_shop_id: auth.session.shopId,
      p_reviewed_by: auth.session.phone,
    });
    if (error) {
      console.error('Customer order stock approval failed', error);
      return NextResponse.json({ ok: false, message: 'Could not approve this order for payment.' }, { status: 500 });
    }
    if (result === 'INSUFFICIENT_STOCK') {
      return NextResponse.json({ ok: false, message: 'Stock changed. This order cannot be approved.' }, { status: 409 });
    }
    if (result !== 'APPROVED') {
      return NextResponse.json({ ok: false, message: 'This order is not awaiting stock approval.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  }

  const attributionResult = await resolveSaleAttribution(auth.session);
  if (!attributionResult.ok) {
    return NextResponse.json(
      { ok: false, message: attributionResult.message },
      { status: attributionResult.status },
    );
  }
  const { data: result, error } = await supabase.rpc('confirm_customer_order', {
    p_order_id: orderId,
    p_shop_id: auth.session.shopId,
    p_reviewed_by: auth.session.phone,
    p_sold_by: attributionResult.attribution.soldBy,
    p_sold_by_user_id: attributionResult.attribution.soldByUserId,
    p_payment_method: paymentMethod,
  });
  if (error) {
    console.error('Customer order confirmation failed', error);
    return NextResponse.json({ ok: false, message: 'Could not confirm this order.' }, { status: 500 });
  }
  if (result === 'INSUFFICIENT_STOCK') {
    return NextResponse.json({ ok: false, message: 'Stock changed. This order cannot be confirmed.' }, { status: 409 });
  }
  if (result === 'NOT_PENDING') {
    return NextResponse.json({ ok: false, message: 'This order is no longer pending.' }, { status: 409 });
  }
  if (result === 'INVALID_WORKER') {
    return NextResponse.json({ ok: false, message: 'Staff access is no longer active.' }, { status: 401 });
  }
  if (result !== 'CONFIRMED') {
    return NextResponse.json({ ok: false, message: 'Order was not found for this shop.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
