import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { checkPawaPayRefundCallback } from '@/lib/pawapay';

const CallbackSchema = z.object({
  refundId: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid callback body.' }, { status: 400 });
  }

  const parsed = CallbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: 'A valid refundId is required.' }, { status: 400 });
  }

  try {
    const result = await checkPawaPayRefundCallback(parsed.data.refundId);
    if (!result.found) {
      return NextResponse.json({ ok: false, message: 'Refund could not be verified.' }, { status: 503 });
    }
    return NextResponse.json(
      { ok: true, status: result.status },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('PawaPay refund callback verification failed', error);
    return NextResponse.json({ ok: false, message: 'Refund status could not be verified.' }, { status: 503 });
  }
}
