import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { deletePaymentPlan, updatePaymentPlan } from '@/lib/plans';

const UpdatePlanSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().min(1).max(240).optional(),
  priceRwf: z.number().int().min(0).max(10_000_000).optional(),
  credits: z.number().int().min(0).max(100_000).optional(),
  durationDays: z.number().int().min(0).max(3650).optional(),
  productLimit: z.number().int().min(1).max(100_000).nullable().optional(),
  workerLimit: z.number().int().min(0).max(100_000).nullable().optional(),
  workerPerformanceEnabled: z.boolean().optional(),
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
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawId)) {
    return NextResponse.json({ ok: false, message: 'A valid payment plan ID is required.' }, { status: 400 });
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
      id: rawId,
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

export async function DELETE(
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
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawId)) {
    return NextResponse.json({ ok: false, message: 'A valid payment plan ID is required.' }, { status: 400 });
  }

  try {
    const result = await deletePaymentPlan({ id: rawId, adminEmail: session.email });
    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }
    return NextResponse.json({ ok: true, plans: result.plans });
  } catch (error) {
    console.error('Admin plan deletion failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to delete payment plan.' }, { status: 500 });
  }
}
