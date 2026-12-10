import { NextResponse, type NextRequest } from 'next/server';
import {
  getEffectiveShopStatus,
  readShopSession,
  suspendedShopResponse,
} from '@/lib/shop-session';
import { db } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { getRwandaCellAddress } from '@/lib/rwanda-locations';

export async function GET(request: NextRequest) {
  const session = readShopSession(request);
  if (!session || !supabase) {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 401 });
  }

  const { data: shop, error: shopError } = await supabase.from('shops').select('*').eq('id', session.shopId).maybeSingle();
  if (shopError) return NextResponse.json({ ok: false, authenticated: false, message: shopError.message }, { status: 500 });
  if (!shop) return NextResponse.json({ ok: false, authenticated: false }, { status: 401 });
  if (getEffectiveShopStatus(shop) === 'suspended') {
    return suspendedShopResponse(shop);
  }
  const override = db.shopOverrides?.[shop.id];
  const effectiveShop = override ? { ...shop, ...override } : shop;
  const locationAddress = typeof shop.cell_id === 'string' ? getRwandaCellAddress(shop.cell_id) : null;
  const shopWithProvince = {
    ...effectiveShop,
    province_id: effectiveShop.province_id ?? locationAddress?.provinceId ?? null,
    province: effectiveShop.province ?? locationAddress?.province ?? null,
  };

  const { data: user, error: userError } = await supabase
    .from('users')
    .select('id, shop_id, phone, role, name, email')
    .eq('shop_id', shop.id)
    .eq('phone', session.phone)
    .maybeSingle();
  if (userError) return NextResponse.json({ ok: false, authenticated: false, message: userError.message }, { status: 500 });
  if (session.role === 'worker' && (!user || user.role !== 'worker' || user.id !== session.userId)) {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    ok: true,
    authenticated: true,
    shop: session.role === 'worker'
      ? { id: shopWithProvince.id, name: shopWithProvince.name, village: shopWithProvince.village }
      : shopWithProvince,
    user: user ?? { id: '', shop_id: shop.id, phone: session.phone, role: 'owner', name: shop.name },
  });
}
