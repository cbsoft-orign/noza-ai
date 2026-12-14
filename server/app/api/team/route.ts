import { NextResponse, type NextRequest } from 'next/server';
import { normalizePhone } from '@/lib/store';
import { getPlanByTier } from '@/lib/plans';
import { supabase } from '@/lib/supabase';
import { hashShopPassword } from '@/lib/shop-password';
import { isValidShopEmail, normalizeShopEmail } from '@/lib/shop-email';
import {
  ensureActiveShop,
  forbiddenForWorkersResponse,
  isShopOwner,
  readShopSession,
} from '@/lib/shop-session';

export async function GET(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  const [{ data: workers, error }, { data: shop, error: shopError }] = await Promise.all([
    supabase
      .from('users')
      .select('id, name, phone, email, role')
      .eq('shop_id', session.shopId)
      .eq('role', 'worker')
      .order('name'),
    supabase
      .from('shops')
      .select('plan')
      .eq('id', session.shopId)
      .maybeSingle(),
  ]);
  if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  if (shopError) return NextResponse.json({ ok: false, message: shopError.message }, { status: 500 });

  const workerList = workers ?? [];
  const planCfg = await getPlanByTier((shop?.plan as 'free' | 'daily' | 'monthly') || 'free');

  return NextResponse.json({
    ok: true,
    workers: workerList,
    entitlements: {
      planId: planCfg.id,
      planName: planCfg.name,
      workerLimit: planCfg.workerLimit,
      workerPerformanceEnabled: planCfg.workerPerformanceEnabled,
      currentWorkers: workerList.length,
    },
  });
}

export async function POST(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  const activeCheck = await ensureActiveShop(session.shopId);
  if (!activeCheck.ok) return activeCheck.response;

  try {
    const body = await request.json();
    const name = String(body.name ?? '').trim();
    const phone = normalizePhone(String(body.phone ?? ''));
    const email = normalizeShopEmail(String(body.email ?? ''));
    const password = typeof body.password === 'string' ? body.password : '';
    if (!name || !phone || !email || !password) {
      return NextResponse.json({ ok: false, message: 'Worker name, email, phone number, and password are required.' }, { status: 400 });
    }
    if (!isValidShopEmail(email)) return NextResponse.json({ ok: false, message: 'Enter a valid email address.' }, { status: 400 });
    if (!/^2507\d{8}$/.test(phone)) {
      return NextResponse.json({ ok: false, message: 'Enter a valid Rwandan mobile phone number.' }, { status: 400 });
    }
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json({ ok: false, message: 'Password must be between 8 and 128 characters.' }, { status: 400 });
    }

    const [{ data: shop, error: shopError }, { count: currentWorkerCount, error: workerCountError }] = await Promise.all([
      supabase
        .from('shops')
        .select('phone, plan')
        .eq('id', session.shopId)
        .maybeSingle(),
      supabase
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('shop_id', session.shopId)
        .eq('role', 'worker'),
    ]);
    if (shopError) return NextResponse.json({ ok: false, message: shopError.message }, { status: 500 });
    if (workerCountError) return NextResponse.json({ ok: false, message: workerCountError.message }, { status: 500 });
    if (!shop) return NextResponse.json({ ok: false, message: 'Shop not found.' }, { status: 404 });

    const planCfg = await getPlanByTier((shop.plan as 'free' | 'daily' | 'monthly') || 'free');
    const usedWorkers = currentWorkerCount ?? 0;
    if (planCfg.workerLimit !== null && usedWorkers >= planCfg.workerLimit) {
      const limitMessage =
        planCfg.workerLimit === 0
          ? `Your ${planCfg.name} plan does not allow worker accounts. Upgrade your plan to add workers.`
          : `Worker limit reached (${usedWorkers}/${planCfg.workerLimit} workers on ${planCfg.name}). Upgrade your plan to add more workers.`;
      return NextResponse.json(
        {
          ok: false,
          code: 'WORKER_LIMIT_REACHED',
          workerLimit: planCfg.workerLimit,
          currentWorkers: usedWorkers,
          planName: planCfg.name,
          message: limitMessage,
        },
        { status: 403 }
      );
    }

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
    const { data: existingEmail, error: emailLookupError } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();
    if (emailLookupError) return NextResponse.json({ ok: false, message: emailLookupError.message }, { status: 500 });
    if (existingEmail) return NextResponse.json({ ok: false, message: 'This email address is already registered.' }, { status: 409 });

    const { data: worker, error } = await supabase
      .from('users')
      .insert({ shop_id: session.shopId, name, phone, email, role: 'worker', ...hashShopPassword(password) })
      .select('id, name, phone, email, role')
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

export async function PATCH(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  try {
    const body = await request.json();
    const workerId = String(body.workerId ?? '');
    const name = String(body.name ?? '').trim();
    const phone = normalizePhone(String(body.phone ?? ''));
    const email = normalizeShopEmail(String(body.email ?? ''));
    const password = body.password === undefined ? '' : body.password;
    if (!workerId || !name || name.length > 120 || !phone || !email) {
      return NextResponse.json({ ok: false, message: 'Worker name, email, and phone number are required.' }, { status: 400 });
    }
    if (typeof password !== 'string') {
      return NextResponse.json({ ok: false, message: 'Worker password must be text.' }, { status: 400 });
    }
    if (!isValidShopEmail(email)) return NextResponse.json({ ok: false, message: 'Enter a valid email address.' }, { status: 400 });
    if (!/^2507\d{8}$/.test(phone)) {
      return NextResponse.json({ ok: false, message: 'Enter a valid Rwandan mobile phone number.' }, { status: 400 });
    }
    if (password && (password.length < 8 || password.length > 128)) {
      return NextResponse.json({ ok: false, message: 'Password must be between 8 and 128 characters.' }, { status: 400 });
    }

    const [{ data: worker, error: workerError }, { data: shop, error: shopError }] = await Promise.all([
      supabase.from('users').select('id').eq('id', workerId).eq('shop_id', session.shopId).eq('role', 'worker').maybeSingle(),
      supabase.from('shops').select('phone').eq('id', session.shopId).maybeSingle(),
    ]);
    if (workerError) return NextResponse.json({ ok: false, message: workerError.message }, { status: 500 });
    if (shopError) return NextResponse.json({ ok: false, message: shopError.message }, { status: 500 });
    if (!worker) return NextResponse.json({ ok: false, message: 'Worker not found.' }, { status: 404 });
    if (!shop) return NextResponse.json({ ok: false, message: 'Shop not found.' }, { status: 404 });
    if (phone === shop.phone) {
      return NextResponse.json({ ok: false, message: 'A worker must use a different phone from the shop owner.' }, { status: 409 });
    }

    const [{ data: existingUsers, error: userLookupError }, { data: existingShop, error: shopLookupError }, { data: existingEmail, error: emailLookupError }] = await Promise.all([
      supabase.from('users').select('id').eq('phone', phone).neq('id', workerId),
      supabase.from('shops').select('id').eq('phone', phone).maybeSingle(),
      supabase.from('users').select('id').eq('email', email).neq('id', workerId).maybeSingle(),
    ]);
    if (userLookupError) return NextResponse.json({ ok: false, message: userLookupError.message }, { status: 500 });
    if (shopLookupError) return NextResponse.json({ ok: false, message: shopLookupError.message }, { status: 500 });
    if (emailLookupError) return NextResponse.json({ ok: false, message: emailLookupError.message }, { status: 500 });
    if (existingUsers?.length || existingShop || existingEmail) {
      return NextResponse.json({ ok: false, message: 'This phone number or email is already registered.' }, { status: 409 });
    }

    const updates = {
      name,
      phone,
      email,
      ...(password ? hashShopPassword(password) : {}),
    };
    const { data: updatedWorker, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', workerId)
      .eq('shop_id', session.shopId)
      .eq('role', 'worker')
      .select('id, name, phone, email, role')
      .single();
    if (error || !updatedWorker) {
      return NextResponse.json({ ok: false, message: error?.message ?? 'Could not update worker.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, worker: updatedWorker });
  } catch (error) {
    console.error('Worker update failed', error);
    return NextResponse.json({ ok: false, message: 'Could not update worker.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  try {
    const body = await request.json();
    const workerId = String(body.workerId ?? '');
    if (!workerId) return NextResponse.json({ ok: false, message: 'Worker is required.' }, { status: 400 });

    const { data: worker, error } = await supabase
      .from('users')
      .delete()
      .eq('id', workerId)
      .eq('shop_id', session.shopId)
      .eq('role', 'worker')
      .select('id')
      .maybeSingle();
    if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
    if (!worker) return NextResponse.json({ ok: false, message: 'Worker not found.' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Worker deletion failed', error);
    return NextResponse.json({ ok: false, message: 'Could not delete worker.' }, { status: 500 });
  }
}
