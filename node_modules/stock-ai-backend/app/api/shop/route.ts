import { NextResponse } from 'next/server';
import { db, normalizePhone } from '@/lib/store';
import { getPlanByTier } from '@/lib/plans';
import { supabase } from '@/lib/supabase';
import { hashShopPassword } from '@/lib/shop-password';
import { isValidShopEmail, normalizeShopEmail } from '@/lib/shop-email';
import {
  readShopSession,
  createShopSession,
  shopSessionCookie,
  getEffectiveShopStatus,
  suspendedShopResponse,
  isShopOwner,
} from '@/lib/shop-session';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const auth = readShopSession(request);
  if (!auth) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  const url = new URL(request.url);
  const requestedShopId = url.searchParams.get('shop_id');
  const phone = normalizePhone(url.searchParams.get('phone') ?? '');
  if (!requestedShopId && !phone) return NextResponse.json({ ok: false, message: 'Shop required' }, { status: 400 });
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  if (requestedShopId && requestedShopId !== auth.shopId) {
    return NextResponse.json({ ok: false, message: 'Session does not belong to this shop.' }, { status: 403 });
  }
  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select('*')
    .eq('id', auth.shopId)
    .maybeSingle();
  if (shopError) return NextResponse.json({ ok: false, message: shopError.message }, { status: 500 });
  if (!shop) return NextResponse.json({ ok: false, message: 'Shop not found' }, { status: 404 });
  if (phone && phone !== shop.phone && phone !== auth.phone) {
    return NextResponse.json({ ok: false, message: 'Session does not belong to this shop.' }, { status: 403 });
  }
  if (getEffectiveShopStatus(shop) === 'suspended') {
    return suspendedShopResponse(shop);
  }
  const override = db.shopOverrides?.[shop.id];
  const effectiveShop = override ? { ...shop, ...override } : shop;

  const [{ data: products = [] }, { data: sales = [] }] = await Promise.all([
    supabase.from('products').select('*').eq('shop_id', shop.id).order('name'),
    isShopOwner(auth)
      ? supabase.from('sales').select('*, products(name, unit)').eq('shop_id', shop.id).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const mappedSales = (sales as any[]).map((sale) => ({
    ...sale,
    quantity_sold: Number(sale.quantity_sold),
    selling_price_at_time: Number(sale.selling_price_at_time),
    profit: Number(sale.profit),
    product_name: sale.products?.name ?? 'Product',
    product_unit: sale.products?.unit ?? null,
  }));
  const mappedProducts = (products as any[]).map((product) => {
    const mapped = {
      ...product,
      selling_price: Number(product.selling_price),
      quantity: Number(product.quantity),
      low_stock_threshold: Number(product.low_stock_threshold),
    };
    if (isShopOwner(auth)) return { ...mapped, buying_price: Number(product.buying_price) };
    const { buying_price: _buyingPrice, ...workerProduct } = mapped;
    return workerProduct;
  });
  const { data: user, error: userError } = await supabase
    .from('users')
    .select('id, shop_id, phone, role, name, email')
    .eq('shop_id', shop.id)
    .eq('phone', auth.phone)
    .maybeSingle();
  if (userError) return NextResponse.json({ ok: false, message: userError.message }, { status: 500 });
  if (!isShopOwner(auth) && (!user || user.role !== 'worker' || user.id !== auth.userId)) {
    return NextResponse.json({ ok: false, message: 'Worker account is no longer active.' }, { status: 401 });
  }

  const safeShop = isShopOwner(auth)
    ? effectiveShop
    : { id: effectiveShop.id, name: effectiveShop.name, village: effectiveShop.village };
  return NextResponse.json({
    ok: true,
    shop: safeShop,
    user: user ?? { id: auth.userId ?? '', shop_id: shop.id, phone: auth.phone, role: auth.role, name: shop.name },
    products: mappedProducts,
    sales: isShopOwner(auth) ? mappedSales : [],
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const phone = normalizePhone(String(body.phone ?? ''));
    const email = normalizeShopEmail(String(body.email ?? ''));
    const name = String(body.name ?? '').trim();
    const ownerName = String(body.ownerName ?? '').trim();
    const password = typeof body.password === 'string' ? body.password : '';
    const village = String(body.village ?? 'Nyabugogo');
    if (!phone || !name || !ownerName || !password || !email) {
      return NextResponse.json({ ok: false, message: 'Shop name, owner name, email, phone number, and password are required.' }, { status: 400 });
    }
    if (!isValidShopEmail(email)) return NextResponse.json({ ok: false, message: 'Enter a valid email address.' }, { status: 400 });
    if (!/^2507\d{8}$/.test(phone)) {
      return NextResponse.json({ ok: false, message: 'Enter a valid Rwandan mobile phone number.' }, { status: 400 });
    }
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json({ ok: false, message: 'Password must be between 8 and 128 characters.' }, { status: 400 });
    }

    if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
    const { data: existing, error: existingError } = await supabase.from('shops').select('id').eq('phone', phone).maybeSingle();
    if (existingError) return NextResponse.json({ ok: false, message: existingError.message }, { status: 500 });
    if (existing) {
      return NextResponse.json({ ok: false, message: 'A shop with this phone number already exists. Please sign in.' }, { status: 409 });
    }
    const { data: existingUser, error: existingUserError } = await supabase
      .from('users')
      .select('id')
      .eq('phone', phone)
      .maybeSingle();
    if (existingUserError) return NextResponse.json({ ok: false, message: existingUserError.message }, { status: 500 });
    if (existingUser) {
      return NextResponse.json({ ok: false, message: 'This phone number is already registered to a staff account.' }, { status: 409 });
    }
    const { data: existingEmail, error: emailLookupError } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();
    if (emailLookupError) return NextResponse.json({ ok: false, message: emailLookupError.message }, { status: 500 });
    if (existingEmail) return NextResponse.json({ ok: false, message: 'This email address is already registered.' }, { status: 409 });

    const freePlan = await getPlanByTier('free');
    const { data: shop, error } = await supabase.from('shops').insert({
      phone,
      name,
      village,
      plan: 'free',
      credits: freePlan.credits,
    }).select('*').single();
    if (error || !shop) return NextResponse.json({ ok: false, message: error?.message ?? 'Could not create shop' }, { status: 500 });

    const { data: user, error: userError } = await supabase.from('users').insert({
      shop_id: shop.id,
      phone,
      email,
      role: 'owner',
      name: ownerName,
      ...hashShopPassword(password),
    }).select('id, shop_id, phone, role, name, email').single();
    if (userError || !user) {
      const { error: cleanupError } = await supabase.from('shops').delete().eq('id', shop.id);
      if (cleanupError) console.error('Could not remove shop after owner account creation failed', cleanupError);
      return NextResponse.json({ ok: false, message: userError?.message ?? 'Could not create owner account.' }, { status: 500 });
    }

    const response = NextResponse.json({
      ok: true,
      shop,
      user,
      status: 'created',
    }, { status: 201 });
    response.cookies.set(shopSessionCookie(createShopSession(shop.id, shop.phone, 'owner', user.id)));
    return response;
  } catch (error) {
    console.error('Shop route failed', error);
    return NextResponse.json({ ok: false, error: 'Shop request failed' }, { status: 500 });
  }
}
