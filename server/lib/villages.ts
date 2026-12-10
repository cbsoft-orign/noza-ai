import { randomUUID } from 'node:crypto';
import { db, type CustomShopVillage } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { recordAdminAudit } from '@/lib/telemetry';

type VillageResult = {
  ok: boolean;
  statusCode: number;
  message?: string;
  villages?: CustomShopVillage[];
};

export class CustomVillageStorageUnavailableError extends Error {
  constructor() {
    super('Custom-village storage is unavailable. Apply the administrative-location migration.');
    this.name = 'CustomVillageStorageUnavailableError';
  }
}

function normalizeCustomVillages(value: unknown): CustomShopVillage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== 'string' || typeof item.cell_id !== 'string' || typeof item.name !== 'string') return [];
    return [{ id: item.id, cellId: item.cell_id, name: item.name }];
  });
}

export async function getCustomShopVillages(): Promise<CustomShopVillage[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from('shop_custom_villages')
      .select('id, cell_id, name')
      .order('name');
    if (error?.code === '42P01' || error?.code === 'PGRST204' || error?.code === 'PGRST205') {
      throw new CustomVillageStorageUnavailableError();
    }
    if (error) throw new Error(`Failed to load custom villages: ${error.message}`);
    db.customShopVillages = normalizeCustomVillages(data ?? []);
    return [...db.customShopVillages];
  }
  return [...db.customShopVillages];
}

export async function createCustomShopVillage(input: {
  cellId: string;
  name: string;
}): Promise<{ village: CustomShopVillage; created: boolean }> {
  const name = input.name.trim();
  const current = await getCustomShopVillages();
  const match = current.find((village) =>
    village.cellId === input.cellId && village.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  );
  if (match) return { village: match, created: false };

  const village: CustomShopVillage = { id: randomUUID(), cellId: input.cellId, name };
  if (supabase) {
    const { data, error } = await supabase
      .from('shop_custom_villages')
      .insert({ id: village.id, cell_id: village.cellId, name: village.name })
      .select('id, cell_id, name')
      .single();
    if (error?.code === '23505') {
      const { data: matches, error: existingError } = await supabase
        .from('shop_custom_villages')
        .select('id, cell_id, name')
        .eq('cell_id', village.cellId);
      if (existingError) throw new Error(`Failed to load duplicate custom village: ${existingError.message}`);
      const existing = (matches ?? []).find((item) =>
        String(item.name).toLocaleLowerCase() === village.name.toLocaleLowerCase()
      );
      if (existing) return { village: normalizeCustomVillages([existing])[0], created: false };
    }
    if (error || !data) throw new Error(`Failed to create custom village: ${error?.message ?? 'No row returned.'}`);
    const createdVillage = normalizeCustomVillages([data])[0];
    db.customShopVillages = [...db.customShopVillages.filter((item) => item.id !== createdVillage.id), createdVillage];
    return { village: createdVillage, created: true };
  }

  db.customShopVillages = [...current, village];
  return { village, created: true };
}

export async function removeCustomShopVillage(id: string): Promise<void> {
  if (supabase) {
    const { count, error: shopError } = await supabase
      .from('shops')
      .select('id', { count: 'exact', head: true })
      .eq('village_id', id);
    if (shopError) throw new Error(`Failed to check custom village usage: ${shopError.message}`);
    if ((count ?? 0) > 0) return;
    const { error } = await supabase.from('shop_custom_villages').delete().eq('id', id);
    if (error) throw new Error(`Failed to remove custom village: ${error.message}`);
  } else if (db.shops.some((shop) => shop.village_id === id)) {
    return;
  }
  db.customShopVillages = db.customShopVillages.filter((village) => village.id !== id);
}

export async function createShopVillage(input: {
  cellId: string;
  name: string;
  adminEmail: string;
}): Promise<VillageResult> {
  const current = await getCustomShopVillages();
  if (current.some((village) =>
    village.cellId === input.cellId && village.name.toLocaleLowerCase() === input.name.toLocaleLowerCase()
  )) {
    return { ok: false, statusCode: 409, message: 'A custom village with that name already exists in this cell.' };
  }
  const { village, created } = await createCustomShopVillage(input);
  if (created) {
    await recordAdminAudit({
      adminEmail: input.adminEmail,
      action: 'custom_village_created',
      targetType: 'village',
      targetId: village.id,
      details: { village: village.name, cell_id: village.cellId },
    });
  }
  return { ok: true, statusCode: 201, villages: await getCustomShopVillages() };
}

export async function updateShopVillage(input: {
  id: string;
  cellId: string;
  name: string;
  adminEmail: string;
}): Promise<VillageResult> {
  const villages = await getCustomShopVillages();
  const current = villages.find((village) => village.id === input.id);
  if (!current) return { ok: false, statusCode: 404, message: 'Custom village not found.' };
  if (villages.some((village) =>
    village.id !== current.id &&
    village.cellId === input.cellId &&
    village.name.toLocaleLowerCase() === input.name.toLocaleLowerCase()
  )) {
    return { ok: false, statusCode: 409, message: 'A custom village with that name already exists in this cell.' };
  }

  const updated = { id: current.id, cellId: input.cellId, name: input.name.trim() };
  const assignedShops = supabase
    ? await supabase.from('shops').select('id').eq('village_id', current.id)
    : null;
  if (assignedShops?.error) {
    throw new Error(`Failed to load shops assigned to this village: ${assignedShops.error.message}`);
  }
  const shopIds = (assignedShops?.data ?? [])
    .map((shop) => String(shop.id));
  const runtimeShops = db.shops.filter((shop) => shop.village_id === current.id);
  if ((shopIds.length || runtimeShops.length) && current.cellId !== updated.cellId) {
    return { ok: false, statusCode: 409, message: 'Reassign shops before moving this village to another cell.' };
  }

  if (supabase) {
    const { error } = await supabase
      .from('shop_custom_villages')
      .update({ cell_id: updated.cellId, name: updated.name })
      .eq('id', current.id);
    if (error?.code === '23505') {
      return { ok: false, statusCode: 409, message: 'A custom village with that name already exists in this cell.' };
    }
    if (error) throw new Error(`Failed to update custom village: ${error.message}`);
    if (shopIds.length) {
      const { error: shopError } = await supabase
        .from('shops')
        .update({ village: updated.name })
        .in('id', shopIds);
      if (shopError) {
        const { error: rollbackError } = await supabase
          .from('shop_custom_villages')
          .update({ cell_id: current.cellId, name: current.name })
          .eq('id', current.id);
        if (rollbackError) {
          console.error('Custom village update rollback failed', rollbackError);
          throw new Error('Village update failed and could not be rolled back.');
        }
        throw new Error(`Failed to update shops assigned to this village: ${shopError.message}`);
      }
    }
  } else {
    runtimeShops.forEach((shop) => { shop.village = updated.name; });
  }

  db.customShopVillages = villages.map((village) => village.id === current.id ? updated : village);
  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'custom_village_updated',
    targetType: 'village',
    targetId: current.id,
    details: { previousName: current.name, village: updated.name, cell_id: updated.cellId },
  });
  return { ok: true, statusCode: 200, villages: await getCustomShopVillages() };
}

export async function deleteShopVillage(input: {
  id: string;
  adminEmail: string;
}): Promise<VillageResult> {
  const current = (await getCustomShopVillages()).find((village) => village.id === input.id);
  if (!current) return { ok: false, statusCode: 404, message: 'Custom village not found.' };

  if (supabase) {
    const { count, error } = await supabase
      .from('shops')
      .select('id', { count: 'exact', head: true })
      .eq('village_id', current.id);
    if (error) throw new Error(`Failed to check shops assigned to this village: ${error.message}`);
    if ((count ?? 0) > 0) {
      return { ok: false, statusCode: 409, message: 'This village is assigned to shops and cannot be deleted.' };
    }
  } else if (db.shops.some((shop) => shop.village_id === current.id)) {
    return { ok: false, statusCode: 409, message: 'This village is assigned to shops and cannot be deleted.' };
  }

  await removeCustomShopVillage(current.id);
  await recordAdminAudit({
    adminEmail: input.adminEmail,
    action: 'custom_village_deleted',
    targetType: 'village',
    targetId: current.id,
    details: { village: current.name, cell_id: current.cellId },
  });
  return { ok: true, statusCode: 200, villages: await getCustomShopVillages() };
}
