import locationData from '@/data/rwanda-locations.json';
import { CustomVillageStorageUnavailableError, getCustomShopVillages } from '@/lib/villages';

type AdministrativeLocation = {
  id: string;
  name: string;
  provinceId?: string;
  districtId?: string;
  sectorId?: string;
  cellId?: string;
};

type LocationLevel = 'province' | 'district' | 'sector' | 'cell' | 'village';

export type LocationOptionsResult = {
  locations: AdministrativeLocation[];
  customVillagesAvailable: boolean;
};

export type LocationSelection = {
  provinceId?: string;
  districtId: string;
  sectorId: string;
  cellId: string;
  villageId: string;
};

const provinces: AdministrativeLocation[] = locationData.provinces;
const districts: AdministrativeLocation[] = locationData.districts;
const sectors: AdministrativeLocation[] = locationData.sectors;
const cells: AdministrativeLocation[] = locationData.cells;
const villages: AdministrativeLocation[] = locationData.villages;

export async function getRwandaLocationOptions(
  level: LocationLevel,
  parentId?: string
): Promise<LocationOptionsResult | null> {
  if (level === 'province') {
    return parentId
      ? null
      : { locations: provinces.map(({ id, name }) => ({ id, name })), customVillagesAvailable: true };
  }

  const parentCollection = level === 'district'
    ? provinces
    : level === 'sector'
      ? districts
      : level === 'cell'
        ? sectors
        : cells;
  if (!parentId || !parentCollection.some((item) => item.id === parentId)) {
    return null;
  }

  if (level === 'village') {
    const officialVillages = villages
      .filter((item) => item.cellId === parentId)
      .map(({ id, name }) => ({ id, name }));
    try {
      const customVillages = (await getCustomShopVillages())
        .filter((item) => item.cellId === parentId)
        .map(({ id, name }) => ({ id, name }));
      return {
        locations: [...officialVillages, ...customVillages].sort((a, b) => a.name.localeCompare(b.name)),
        customVillagesAvailable: true,
      };
    } catch (error) {
      if (!(error instanceof CustomVillageStorageUnavailableError)) throw error;
      console.error('Custom-village storage is unavailable; serving official Rwanda villages only.', error);
      return { locations: officialVillages, customVillagesAvailable: false };
    }
  }

  const source = level === 'district' ? districts : level === 'sector' ? sectors : cells;
  const parentField = level === 'district' ? 'provinceId' : level === 'sector' ? 'districtId' : 'sectorId';
  return {
    locations: source
      .filter((item) => item[parentField] === parentId)
      .map(({ id, name }) => ({ id, name })),
    customVillagesAvailable: true,
  };
}

export async function resolveRwandaLocation(selection: LocationSelection) {
  const cellAddress = resolveRwandaCellSelection(selection);
  if (!cellAddress) return null;

  const officialVillage = villages.find((item) => item.id === selection.villageId);
  const customVillage = officialVillage
    ? undefined
    : (await getCustomShopVillages()).find((item) => item.id === selection.villageId);
  const village = officialVillage ?? customVillage;
  const villageCellId = officialVillage?.cellId ?? customVillage?.cellId;
  if (!village || villageCellId !== cellAddress.cellId) return null;

  return {
    ...cellAddress,
    villageId: village.id,
    village: village.name,
  };
}

export function resolveRwandaCellSelection(
  selection: Pick<LocationSelection, 'provinceId' | 'districtId' | 'sectorId' | 'cellId'>
) {
  const district = districts.find((item) => item.id === selection.districtId);
  const province = provinces.find((item) => item.id === district?.provinceId);
  const sector = sectors.find((item) => item.id === selection.sectorId);
  const cell = cells.find((item) => item.id === selection.cellId);
  if (
    !province ||
    (selection.provinceId && province.id !== selection.provinceId) ||
    !district ||
    !sector ||
    sector.districtId !== district.id ||
    !cell ||
    cell.sectorId !== sector.id
  ) {
    return null;
  }
  return {
    provinceId: province.id,
    districtId: district.id,
    sectorId: sector.id,
    cellId: cell.id,
    province: province.name,
    district: district.name,
    sector: sector.name,
    cell: cell.name,
  };
}

export function getRwandaCellAddress(cellId: string) {
  const cell = cells.find((item) => item.id === cellId);
  const sector = sectors.find((item) => item.id === cell?.sectorId);
  const district = districts.find((item) => item.id === sector?.districtId);
  const province = provinces.find((item) => item.id === district?.provinceId);
  if (!cell || !sector || !district || !province) return null;
  return {
    cellId: cell.id,
    cell: cell.name,
    sectorId: sector.id,
    sector: sector.name,
    provinceId: province.id,
    province: province.name,
    districtId: district.id,
    district: district.name,
  };
}
