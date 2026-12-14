import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { createAdminPayment, listAdminPayments } from '@/lib/admin-repository';

const CreatePaymentSchema = z.object({
  shopId: z.string().trim().min(1, 'Shop is required.'),
  type: z.string().trim().min(1, 'Plan tier is required.').max(64),
  amount: z.number().int().min(0).max(10_000_000).optional(),
  momoRef: z.string().trim().min(1, 'MoMo reference is required.').max(80),
  status: z.enum(['pending', 'paid']).default('paid'),
  note: z.string().max(300).optional(),
});

export async function GET(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }

  const rawStatus = request.nextUrl.searchParams.get('status');
  const status =
    rawStatus === 'pending' || rawStatus === 'paid' || rawStatus === 'rejected'
      ? rawStatus
      : 'all';
  const query = request.nextUrl.searchParams.get('q') ?? '';

  try {
    const data = await listAdminPayments({ status, query });
    return NextResponse.json({ ok: true, ...data });
  } catch (error) {
    console.error('Admin payments list failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to load plan payments.' }, { status: 500 });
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
    const body = await request.json();
    const parsed = CreatePaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid payment payload.' },
        { status: 400 }
      );
    }

    const result = await createAdminPayment({
      ...parsed.data,
      adminEmail: session.email,
    });
    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }
    return NextResponse.json({ ok: true, payment: result.payment }, { status: 201 });
  } catch (error) {
    console.error('Admin payment creation failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to record payment.' }, { status: 500 });
  }
}
