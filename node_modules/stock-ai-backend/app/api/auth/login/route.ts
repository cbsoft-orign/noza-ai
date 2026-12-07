import { NextResponse, type NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase';
import { normalizePhone } from '@/lib/store';
import { verifyShopPassword } from '@/lib/shop-password';
import { isValidShopEmail, normalizeShopEmail } from '@/lib/shop-email';
import {
  createShopSession,
  getEffectiveShopStatus,
  shopSessionCookie,
  suspendedShopResponse,
} from '@/lib/shop-session';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const rawIdentifier = typeof body.identifier === 'string'
      ? body.identifier.trim()
      : String(body.phone ?? '').trim();
    const isEmail = rawIdentifier.includes('@');
    const identifier = isEmail ? normalizeShopEmail(rawIdentifier) : normalizePhone(rawIdentifier);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!identifier || (isEmail && !isValidShopEmail(identifier)) || !password || password.length > 128) {
      return NextResponse.json({ ok: false, message: 'A valid phone number or email and password are required.' }, { status: 400 });
    }
    if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

    let user: {
      id: string;
      shop_id: string;
      phone: string;
      role: 'owner' | 'worker';
      name: string | null;
      email: string | null;
      password_salt: string | null;
      password_hash: string | null;
    } | null = null;
    let shop = null;
    if (isEmail) {
      const { data, error } = await supabase
        .from('users')
        .select('id, shop_id, phone, role, name, email, password_salt, password_hash')
        .eq('email', identifier)
        .maybeSingle();
      if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
      user = data;
      if (user) {
        const { data: userShop, error: shopLookupError } = await supabase
          .from('shops')
          .select('*')
          .eq('id', user.shop_id)
          .maybeSingle();
        if (shopLookupError) return NextResponse.json({ ok: false, message: shopLookupError.message }, { status: 500 });
        shop = userShop;
      }
    } else {
      const { data: ownerShop, error: ownerLookupError } = await supabase
        .from('shops')
        .select('*')
        .eq('phone', identifier)
        .maybeSingle();
      if (ownerLookupError) return NextResponse.json({ ok: false, message: ownerLookupError.message }, { status: 500 });
      if (ownerShop) {
        const { data, error } = await supabase
          .from('users')
          .select('id, shop_id, phone, role, name, email, password_salt, password_hash')
          .eq('shop_id', ownerShop.id)
          .eq('phone', identifier)
          .eq('role', 'owner')
          .maybeSingle();
        if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
        user = data;
        shop = ownerShop;
      } else {
        const { data: workers, error } = await supabase
          .from('users')
          .select('id, shop_id, phone, role, name, email, password_salt, password_hash')
          .eq('phone', identifier)
          .eq('role', 'worker');
        if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
        if (workers?.length === 1) {
          user = workers[0];
          const { data, error: shopLookupError } = await supabase
            .from('shops')
            .select('*')
            .eq('id', user.shop_id)
            .maybeSingle();
          if (shopLookupError) return NextResponse.json({ ok: false, message: shopLookupError.message }, { status: 500 });
          shop = data;
        }
      }
    }
    if (!shop || !user || !verifyShopPassword(password, user.password_salt, user.password_hash)) {
      return NextResponse.json({ ok: false, message: 'Invalid phone number/email or password.' }, { status: 401 });
    }
    if (user.role !== 'owner' && user.role !== 'worker') {
      return NextResponse.json({ ok: false, message: 'Invalid phone number/email or password.' }, { status: 401 });
    }
    if (user.role === 'owner' && shop.phone !== user.phone) {
      return NextResponse.json({ ok: false, message: 'Invalid phone number/email or password.' }, { status: 401 });
    }
    if (getEffectiveShopStatus(shop) === 'suspended') {
      return suspendedShopResponse(shop);
    }

    const role = user.role;
    const safeUser = { id: user.id, shop_id: user.shop_id, phone: user.phone, role: user.role, name: user.name, email: user.email };
    const response = NextResponse.json({
      ok: true,
      shop: role === 'worker'
        ? { id: shop.id, name: shop.name, village: shop.village }
        : shop,
      user: safeUser,
    });
    response.cookies.set(shopSessionCookie(createShopSession(shop.id, user.phone, role, user.id)));
    return response;
  } catch (error) {
    console.error('Login failed', error);
    return NextResponse.json({ ok: false, message: 'Login failed' }, { status: 500 });
  }
}
