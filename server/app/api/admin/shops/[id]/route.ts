import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { getAdminShopDetail, updateAdminShop } from '@/lib/admin-repository';

const UpdateShopSchema = z.object({
  creditsDelta: z.number().int().min(-10000).max(10000).optional(),
  plan: z.enum(['free', 'daily', 'monthly']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  suspendedReason: z.string().max(300).nullable().optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: { id: string } }
) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }

  const shopId = String(context.params?.id ?? '').trim();
  if (!shopId) {
    return NextResponse.json({ ok: false, message: 'Shop ID required.' }, { status: 400 });
  }

  try {
    const detail = await getAdminShopDetail(shopId);
    if (!detail) {
      return NextResponse.json({ ok: false, message: 'Shop not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, ...detail });
  } catch (error) {
    console.error('Admin shop detail failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to load shop detail.' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: { id: string } }
) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }
  if (!verifyAdminMutationOrigin(request)) {
    return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
  }

  const shopId = String(context.params?.id ?? '').trim();
  if (!shopId) {
    return NextResponse.json({ ok: false, message: 'Shop ID required.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const parsed = UpdateShopSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, message: 'Invalid shop update payload.' }, { status: 400 });
    }

    const result = await updateAdminShop({
      shopId,
      creditsDelta: parsed.data.creditsDelta,
      plan: parsed.data.plan,
      status: parsed.data.status,
      suspendedReason: parsed.data.suspendedReason,
      adminEmail: session.email,
    });

    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }

    return NextResponse.json({ ok: true, shop: result.shop });
  } catch (error) {
    console.error('Admin shop update failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to update shop.' }, { status: 500 });
  }
}
