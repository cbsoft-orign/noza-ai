import { supabase } from '@/lib/supabase';
import type { ShopSession } from '@/lib/shop-session';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SaleAttribution = {
  soldBy: 'owner' | 'worker';
  soldByUserId: string | null;
};

type SaleAttributionResult =
  | { ok: true; attribution: SaleAttribution }
  | { ok: false; status: number; message: string };

export async function resolveSaleAttribution(
  session: ShopSession,
  requestedSoldBy?: unknown,
  requestedWorkerId?: unknown,
): Promise<SaleAttributionResult> {
  if (!supabase) return { ok: false, status: 503, message: 'Database not configured.' };

  const isWorker = session.role === 'worker';
  if (!isWorker && requestedSoldBy !== 'worker') {
    return { ok: true, attribution: { soldBy: 'owner', soldByUserId: null } };
  }

  const workerId = isWorker ? session.userId ?? '' : String(requestedWorkerId ?? '');
  if (!UUID_PATTERN.test(workerId)) {
    return {
      ok: false,
      status: isWorker ? 401 : 400,
      message: isWorker ? 'Worker account is no longer active.' : 'Select a valid worker for this sale.',
    };
  }

  const { data: worker, error } = await supabase
    .from('users')
    .select('id, name')
    .eq('id', workerId)
    .eq('shop_id', session.shopId)
    .eq('role', 'worker')
    .maybeSingle();
  if (error) {
    console.error('Sale worker validation failed', error);
    return { ok: false, status: 500, message: 'Could not verify the selected worker.' };
  }
  if (!worker || !String(worker.name ?? '').trim()) {
    return {
      ok: false,
      status: isWorker ? 401 : 400,
      message: isWorker ? 'Worker account is no longer active.' : 'Select an active worker with a name.',
    };
  }

  return { ok: true, attribution: { soldBy: 'worker', soldByUserId: worker.id } };
}
