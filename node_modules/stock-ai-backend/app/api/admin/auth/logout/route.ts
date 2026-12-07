import { NextResponse, type NextRequest } from 'next/server';
import { clearAdminSessionCookie, verifyAdminMutationOrigin } from '@/lib/admin-auth';

export async function POST(request: NextRequest) {
  if (!verifyAdminMutationOrigin(request)) {
    return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
  }

  const response = NextResponse.json({ ok: true });
  clearAdminSessionCookie(response, request);
  return response;
}
