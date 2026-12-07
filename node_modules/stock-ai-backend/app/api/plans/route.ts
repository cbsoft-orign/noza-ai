import { NextResponse } from 'next/server';
import { getPaymentPlans } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const plans = await getPaymentPlans();
    return NextResponse.json({ ok: true, plans });
  } catch (error) {
    console.error('Failed to load payment plans', error);
    return NextResponse.json({ ok: false, message: 'Failed to load payment plans.' }, { status: 500 });
  }
}
