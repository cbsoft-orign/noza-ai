import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getEffectiveShopStatus } from '@/lib/shop-session';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: { shopId: string } }) {
  const { shopId } = params;
  if (!UUID_PATTERN.test(shopId)) {
    return NextResponse.json({ ok: false, message: 'Shop not found.' }, { status: 404 });
  }
  if (!supabase) {
    return NextResponse.json({ ok: false, message: 'Shop catalog is temporarily unavailable.' }, { status: 503 });
  }

  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select('id, name, village, status')
    .eq('id', shopId)
    .maybeSingle();
  if (shopError) {
    console.error('Public shop lookup failed', shopError);
    return NextResponse.json({ ok: false, message: 'Could not load this shop.' }, { status: 500 });
  }
  if (!shop || getEffectiveShopStatus(shop) === 'suspended') {
    return NextResponse.json({ ok: false, message: 'This shop is currently unavailable.' }, { status: 404 });
  }

  const { data: products, error: productsError } = await supabase
    .from('products')
    .select('id, name, quantity, selling_price, unit')
    .eq('shop_id', shopId)
    .order('name');
  if (productsError) {
    console.error('Public shop catalog load failed', productsError);
    return NextResponse.json({ ok: false, message: 'Could not load this shop’s catalog.' }, { status: 500 });
  }

  const response = NextResponse.json({
    ok: true,
    shop: { id: shop.id, name: shop.name || 'Local shop', village: shop.village },
    products: (products ?? []).map((product) => ({
      ...product,
      quantity: Number(product.quantity),
      selling_price: Number(product.selling_price),
    })),
  });
  response.headers.set('Cache-Control', 'no-store, max-age=0');
  return response;
}
