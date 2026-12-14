import { NextResponse } from 'next/server';
import { isDiscreteProductUnit } from '@/lib/product-units';
import { supabase } from '@/lib/supabase';
import { ensureActiveShop, forbiddenForWorkersResponse, isShopOwner, readShopSession } from '@/lib/shop-session';
import { resolveSaleAttribution } from '@/lib/sale-attribution';
import { recordUsageEvent } from '@/lib/telemetry';
import type { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const auth = readShopSession(request);
  if (!auth) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(auth)) return forbiddenForWorkersResponse();
  const url = new URL(request.url);
  const shopId = url.searchParams.get('shop_id');
  if (!shopId) return NextResponse.json({ ok: false, message: 'shop_id required' }, { status: 400 });
  if (shopId !== auth.shopId) return NextResponse.json({ ok: false, message: 'Forbidden' }, { status: 403 });
  if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
  const activeCheck = await ensureActiveShop(shopId);
  if (!activeCheck.ok) return activeCheck.response;
  const { data, error } = await supabase.from('sales').select('*, products(name, unit)').eq('shop_id', shopId).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  const sales = (data ?? []).map((sale: any) => ({
    ...sale,
    product_name: sale.products?.name ?? 'Product',
    product_unit: sale.products?.unit ?? null,
  }));
  return NextResponse.json({ ok: true, items: sales });
}

export async function POST(request: NextRequest) {
  const auth = readShopSession(request);
  try {
    if (!auth) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
    const body = await request.json();
    const shopId = String(body.shop_id ?? '');
    if (shopId !== auth.shopId) return NextResponse.json({ ok: false, message: 'Forbidden' }, { status: 403 });
    const productId = String(body.product_id ?? '');
    const quantity = Number(body.quantity);
    const paymentMethod = String(body.payment_method ?? 'cash');
    if (!shopId || !productId || !Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ ok: false, message: 'Invalid sale' }, { status: 400 });
    }
    if (!['cash', 'mtn_momo', 'airtel_money'].includes(paymentMethod)) {
      return NextResponse.json({ ok: false, message: 'Choose a supported payment method.' }, { status: 400 });
    }

    if (!supabase) return NextResponse.json({ ok: false, message: 'Database not configured' }, { status: 503 });
    const activeCheck = await ensureActiveShop(shopId);
    if (!activeCheck.ok) return activeCheck.response;
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, name, unit, quantity, selling_price, buying_price')
      .eq('shop_id', shopId)
      .eq('id', String(body.product_id))
      .maybeSingle();
    if (productError) return NextResponse.json({ ok: false, message: productError.message }, { status: 500 });
    if (!product) return NextResponse.json({ ok: false, message: 'Product not found' }, { status: 404 });
    if (isDiscreteProductUnit(product.unit) && !Number.isInteger(quantity)) {
      return NextResponse.json({ ok: false, message: `${product.unit} quantities must be whole numbers.` }, { status: 400 });
    }
    const attributionResult = await resolveSaleAttribution(auth, body.sold_by, body.sold_by_user_id);
    if (!attributionResult.ok) {
      return NextResponse.json(
        { ok: false, message: attributionResult.message },
        { status: attributionResult.status },
      );
    }
    if (quantity > Number(product.quantity)) {
      return NextResponse.json({ ok: false, message: 'Insufficient stock' }, { status: 409 });
    }

    const { data: saleId, error: saleError } = await supabase.rpc('record_shop_cash_sale', {
      p_shop_id: shopId,
      p_product_id: productId,
      p_quantity: quantity,
      p_sold_by: attributionResult.attribution.soldBy,
      p_sold_by_user_id: attributionResult.attribution.soldByUserId,
      p_payment_method: paymentMethod,
    });
    if (saleError) {
      console.error('Sale could not be recorded', saleError);
      return NextResponse.json({ ok: false, message: 'Could not record this sale.' }, { status: 500 });
    }
    if (!saleId) return NextResponse.json({ ok: false, message: 'Stock changed or is reserved for a pending mobile-money order.' }, { status: 409 });
    const [{ data: sale, error: savedSaleError }, { data: updatedProduct, error: updatedProductError }] = await Promise.all([
      supabase.from('sales').select('*').eq('id', saleId).single(),
      supabase.from('products').select('id, name, unit, quantity, selling_price, buying_price').eq('id', productId).single(),
    ]);
    if (savedSaleError || updatedProductError || !sale || !updatedProduct) {
      console.error('Recorded cash sale could not be reloaded', savedSaleError || updatedProductError);
      return NextResponse.json({ ok: false, message: 'Sale was recorded, but its details could not be refreshed.' }, { status: 500 });
    }
    const newQuantity = Number(updatedProduct.quantity);

    if (!isShopOwner(auth)) {
      const { profit: _profit, buying_price_at_time: _buyingPriceAtTime, ...workerSale } = sale;
      const { buying_price: _buyingPrice, ...workerProduct } = updatedProduct;
      return NextResponse.json({
        ok: true,
        item: { ...workerSale, product_name: product.name, product_unit: product.unit },
        product: { ...workerProduct, quantity: newQuantity },
      }, { status: 201 });
    }

    return NextResponse.json({
      ok: true,
      item: { ...sale, product_name: product.name, product_unit: product.unit },
      product: { ...updatedProduct, quantity: newQuantity },
    }, { status: 201 });
  } catch (error) {
    console.error('Sale route failed', error);
    await recordUsageEvent({
      shopId: auth?.shopId ?? null,
      channel: 'api',
      status: 'error',
      detail: 'sales_post_failed',
    });
    return NextResponse.json({ ok: false, error: 'Sale request failed' }, { status: 500 });
  }
}
