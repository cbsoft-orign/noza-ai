import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { createAdminShop, listAdminShops } from '@/lib/admin-repository';
import type { Plan, ShopStatus } from '@/lib/store';

const CreateShopSchema = z.object({
  name: z.string().trim().min(1, 'Shop name is required.').max(120),
  phone: z.string().trim().min(6, 'Valid shop phone is required.').max(30),
  village: z.string().trim().min(1).max(80).default('Nyabugogo'),
  ownerName: z.string().trim().max(120).optional(),
  plan: z.enum(['free', 'daily', 'monthly']).optional(),
  credits: z.number().int().min(0).max(100_000).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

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

export async function POST(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
  }
  if (!verifyAdminMutationOrigin(request)) {
    return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = CreateShopSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid shop payload.' },
        { status: 400 }
      );
    }

    const result = await createAdminShop({
      ...parsed.data,
      adminEmail: session.email,
    });
    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }
    return NextResponse.json({ ok: true, shop: result.shop }, { status: 201 });
  } catch (error) {
    console.error('Admin shop creation failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to create shop.' }, { status: 500 });
  }
}
