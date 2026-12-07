import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  checkPawaPayCheckoutCallback,
  checkPawaPayRefundCallback,
  syncPawaPayPayment,
  syncPawaPayPayout,
} from '@/lib/pawapay';

const CallbackSchema = z.union([
  z.object({ depositId: z.string().uuid() }),
  z.object({ checkoutId: z.string().uuid() }),
  z.object({ refundId: z.string().uuid() }),
  z.object({ payoutId: z.string().uuid() }),
]);

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid callback body.' }, { status: 400 });
  }

  const parsed = CallbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: 'A valid depositId is required.' }, { status: 400 });
  }

  try {
    const callback = parsed.data;
    const result = 'depositId' in callback
      ? await syncPawaPayPayment(callback.depositId)
      : 'checkoutId' in callback
        ? await checkPawaPayCheckoutCallback(callback.checkoutId)
        : 'refundId' in callback
          ? await checkPawaPayRefundCallback(callback.refundId)
          : await syncPawaPayPayout(callback.payoutId);
    if (!result.found) {
      return NextResponse.json({ ok: false, message: 'PawaPay transaction could not be verified.' }, { status: 503 });
    }
    return NextResponse.json(
      { ok: true, status: result.status },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('PawaPay callback reconciliation failed', error);
    return NextResponse.json({ ok: false, message: 'Payment status could not be verified.' }, { status: 503 });
  }
}
