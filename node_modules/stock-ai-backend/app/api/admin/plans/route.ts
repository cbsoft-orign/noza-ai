import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { createPaymentPlan, getPaymentPlans } from '@/lib/plans';

const CreatePlanSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(240),
  priceRwf: z.number().int().min(0).max(10_000_000),
  credits: z.number().int().min(0).max(100_000),
  durationDays: z.number().int().min(1).max(3650),
  productLimit: z.number().int().min(1).max(100_000).nullable(),
  workerLimit: z.number().int().min(0).max(100_000).nullable().default(null),
  workerPerformanceEnabled: z.boolean().default(false),
  active: z.boolean(),
  features: z.array(z.string().trim().min(1).max(120)).min(1).max(8),
});

export async function GET(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }

  try {
    const plans = await getPaymentPlans();
    return NextResponse.json({ ok: true, plans });
  } catch (error) {
    console.error('Admin plans list failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to load payment plans.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }
  if (!verifyAdminMutationOrigin(request)) {
    return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
  }

  try {
    const parsed = CreatePlanSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid plan payload.' },
        { status: 400 }
      );
    }

    const result = await createPaymentPlan({ ...parsed.data, adminEmail: session.email });
    return NextResponse.json({ ok: true, plan: result.plan, plans: result.plans }, { status: result.statusCode });
  } catch (error) {
    console.error('Admin plan creation failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to create payment plan.' }, { status: 500 });
  }
}
