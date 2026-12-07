import { NextResponse, type NextRequest } from 'next/server';
import { normalizePhone } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import {
  forbiddenForWorkersResponse,
  isShopOwner,
  readShopSession,
} from '@/lib/shop-session';

export async function GET(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  const { data: workers, error } = await supabase
    .from('users')
    .select('id, name, phone, role')
    .eq('shop_id', session.shopId)
    .eq('role', 'worker')
    .order('name');
  if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, workers: workers ?? [] });
}

export async function POST(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  try {
    const body = await request.json();
    const name = String(body.name ?? '').trim();
    const phone = normalizePhone(String(body.phone ?? ''));
    if (!name || !phone) {
      return NextResponse.json({ ok: false, message: 'Worker name and phone are required.' }, { status: 400 });
    }
    if (!/^2507\d{8}$/.test(phone)) {
      return NextResponse.json({ ok: false, message: 'Enter a valid Rwandan mobile phone number.' }, { status: 400 });
    }

    const { data: shop, error: shopError } = await supabase
      .from('shops')
      .select('phone')
      .eq('id', session.shopId)
      .maybeSingle();
    if (shopError) return NextResponse.json({ ok: false, message: shopError.message }, { status: 500 });
    if (!shop) return NextResponse.json({ ok: false, message: 'Shop not found.' }, { status: 404 });
    if (phone === shop.phone) {
      return NextResponse.json({ ok: false, message: 'A worker must use a different phone from the shop owner.' }, { status: 409 });
    }

    const [{ data: existingUsers, error: userLookupError }, { data: existingShop, error: shopLookupError }] = await Promise.all([
      supabase.from('users').select('id').eq('phone', phone),
      supabase.from('shops').select('id').eq('phone', phone).maybeSingle(),
    ]);
    if (userLookupError) return NextResponse.json({ ok: false, message: userLookupError.message }, { status: 500 });
    if (shopLookupError) return NextResponse.json({ ok: false, message: shopLookupError.message }, { status: 500 });
    if (existingUsers?.length || existingShop) {
      return NextResponse.json({ ok: false, message: 'This phone number is already registered.' }, { status: 409 });
    }

    const { data: worker, error } = await supabase
      .from('users')
      .insert({ shop_id: session.shopId, name, phone, role: 'worker' })
      .select('id, name, phone, role')
      .single();
    if (error || !worker) {
      return NextResponse.json({ ok: false, message: error?.message ?? 'Could not create worker.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, worker }, { status: 201 });
  } catch (error) {
    console.error('Worker creation failed', error);
    return NextResponse.json({ ok: false, message: 'Could not create worker.' }, { status: 500 });
  }
}
