import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  claimInitialAdminCredentials,
  createAdminSessionToken,
  setAdminSessionCookie,
  verifyAdminMutationOrigin,
} from '@/lib/admin-auth';
import { recordAdminAudit } from '@/lib/telemetry';

const SetupSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

export async function POST(request: NextRequest) {
  if (!verifyAdminMutationOrigin(request)) {
    return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = SetupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid setup credentials.' },
        { status: 400 }
      );
    }

    const result = await claimInitialAdminCredentials(parsed.data.email, parsed.data.password);
    if (!result.ok || !result.email) {
      return NextResponse.json(
        { ok: false, message: result.message || 'Unable to claim admin credentials.' },
        { status: result.status || 409 }
      );
    }

    await recordAdminAudit({
      adminEmail: result.email,
      action: 'admin_credentials_claimed',
      targetType: 'admin',
      targetId: result.email,
    });

    const token = createAdminSessionToken(result.email);
    const response = NextResponse.json({
      ok: true,
      admin: { email: result.email, role: 'super_admin' },
    });
    setAdminSessionCookie(response, request, token);
    return response;
  } catch {
    return NextResponse.json({ ok: false, message: 'Setup failed.' }, { status: 500 });
  }
}
