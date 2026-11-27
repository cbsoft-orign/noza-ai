import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { deleteAdminPayment, reviewAdminPayment } from '@/lib/admin-repository';

const ReviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  note: z.string().max(300).optional(),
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

  const paymentId = String(context.params?.id ?? '').trim();
  if (!paymentId) {
    return NextResponse.json({ ok: false, message: 'Payment ID required.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const parsed = ReviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, message: 'Valid review action (approve or reject) is required.' }, { status: 400 });
    }

    const result = await reviewAdminPayment({
      paymentId,
      action: parsed.data.action,
      note: parsed.data.note,
      adminEmail: session.email,
    });

    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }

    return NextResponse.json({ ok: true, payment: result.payment });
  } catch (error) {
    console.error('Admin payment review failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to process payment review.' }, { status: 500 });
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

  const paymentId = String(context.params?.id ?? '').trim();
  if (!paymentId) {
    return NextResponse.json({ ok: false, message: 'Payment ID required.' }, { status: 400 });
  }

  try {
    const result = await deleteAdminPayment({ paymentId, adminEmail: session.email });
    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Admin payment delete failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to delete payment.' }, { status: 500 });
  }
}
