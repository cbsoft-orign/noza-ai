import { db } from '@/lib/store';
import { supabase } from '@/lib/supabase';

export const AI_FEATURE_CREDIT_COST = {
  ai_scanner_image: 1,
  ai_scanner_text: 1,
  ai_voice_transcribe: 1,
} as const;

export type AiFeatureKey = keyof typeof AI_FEATURE_CREDIT_COST;

export type CreditCheckResult =
  | { ok: true; remaining: number; required: number }
  | { ok: false; status: number; remaining: number; required: number; message: string };

export async function getShopAiCredits(shopId: string): Promise<number | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('shops')
      .select('credits')
      .eq('id', shopId)
      .maybeSingle();
    if (error || !data) return null;
    return Math.max(0, Number(data.credits ?? 0));
  }

  const runtimeShop = db.shops.find((s) => s.id === shopId);
  return runtimeShop ? Math.max(0, Number(runtimeShop.credits ?? 0)) : null;
}

export async function checkShopAiCredits(
  shopId: string,
  feature: AiFeatureKey
): Promise<CreditCheckResult> {
  const required = AI_FEATURE_CREDIT_COST[feature];
  const remaining = await getShopAiCredits(shopId);

  if (remaining === null) {
    return {
      ok: false,
      status: 404,
      remaining: 0,
      required,
      message: 'Shop account could not be verified for AI credits.',
    };
  }

  if (remaining < required) {
    return {
      ok: false,
      status: 402,
      remaining,
      required,
      message: `Insufficient AI credits (${remaining} left, ${required} required). Please top up your plan in Billing.`,
    };
  }

  return { ok: true, remaining, required };
}

export async function consumeShopAiCredits(
  shopId: string,
  feature: AiFeatureKey
): Promise<{ credits_used: number; credits_remaining: number }> {
  const cost = AI_FEATURE_CREDIT_COST[feature];

  if (supabase) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data: current, error: readError } = await supabase
        .from('shops')
        .select('credits')
        .eq('id', shopId)
        .maybeSingle();
      if (readError || !current) break;

      const currentCredits = Math.max(0, Number(current.credits ?? 0));
      const nextCredits = Math.max(0, currentCredits - cost);

      const { data: updated, error: updateError } = await supabase
        .from('shops')
        .update({ credits: nextCredits })
        .eq('id', shopId)
        .eq('credits', current.credits)
        .select('credits')
        .maybeSingle();

      if (!updateError && updated) {
        const remaining = Math.max(0, Number(updated.credits ?? nextCredits));
        const runtimeShop = db.shops.find((s) => s.id === shopId);
        if (runtimeShop) runtimeShop.credits = remaining;
        return { credits_used: cost, credits_remaining: remaining };
      }
    }
  }

  const runtimeShop = db.shops.find((s) => s.id === shopId);
  if (runtimeShop) {
    runtimeShop.credits = Math.max(0, Number(runtimeShop.credits ?? 0) - cost);
    return { credits_used: cost, credits_remaining: runtimeShop.credits };
  }

  const fallbackCredits = await getShopAiCredits(shopId);
  return {
    credits_used: cost,
    credits_remaining: Math.max(0, (fallbackCredits ?? 0) - cost),
  };
}
