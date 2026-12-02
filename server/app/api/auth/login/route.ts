import { NextResponse, type NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase';
import { normalizePhone } from '@/lib/store';
import {
  createShopSession,
  getEffectiveShopStatus,
  shopSessionCookie,
  suspendedShopResponse,
} from '@/lib/shop-session';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const phone = normalizePhone(String(body.phone ?? ''));
    if (!phone) return NextResponse.json({ ok: false, message: 'Phone required' }, { status: 400 });
    if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

    const { data: ownerShop, error: ownerLookupError } = await supabase
      .from('shops')
      .select('*')
      .eq('phone', phone)
      .maybeSingle();
    if (ownerLookupError) {
      return NextResponse.json({ ok: false, message: ownerLookupError.message }, { status: 500 });
    }

    let shop = ownerShop;
    let user = null;
    if (ownerShop) {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('shop_id', ownerShop.id)
        .eq('phone', phone)
        .maybeSingle();
      if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
      user = data;
    } else {
      const { data: workers, error } = await supabase
        .from('users')
        .select('*')
        .eq('phone', phone)
        .eq('role', 'worker');
      if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
      if (!workers?.length) return NextResponse.json({ ok: false, message: 'Shop or worker not found' }, { status: 404 });
      if (workers.length > 1) {
        return NextResponse.json({ ok: false, message: 'This worker phone is registered with multiple shops.' }, { status: 409 });
      }

      user = workers[0];
      const { data, error: shopLookupError } = await supabase
        .from('shops')
        .select('*')
        .eq('id', user.shop_id)
        .maybeSingle();
      if (shopLookupError) return NextResponse.json({ ok: false, message: shopLookupError.message }, { status: 500 });
      shop = data;
    }
    if (!shop) return NextResponse.json({ ok: false, message: 'Shop not found' }, { status: 404 });
    if (getEffectiveShopStatus(shop) === 'suspended') {
      return suspendedShopResponse(shop);
    }

    const role = ownerShop ? 'owner' : 'worker';
    const response = NextResponse.json({
      ok: true,
      shop: role === 'worker'
        ? { id: shop.id, name: shop.name, village: shop.village }
        : shop,
      user: user ?? { id: '', shop_id: shop.id, phone, role, name: shop.name },
    });
    response.cookies.set(shopSessionCookie(createShopSession(shop.id, phone, role, user?.id)));
    return response;
  } catch (error) {
    console.error('Login failed', error);
    return NextResponse.json({ ok: false, message: 'Login failed' }, { status: 500 });
  }
}
