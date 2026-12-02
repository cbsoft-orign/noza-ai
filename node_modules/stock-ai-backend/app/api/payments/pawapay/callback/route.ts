import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { syncPawaPayPayment } from '@/lib/pawapay';

const CallbackSchema = z.object({
  depositId: z.string().uuid(),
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
    return NextResponse.json({ ok: false, message: 'A valid depositId is required.' }, { status: 400 });
  }

  try {
    const result = await syncPawaPayPayment(parsed.data.depositId);
    return NextResponse.json({ ok: true, found: result.found });
  } catch (error) {
    console.error('PawaPay callback reconciliation failed', error);
    return NextResponse.json({ ok: false, message: 'Payment status could not be verified.' }, { status: 503 });
  }
}
