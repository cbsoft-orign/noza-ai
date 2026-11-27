import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createAdminSessionToken,
  getAdminAuthStatus,
  setAdminSessionCookie,
  verifyAdminCredentials,
  verifyAdminMutationOrigin,
} from '@/lib/admin-auth';
import { recordAdminAudit } from '@/lib/telemetry';

const LoginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

export async function POST(request: NextRequest) {
  if (!verifyAdminMutationOrigin(request)) {
    return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
  }

  try {
    const status = await getAdminAuthStatus();
    if (status.setupRequired) {
      return NextResponse.json(
        { ok: false, setupRequired: true, message: 'Complete initial Super Admin setup first.' },
        { status: 409 }
      );
    }

    const body = await request.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, message: 'Valid email and password are required.' }, { status: 400 });
    }

    const verified = await verifyAdminCredentials(parsed.data.email, parsed.data.password);
    if (!verified.ok || !verified.email) {
      return NextResponse.json({ ok: false, message: 'Invalid Super Admin credentials.' }, { status: 401 });
    }

    await recordAdminAudit({
      adminEmail: verified.email,
      action: 'admin_signed_in',
      targetType: 'admin',
      targetId: verified.email,
    });

    const token = createAdminSessionToken(verified.email);
    const response = NextResponse.json({
      ok: true,
      admin: { email: verified.email, role: 'super_admin' },
    });
    setAdminSessionCookie(response, request, token);
    return response;
  } catch {
    return NextResponse.json({ ok: false, message: 'Sign in failed.' }, { status: 500 });
  }
}
