import { NextResponse } from 'next/server';
import { getVillageCatalog } from '@/lib/catalog';
import { forbiddenForWorkersResponse, isShopOwner, readShopSession } from '@/lib/shop-session';
import type { NextRequest } from 'next/server';

export async function POST(request: NextRequest) {
  const session = readShopSession(request);
  if (!session) return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  if (!isShopOwner(session)) return forbiddenForWorkersResponse();
  try {
    const payload = await request.json();
    const village = String(payload.village ?? 'Nyabugogo');
    const catalog = getVillageCatalog(village);

    const items = catalog.slice(0, 5).map((item) => ({
      name: item.name,
      estimated_price: item.avg_price,
      confidence: 0.91,
      unit: item.unit,
    }));

    return NextResponse.json({ ok: true, items });
  } catch (error) {
    console.error('Image parse failed', error);
    return NextResponse.json({ ok: false, error: 'Image analysis failed' }, { status: 500 });
  }
}
