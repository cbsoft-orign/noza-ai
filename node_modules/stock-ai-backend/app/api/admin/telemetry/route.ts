import { NextResponse, type NextRequest } from 'next/server';
import { readAdminSession } from '@/lib/admin-auth';
import { getAdminTelemetryAndHealth, type AnalyticsRange } from '@/lib/admin-repository';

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
    const telemetry = await getAdminTelemetryAndHealth(range);
    return NextResponse.json({ ok: true, ...telemetry });
  } catch (error) {
    console.error('Admin telemetry failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to load telemetry and health.' }, { status: 500 });
  }
}
