import { NextResponse } from 'next/server';
import { db, normalizePhone } from '@/lib/store';
import { getPlanByTier } from '@/lib/plans';
import { CustomVillageStorageUnavailableError, removeCustomShopVillage } from '@/lib/villages';
import { resolveShopLocation } from '@/lib/shop-location';
import { supabase } from '@/lib/supabase';
import { hashShopPassword } from '@/lib/shop-password';
import { isValidShopEmail, normalizeShopEmail } from '@/lib/shop-email';
import { getRwandaCellAddress } from '@/lib/rwanda-locations';
import {
  readShopSession,
  createShopSession,
  shopSessionCookie,
  ensureActiveShop,
  getEffectiveShopStatus,
  suspendedShopResponse,
  isShopOwner,
  forbiddenForWorkersResponse,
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
  const locationAddress = typeof shop.cell_id === 'string' ? getRwandaCellAddress(shop.cell_id) : null;
  const shopWithProvince = {
    ...effectiveShop,
    province_id: effectiveShop.province_id ?? locationAddress?.provinceId ?? null,
    province: effectiveShop.province ?? locationAddress?.province ?? null,
  };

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

  const planCfg = isShopOwner(auth)
    ? await getPlanByTier((shopWithProvince.plan as 'free' | 'daily' | 'monthly') || 'free')
    : null;

  const safeShop = isShopOwner(auth)
    ? {
        ...shopWithProvince,
        planCapabilities: planCfg
          ? {
              id: planCfg.id,
              name: planCfg.name,
              productLimit: planCfg.productLimit,
              workerLimit: planCfg.workerLimit,
              workerPerformanceEnabled: planCfg.workerPerformanceEnabled,
            }
          : null,
      }
    : { id: shopWithProvince.id, name: shopWithProvince.name, village: shopWithProvince.village };
  return NextResponse.json({
    ok: true,
    shop: safeShop,
    user: user ?? { id: auth.userId ?? '', shop_id: shop.id, phone: auth.phone, role: auth.role, name: shop.name },
    products: mappedProducts,
    sales: isShopOwner(auth) ? mappedSales : [],
  });
}

export async function PATCH(request: NextRequest) {
  const auth = readShopSession(request);
  if (!auth) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(auth)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });

  const activeCheck = await ensureActiveShop(auth.shopId);
  if (!activeCheck.ok) return activeCheck.response;

  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ ok: false, message: 'Invalid shop settings.' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120) {
      return NextResponse.json({ ok: false, message: 'Shop name must be between 1 and 120 characters.' }, { status: 400 });
    }

    const rawLocation = body.location && typeof body.location === 'object' ? body.location : {};
    const locationSelection = {
      provinceId: String(rawLocation.provinceId ?? ''),
      districtId: String(rawLocation.districtId ?? ''),
      sectorId: String(rawLocation.sectorId ?? ''),
      cellId: String(rawLocation.cellId ?? ''),
      villageId: String(rawLocation.villageId ?? ''),
    };
    const customVillageName = typeof body.customVillageName === 'string' ? body.customVillageName : undefined;
    const location = await resolveShopLocation(locationSelection, customVillageName);
    if (!location) {
      return NextResponse.json(
        { ok: false, message: 'Select a valid province, district, sector, cell, and village.' },
        { status: 400 }
      );
    }

    const { data: updatedShop, error } = await supabase
      .from('shops')
      .update({
        name,
        village: location.village,
        province_id: location.provinceId,
        province: location.province,
        district_id: location.districtId,
        district: location.district,
        sector_id: location.sectorId,
        sector: location.sector,
        cell_id: location.cellId,
        cell: location.cell,
        village_id: location.villageId,
      })
      .eq('id', auth.shopId)
      .select('*')
      .single();
    if (error || !updatedShop) {
      if (location.createdCustomVillageId) await removeCustomShopVillage(location.createdCustomVillageId);
      console.error('Shop settings update failed', error);
      return NextResponse.json({ ok: false, message: error?.message ?? 'Could not update shop settings.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, shop: updatedShop });
  } catch (error) {
    console.error('Shop settings update failed', error);
    if (error instanceof CustomVillageStorageUnavailableError) {
      return NextResponse.json(
        { ok: false, message: 'Custom village storage is unavailable. Apply the administrative-location migration.' },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: false, message: 'Could not update shop settings.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const phone = normalizePhone(String(body.phone ?? ''));
    const email = normalizeShopEmail(String(body.email ?? ''));
    const name = String(body.name ?? '').trim();
    const ownerName = String(body.ownerName ?? '').trim();
    const password = typeof body.password === 'string' ? body.password : '';
    const rawLocation = body.location && typeof body.location === 'object' ? body.location : {};
    const locationSelection = {
      provinceId: String(rawLocation.provinceId ?? ''),
      districtId: String(rawLocation.districtId ?? ''),
      sectorId: String(rawLocation.sectorId ?? ''),
      cellId: String(rawLocation.cellId ?? ''),
      villageId: String(rawLocation.villageId ?? ''),
    };
    const customVillageName = typeof body.customVillageName === 'string' ? body.customVillageName : undefined;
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
    const location = await resolveShopLocation(locationSelection, customVillageName);
    if (!location) {
      return NextResponse.json({ ok: false, message: 'Select a valid district, sector, cell, and village.' }, { status: 400 });
    }

    const { data: shop, error } = await supabase.from('shops').insert({
      phone,
      name,
      village: location.village,
      province_id: location.provinceId,
      province: location.province,
      district_id: location.districtId,
      sector_id: location.sectorId,
      cell_id: location.cellId,
      village_id: location.villageId,
      district: location.district,
      sector: location.sector,
      cell: location.cell,
      plan: 'free',
      credits: freePlan.credits,
    }).select('*').single();
    if (error || !shop) {
      if (location.createdCustomVillageId) await removeCustomShopVillage(location.createdCustomVillageId);
      return NextResponse.json({ ok: false, message: error?.message ?? 'Could not create shop' }, { status: 500 });
    }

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
      if (location.createdCustomVillageId) await removeCustomShopVillage(location.createdCustomVillageId);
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
    if (error instanceof CustomVillageStorageUnavailableError) {
      return NextResponse.json(
        { ok: false, message: 'Custom village storage is unavailable. Apply the administrative-location migration.' },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: false, error: 'Shop request failed' }, { status: 500 });
  }
}
