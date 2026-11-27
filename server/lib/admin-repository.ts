import { env } from '@/lib/env';
import {
  db,
  type AdminAuditLog,
  type Payment,
  type Plan,
  type Product,
  type Sale,
  type Shop,
  type ShopStatus,
  type UsageEvent,
} from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { recordAdminAudit } from '@/lib/telemetry';

export type AnalyticsRange = '7d' | '30d' | '90d' | 'all';

type EnrichedPayment = Payment & {
  shop_name: string;
  shop_phone: string;
  shop_village: string;
  shop_plan: Plan;
};

type EnrichedShop = Shop & {
  status: ShopStatus;
  products_count: number;
  sales_count: number;
  gmv_rwf: number;
  profit_rwf: number;
  last_sale_at: string | null;
};

function getRangeCutoff(range: AnalyticsRange): Date | null {
  if (range === 'all') return null;
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  return d;
}

function toDayKey(iso?: string | null): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  return String(iso).slice(0, 10);
}

function normalizeShop(raw: Record<string, unknown>): Shop {
  const statusVal = raw.status === 'suspended' ? 'suspended' : 'active';
  const planVal: Plan =
    raw.plan === 'monthly' ? 'monthly' : raw.plan === 'daily' ? 'daily' : 'free';
  return {
    id: String(raw.id),
    phone: String(raw.phone ?? ''),
    name: String(raw.name ?? 'Unnamed Shop'),
    village: String(raw.village ?? 'Kigali'),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    plan: planVal,
    credits: Number(raw.credits ?? 0),
    status: statusVal,
    plan_expires_at: raw.plan_expires_at ? String(raw.plan_expires_at) : null,
    suspended_reason: raw.suspended_reason ? String(raw.suspended_reason) : null,
  };
}

function normalizePayment(raw: Record<string, unknown>): Payment {
  const statusVal: Payment['status'] =
    raw.status === 'paid' ? 'paid' : raw.status === 'rejected' ? 'rejected' : 'pending';
  const typeVal: Payment['type'] = raw.type === '5000_monthly' ? '5000_monthly' : '200_daily';
  return {
    id: String(raw.id),
    shop_id: String(raw.shop_id ?? ''),
    amount: Number(raw.amount ?? (typeVal === '5000_monthly' ? 5000 : 200)),
    type: typeVal,
    status: statusVal,
    momo_ref: String(raw.momo_ref ?? ''),
    created_at: raw.created_at ? String(raw.created_at) : undefined,
    reviewed_at: raw.reviewed_at ? String(raw.reviewed_at) : null,
    reviewed_by: raw.reviewed_by ? String(raw.reviewed_by) : null,
    review_note: raw.review_note ? String(raw.review_note) : null,
  };
}

function normalizeSale(raw: Record<string, unknown>): Sale {
  return {
    id: String(raw.id),
    shop_id: String(raw.shop_id ?? ''),
    product_id: Number(raw.product_id ?? 0),
    quantity_sold: Number(raw.quantity_sold ?? 0),
    selling_price_at_time: Number(raw.selling_price_at_time ?? 0),
    buying_price_at_time: Number(raw.buying_price_at_time ?? 0),
    profit: Number(raw.profit ?? 0),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    sold_by: raw.sold_by === 'worker' ? 'worker' : 'owner',
  };
}

function normalizeProduct(raw: Record<string, unknown>): Product {
  return {
    id: Number(raw.id ?? 0),
    shop_id: String(raw.shop_id ?? ''),
    name: String(raw.name ?? ''),
    name_kv: String(raw.name_kv ?? ''),
    buying_price: Number(raw.buying_price ?? 0),
    selling_price: Number(raw.selling_price ?? 0),
    quantity: Number(raw.quantity ?? 0),
    unit: (raw.unit as Product['unit']) ?? 'kg',
    parent_id: raw.parent_id ? Number(raw.parent_id) : null,
    low_stock_threshold: Number(raw.low_stock_threshold ?? 0),
  };
}

async function fetchCoreDatasets(): Promise<{
  dataSource: 'supabase' | 'runtime_memory';
  shops: Shop[];
  payments: Payment[];
  sales: Sale[];
  products: Product[];
}> {
  if (!supabase) {
    return {
      dataSource: 'runtime_memory',
      shops: db.shops.map((s) => normalizeShop(s as unknown as Record<string, unknown>)),
      payments: db.payments.map((p) => normalizePayment(p as unknown as Record<string, unknown>)),
      sales: db.sales.map((s) => normalizeSale(s as unknown as Record<string, unknown>)),
      products: db.products.map((p) => normalizeProduct(p as unknown as Record<string, unknown>)),
    };
  }

  const [shopsRes, paymentsRes, salesRes, productsRes] = await Promise.all([
    supabase.from('shops').select('*').order('created_at', { ascending: false }),
    supabase.from('payments').select('*'),
    supabase.from('sales').select('*').order('created_at', { ascending: false }),
    supabase.from('products').select('id, shop_id, name, selling_price, quantity'),
  ]);

  const shops = (shopsRes.data ?? []).map((row) => normalizeShop(row as Record<string, unknown>));
  const payments = (paymentsRes.data ?? [])
    .map((row) => normalizePayment(row as Record<string, unknown>))
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  const sales = (salesRes.data ?? []).map((row) => normalizeSale(row as Record<string, unknown>));
  const products = (productsRes.data ?? []).map((row) => normalizeProduct(row as Record<string, unknown>));

  return {
    dataSource: 'supabase',
    shops,
    payments,
    sales,
    products,
  };
}

async function fetchUsageEventsDataset(): Promise<UsageEvent[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('usage_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (!error && Array.isArray(data)) {
        return data.map((row) => ({
          id: String(row.id),
          shop_id: row.shop_id ? String(row.shop_id) : null,
          channel: row.channel as UsageEvent['channel'],
          status: row.status as UsageEvent['status'],
          latency_ms: Number(row.latency_ms ?? 0),
          detail: row.detail ? String(row.detail) : null,
          created_at: String(row.created_at ?? new Date().toISOString()),
        }));
      }
    } catch {
      // Fall back to runtime buffer if table has not been migrated.
    }
  }
  return [...db.usageEvents];
}

export async function listAuditLogsDataset(limit = 100): Promise<AdminAuditLog[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (!error && Array.isArray(data)) {
        return data.map((row) => ({
          id: String(row.id),
          admin_email: String(row.admin_email ?? 'admin'),
          action: String(row.action ?? ''),
          target_type: String(row.target_type ?? ''),
          target_id: String(row.target_id ?? ''),
          details: (row.details as Record<string, unknown>) ?? {},
          created_at: String(row.created_at ?? new Date().toISOString()),
        }));
      }
    } catch {
      // Fall back to runtime buffer if table has not been migrated.
    }
  }
  return db.adminAuditLogs.slice(0, limit);
}

export async function getAdminAnalytics(range: AnalyticsRange = '30d') {
  const [{ dataSource, shops, payments, sales, products }, usageEvents] = await Promise.all([
    fetchCoreDatasets(),
    fetchUsageEventsDataset(),
  ]);

  const cutoff = getRangeCutoff(range);
  const cutoffIso = cutoff ? cutoff.toISOString() : null;

  const salesInRange = cutoffIso ? sales.filter((s) => s.created_at >= cutoffIso) : sales;
  const paymentsInRange = cutoffIso
    ? payments.filter((p) => !p.created_at || p.created_at >= cutoffIso)
    : payments;
  const eventsInRange = cutoffIso ? usageEvents.filter((e) => e.created_at >= cutoffIso) : usageEvents;

  const activeShops = shops.filter((s) => s.status !== 'suspended');
  const suspendedShops = shops.filter((s) => s.status === 'suspended');
  const freeShops = shops.filter((s) => s.plan === 'free');
  const dailyShops = shops.filter((s) => s.plan === 'daily');
  const monthlyShops = shops.filter((s) => s.plan === 'monthly');
  const paidShops = dailyShops.length + monthlyShops.length;

  const pendingPayments = payments.filter((p) => p.status === 'pending');
  const paidPaymentsInRange = paymentsInRange.filter((p) => p.status === 'paid');
  const paidPaymentsAll = payments.filter((p) => p.status === 'paid');

  const subscriptionRevenueRwf = paidPaymentsInRange.reduce((sum, p) => sum + p.amount, 0);
  const totalPaidRevenueAllTimeRwf = paidPaymentsAll.reduce((sum, p) => sum + p.amount, 0);
  const estimatedMrrRwf = monthlyShops.length * 5000 + dailyShops.length * 200 * 30;

  const totalGmvRwf = salesInRange.reduce((sum, s) => sum + s.quantity_sold * s.selling_price_at_time, 0);
  const totalProfitRwf = salesInRange.reduce((sum, s) => sum + s.profit, 0);

  const shopIdsWithRecentSales = new Set(salesInRange.map((s) => s.shop_id));
  const retainedShopsCount = shops.filter(
    (s) => s.status !== 'suspended' && (shopIdsWithRecentSales.has(s.id) || s.plan !== 'free')
  ).length;
  const retentionRatePct = shops.length > 0 ? Math.round((retainedShopsCount / shops.length) * 100) : 0;
  const conversionRatePct = shops.length > 0 ? Math.round((paidShops / shops.length) * 100) : 0;

  const voiceEvents = eventsInRange.filter(
    (e) => e.channel === 'voice_transcribe' || e.channel === 'voice_command'
  );
  const voiceSuccessCount = voiceEvents.filter((e) => e.status === 'success').length;
  const voiceSuccessRatePct =
    voiceEvents.length > 0 ? Math.round((voiceSuccessCount / voiceEvents.length) * 100) : 100;
  const whatsappTotalCount = eventsInRange.filter((e) => e.channel === 'whatsapp').length;

  // Build daily trend series
  const bucketDays = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const seriesMap = new Map<
    string,
    { date: string; subscriptionRevenue: number; gmv: number; newShops: number; salesCount: number }
  >();
  for (let i = bucketDays - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    seriesMap.set(key, {
      date: key,
      subscriptionRevenue: 0,
      gmv: 0,
      newShops: 0,
      salesCount: 0,
    });
  }

  for (const payment of paidPaymentsInRange) {
    const key = toDayKey(payment.reviewed_at ?? payment.created_at);
    const bucket = seriesMap.get(key);
    if (bucket) bucket.subscriptionRevenue += payment.amount;
  }
  for (const sale of salesInRange) {
    const key = toDayKey(sale.created_at);
    const bucket = seriesMap.get(key);
    if (bucket) {
      bucket.gmv += sale.quantity_sold * sale.selling_price_at_time;
      bucket.salesCount += 1;
    }
  }
  for (const shop of shops) {
    const key = toDayKey(shop.created_at);
    const bucket = seriesMap.get(key);
    if (bucket) bucket.newShops += 1;
  }

  // Per-shop & per-village aggregations
  const productsPerShop = new Map<string, number>();
  for (const product of products) {
    productsPerShop.set(product.shop_id, (productsPerShop.get(product.shop_id) ?? 0) + 1);
  }

  const salesByShop = new Map<string, { count: number; gmv: number; profit: number; lastAt: string | null }>();
  for (const sale of salesInRange) {
    const current = salesByShop.get(sale.shop_id) ?? { count: 0, gmv: 0, profit: 0, lastAt: null };
    current.count += 1;
    current.gmv += sale.quantity_sold * sale.selling_price_at_time;
    current.profit += sale.profit;
    if (!current.lastAt || sale.created_at > current.lastAt) current.lastAt = sale.created_at;
    salesByShop.set(sale.shop_id, current);
  }

  const villageMap = new Map<
    string,
    { village: string; shopsCount: number; paidCount: number; gmvRwf: number; profitRwf: number }
  >();
  const topShops: EnrichedShop[] = shops.map((shop) => {
    const stat = salesByShop.get(shop.id) ?? { count: 0, gmv: 0, profit: 0, lastAt: null };
    const villageName = shop.village || 'Other';
    const vStat = villageMap.get(villageName) ?? {
      village: villageName,
      shopsCount: 0,
      paidCount: 0,
      gmvRwf: 0,
      profitRwf: 0,
    };
    vStat.shopsCount += 1;
    if (shop.plan !== 'free') vStat.paidCount += 1;
    vStat.gmvRwf += stat.gmv;
    vStat.profitRwf += stat.profit;
    villageMap.set(villageName, vStat);

    return {
      ...shop,
      status: shop.status ?? 'active',
      products_count: productsPerShop.get(shop.id) ?? 0,
      sales_count: stat.count,
      gmv_rwf: Math.round(stat.gmv),
      profit_rwf: Math.round(stat.profit),
      last_sale_at: stat.lastAt,
    };
  });

  topShops.sort((a, b) => b.gmv_rwf - a.gmv_rwf || b.sales_count - a.sales_count);

  const planDistribution = [
    {
      tier: 'free',
      label: 'Free Tier',
      count: freeShops.length,
      revenueRwf: 0,
    },
    {
      tier: 'daily',
      label: 'Daily (200 RWF)',
      count: dailyShops.length,
      revenueRwf: paidPaymentsAll
        .filter((p) => p.type === '200_daily')
        .reduce((s, p) => s + p.amount, 0),
    },
    {
      tier: 'monthly',
      label: 'Monthly (5,000 RWF)',
      count: monthlyShops.length,
      revenueRwf: paidPaymentsAll
        .filter((p) => p.type === '5000_monthly')
        .reduce((s, p) => s + p.amount, 0),
    },
  ];

  const conversionFunnel = [
    { stage: 'Registered Shops', count: shops.length },
    { stage: 'Active Selling', count: retainedShopsCount },
    { stage: 'Paid Daily / Monthly', count: paidShops },
    { stage: 'Monthly Subscribers', count: monthlyShops.length },
  ];

  return {
    dataSource,
    range,
    summary: {
      totalShops: shops.length,
      activeShops: activeShops.length,
      suspendedShops: suspendedShops.length,
      paidShops,
      freeShops: freeShops.length,
      dailyShops: dailyShops.length,
      monthlyShops: monthlyShops.length,
      pendingPaymentsCount: pendingPayments.length,
      pendingPaymentsAmountRwf: pendingPayments.reduce((s, p) => s + p.amount, 0),
      subscriptionRevenueRwf,
      totalPaidRevenueAllTimeRwf,
      estimatedMrrRwf,
      totalGmvRwf: Math.round(totalGmvRwf),
      totalProfitRwf: Math.round(totalProfitRwf),
      totalSalesCount: salesInRange.length,
      retentionRatePct,
      conversionRatePct,
      voiceTotalCount: voiceEvents.length,
      voiceSuccessRatePct,
      whatsappTotalCount,
    },
    revenueSeries: Array.from(seriesMap.values()),
    planDistribution,
    conversionFunnel,
    villageStats: Array.from(villageMap.values()).sort((a, b) => b.gmvRwf - a.gmvRwf),
    topShops: topShops.slice(0, 10),
  };
}

export async function listAdminPayments(filters: {
  status?: 'all' | 'pending' | 'paid' | 'rejected';
  query?: string;
}) {
  const { dataSource, shops, payments } = await fetchCoreDatasets();
  const shopMap = new Map(shops.map((s) => [s.id, s]));

  const enriched: EnrichedPayment[] = payments.map((payment) => {
    const shop = shopMap.get(payment.shop_id);
    return {
      ...payment,
      shop_name: shop?.name ?? 'Unknown Shop',
      shop_phone: shop?.phone ?? '',
      shop_village: shop?.village ?? 'Kigali',
      shop_plan: shop?.plan ?? 'free',
    };
  });

  const counts = {
    all: enriched.length,
    pending: enriched.filter((p) => p.status === 'pending').length,
    paid: enriched.filter((p) => p.status === 'paid').length,
    rejected: enriched.filter((p) => p.status === 'rejected').length,
  };
  const pendingAmountRwf = enriched
    .filter((p) => p.status === 'pending')
    .reduce((sum, p) => sum + p.amount, 0);
  const paidAmountRwf = enriched
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount, 0);

  const statusFilter = filters.status ?? 'all';
  const q = (filters.query ?? '').trim().toLowerCase();

  const items = enriched.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (!q) return true;
    return (
      item.momo_ref.toLowerCase().includes(q) ||
      item.shop_name.toLowerCase().includes(q) ||
      item.shop_phone.toLowerCase().includes(q) ||
      item.shop_village.toLowerCase().includes(q)
    );
  });

  return {
    dataSource,
    items,
    counts,
    pendingAmountRwf,
    paidAmountRwf,
  };
}

export async function reviewAdminPayment(input: {
  paymentId: string;
  action: 'approve' | 'reject';
  note?: string;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; payment?: Payment }> {
  const nowIso = new Date().toISOString();
  const cleanNote = input.note?.trim() || null;

  if (!supabase) {
    const payment = db.payments.find((p) => p.id === input.paymentId);
    if (!payment) return { ok: false, statusCode: 404, message: 'Payment record not found.' };
    if (payment.status !== 'pending') {
      return { ok: false, statusCode: 409, message: `Payment is already ${payment.status}.` };
    }

    payment.status = input.action === 'approve' ? 'paid' : 'rejected';
    payment.reviewed_at = nowIso;
    payment.reviewed_by = input.adminEmail;
    payment.review_note = cleanNote;

    const shop = db.shops.find((s) => s.id === payment.shop_id);
    if (input.action === 'approve' && shop) {
      const targetPlan: Plan = payment.type === '5000_monthly' ? 'monthly' : 'daily';
      const bonusCredits = targetPlan === 'monthly' ? 200 : 25;
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + (targetPlan === 'monthly' ? 30 : 1));
      shop.plan = targetPlan;
      shop.credits = (shop.credits ?? 0) + bonusCredits;
      shop.plan_expires_at = expiry.toISOString();
    }

    await recordAdminAudit({
      adminEmail: input.adminEmail,
      action: input.action === 'approve' ? 'payment_approved' : 'payment_rejected',
      targetType: 'payment',
      targetId: payment.id,
      details: {
        shop_id: payment.shop_id,
        momo_ref: payment.momo_ref,
        amount: payment.amount,
        type: payment.type,
        note: cleanNote,
      },
    });

    return { ok: true, statusCode: 200, payment };
  }

  const { data: rawPayment, error: fetchError } = await supabase
    .from('payments')
    .select('*')
    .eq('id', input.paymentId)
    .maybeSingle();

  if (fetchError) return { ok: false, statusCode: 500, message: fetchError.message };
  if (!rawPayment) return { ok: false, statusCode: 404, message: 'Payment record not found.' };

  const payment = normalizePayment(rawPayment as Record<string, unknown>);
  if (payment.status !== 'pending') {
    return { ok: false, statusCode: 409, message: `Payment is already ${payment.status}.` };
  }

  const newStatus: Payment['status'] = input.action === 'approve' ? 'paid' : 'rejected';
  let updateErrorMessage: string | null = null;

  const { error: fullUpdateErr } = await supabase
    .from('payments')
    .update({
      status: newStatus,
      reviewed_at: nowIso,
      reviewed_by: input.adminEmail,
      review_note: cleanNote,
    })
    .eq('id', payment.id);

  if (fullUpdateErr) {
    // Fallback if review columns have not been migrated on an existing DB
    const { error: basicUpdateErr } = await supabase
      .from('payments')
      .update({ status: newStatus })
      .eq('id', payment.id);
    if (basicUpdateErr) updateErrorMessage = basicUpdateErr.message;
  }

  if (updateErrorMessage) {
    return { ok: false, statusCode: 500, message: updateErrorMessage };
  }

  if (input.action === 'approve') {
    const { data: rawShop } = await supabase
      .from('shops')
      .select('*')
      .eq('id', payment.shop_id)
      .maybeSingle();
    if (rawShop) {
      const shop = normalizeShop(rawShop as Record<string, unknown>);
      const targetPlan: Plan = payment.type === '5000_monthly' ? 'monthly' : 'daily';
      const bonusCredits = targetPlan === 'monthly' ? 200 : 25;
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + (targetPlan === 'monthly' ? 30 : 1));

      const { error: shopErr } = await supabase
        .from('shops')
        .update({
          plan: targetPlan,
          credits: shop.credits + bonusCredits,
          plan_expires_at: expiry.toISOString(),
        })
        .eq('id', shop.id);

      if (shopErr) {
        await supabase
          .from('shops')
          .update({
            plan: targetPlan,
            credits: shop.credits + bonusCredits,
          })
          .eq('id', shop.id);
      }
    }
  }

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: input.action === 'approve' ? 'payment_approved' : 'payment_rejected',
    targetType: 'payment',
    targetId: payment.id,
    details: {
      shop_id: payment.shop_id,
      momo_ref: payment.momo_ref,
      amount: payment.amount,
      type: payment.type,
      note: cleanNote,
    },
  });

  return {
    ok: true,
    statusCode: 200,
    payment: {
      ...payment,
      status: newStatus,
      reviewed_at: nowIso,
      reviewed_by: input.adminEmail,
      review_note: cleanNote,
    },
  };
}

export async function listAdminShops(filters: {
  query?: string;
  plan?: 'all' | Plan;
  status?: 'all' | ShopStatus;
}) {
  const { dataSource, shops, payments, sales, products } = await fetchCoreDatasets();

  const productsCount = new Map<string, number>();
  for (const p of products) {
    productsCount.set(p.shop_id, (productsCount.get(p.shop_id) ?? 0) + 1);
  }

  const salesMetrics = new Map<string, { count: number; gmv: number; profit: number; lastAt: string | null }>();
  for (const s of sales) {
    const cur = salesMetrics.get(s.shop_id) ?? { count: 0, gmv: 0, profit: 0, lastAt: null };
    cur.count += 1;
    cur.gmv += s.quantity_sold * s.selling_price_at_time;
    cur.profit += s.profit;
    if (!cur.lastAt || s.created_at > cur.lastAt) cur.lastAt = s.created_at;
    salesMetrics.set(s.shop_id, cur);
  }

  const pendingPaymentsCount = new Map<string, number>();
  for (const pay of payments) {
    if (pay.status === 'pending') {
      pendingPaymentsCount.set(pay.shop_id, (pendingPaymentsCount.get(pay.shop_id) ?? 0) + 1);
    }
  }

  const q = (filters.query ?? '').trim().toLowerCase();
  const planFilter = filters.plan ?? 'all';
  const statusFilter = filters.status ?? 'all';

  const enriched = shops
    .map((shop) => {
      const m = salesMetrics.get(shop.id) ?? { count: 0, gmv: 0, profit: 0, lastAt: null };
      return {
        ...shop,
        status: (shop.status ?? 'active') as ShopStatus,
        products_count: productsCount.get(shop.id) ?? 0,
        sales_count: m.count,
        gmv_rwf: Math.round(m.gmv),
        profit_rwf: Math.round(m.profit),
        last_sale_at: m.lastAt,
        pending_payments: pendingPaymentsCount.get(shop.id) ?? 0,
      };
    })
    .filter((shop) => {
      if (planFilter !== 'all' && shop.plan !== planFilter) return false;
      if (statusFilter !== 'all' && shop.status !== statusFilter) return false;
      if (!q) return true;
      return (
        shop.name.toLowerCase().includes(q) ||
        shop.phone.toLowerCase().includes(q) ||
        shop.village.toLowerCase().includes(q)
      );
    });

  return {
    dataSource,
    items: enriched,
    totalCount: shops.length,
    activeCount: shops.filter((s) => s.status !== 'suspended').length,
    suspendedCount: shops.filter((s) => s.status === 'suspended').length,
  };
}

export async function getAdminShopDetail(shopId: string) {
  const { dataSource, shops, payments, sales, products } = await fetchCoreDatasets();
  const shop = shops.find((s) => s.id === shopId);
  if (!shop) return null;

  const shopProducts = products.filter((p) => p.shop_id === shopId);
  const shopSales = sales.filter((s) => s.shop_id === shopId);
  const shopPayments = payments.filter((p) => p.shop_id === shopId);

  const gmvRwf = Math.round(
    shopSales.reduce((sum, s) => sum + s.quantity_sold * s.selling_price_at_time, 0)
  );
  const profitRwf = Math.round(shopSales.reduce((sum, s) => sum + s.profit, 0));

  return {
    dataSource,
    shop: {
      ...shop,
      status: shop.status ?? 'active',
      products_count: shopProducts.length,
      sales_count: shopSales.length,
      gmv_rwf: gmvRwf,
      profit_rwf: profitRwf,
    },
    recentPayments: shopPayments.slice(0, 15),
    recentSales: shopSales.slice(0, 15),
  };
}

export async function updateAdminShop(input: {
  shopId: string;
  creditsDelta?: number;
  plan?: Plan;
  status?: ShopStatus;
  suspendedReason?: string | null;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; shop?: Shop }> {
  if (!supabase) {
    const shop = db.shops.find((s) => s.id === input.shopId);
    if (!shop) return { ok: false, statusCode: 404, message: 'Shop not found.' };

    const changes: Record<string, unknown> = {};
    if (typeof input.creditsDelta === 'number' && input.creditsDelta !== 0) {
      shop.credits = Math.max(0, (shop.credits ?? 0) + input.creditsDelta);
      changes.creditsDelta = input.creditsDelta;
      changes.newCredits = shop.credits;
    }
    if (input.plan && input.plan !== shop.plan) {
      changes.previousPlan = shop.plan;
      shop.plan = input.plan;
      changes.newPlan = input.plan;
      if (input.plan === 'free') {
        shop.plan_expires_at = null;
      } else {
        const exp = new Date();
        exp.setDate(exp.getDate() + (input.plan === 'monthly' ? 30 : 1));
        shop.plan_expires_at = exp.toISOString();
      }
    }
    if (input.status && input.status !== (shop.status ?? 'active')) {
      shop.status = input.status;
      shop.suspended_reason = input.status === 'suspended' ? input.suspendedReason || 'Suspended by Super Admin' : null;
      changes.status = input.status;
      if (shop.suspended_reason) changes.reason = shop.suspended_reason;
    }

    await recordAdminAudit({
      adminEmail: input.adminEmail,
      action:
        input.status === 'suspended'
          ? 'shop_suspended'
          : input.status === 'active'
          ? 'shop_reactivated'
          : input.plan
          ? 'shop_plan_updated'
          : 'shop_credits_adjusted',
      targetType: 'shop',
      targetId: shop.id,
      details: { shop_name: shop.name, shop_phone: shop.phone, ...changes },
    });

    return { ok: true, statusCode: 200, shop };
  }

  const { data: rawShop, error: fetchError } = await supabase
    .from('shops')
    .select('*')
    .eq('id', input.shopId)
    .maybeSingle();

  if (fetchError) return { ok: false, statusCode: 500, message: fetchError.message };
  if (!rawShop) return { ok: false, statusCode: 404, message: 'Shop not found.' };

  const current = normalizeShop(rawShop as Record<string, unknown>);
  const patch: Record<string, unknown> = {};
  const changes: Record<string, unknown> = {};

  if (typeof input.creditsDelta === 'number' && input.creditsDelta !== 0) {
    const nextCredits = Math.max(0, current.credits + input.creditsDelta);
    patch.credits = nextCredits;
    changes.creditsDelta = input.creditsDelta;
    changes.newCredits = nextCredits;
  }

  if (input.plan && input.plan !== current.plan) {
    patch.plan = input.plan;
    changes.previousPlan = current.plan;
    changes.newPlan = input.plan;
    if (input.plan === 'free') {
      patch.plan_expires_at = null;
    } else {
      const exp = new Date();
      exp.setDate(exp.getDate() + (input.plan === 'monthly' ? 30 : 1));
      patch.plan_expires_at = exp.toISOString();
    }
  }

  if (input.status && input.status !== (current.status ?? 'active')) {
    patch.status = input.status;
    patch.suspended_reason =
      input.status === 'suspended' ? input.suspendedReason?.trim() || 'Suspended by Super Admin' : null;
    changes.status = input.status;
    if (patch.suspended_reason) changes.reason = patch.suspended_reason;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: true, statusCode: 200, shop: current };
  }

  const { data: updated, error: updateError } = await supabase
    .from('shops')
    .update(patch)
    .eq('id', current.id)
    .select('*')
    .single();

  if (updateError) {
    return { ok: false, statusCode: 500, message: updateError.message };
  }

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action:
      input.status === 'suspended'
        ? 'shop_suspended'
        : input.status === 'active'
        ? 'shop_reactivated'
        : input.plan
        ? 'shop_plan_updated'
        : 'shop_credits_adjusted',
    targetType: 'shop',
    targetId: current.id,
    details: { shop_name: current.name, shop_phone: current.phone, ...changes },
  });

  return {
    ok: true,
    statusCode: 200,
    shop: normalizeShop(updated as Record<string, unknown>),
  };
}

export async function getAdminTelemetryAndHealth(range: AnalyticsRange = '30d') {
  const cutoff = getRangeCutoff(range);
  const cutoffIso = cutoff ? cutoff.toISOString() : null;

  let databaseHealth: {
    status: 'healthy' | 'degraded' | 'unconfigured';
    latencyMs: number | null;
    detail: string;
  };

  if (!supabase) {
    databaseHealth = {
      status: 'unconfigured',
      latencyMs: null,
      detail: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured; using server runtime store.',
    };
  } else {
    const start = Date.now();
    try {
      const { error } = await supabase.from('shops').select('id', { count: 'exact', head: true });
      const latencyMs = Date.now() - start;
      databaseHealth = error
        ? { status: 'degraded', latencyMs, detail: error.message }
        : { status: 'healthy', latencyMs, detail: 'Supabase PostgreSQL responding normally.' };
    } catch (err) {
      databaseHealth = {
        status: 'degraded',
        latencyMs: Date.now() - start,
        detail: err instanceof Error ? err.message : 'Database probe failed.',
      };
    }
  }

  const groqConfigured = Boolean(process.env.GROQ_API_KEY?.trim());
  const whatsappConfigured = Boolean(
    env.whatsappTokenSecret?.trim() && env.phoneNumberId && env.phoneNumberId !== 'demo-number-id'
  );

  const [allEvents, auditLogs] = await Promise.all([
    fetchUsageEventsDataset(),
    listAuditLogsDataset(100),
  ]);

  const events = cutoffIso ? allEvents.filter((e) => e.created_at >= cutoffIso) : allEvents;

  const summarizeChannel = (channels: UsageEvent['channel'][]) => {
    const matching = events.filter((e) => channels.includes(e.channel));
    const success = matching.filter((e) => e.status === 'success').length;
    const fallback = matching.filter((e) => e.status === 'fallback').length;
    const error = matching.filter((e) => e.status === 'error').length;
    const avgLatencyMs =
      matching.length > 0
        ? Math.round(matching.reduce((sum, e) => sum + e.latency_ms, 0) / matching.length)
        : 0;
    return {
      total: matching.length,
      success,
      fallback,
      error,
      successRatePct: matching.length > 0 ? Math.round((success / matching.length) * 100) : 100,
      avgLatencyMs,
    };
  };

  const bucketDays = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const seriesMap = new Map<
    string,
    { date: string; voice: number; whatsapp: number; errors: number }
  >();
  for (let i = bucketDays - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    seriesMap.set(key, { date: key, voice: 0, whatsapp: 0, errors: 0 });
  }
  for (const event of events) {
    const key = toDayKey(event.created_at);
    const bucket = seriesMap.get(key);
    if (!bucket) continue;
    if (event.channel === 'voice_transcribe' || event.channel === 'voice_command') {
      bucket.voice += 1;
    } else if (event.channel === 'whatsapp') {
      bucket.whatsapp += 1;
    }
    if (event.status === 'error') {
      bucket.errors += 1;
    }
  }

  return {
    services: {
      backendApi: {
        status: 'healthy' as const,
        latencyMs: 1,
        detail: 'Next.js API runtime active.',
      },
      database: databaseHealth,
      groqAi: {
        status: groqConfigured ? ('healthy' as const) : ('unconfigured' as const),
        model: process.env.GROQ_CHAT_MODEL || 'llama-3.3-70b-versatile',
        detail: groqConfigured
          ? 'GROQ_API_KEY configured for Whisper & Llama.'
          : 'GROQ_API_KEY missing; Voice AI uses local parser fallback.',
      },
      whatsapp: {
        status: whatsappConfigured ? ('healthy' as const) : ('demo_mode' as const),
        detail: whatsappConfigured
          ? 'WhatsApp Cloud API webhook and token configured.'
          : 'WhatsApp running in local webhook / simulation mode.',
      },
    },
    channels: {
      voiceTranscribe: summarizeChannel(['voice_transcribe']),
      voiceCommand: summarizeChannel(['voice_command']),
      whatsapp: summarizeChannel(['whatsapp']),
      apiErrors: summarizeChannel(['api']),
    },
    series: Array.from(seriesMap.values()),
    recentEvents: events.slice(0, 30),
    auditLogs,
  };
}
