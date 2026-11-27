import { NextResponse, type NextRequest } from 'next/server';
import { readAdminSession } from '@/lib/admin-auth';
import { getPaymentPlans } from '@/lib/plans';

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
