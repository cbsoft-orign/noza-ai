import { NextResponse, type NextRequest } from 'next/server';
import { readAdminSession } from '@/lib/admin-auth';
import { listAdminPayments } from '@/lib/admin-repository';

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
