import { NextResponse, type NextRequest } from 'next/server';
import { getRwandaLocationOptions } from '@/lib/rwanda-locations';

const LOCATION_LEVELS = ['province', 'district', 'sector', 'cell', 'village'] as const;

export async function GET(request: NextRequest) {
  const level = request.nextUrl.searchParams.get('level');
  const parentId = request.nextUrl.searchParams.get('parentId') || undefined;
  if (!level || !LOCATION_LEVELS.includes(level as (typeof LOCATION_LEVELS)[number])) {
    return NextResponse.json({ ok: false, message: 'A valid location level is required.' }, { status: 400 });
  }

  try {
    const result = await getRwandaLocationOptions(level as (typeof LOCATION_LEVELS)[number], parentId);
    if (!result) {
      return NextResponse.json({ ok: false, message: 'A valid parent location is required.' }, { status: 404 });
    }

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } }
    );
  } catch (error) {
    console.error('Rwanda location lookup failed', { level, parentId, error });
    return NextResponse.json({ ok: false, message: 'Could not load locations. Please try again.' }, { status: 500 });
  }
}
