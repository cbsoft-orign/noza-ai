import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import {
  forbiddenForWorkersResponse,
  getEffectiveShopStatus,
  isShopOwner,
  readShopSession,
  suspendedShopResponse,
} from '@/lib/shop-session';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const auth = readShopSession(request);
  if (!auth) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(auth)) return forbiddenForWorkersResponse();
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
  const [{ data: sales = [] }, { data: products = [] }, { data: shops = [] }] = await Promise.all([
    supabase.from('sales').select('*, products(name)').eq('shop_id', auth.shopId).order('created_at', { ascending: false }),
    supabase.from('products').select('*').eq('shop_id', auth.shopId),
    supabase.from('shops').select('*').eq('id', auth.shopId),
  ]);
  const shop = (shops ?? [])[0];
  if (shop && getEffectiveShopStatus(shop) === 'suspended') {
    return suspendedShopResponse(shop);
  }
  const mappedSales = (sales as any[]).map((sale) => ({
    ...sale,
    quantity_sold: Number(sale.quantity_sold),
    selling_price_at_time: Number(sale.selling_price_at_time),
    profit: Number(sale.profit),
    product_name: sale.products?.name ?? 'Product',
  }));
  const totalSales = mappedSales.reduce((sum, sale) => sum + sale.quantity_sold * sale.selling_price_at_time, 0);
  const totalProfit = mappedSales.reduce((sum, sale) => sum + sale.profit, 0);

  return NextResponse.json({
    ok: true,
    summary: {
      shops: shops?.length ?? 0,
      products: products?.length ?? 0,
      sales: mappedSales.length,
      totalSales,
      totalProfit,
    },
    products: products ?? [],
    sales: mappedSales,
    shops: shops ?? [],
  });
}
