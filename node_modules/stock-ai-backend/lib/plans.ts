import { db, type PaymentPlanConfig, type Plan, type PlanTierId } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { recordAdminAudit } from '@/lib/telemetry';

const PAYMENT_PLANS_KEY = 'payment_plans';

export const DEFAULT_PAYMENT_PLANS: PaymentPlanConfig[] = [
  {
    id: 'free',
    paymentType: null,
    name: 'Free Starter',
    description: 'Get started with up to 10 products and starter AI credits.',
    priceRwf: 0,
    credits: 20,
    durationDays: 0,
    productLimit: 10,
    workerLimit: 1,
    workerPerformanceEnabled: false,
    active: true,
    features: [
      'Up to 10 products',
      '1 worker account',
      '20 starter AI credits',
      'Basic POS & stock tracking',
    ],
  },
  {
    id: 'daily',
    paymentType: '200_daily',
    name: 'Daily Mobile Money Plan',
    description: 'Unlimited products with daily automated WhatsApp digests.',
    priceRwf: 200,
    credits: 25,
    durationDays: 1,
    productLimit: null,
    workerLimit: 3,
    workerPerformanceEnabled: false,
    active: true,
    features: [
      'Unlimited products',
      'Up to 3 worker accounts',
      '25 credits per top-up',
      'Kinyarwanda Voice TTS',
    ],
  },
  {
    id: 'monthly',
    paymentType: '5000_monthly',
    name: 'Monthly Mobile Money Plan',
    description: 'Full access for established shops and multiple workers.',
    priceRwf: 5000,
    credits: 200,
    durationDays: 30,
    productLimit: null,
    workerLimit: null,
    workerPerformanceEnabled: true,
    active: true,
    features: [
      'Unlimited products & sales',
      'Unlimited workers & performance reports',
      '200 monthly credits',
      'Priority AI & multi-worker support',
    ],
  },
];

const DEFAULT_PLAN_IDS = new Set(DEFAULT_PAYMENT_PLANS.map((plan) => plan.id));
let deletedDefaultPlanIds = new Set<string>();

function cloneDefaultPlans(): PaymentPlanConfig[] {
  return DEFAULT_PAYMENT_PLANS.map((plan) => ({
    ...plan,
    features: [...plan.features],
  }));
}

function normalizeWorkerLimit(rawValue: unknown, fallback: number | null): number | null {
  if (rawValue === null) return null;
  if (rawValue === undefined || rawValue === '') return fallback;
  const parsed = Number(rawValue);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return Math.round(parsed);
  }
  return fallback;
}

function normalizePlanEntry(raw: Partial<PaymentPlanConfig>, fallback: PaymentPlanConfig): PaymentPlanConfig {
  const priceRwf =
    fallback.id === 'free'
      ? 0
      : Number.isFinite(Number(raw.priceRwf)) && Number(raw.priceRwf) >= 0
      ? Math.round(Number(raw.priceRwf))
      : fallback.priceRwf;
  const credits =
    Number.isFinite(Number(raw.credits)) && Number(raw.credits) >= 0
      ? Math.round(Number(raw.credits))
      : fallback.credits;
  const durationDays =
    fallback.id === 'free'
      ? 0
      : Number.isFinite(Number(raw.durationDays)) && Number(raw.durationDays) >= 1
      ? Math.round(Number(raw.durationDays))
      : fallback.durationDays;

  let productLimit: number | null = fallback.productLimit;
  if (raw.productLimit === null || raw.productLimit === undefined || raw.productLimit === ('' as unknown)) {
    productLimit = raw.productLimit === null ? null : fallback.productLimit;
  } else if (Number.isFinite(Number(raw.productLimit)) && Number(raw.productLimit) > 0) {
    productLimit = Math.round(Number(raw.productLimit));
  }

  const workerLimit = normalizeWorkerLimit(raw.workerLimit, fallback.workerLimit);
  const workerPerformanceEnabled =
    typeof raw.workerPerformanceEnabled === 'boolean'
      ? raw.workerPerformanceEnabled
      : fallback.workerPerformanceEnabled;

  const features = Array.isArray(raw.features)
    ? raw.features.map((f) => String(f).trim()).filter(Boolean).slice(0, 8)
    : [...fallback.features];

  return {
    id: fallback.id,
    paymentType: fallback.paymentType,
    name: String(raw.name ?? fallback.name).trim() || fallback.name,
    description: String(raw.description ?? fallback.description).trim() || fallback.description,
    priceRwf,
    credits,
    durationDays,
    productLimit,
    workerLimit,
    workerPerformanceEnabled,
    active: fallback.id === 'free' ? true : typeof raw.active === 'boolean' ? raw.active : fallback.active,
    features: features.length > 0 ? features : [...fallback.features],
  };
}

function normalizeCustomPlan(raw: Partial<PaymentPlanConfig>): PaymentPlanConfig {
  const priceRwf = Number(raw.priceRwf);
  const credits = Number(raw.credits);
  const durationDays = Number(raw.durationDays);
  const productLimit = raw.productLimit === null ? null : Number(raw.productLimit);
  const workerLimit = normalizeWorkerLimit(raw.workerLimit, null);
  const features = Array.isArray(raw.features)
    ? raw.features.map((feature) => String(feature).trim()).filter(Boolean).slice(0, 8)
    : [];
  const id = String(raw.id ?? '');
  const normalizedPrice = Number.isFinite(priceRwf) && priceRwf >= 0 ? Math.round(priceRwf) : 0;
  const rawPaymentType =
    typeof raw.paymentType === 'string' && raw.paymentType.trim() ? raw.paymentType.trim() : null;

  return {
    id,
    paymentType: normalizedPrice > 0 && id !== 'free' ? (rawPaymentType ?? (id || null)) : null,
    name: String(raw.name ?? '').trim(),
    description: String(raw.description ?? '').trim(),
    priceRwf: normalizedPrice,
    credits: Number.isFinite(credits) && credits >= 0 ? Math.round(credits) : 0,
    durationDays: Number.isFinite(durationDays) && durationDays >= 1 ? Math.round(durationDays) : 1,
    productLimit:
      productLimit === null
        ? null
        : Number.isFinite(productLimit) && productLimit >= 1
          ? Math.round(productLimit)
          : null,
    workerLimit,
    workerPerformanceEnabled: Boolean(raw.workerPerformanceEnabled),
    active: typeof raw.active === 'boolean' ? raw.active : true,
    features,
  };
}

function readStoredPaymentPlans(candidate: unknown): {
  plans: unknown;
  deletedPlanIds: Set<string>;
} {
  if (Array.isArray(candidate)) {
    return { plans: candidate, deletedPlanIds: new Set() };
  }
  if (!candidate || typeof candidate !== 'object') {
    return { plans: null, deletedPlanIds: new Set() };
  }

  const stored = candidate as Record<string, unknown>;
  const deletedPlanIds = new Set(
    Array.isArray(stored.deletedPlanIds)
      ? stored.deletedPlanIds.filter(
          (id): id is string => typeof id === 'string' && DEFAULT_PLAN_IDS.has(id)
        )
      : []
  );
  return {
    plans: Array.isArray(stored.plans) ? stored.plans : null,
    deletedPlanIds,
  };
}

function mergeWithDefaults(
  candidate: unknown,
  deletedPlanIds: ReadonlySet<string> = new Set()
): PaymentPlanConfig[] {
  const byId = new Map<string, Partial<PaymentPlanConfig>>();
  for (const item of Array.isArray(candidate) ? candidate : []) {
    if (item && typeof item === 'object' && 'id' in item) {
      byId.set(String((item as { id: unknown }).id), item as Partial<PaymentPlanConfig>);
    }
  }
  const defaultPlans = DEFAULT_PAYMENT_PLANS
    .filter((plan) => !deletedPlanIds.has(plan.id))
    .map((def) => normalizePlanEntry(byId.get(def.id) ?? {}, def));
  const customPlans = [...byId.entries()]
    .filter(([id]) => !DEFAULT_PLAN_IDS.has(id) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))
    .map(([, raw]) => normalizeCustomPlan(raw));
  return [...defaultPlans, ...customPlans];
}

async function persistPaymentPlans(
  plans: PaymentPlanConfig[],
  deletedPlanIds: ReadonlySet<string> = deletedDefaultPlanIds
): Promise<void> {
  if (!supabase) return;

  const { error } = await supabase
    .from('admin_settings')
    .upsert(
      {
        key: PAYMENT_PLANS_KEY,
        value: { plans, deletedPlanIds: [...deletedPlanIds] },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
  if (error) {
    throw new Error(`Failed to persist payment plans: ${error.message}`);
  }
}

export async function getPaymentPlans(): Promise<PaymentPlanConfig[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('admin_settings')
        .select('value')
        .eq('key', PAYMENT_PLANS_KEY)
        .maybeSingle();

      if (!error && data?.value) {
        const stored = readStoredPaymentPlans(data.value);
        deletedDefaultPlanIds = stored.deletedPlanIds;
        const merged = mergeWithDefaults(stored.plans, deletedDefaultPlanIds);
        db.paymentPlans = merged;
        return merged;
      }
    } catch {
      // Fallback to runtime store when admin_settings migration is pending.
    }
  }

  if ((!db.paymentPlans || db.paymentPlans.length === 0) && deletedDefaultPlanIds.size === 0) {
    db.paymentPlans = cloneDefaultPlans();
  }
  return mergeWithDefaults(db.paymentPlans, deletedDefaultPlanIds);
}

export function getPlanPaymentType(
  plan: Pick<PaymentPlanConfig, 'id' | 'paymentType' | 'priceRwf'>
): string | null {
  if (plan.paymentType) return plan.paymentType;
  if (plan.id !== 'free' && plan.priceRwf > 0) return plan.id;
  return null;
}

export function findPlanByIdentifier(
  plans: readonly PaymentPlanConfig[],
  identifier: string
): PaymentPlanConfig | undefined {
  const key = identifier.trim();
  if (!key) return undefined;
  return plans.find((plan) => plan.id === key || (plan.paymentType !== null && plan.paymentType === key));
}

export function resolvePlanTierFromPaymentType(
  paymentType: string,
  plans: readonly PaymentPlanConfig[] = DEFAULT_PAYMENT_PLANS
): string {
  const matched =
    findPlanByIdentifier(plans, paymentType) ??
    findPlanByIdentifier(DEFAULT_PAYMENT_PLANS, paymentType);
  if (matched) return matched.id;
  if (paymentType === '5000_monthly') return 'monthly';
  if (paymentType === '200_daily') return 'daily';
  return paymentType;
}

export async function getPlanByTier(tier: string): Promise<PaymentPlanConfig> {
  const plans = await getPaymentPlans();
  return plans.find((p) => p.id === tier)
    ?? cloneDefaultPlans().find((p) => p.id === tier)
    ?? cloneDefaultPlans()[0];
}

export async function getPlanByPaymentType(paymentType: string): Promise<PaymentPlanConfig | undefined> {
  const plans = await getPaymentPlans();
  return findPlanByIdentifier(plans, paymentType)
    ?? findPlanByIdentifier(DEFAULT_PAYMENT_PLANS, paymentType);
}

export async function updatePaymentPlan(input: {
  id: PlanTierId;
  name?: string;
  description?: string;
  priceRwf?: number;
  credits?: number;
  durationDays?: number;
  productLimit?: number | null;
  workerLimit?: number | null;
  workerPerformanceEnabled?: boolean;
  active?: boolean;
  features?: string[];
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; plan?: PaymentPlanConfig; plans?: PaymentPlanConfig[] }> {
  const currentPlans = await getPaymentPlans();
  const existingIndex = currentPlans.findIndex((p) => p.id === input.id);
  if (existingIndex < 0) {
    return { ok: false, statusCode: 404, message: 'Payment plan not found.' };
  }

  const current = currentPlans[existingIndex];
  const changes = {
    ...current,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.priceRwf !== undefined ? { priceRwf: input.priceRwf } : {}),
    ...(input.credits !== undefined ? { credits: input.credits } : {}),
    ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
    ...(input.productLimit !== undefined ? { productLimit: input.productLimit } : {}),
    ...(input.workerLimit !== undefined ? { workerLimit: input.workerLimit } : {}),
    ...(input.workerPerformanceEnabled !== undefined
      ? { workerPerformanceEnabled: input.workerPerformanceEnabled }
      : {}),
    ...(input.active !== undefined ? { active: input.active } : {}),
    ...(input.features !== undefined ? { features: input.features } : {}),
  };
  const defaultPlan = DEFAULT_PAYMENT_PLANS.find((plan) => plan.id === input.id);
  const updated = defaultPlan
    ? normalizePlanEntry(changes, defaultPlan)
    : normalizeCustomPlan(changes);

  const nextPlans = currentPlans.map((p, idx) => (idx === existingIndex ? updated : p));
  await persistPaymentPlans(nextPlans);
  db.paymentPlans = nextPlans;

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'payment_plan_updated',
    targetType: 'plan',
    targetId: updated.id,
    details: {
      name: updated.name,
      priceRwf: updated.priceRwf,
      credits: updated.credits,
      durationDays: updated.durationDays,
      productLimit: updated.productLimit,
      workerLimit: updated.workerLimit,
      workerPerformanceEnabled: updated.workerPerformanceEnabled,
      active: updated.active,
    },
  });

  return { ok: true, statusCode: 200, plan: updated, plans: nextPlans };
}

export async function createPaymentPlan(input: {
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
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; plan?: PaymentPlanConfig; plans?: PaymentPlanConfig[] }> {
  const plans = await getPaymentPlans();
  const baseId = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '') || 'custom-plan';
  let id = baseId;
  let suffix = 2;
  while (plans.some((plan) => plan.id === id)) {
    const suffixText = `-${suffix}`;
    id = `${baseId.slice(0, 48 - suffixText.length).replace(/-+$/g, '')}${suffixText}`;
    suffix += 1;
  }

  const plan = normalizeCustomPlan({
    ...input,
    id,
    paymentType: input.priceRwf > 0 ? id : null,
  });
  const nextPlans = [...plans, plan];
  await persistPaymentPlans(nextPlans);
  db.paymentPlans = nextPlans;

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'payment_plan_created',
    targetType: 'plan',
    targetId: plan.id,
    details: { name: plan.name, priceRwf: plan.priceRwf },
  });

  return { ok: true, statusCode: 201, plan, plans: nextPlans };
}

export async function deletePaymentPlan(input: {
  id: string;
  adminEmail: string;
}): Promise<{ ok: boolean; statusCode: number; message?: string; plans?: PaymentPlanConfig[] }> {
  const currentPlans = await getPaymentPlans();
  const plan = currentPlans.find((item) => item.id === input.id);
  if (!plan) {
    return { ok: false, statusCode: 404, message: 'Payment plan not found.' };
  }

  const nextPlans = currentPlans.filter((item) => item.id !== input.id);
  const nextDeletedPlanIds = new Set(deletedDefaultPlanIds);
  if (DEFAULT_PLAN_IDS.has(input.id)) {
    nextDeletedPlanIds.add(input.id);
  }
  await persistPaymentPlans(nextPlans, nextDeletedPlanIds);
  deletedDefaultPlanIds = nextDeletedPlanIds;
  db.paymentPlans = nextPlans;

  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'payment_plan_deleted',
    targetType: 'plan',
    targetId: plan.id,
    details: { name: plan.name },
  });

  return { ok: true, statusCode: 200, plans: nextPlans };
}
