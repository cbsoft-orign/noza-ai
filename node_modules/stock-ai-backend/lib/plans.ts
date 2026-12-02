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
    active: true,
    features: [
      'Up to 10 products',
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
    active: true,
    features: [
      'Unlimited products',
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
    active: true,
    features: [
      'Unlimited products & sales',
      '200 monthly credits',
      'Priority AI & multi-worker support',
    ],
  },
];

function cloneDefaultPlans(): PaymentPlanConfig[] {
  return DEFAULT_PAYMENT_PLANS.map((plan) => ({
    ...plan,
    features: [...plan.features],
  }));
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
    active: fallback.id === 'free' ? true : typeof raw.active === 'boolean' ? raw.active : fallback.active,
    features: features.length > 0 ? features : [...fallback.features],
  };
}

function mergeWithDefaults(candidate: unknown): PaymentPlanConfig[] {
  if (!Array.isArray(candidate)) return cloneDefaultPlans();
  const byId = new Map<string, Partial<PaymentPlanConfig>>();
  for (const item of candidate) {
    if (item && typeof item === 'object' && 'id' in item) {
      byId.set(String((item as { id: unknown }).id), item as Partial<PaymentPlanConfig>);
    }
  }
  return DEFAULT_PAYMENT_PLANS.map((def) => normalizePlanEntry(byId.get(def.id) ?? {}, def));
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
        const merged = mergeWithDefaults(data.value);
        db.paymentPlans = merged;
        return merged;
      }
    } catch {
      // Fallback to runtime store when admin_settings migration is pending.
    }
  }

  if (!db.paymentPlans || db.paymentPlans.length === 0) {
    db.paymentPlans = cloneDefaultPlans();
  }
  return mergeWithDefaults(db.paymentPlans);
}

export async function getPlanByTier(tier: Plan): Promise<PaymentPlanConfig> {
  const plans = await getPaymentPlans();
  return plans.find((p) => p.id === tier) ?? cloneDefaultPlans().find((p) => p.id === tier)!;
}

export async function getPlanByPaymentType(paymentType: '200_daily' | '5000_monthly'): Promise<PaymentPlanConfig> {
  const tier: Plan = paymentType === '5000_monthly' ? 'monthly' : 'daily';
  return getPlanByTier(tier);
}

export async function updatePaymentPlan(input: {
  id: PlanTierId;
  name?: string;
  description?: string;
  priceRwf?: number;
  credits?: number;
  durationDays?: number;
  productLimit?: number | null;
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
  const updated = normalizePlanEntry(
    {
      ...current,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.priceRwf !== undefined ? { priceRwf: input.priceRwf } : {}),
      ...(input.credits !== undefined ? { credits: input.credits } : {}),
      ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
      ...(input.productLimit !== undefined ? { productLimit: input.productLimit } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      ...(input.features !== undefined ? { features: input.features } : {}),
    },
    DEFAULT_PAYMENT_PLANS.find((d) => d.id === input.id)!
  );

  const nextPlans = currentPlans.map((p, idx) => (idx === existingIndex ? updated : p));
  db.paymentPlans = nextPlans;

  if (supabase) {
    try {
      await supabase
        .from('admin_settings')
        .upsert(
          {
            key: PAYMENT_PLANS_KEY,
            value: nextPlans,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );
    } catch {
      // Keep runtime config active if admin_settings migration is pending.
    }
  }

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
      active: updated.active,
    },
  });

  return { ok: true, statusCode: 200, plan: updated, plans: nextPlans };
}
