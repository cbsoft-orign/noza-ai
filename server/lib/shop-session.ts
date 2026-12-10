import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@/lib/store';
import { supabase } from '@/lib/supabase';

export const SHOP_SESSION_COOKIE = 'noza_shop_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export type ShopSession = {
  shopId: string;
  phone: string;
  expiresAt: number;
  authVersion: 2;
  role?: 'owner' | 'worker';
  userId?: string;
};

function secret() {
  const configuredSecret = process.env.SHOP_SESSION_SECRET;
  if (configuredSecret) return configuredSecret;
  return process.env.NODE_ENV === 'production' ? null : 'noza-development-session-secret';
}

export function createShopSession(shopId: string, phone: string, role: 'owner' | 'worker' = 'owner', userId?: string) {
  const sessionSecret = secret();
  if (!sessionSecret) throw new Error('SHOP_SESSION_SECRET must be configured in production.');
  const payload = Buffer.from(JSON.stringify({
    shopId,
    phone,
    role,
    userId,
    authVersion: 2,
    expiresAt: Date.now() + SESSION_TTL_MS,
  })).toString('base64url');
  const signature = createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function readShopSession(request: NextRequest): ShopSession | null {
  const sessionSecret = secret();
  if (!sessionSecret) return null;
  const value = request.cookies.get(SHOP_SESSION_COOKIE)?.value;
  if (!value) return null;
  const separator = value.lastIndexOf('.');
  if (separator < 1) return null;

  const payload = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  const expected = createHmac('sha256', sessionSecret).update(payload).digest('base64url');

  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length || !timingSafeEqual(signatureBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString()) as ShopSession;
    if (!session.shopId || !session.phone || session.authVersion !== 2 || session.expiresAt <= Date.now()) return null;
    if (session.role !== undefined && session.role !== 'owner' && session.role !== 'worker') return null;
    return session;
  } catch {
    return null;
  }
}

export function isShopOwner(session: ShopSession) {
  return session.role !== 'worker';
}

export function forbiddenForWorkersResponse() {
  return NextResponse.json({ ok: false, message: 'This feature is only available to shop owners.' }, { status: 403 });
}

export function shopSessionCookie(value: string) {
  return {
    name: SHOP_SESSION_COOKIE,
    value,
    httpOnly: true,
    sameSite: process.env.NODE_ENV === 'production' ? 'none' as const : 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  };
}

export function getEffectiveShopStatus(shop: { id?: string; status?: string | null }): 'active' | 'suspended' {
  if (shop.status === 'suspended') return 'suspended';
  if (shop.status === 'active') return 'active';
  if (shop.id && db.shopOverrides?.[shop.id]?.status === 'suspended') return 'suspended';
  return 'active';
}

export function getEffectiveShopSuspensionReason(shop: { id?: string; suspended_reason?: string | null }): string {
  if (shop.suspended_reason) return String(shop.suspended_reason);
  if (shop.id && db.shopOverrides?.[shop.id]?.suspended_reason) {
    return String(db.shopOverrides[shop.id].suspended_reason);
  }
  return 'This shop account has been suspended. Please contact NOZA support.';
}

export function suspendedShopResponse(shop: { id?: string; suspended_reason?: string | null }) {
  return NextResponse.json(
    {
      ok: false,
      suspended: true,
      message: getEffectiveShopSuspensionReason(shop),
    },
    { status: 403 }
  );
}

export async function ensureActiveShop(shopId: string): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  if (db.shopOverrides?.[shopId]?.status === 'suspended') {
    return {
      ok: false,
      response: suspendedShopResponse({ id: shopId }),
    };
  }
  if (!supabase) {
    const localShop = db.shops.find((s) => s.id === shopId);
    if (localShop && getEffectiveShopStatus(localShop) === 'suspended') {
      return { ok: false, response: suspendedShopResponse(localShop) };
    }
    return { ok: true };
  }

  const { data: shop } = await supabase.from('shops').select('*').eq('id', shopId).maybeSingle();
  if (!shop) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, message: 'Shop not found' }, { status: 404 }),
    };
  }
  if (getEffectiveShopStatus(shop as { id?: string; status?: string | null }) === 'suspended') {
    return {
      ok: false,
      response: suspendedShopResponse(shop as { id?: string; suspended_reason?: string | null }),
    };
  }
  return { ok: true };
}
