import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { updatePaymentPlan } from '@/lib/plans';
import type { PlanTierId } from '@/lib/store';

const UpdatePlanSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().min(1).max(240).optional(),
  priceRwf: z.number().int().min(0).max(10_000_000).optional(),
  credits: z.number().int().min(0).max(100_000).optional(),
  durationDays: z.number().int().min(0).max(3650).optional(),
  productLimit: z.number().int().min(1).max(100_000).nullable().optional(),
  active: z.boolean().optional(),
  features: z.array(z.string().trim().min(1).max(120)).min(1).max(8).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } }
) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }
  if (!verifyAdminMutationOrigin(request)) {
    return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
  }

  const rawId = String(context.params?.id ?? '').trim();
  if (rawId !== 'free' && rawId !== 'daily' && rawId !== 'monthly') {
    return NextResponse.json({ ok: false, message: 'Valid plan ID (free, daily, monthly) is required.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const parsed = UpdatePlanSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid plan payload.' },
        { status: 400 }
      );
    }

    const result = await updatePaymentPlan({
      id: rawId as PlanTierId,
      ...parsed.data,
      adminEmail: session.email,
    });

    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }

    return NextResponse.json({ ok: true, plan: result.plan, plans: result.plans });
  } catch (error) {
    console.error('Admin plan update failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to update payment plan.' }, { status: 500 });
  }
}
