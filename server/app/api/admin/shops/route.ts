import { NextResponse, type NextRequest } from 'next/server';
import { readAdminSession } from '@/lib/admin-auth';
import { listAdminShops } from '@/lib/admin-repository';
import type { Plan, ShopStatus } from '@/lib/store';

export async function GET(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }

  const rawPlan = request.nextUrl.searchParams.get('plan');
  const plan: 'all' | Plan =
    rawPlan === 'free' || rawPlan === 'daily' || rawPlan === 'monthly' ? rawPlan : 'all';

  const rawStatus = request.nextUrl.searchParams.get('status');
  const status: 'all' | ShopStatus =
    rawStatus === 'active' || rawStatus === 'suspended' ? rawStatus : 'all';

  const query = request.nextUrl.searchParams.get('q') ?? '';

  try {
    const data = await listAdminShops({ query, plan, status });
    return NextResponse.json({ ok: true, ...data });
  } catch (error) {
    console.error('Admin shops list failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to load shops directory.' }, { status: 500 });
  }
}
