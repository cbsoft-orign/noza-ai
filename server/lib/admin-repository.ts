import { env } from '@/lib/env';
import {
  findPlanByIdentifier,
  getPaymentPlans,
  getPlanByPaymentType,
  getPlanByTier,
  getPlanPaymentType,
  resolvePlanTierFromPaymentType,
} from '@/lib/plans';
import {
  db,
  normalizePhone,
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
  plan_name: string | null;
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
  const id = String(raw.id);
  const override = db.shopOverrides?.[id];
  const rawStatus = raw.status ?? override?.status;
  const statusVal: ShopStatus = rawStatus === 'suspended' ? 'suspended' : 'active';
  const rawPlan = typeof raw.plan === 'string' ? raw.plan.trim() : '';
  const planVal: Plan = rawPlan || 'free';
  return {
    id,
    phone: String(raw.phone ?? ''),
    name: String(raw.name ?? 'Unnamed Shop'),
    village: String(raw.village ?? 'Kigali'),
    province_id: raw.province_id ? String(raw.province_id) : null,
    district_id: raw.district_id ? String(raw.district_id) : null,
    sector_id: raw.sector_id ? String(raw.sector_id) : null,
    cell_id: raw.cell_id ? String(raw.cell_id) : null,
    village_id: raw.village_id ? String(raw.village_id) : null,
    province: raw.province ? String(raw.province) : null,
    district: raw.district ? String(raw.district) : null,
    sector: raw.sector ? String(raw.sector) : null,
    cell: raw.cell ? String(raw.cell) : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    plan: planVal,
    credits: Number(raw.credits ?? 0),
    status: statusVal,
    plan_expires_at: raw.plan_expires_at
      ? String(raw.plan_expires_at)
      : override?.plan_expires_at ?? null,
    suspended_reason: raw.suspended_reason
      ? String(raw.suspended_reason)
      : override?.suspended_reason ?? null,
  };
}

function normalizePayment(raw: Record<string, unknown>): Payment {
  const id = String(raw.id);
  const override = db.paymentOverrides?.[id];
  const rawStatus = override?.status ?? raw.status;
  const statusVal: Payment['status'] =
    rawStatus === 'paid' ? 'paid' : rawStatus === 'rejected' ? 'rejected' : 'pending';
  const rawType = typeof raw.type === 'string' ? raw.type.trim() : '';
  const typeVal: Payment['type'] = rawType || '200_daily';
  return {
    id,
    shop_id: String(raw.shop_id ?? ''),
    amount: Number(raw.amount ?? (typeVal === '5000_monthly' ? 5000 : typeVal === '200_daily' ? 200 : 0)),
    type: typeVal,
    status: statusVal,
    momo_ref: String(raw.momo_ref ?? ''),
    created_at: raw.created_at ? String(raw.created_at) : undefined,
    reviewed_at: raw.reviewed_at ? String(raw.reviewed_at) : override?.reviewed_at ?? null,
    reviewed_by: raw.reviewed_by ? String(raw.reviewed_by) : override?.reviewed_by ?? null,
    review_note: raw.review_note ? String(raw.review_note) : override?.review_note ?? null,
    provider: raw.provider ? String(raw.provider) : null,
    provider_status: raw.provider_status ? String(raw.provider_status) : null,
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
    supabase.from('products').select('id, shop_id, name, unit, buying_price, selling_price, quantity, low_stock_threshold'),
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
  const [{ dataSource, shops, payments, sales, products }, usageEvents, configuredPlans] = await Promise.all([
    fetchCoreDatasets(),
    fetchUsageEventsDataset(),
    getPaymentPlans(),
  ]);
  const dailyPlanCfg = configuredPlans.find((p) => p.id === 'daily');
  const monthlyPlanCfg = configuredPlans.find((p) => p.id === 'monthly');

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
  const paidShops = shops.filter((s) => s.plan !== 'free').length;

  const pendingPayments = payments.filter((p) => p.status === 'pending');
  const paidPaymentsInRange = paymentsInRange.filter((p) => p.status === 'paid');
  const paidPaymentsAll = payments.filter((p) => p.status === 'paid');

  const subscriptionRevenueRwf = paidPaymentsInRange.reduce((sum, p) => sum + p.amount, 0);
  const totalPaidRevenueAllTimeRwf = paidPaymentsAll.reduce((sum, p) => sum + p.amount, 0);
  const planById = new Map(configuredPlans.map((plan) => [plan.id, plan]));
  const estimatedMrrRwf = shops.reduce((sum, shop) => {
    if (shop.plan === 'free') return sum;
    const planCfg = planById.get(shop.plan);
    if (planCfg) {
      return sum + Math.round((planCfg.priceRwf / Math.max(1, planCfg.durationDays)) * 30);
    }
    if (shop.plan === 'monthly') return sum + (monthlyPlanCfg?.priceRwf ?? 5000);
    if (shop.plan === 'daily') return sum + (dailyPlanCfg?.priceRwf ?? 200) * 30;
    return sum;
  }, 0);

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
  let bucketDays = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  if (range === 'all') {
    const candidateDates = [
      ...shops.map((s) => s.created_at),
      ...sales.map((s) => s.created_at),
      ...payments.map((p) => p.created_at).filter((v): v is string => Boolean(v)),
    ].filter(Boolean);
    if (candidateDates.length > 0) {
      const earliestMs = candidateDates
        .map((iso) => Date.parse(iso))
        .filter((ms) => Number.isFinite(ms))
        .reduce((min, ms) => Math.min(min, ms), Date.now());
      const spanDays = Math.ceil((Date.now() - earliestMs) / (24 * 60 * 60 * 1000)) + 1;
      bucketDays = Math.min(365, Math.max(30, spanDays));
    }
  }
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

  const planDistribution = configuredPlans.map((plan) => ({
    tier: plan.id,
    label:
      plan.id === 'free'
        ? plan.name
        : `${plan.name} (${plan.priceRwf.toLocaleString()} RWF)`,
    count: shops.filter((s) => s.plan === plan.id).length,
    revenueRwf: paidPaymentsAll
      .filter((p) => resolvePlanTierFromPaymentType(p.type, configuredPlans) === plan.id)
      .reduce((s, p) => s + p.amount, 0),
  }));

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
  const [{ dataSource, shops, payments }, configuredPlans] = await Promise.all([
    fetchCoreDatasets(),
    getPaymentPlans(),
  ]);
  const shopMap = new Map(shops.map((s) => [s.id, s]));

  const enriched: EnrichedPayment[] = payments.map((payment) => {
    const shop = shopMap.get(payment.shop_id);
    const matchedPlan = findPlanByIdentifier(configuredPlans, payment.type);
    return {
      ...payment,
      shop_name: shop?.name ?? 'Unknown Shop',
      shop_phone: shop?.phone ?? '',
      shop_village: shop?.village ?? 'Kigali',
      shop_plan: shop?.plan ?? 'free',
      plan_name: matchedPlan?.name ?? null,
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
    if (payment.provider === 'pawapay') {
      return { ok: false, statusCode: 409, message: 'PawaPay payments can only be approved after provider confirmation.' };
    }
    if (payment.status !== 'pending') {
      return { ok: false, statusCode: 409, message: `Payment is already ${payment.status}.` };
    }

    payment.status = input.action === 'approve' ? 'paid' : 'rejected';
    payment.reviewed_at = nowIso;
    payment.reviewed_by = input.adminEmail;
    payment.review_note = cleanNote;

    const shop = db.shops.find((s) => s.id === payment.shop_id);
    if (input.action === 'approve' && shop) {
      const configuredPlans = await getPaymentPlans();
      const planConfig = await getPlanByPaymentType(payment.type);
      const targetPlan: Plan = resolvePlanTierFromPaymentType(payment.type, configuredPlans);
      const bonusCredits = planConfig?.credits ?? 0;
      const durationDays = Math.max(1, planConfig?.durationDays || (targetPlan === 'monthly' ? 30 : 1));
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + durationDays);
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
  if (payment.provider === 'pawapay') {
    return { ok: false, statusCode: 409, message: 'PawaPay payments can only be approved after provider confirmation.' };
  }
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

    if (!basicUpdateErr) {
      db.paymentOverrides[payment.id] = {
        status: newStatus,
        reviewed_at: nowIso,
        reviewed_by: input.adminEmail,
        review_note: cleanNote,
      };
    } else if (newStatus === 'rejected' && basicUpdateErr.message.includes('payments_status_check')) {
      // Pre-migration DB check constraint only allows pending/paid; record runtime rejection overlay.
      db.paymentOverrides[payment.id] = {
        status: 'rejected',
        reviewed_at: nowIso,
        reviewed_by: input.adminEmail,
        review_note: cleanNote,
      };
    } else {
      updateErrorMessage = basicUpdateErr.message;
    }
  } else {
    delete db.paymentOverrides[payment.id];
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
      const configuredPlans = await getPaymentPlans();
      const planConfig = await getPlanByPaymentType(payment.type);
      const targetPlan: Plan = resolvePlanTierFromPaymentType(payment.type, configuredPlans);
      const bonusCredits = planConfig?.credits ?? 0;
      const durationDays = Math.max(1, planConfig?.durationDays || (targetPlan === 'monthly' ? 30 : 1));
      const baseTime =
        shop.plan_expires_at && Date.parse(shop.plan_expires_at) > Date.now()
          ? new Date(shop.plan_expires_at)
          : new Date();
      baseTime.setDate(baseTime.getDate() + durationDays);
      const expiryIso = baseTime.toISOString();

      const { error: shopErr } = await supabase
        .from('shops')
        .update({
          plan: targetPlan,
          credits: shop.credits + bonusCredits,
          plan_expires_at: expiryIso,
        })
        .eq('id', shop.id);

      if (shopErr) {
        const { error: fallbackShopErr } = await supabase
          .from('shops')
          .update({
            plan: targetPlan,
            credits: shop.credits + bonusCredits,
          })
          .eq('id', shop.id);
        if (fallbackShopErr) {
          return { ok: false, statusCode: 500, message: fallbackShopErr.message };
        }
        db.shopOverrides[shop.id] = {
          ...(db.shopOverrides[shop.id] ?? {}),
          plan_expires_at: expiryIso,
        };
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

export async function createAdminPayment(input: {
  shopId: string;
  type: Payment['type'];
  amount?: number;
  momoRef: string;
  status: 'pending' | 'paid';
  note?: string;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; payment?: Payment }> {
  const configuredPlans = await getPaymentPlans();
  const planConfig =
    findPlanByIdentifier(configuredPlans, input.type) ?? (await getPlanByPaymentType(input.type));
  if (!planConfig) {
    return { ok: false, statusCode: 400, message: 'Selected payment plan was not found.' };
  }
  const paymentType = getPlanPaymentType(planConfig) ?? planConfig.id;
  const targetPlan: Plan = planConfig.id;
  const durationDays = Math.max(1, planConfig.durationDays || (targetPlan === 'monthly' ? 30 : 1));
  const amount =
    typeof input.amount === 'number' && Number.isFinite(input.amount) && input.amount >= 0
      ? Math.round(input.amount)
      : planConfig.priceRwf;
  const nowIso = new Date().toISOString();
  const momoRef = input.momoRef.trim() || `MOMO-${Date.now()}`;
  const cleanNote = input.note?.trim() || (input.status === 'paid' ? 'Recorded and approved by Super Admin' : null);

  if (!supabase) {
    const shop = db.shops.find((s) => s.id === input.shopId);
    if (!shop) return { ok: false, statusCode: 404, message: 'Shop not found.' };

    const payment: Payment = {
      id: `payment-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shop_id: shop.id,
      amount,
      type: paymentType,
      status: input.status,
      momo_ref: momoRef,
      created_at: nowIso,
      reviewed_at: input.status === 'paid' ? nowIso : null,
      reviewed_by: input.status === 'paid' ? input.adminEmail : null,
      review_note: cleanNote,
      credits_granted: planConfig.credits,
      duration_days: durationDays,
    };
    db.payments.unshift(payment);

    if (input.status === 'paid') {
      const baseTime =
        shop.plan_expires_at && Date.parse(shop.plan_expires_at) > Date.now()
          ? new Date(shop.plan_expires_at)
          : new Date();
      baseTime.setDate(baseTime.getDate() + durationDays);
      shop.plan = targetPlan;
      shop.credits = (shop.credits ?? 0) + planConfig.credits;
      shop.plan_expires_at = baseTime.toISOString();
    }

    await recordAdminAudit({
      adminEmail: input.adminEmail,
      action: 'payment_created',
      targetType: 'payment',
      targetId: payment.id,
      details: { shop_id: shop.id, shop_name: shop.name, momo_ref: momoRef, amount, status: input.status },
    });

    return { ok: true, statusCode: 201, payment };
  }

  const { data: rawShop, error: shopFetchErr } = await supabase
    .from('shops')
    .select('*')
    .eq('id', input.shopId)
    .maybeSingle();
  if (shopFetchErr) return { ok: false, statusCode: 500, message: shopFetchErr.message };
  if (!rawShop) return { ok: false, statusCode: 404, message: 'Shop not found.' };

  const fullRow: Record<string, unknown> = {
    shop_id: input.shopId,
    amount,
    type: paymentType,
    status: input.status,
    momo_ref: momoRef,
    credits_granted: planConfig.credits,
    duration_days: durationDays,
  };
  if (input.status === 'paid') {
    fullRow.reviewed_at = nowIso;
    fullRow.reviewed_by = input.adminEmail;
    fullRow.review_note = cleanNote;
  }

  let inserted: Record<string, unknown> | null = null;
  const { data: fullInserted, error: fullErr } = await supabase
    .from('payments')
    .insert(fullRow)
    .select('*')
    .single();

  if (fullErr) {
    const { data: basicInserted, error: basicErr } = await supabase
      .from('payments')
      .insert({
        shop_id: input.shopId,
        amount,
        type: paymentType,
        status: input.status,
        momo_ref: momoRef,
      })
      .select('*')
      .single();
    if (basicErr || !basicInserted) {
      return { ok: false, statusCode: 500, message: basicErr?.message || 'Failed to record payment.' };
    }
    inserted = basicInserted as Record<string, unknown>;
    if (input.status === 'paid') {
      db.paymentOverrides[String(inserted.id)] = {
        status: 'paid',
        reviewed_at: nowIso,
        reviewed_by: input.adminEmail,
        review_note: cleanNote,
      };
    }
  } else {
    inserted = fullInserted as Record<string, unknown>;
  }

  const payment = normalizePayment(inserted);

  if (input.status === 'paid') {
    const shop = normalizeShop(rawShop as Record<string, unknown>);
    const baseTime =
      shop.plan_expires_at && Date.parse(shop.plan_expires_at) > Date.now()
        ? new Date(shop.plan_expires_at)
        : new Date();
    baseTime.setDate(baseTime.getDate() + durationDays);
    const expiryIso = baseTime.toISOString();

    const { error: shopErr } = await supabase
      .from('shops')
      .update({
        plan: targetPlan,
        credits: shop.credits + planConfig.credits,
        plan_expires_at: expiryIso,
      })
      .eq('id', shop.id);
    if (shopErr) {
      await supabase
        .from('shops')
        .update({ plan: targetPlan, credits: shop.credits + planConfig.credits })
        .eq('id', shop.id);
      db.shopOverrides[shop.id] = { ...(db.shopOverrides[shop.id] ?? {}), plan_expires_at: expiryIso };
    }
  }

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'payment_created',
    targetType: 'payment',
    targetId: payment.id,
    details: { shop_id: input.shopId, momo_ref: momoRef, amount, status: input.status },
  });

  return { ok: true, statusCode: 201, payment };
}

export async function deleteAdminPayment(input: {
  paymentId: string;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string }> {
  if (!supabase) {
    const idx = db.payments.findIndex((p) => p.id === input.paymentId);
    if (idx < 0) return { ok: false, statusCode: 404, message: 'Payment record not found.' };
    if (db.payments[idx].provider === 'pawapay') {
      return { ok: false, statusCode: 409, message: 'PawaPay payment records cannot be deleted.' };
    }
    const [removed] = db.payments.splice(idx, 1);
    delete db.paymentOverrides[input.paymentId];
    await recordAdminAudit({
      adminEmail: input.adminEmail,
      action: 'payment_deleted',
      targetType: 'payment',
      targetId: input.paymentId,
      details: { shop_id: removed.shop_id, momo_ref: removed.momo_ref, amount: removed.amount },
    });
    return { ok: true, statusCode: 200 };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('payments')
    .select('*')
    .eq('id', input.paymentId)
    .maybeSingle();
  if (fetchErr) return { ok: false, statusCode: 500, message: fetchErr.message };
  if (!existing) return { ok: false, statusCode: 404, message: 'Payment record not found.' };
  if (existing.provider === 'pawapay') {
    return { ok: false, statusCode: 409, message: 'PawaPay payment records cannot be deleted.' };
  }

  const { error: delErr } = await supabase.from('payments').delete().eq('id', input.paymentId);
  if (delErr) return { ok: false, statusCode: 500, message: delErr.message };
  delete db.paymentOverrides[input.paymentId];

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'payment_deleted',
    targetType: 'payment',
    targetId: input.paymentId,
    details: {
      shop_id: existing.shop_id,
      momo_ref: existing.momo_ref,
      amount: existing.amount,
      status: existing.status,
    },
  });

  return { ok: true, statusCode: 200 };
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
    products: shopProducts.slice(0, 25),
    recentPayments: shopPayments.slice(0, 15),
    recentSales: shopSales.slice(0, 15),
  };
}

export async function createAdminShop(input: {
  name: string;
  phone: string;
  provinceId: string;
  districtId: string;
  sectorId: string;
  cellId: string;
  villageId: string;
  province: string;
  district: string;
  sector: string;
  cell: string;
  village: string;
  ownerName?: string;
  plan?: Plan;
  credits?: number;
  status?: ShopStatus;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; shop?: Shop }> {
  const phone = normalizePhone(input.phone);
  if (!phone || phone.length < 9) {
    return { ok: false, statusCode: 400, message: 'A valid shop phone number is required.' };
  }
  const name = input.name.trim();
  const { provinceId, districtId, sectorId, cellId, villageId, province, district, sector, cell, village } = input;
  const plan: Plan = input.plan ?? 'free';
  const configuredPlans = await getPaymentPlans();
  if (input.plan && !configuredPlans.some((item) => item.id === input.plan)) {
    return { ok: false, statusCode: 400, message: 'Selected payment plan was not found.' };
  }
  const planConfig = await getPlanByTier(plan);
  const credits =
    typeof input.credits === 'number' && Number.isFinite(input.credits) && input.credits >= 0
      ? Math.round(input.credits)
      : planConfig.credits;
  const status: ShopStatus = input.status === 'suspended' ? 'suspended' : 'active';
  const planExpiresAt =
    plan === 'free'
      ? null
      : (() => {
          const d = new Date();
          d.setDate(d.getDate() + Math.max(1, planConfig.durationDays || (plan === 'monthly' ? 30 : 1)));
          return d.toISOString();
        })();

  if (!supabase) {
    if (db.shops.some((s) => s.phone === phone)) {
      return { ok: false, statusCode: 409, message: `A shop with phone ${phone} already exists.` };
    }
    const shop: Shop = {
      id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      phone,
      name,
      village,
      province_id: provinceId,
      district_id: districtId,
      sector_id: sectorId,
      cell_id: cellId,
      village_id: villageId,
      province,
      district,
      sector,
      cell,
      created_at: new Date().toISOString(),
      plan,
      credits,
      status,
      plan_expires_at: planExpiresAt,
      suspended_reason: status === 'suspended' ? 'Suspended on creation by Super Admin' : null,
    };
    db.shops.unshift(shop);
    if (input.ownerName?.trim()) {
      db.users.push({
        id: `user-${Date.now()}`,
        shop_id: shop.id,
        phone,
        role: 'owner',
        name: input.ownerName.trim(),
      });
    }
    await recordAdminAudit({
      adminEmail: input.adminEmail,
      action: 'shop_created',
      targetType: 'shop',
      targetId: shop.id,
      details: { shop_name: shop.name, shop_phone: shop.phone, province, district, sector, cell, village, plan, credits, status },
    });
    return { ok: true, statusCode: 201, shop };
  }

  const { data: existing } = await supabase.from('shops').select('id').eq('phone', phone).maybeSingle();
  if (existing) {
    return { ok: false, statusCode: 409, message: `A shop with phone ${phone} already exists.` };
  }

  let createdRow: Record<string, unknown> | null = null;
  const { data: fullCreated, error: fullErr } = await supabase
    .from('shops')
    .insert({
      phone,
      name,
      village,
      province_id: provinceId,
      district_id: districtId,
      sector_id: sectorId,
      cell_id: cellId,
      village_id: villageId,
      province,
      district,
      sector,
      cell,
      plan,
      credits,
      status,
      plan_expires_at: planExpiresAt,
      suspended_reason: status === 'suspended' ? 'Suspended on creation by Super Admin' : null,
    })
    .select('*')
    .single();

  if (fullErr) {
    const { data: coreCreated, error: coreErr } = await supabase
      .from('shops')
      .insert({
        phone,
        name,
        village,
        province_id: provinceId,
        district_id: districtId,
        sector_id: sectorId,
        cell_id: cellId,
        village_id: villageId,
        province,
        district,
        sector,
        cell,
        plan,
        credits,
      })
      .select('*')
      .single();
    if (coreErr || !coreCreated) {
      return { ok: false, statusCode: 500, message: coreErr?.message || 'Failed to create shop.' };
    }
    createdRow = coreCreated as Record<string, unknown>;
    if (status === 'suspended' || planExpiresAt) {
      db.shopOverrides[String(createdRow.id)] = {
        status,
        plan_expires_at: planExpiresAt,
        suspended_reason: status === 'suspended' ? 'Suspended on creation by Super Admin' : null,
      };
    }
  } else {
    createdRow = fullCreated as Record<string, unknown>;
  }

  const shop = normalizeShop(createdRow);
  await supabase.from('users').insert({
    shop_id: shop.id,
    phone,
    role: 'owner',
    name: input.ownerName?.trim() || name,
  });

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'shop_created',
    targetType: 'shop',
    targetId: shop.id,
    details: { shop_name: shop.name, shop_phone: shop.phone, district, sector, cell, village, plan, credits, status },
  });

  return { ok: true, statusCode: 201, shop };
}

export async function updateAdminShop(input: {
  shopId: string;
  name?: string;
  phone?: string;
  credits?: number;
  creditsDelta?: number;
  plan?: Plan;
  status?: ShopStatus;
  suspendedReason?: string | null;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; shop?: Shop }> {
  const normalizedPhone = input.phone !== undefined ? normalizePhone(input.phone) : undefined;
  if (input.phone !== undefined && (!normalizedPhone || normalizedPhone.length < 9)) {
    return { ok: false, statusCode: 400, message: 'A valid shop phone number is required.' };
  }
  if (input.plan) {
    const configuredPlans = await getPaymentPlans();
    if (!configuredPlans.some((item) => item.id === input.plan)) {
      return { ok: false, statusCode: 400, message: 'Selected payment plan was not found.' };
    }
  }

  if (!supabase) {
    const shop = db.shops.find((s) => s.id === input.shopId);
    if (!shop) return { ok: false, statusCode: 404, message: 'Shop not found.' };

    if (normalizedPhone && normalizedPhone !== shop.phone) {
      if (db.shops.some((s) => s.id !== shop.id && s.phone === normalizedPhone)) {
        return { ok: false, statusCode: 409, message: `Another shop already uses phone ${normalizedPhone}.` };
      }
    }

    const changes: Record<string, unknown> = {};
    let profileChanged = false;
    if (input.name !== undefined && input.name.trim() && input.name.trim() !== shop.name) {
      changes.previousName = shop.name;
      shop.name = input.name.trim();
      changes.name = shop.name;
      profileChanged = true;
    }
    if (normalizedPhone && normalizedPhone !== shop.phone) {
      changes.previousPhone = shop.phone;
      shop.phone = normalizedPhone;
      changes.phone = normalizedPhone;
      profileChanged = true;
    }
    if (typeof input.credits === 'number' && Number.isFinite(input.credits) && input.credits >= 0) {
      const nextCredits = Math.round(input.credits);
      if (nextCredits !== shop.credits) {
        changes.previousCredits = shop.credits;
        shop.credits = nextCredits;
        changes.newCredits = nextCredits;
      }
    } else if (typeof input.creditsDelta === 'number' && input.creditsDelta !== 0) {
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
        const planConfig = await getPlanByTier(input.plan);
        const exp = new Date();
        exp.setDate(exp.getDate() + Math.max(1, planConfig.durationDays || (input.plan === 'monthly' ? 30 : 1)));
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
          : profileChanged
          ? 'shop_profile_updated'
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
  if (normalizedPhone && normalizedPhone !== current.phone) {
    const { data: duplicate } = await supabase
      .from('shops')
      .select('id')
      .eq('phone', normalizedPhone)
      .neq('id', current.id)
      .maybeSingle();
    if (duplicate) {
      return { ok: false, statusCode: 409, message: `Another shop already uses phone ${normalizedPhone}.` };
    }
  }

  const patch: Record<string, unknown> = {};
  const changes: Record<string, unknown> = {};
  let profileChanged = false;

  if (input.name !== undefined && input.name.trim() && input.name.trim() !== current.name) {
    patch.name = input.name.trim();
    changes.previousName = current.name;
    changes.name = patch.name;
    profileChanged = true;
  }
  if (normalizedPhone && normalizedPhone !== current.phone) {
    patch.phone = normalizedPhone;
    changes.previousPhone = current.phone;
    changes.phone = normalizedPhone;
    profileChanged = true;
  }

  if (typeof input.credits === 'number' && Number.isFinite(input.credits) && input.credits >= 0) {
    const nextCredits = Math.round(input.credits);
    if (nextCredits !== current.credits) {
      patch.credits = nextCredits;
      changes.previousCredits = current.credits;
      changes.newCredits = nextCredits;
    }
  } else if (typeof input.creditsDelta === 'number' && input.creditsDelta !== 0) {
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
      const planConfig = await getPlanByTier(input.plan);
      const exp = new Date();
      exp.setDate(exp.getDate() + Math.max(1, planConfig.durationDays || (input.plan === 'monthly' ? 30 : 1)));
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

  let updatedRow: Record<string, unknown> | null = null;
  const { data: updated, error: updateError } = await supabase
    .from('shops')
    .update(patch)
    .eq('id', current.id)
    .select('*')
    .single();

  if (updateError) {
    // Fallback if shops migration columns (status, plan_expires_at, suspended_reason) are pending.
    const corePatch: Record<string, unknown> = {};
    if (patch.name !== undefined) corePatch.name = patch.name;
    if (patch.phone !== undefined) corePatch.phone = patch.phone;
    if (patch.credits !== undefined) corePatch.credits = patch.credits;
    if (patch.plan !== undefined) corePatch.plan = patch.plan;

    if (Object.keys(corePatch).length > 0) {
      const { data: coreUpdated, error: coreErr } = await supabase
        .from('shops')
        .update(corePatch)
        .eq('id', current.id)
        .select('*')
        .single();
      if (coreErr) {
        return { ok: false, statusCode: 500, message: coreErr.message };
      }
      updatedRow = coreUpdated as Record<string, unknown>;
    } else {
      updatedRow = rawShop as Record<string, unknown>;
    }

    const nextOverride = { ...(db.shopOverrides[current.id] ?? {}) };
    if (patch.status !== undefined) nextOverride.status = patch.status as ShopStatus;
    if (patch.suspended_reason !== undefined) {
      nextOverride.suspended_reason = patch.suspended_reason ? String(patch.suspended_reason) : null;
    }
    if (patch.plan_expires_at !== undefined) {
      nextOverride.plan_expires_at = patch.plan_expires_at ? String(patch.plan_expires_at) : null;
    }
    db.shopOverrides[current.id] = nextOverride;
  } else {
    updatedRow = updated as Record<string, unknown>;
    if (patch.status !== undefined || patch.plan_expires_at !== undefined) {
      delete db.shopOverrides[current.id];
    }
  }

  const nextShop = normalizeShop(updatedRow);
  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action:
      input.status === 'suspended'
        ? 'shop_suspended'
        : input.status === 'active'
        ? 'shop_reactivated'
        : profileChanged
        ? 'shop_profile_updated'
        : input.plan
        ? 'shop_plan_updated'
        : 'shop_credits_adjusted',
    targetType: 'shop',
    targetId: current.id,
    details: { shop_name: nextShop.name, shop_phone: nextShop.phone, ...changes },
  });

  return {
    ok: true,
    statusCode: 200,
    shop: nextShop,
  };
}

export async function deleteAdminShop(input: {
  shopId: string;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string }> {
  if (!supabase) {
    const idx = db.shops.findIndex((s) => s.id === input.shopId);
    if (idx < 0) return { ok: false, statusCode: 404, message: 'Shop not found.' };
    const [removed] = db.shops.splice(idx, 1);
    db.products = db.products.filter((p) => p.shop_id !== input.shopId);
    db.sales = db.sales.filter((s) => s.shop_id !== input.shopId);
    db.payments = db.payments.filter((p) => p.shop_id !== input.shopId);
    db.users = db.users.filter((u) => u.shop_id !== input.shopId);
    db.dailyReports = db.dailyReports.filter((r) => r.shop_id !== input.shopId);
    delete db.shopOverrides[input.shopId];

    await recordAdminAudit({
      adminEmail: input.adminEmail,
      action: 'shop_deleted',
      targetType: 'shop',
      targetId: input.shopId,
      details: { shop_name: removed.name, shop_phone: removed.phone },
    });
    return { ok: true, statusCode: 200 };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('shops')
    .select('*')
    .eq('id', input.shopId)
    .maybeSingle();
  if (fetchErr) return { ok: false, statusCode: 500, message: fetchErr.message };
  if (!existing) return { ok: false, statusCode: 404, message: 'Shop not found.' };

  // Delete dependent rows explicitly in safe order so non-cascading FKs (like sales.product_id) never block deletion.
  await supabase.from('sales').delete().eq('shop_id', input.shopId);
  await supabase.from('products').delete().eq('shop_id', input.shopId);
  await supabase.from('payments').delete().eq('shop_id', input.shopId);
  await supabase.from('users').delete().eq('shop_id', input.shopId);
  await supabase.from('daily_reports').delete().eq('shop_id', input.shopId);

  const { error: delErr } = await supabase.from('shops').delete().eq('id', input.shopId);
  if (delErr) {
    return { ok: false, statusCode: 500, message: delErr.message };
  }
  delete db.shopOverrides[input.shopId];

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'shop_deleted',
    targetType: 'shop',
    targetId: input.shopId,
    details: { shop_name: existing.name, shop_phone: existing.phone },
  });

  return { ok: true, statusCode: 200 };
}

export async function getAdminTelemetryAndHealth(range: AnalyticsRange = '30d') {
  const cutoff = getRangeCutoff(range);
  const cutoffIso = cutoff ? cutoff.toISOString() : null;

  let databaseHealth: {
    status: 'healthy' | 'degraded' | 'unconfigured';
    latencyMs: number | null;
    migrationApplied: boolean;
    detail: string;
  };

  if (!supabase) {
    databaseHealth = {
      status: 'unconfigured',
      latencyMs: null,
      migrationApplied: false,
      detail: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured; using server runtime store.',
    };
  } else {
    const start = Date.now();
    try {
      const [{ error }, auditProbe, shopColsProbe] = await Promise.all([
        supabase.from('shops').select('id', { count: 'exact', head: true }),
        supabase.from('admin_audit_logs').select('id').limit(1),
        supabase.from('shops').select('id, status').limit(1),
      ]);
      const latencyMs = Date.now() - start;
      const migrationApplied = !auditProbe.error && !shopColsProbe.error;
      databaseHealth = error
        ? { status: 'degraded', latencyMs, migrationApplied, detail: error.message }
        : {
            status: 'healthy',
            latencyMs,
            migrationApplied,
            detail: migrationApplied
              ? 'Supabase PostgreSQL responding normally (Super Admin schema active).'
              : 'Supabase connected. Run server/supabase/migrations/20261127_super_admin.sql for full persistent telemetry & audit storage.',
          };
    } catch (err) {
      databaseHealth = {
        status: 'degraded',
        latencyMs: Date.now() - start,
        migrationApplied: false,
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
