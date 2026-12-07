import { NextResponse, type NextRequest } from 'next/server';
import { readAdminSession } from '@/lib/admin-auth';
import { getAdminAnalytics, type AnalyticsRange } from '@/lib/admin-repository';

export async function GET(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }

  const rawRange = request.nextUrl.searchParams.get('range');
  const range: AnalyticsRange =
    rawRange === '7d' || rawRange === '30d' || rawRange === '90d' || rawRange === 'all'
      ? rawRange
      : '30d';

  try {
    const analytics = await getAdminAnalytics(range);
    return NextResponse.json({ ok: true, ...analytics });
  } catch (error) {
    console.error('Admin analytics route failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to load platform analytics.' }, { status: 500 });
  }
}
