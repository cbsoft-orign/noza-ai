import { NextResponse, type NextRequest } from 'next/server';
import { getAdminAuthStatus, readAdminSession } from '@/lib/admin-auth';

export async function GET(request: NextRequest) {
  const session = readAdminSession(request);
  const status = await getAdminAuthStatus();

  if (!session) {
    return NextResponse.json(
      {
        ok: false,
        authenticated: false,
        setupRequired: status.setupRequired,
        envConfigured: status.envConfigured,
        configuredEmailHint: status.configuredEmailHint,
      },
      { status: 401 }
    );
  }

  return NextResponse.json({
    ok: true,
    authenticated: true,
    setupRequired: false,
    envConfigured: status.envConfigured,
    admin: {
      email: session.email,
      role: session.role,
    },
  });
}
