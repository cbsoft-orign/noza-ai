import type { ProductUnit } from '@/lib/product-units';

export type Plan = 'free' | 'daily' | 'monthly' | (string & {});

export type PlanTierId = string;

export type PaymentPlanConfig = {
  id: PlanTierId;
  paymentType: string | null;
  name: string;
  description: string;
  priceRwf: number;
  credits: number;
  durationDays: number;
  productLimit: number | null;
  workerLimit: number | null;
  workerPerformanceEnabled: boolean;
  active: boolean;
  features: string[];
};

export type ShopStatus = 'active' | 'suspended';

export type Shop = {
  id: string;
  phone: string;
  name: string;
  village: string;
  province_id?: string | null;
  district_id?: string | null;
  sector_id?: string | null;
  cell_id?: string | null;
  village_id?: string | null;
  province?: string | null;
  district?: string | null;
  sector?: string | null;
  cell?: string | null;
  created_at: string;
  plan: PlanTierId;
  credits: number;
  status?: ShopStatus;
  plan_expires_at?: string | null;
  suspended_reason?: string | null;
};

export type Product = {
  id: number;
  shop_id: string;
  name: string;
  name_kv: string;
  buying_price: number;
  selling_price: number;
  quantity: number;
  unit: ProductUnit;
  parent_id: number | null;
  low_stock_threshold: number;
  village?: string;
};

export type Sale = {
  id: string;
  shop_id: string;
  product_id: number;
  quantity_sold: number;
  selling_price_at_time: number;
  buying_price_at_time: number;
  profit: number;
  created_at: string;
  sold_by: 'owner' | 'worker';
};

export type DailyReport = {
  id: string;
  shop_id: string;
  date: string;
  total_sales: number;
  total_profit: number;
  total_items_sold: number;
  stock_value: number;
};

export type Payment = {
  id: string;
  shop_id: string;
  amount: number;
  type: string;
  status: 'pending' | 'paid' | 'rejected';
  momo_ref: string;
  created_at?: string;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  review_note?: string | null;
  provider?: string | null;
  provider_status?: string | null;
  credits_granted?: number;
  duration_days?: number;
};

export type User = {
  id: string;
  shop_id: string;
  phone: string;
  role: 'owner' | 'worker';
  name: string;
};

export type UsageEvent = {
  id: string;
  shop_id: string | null;
  channel: 'voice_transcribe' | 'voice_command' | 'whatsapp' | 'api';
  status: 'success' | 'fallback' | 'error';
  latency_ms: number;
  detail: string | null;
  created_at: string;
};

export type AdminAuditLog = {
  id: string;
  admin_email: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  created_at: string;
};

export type AdminCredentialRecord = {
  email: string;
  salt: string;
  hash: string;
  createdAt: string;
};

export type ShopRuntimeOverride = {
  status?: ShopStatus;
  plan_expires_at?: string | null;
  suspended_reason?: string | null;
};

export type PaymentRuntimeOverride = {
  status?: Payment['status'];
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  review_note?: string | null;
};

export type CustomShopVillage = {
  id: string;
  cellId: string;
  name: string;
};

type RuntimeDb = {
  shops: Shop[];
  products: Product[];
  users: User[];
  sales: Sale[];
  dailyReports: DailyReport[];
  payments: Payment[];
  usageEvents: UsageEvent[];
  adminAuditLogs: AdminAuditLog[];
  adminCredential: AdminCredentialRecord | null;
  shopOverrides: Record<string, ShopRuntimeOverride>;
  paymentOverrides: Record<string, PaymentRuntimeOverride>;
  paymentPlans: PaymentPlanConfig[];
  customShopVillages: CustomShopVillage[];
};

const globalForDb = globalThis as typeof globalThis & { __nozaRuntimeDb?: RuntimeDb };

export const db: RuntimeDb =
  globalForDb.__nozaRuntimeDb ??
  (globalForDb.__nozaRuntimeDb = {
    shops: [],
    products: [],
    users: [],
    sales: [],
    dailyReports: [],
    payments: [],
    usageEvents: [],
    adminAuditLogs: [],
    adminCredential: null,
    shopOverrides: {},
    paymentOverrides: {},
    paymentPlans: [],
    customShopVillages: [],
  });

if (!db.shopOverrides) db.shopOverrides = {};
if (!db.paymentOverrides) db.paymentOverrides = {};
if (!db.paymentPlans) db.paymentPlans = [];
if (!db.customShopVillages) db.customShopVillages = [];


export function getShopByPhone(phone: string) {
  return db.shops.find((shop) => shop.phone === phone);
}

export function normalizePhone(phone: string) {
  const cleaned = phone.replace(/\D/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('250')) return cleaned;
  if (cleaned.startsWith('0')) return `250${cleaned.slice(1)}`;
  return `250${cleaned}`;
}

export function createShop(phone: string, name = 'New Shop', village = 'Nyabugogo') {
  const shop: Shop = {
    id: `shop-${Date.now()}`,
    phone,
    name,
    village,
    created_at: new Date().toISOString(),
    plan: 'free',
    credits: 20,
  };
  db.shops.push(shop);
  return shop;
}

export function addProduct(product: Product) {
  db.products.push(product);
  return product;
}

export function getProductsByShop(shopId: string) {
  return db.products.filter((product) => product.shop_id === shopId);
}

export function getProductById(shopId: string, productId: number) {
  return getProductsByShop(shopId).find((product) => product.id === productId) ?? null;
}

export function updateProductQuantity(shopId: string, productId: number, delta: number) {
  const product = getProductById(shopId, productId);
  if (!product) return null;
  product.quantity = Number((product.quantity + delta).toFixed(2));
  return product;
}

export function normalizeProductName(productName: string) {
  return productName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isFreePlanExceeded(shopId: string) {
  const products = getProductsByShop(shopId);
  return products.length >= 10;
}

export function getProductMatches(shopId: string, searchTerm: string) {
  const target = normalizeProductName(searchTerm);
  return getProductsByShop(shopId).filter((product) => {
    const candidate = normalizeProductName(product.name);
    return candidate.includes(target) || target.includes(candidate);
  });
}

export function addSaleEntry(sale: Sale) {
  db.sales.push(sale);
  return sale;
}

export function getSalesForDay(shopId: string, date: string) {
  return db.sales.filter((sale) => sale.shop_id === shopId && sale.created_at.startsWith(date));
}

export function getDailyReportForShop(shopId: string, date: string) {
  const sales = getSalesForDay(shopId, date);
  const totalSales = sales.reduce((sum, sale) => sum + sale.quantity_sold * sale.selling_price_at_time, 0);
  const totalProfit = sales.reduce((sum, sale) => sum + sale.profit, 0);
  const totalItems = sales.reduce((sum, sale) => sum + sale.quantity_sold, 0);
  const stockValue = getProductsByShop(shopId).reduce((sum, product) => sum + product.quantity * product.selling_price, 0);

  return {
    shop_id: shopId,
    date,
    total_sales: Number(totalSales.toFixed(2)),
    total_profit: Number(totalProfit.toFixed(2)),
    total_items_sold: Number(totalItems.toFixed(2)),
    stock_value: Number(stockValue.toFixed(2)),
  };
}

export function createDailyReport(shopId: string, date: string) {
  const report = getDailyReportForShop(shopId, date);
  const existing = db.dailyReports.find((item) => item.shop_id === shopId && item.date === date);
  if (existing) {
    Object.assign(existing, report);
    return existing;
  }
  const newReport: DailyReport = { id: `report-${Date.now()}`, ...report };
  db.dailyReports.push(newReport);
  return newReport;
}

export function setShopPlan(shopId: string, plan: PlanTierId) {
  const shop = db.shops.find((entry) => entry.id === shopId);
  if (!shop) return null;
  shop.plan = plan;
  shop.credits = plan === 'daily' ? 20 : plan === 'monthly' ? 200 : 10;
  return shop;
}

export function createPayment(shopId: string, amount: number, type: Payment['type'], momoRef: string) {
  const payment: Payment = {
    id: `payment-${Date.now()}`,
    shop_id: shopId,
    amount,
    type,
    status: 'pending',
    momo_ref: momoRef,
    created_at: new Date().toISOString(),
  };
  db.payments.push(payment);
  return payment;
}
