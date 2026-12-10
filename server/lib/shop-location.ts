import type { LocationSelection } from '@/lib/rwanda-locations';
import {
  getRwandaLocationOptions,
  resolveRwandaCellSelection,
  resolveRwandaLocation,
} from '@/lib/rwanda-locations';
import { CustomVillageStorageUnavailableError, createCustomShopVillage } from '@/lib/villages';

export async function resolveShopLocation(
  selection: LocationSelection,
  customVillageName?: string
) {
  const cellAddress = resolveRwandaCellSelection(selection);
  if (!cellAddress) return null;

  const customName = customVillageName?.trim() ?? '';
  if (selection.villageId && customName) return null;
  if (selection.villageId) {
    const location = await resolveRwandaLocation(selection);
    return location ? { ...location, createdCustomVillageId: null } : null;
  }
  if (customName.length < 2 || customName.length > 80) return null;

  const villages = await getRwandaLocationOptions('village', cellAddress.cellId);
  if (!villages) return null;
  const existing = villages.locations.find((village) =>
    village.name.toLocaleLowerCase() === customName.toLocaleLowerCase()
  );
  if (existing) {
    const location = await resolveRwandaLocation({ ...selection, villageId: existing.id });
    return location ? { ...location, createdCustomVillageId: null } : null;
  }

  if (!villages.customVillagesAvailable) throw new CustomVillageStorageUnavailableError();
  const created = await createCustomShopVillage({ cellId: cellAddress.cellId, name: customName });
  return {
    ...cellAddress,
    villageId: created.village.id,
    village: created.village.name,
    createdCustomVillageId: created.created ? created.village.id : null,
  };
}
