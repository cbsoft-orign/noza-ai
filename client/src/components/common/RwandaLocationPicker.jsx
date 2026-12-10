import { useEffect, useState } from 'react';
import { apiUrl } from '../../api';

async function loadLocations(level, parentId) {
  const params = new URLSearchParams({ level });
  if (parentId) params.set('parentId', parentId);
  const response = await fetch(apiUrl(`/api/locations?${params.toString()}`));
  const payload = await response.json();
  if (!response.ok || !payload?.ok || !Array.isArray(payload.locations)) {
    throw new Error(payload?.message || 'Could not load administrative locations.');
  }
  return {
    locations: payload.locations,
    customVillagesAvailable: payload.customVillagesAvailable !== false,
  };
}

export default function RwandaLocationPicker({
  value,
  onChange,
  dark,
  disabled = false,
  labels,
  showVillage = true,
}) {
  const [provinces, setProvinces] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [sectors, setSectors] = useState([]);
  const [cells, setCells] = useState([]);
  const [villages, setVillages] = useState([]);
  const [customVillagesAvailable, setCustomVillagesAvailable] = useState(true);
  const [loadingProvinces, setLoadingProvinces] = useState(true);
  const [districtsLoadedFor, setDistrictsLoadedFor] = useState('');
  const [sectorsLoadedFor, setSectorsLoadedFor] = useState('');
  const [cellsLoadedFor, setCellsLoadedFor] = useState('');
  const [villagesLoadedFor, setVillagesLoadedFor] = useState('');
  const [error, setError] = useState('');
  const loadingDistricts = Boolean(value.provinceId && districtsLoadedFor !== value.provinceId);
  const loadingSectors = Boolean(value.districtId && sectorsLoadedFor !== value.districtId);
  const loadingCells = Boolean(value.sectorId && cellsLoadedFor !== value.sectorId);
  const loadingVillages = Boolean(showVillage && value.cellId && villagesLoadedFor !== value.cellId);

  useEffect(() => {
    let active = true;
    loadLocations('province')
      .then(({ locations }) => {
        if (active) setProvinces(locations);
      })
      .catch((loadError) => {
        console.error('Could not load Rwanda provinces', loadError);
        if (active) setError(labels.loadError);
      })
      .finally(() => {
        if (active) setLoadingProvinces(false);
      });
    return () => {
      active = false;
    };
  }, [labels.loadError]);

  useEffect(() => {
    if (!value.provinceId) {
      return undefined;
    }

    let active = true;
    loadLocations('district', value.provinceId)
      .then(({ locations }) => {
        if (active) setDistricts(locations);
      })
      .catch((loadError) => {
        console.error('Could not load districts for selected province', loadError);
        if (active) setError(labels.loadError);
      })
      .finally(() => {
        if (active) setDistrictsLoadedFor(value.provinceId);
      });
    return () => {
      active = false;
    };
  }, [value.provinceId, labels.loadError]);

  useEffect(() => {
    if (!value.districtId) {
      return undefined;
    }

    let active = true;
    loadLocations('sector', value.districtId)
      .then(({ locations }) => {
        if (active) setSectors(locations);
      })
      .catch((loadError) => {
        console.error('Could not load sectors for selected district', loadError);
        if (active) setError(labels.loadError);
      })
      .finally(() => {
        if (active) setSectorsLoadedFor(value.districtId);
      });
    return () => {
      active = false;
    };
  }, [value.districtId, labels.loadError]);

  useEffect(() => {
    if (!value.sectorId) {
      return undefined;
    }

    let active = true;
    loadLocations('cell', value.sectorId)
      .then(({ locations }) => {
        if (active) setCells(locations);
      })
      .catch((loadError) => {
        console.error('Could not load cells for selected sector', loadError);
        if (active) setError(labels.loadError);
      })
      .finally(() => {
        if (active) setCellsLoadedFor(value.sectorId);
      });
    return () => {
      active = false;
    };
  }, [value.sectorId, labels.loadError]);

  useEffect(() => {
    if (!showVillage || !value.cellId) {
      return undefined;
    }

    let active = true;
    loadLocations('village', value.cellId)
      .then((result) => {
        if (!active) return;
        setVillages(result.locations);
        setCustomVillagesAvailable(result.customVillagesAvailable);
        setError(result.customVillagesAvailable ? '' : labels.customVillageUnavailable);
      })
      .catch((loadError) => {
        console.error('Could not load villages for selected cell', loadError);
        if (active) setError(labels.loadError);
      })
      .finally(() => {
        if (active) setVillagesLoadedFor(value.cellId);
      });
    return () => {
      active = false;
    };
  }, [value.cellId, labels.loadError, labels.customVillageUnavailable, showVillage]);

  const selectClass = `w-full rounded-xl border px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] disabled:opacity-50 ${
    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
  }`;
  const labelClass = `mb-1.5 block text-xs font-semibold ${dark ? 'text-slate-300' : 'text-slate-700'}`;

  const updateLevel = (level, id, options, resetValues) => {
    const selected = options.find((option) => option.id === id);
    setError('');
    onChange({
      ...value,
      ...resetValues,
      [`${level}Id`]: selected?.id ?? '',
      [level]: selected?.name ?? '',
    });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label>
          <span className={labelClass}>{labels.province}</span>
          <select
            required
            disabled={disabled || loadingProvinces}
            value={value.provinceId}
            onChange={(event) => {
              setDistricts([]);
              setDistrictsLoadedFor('');
              setSectors([]);
              setSectorsLoadedFor('');
              setCells([]);
              setCellsLoadedFor('');
              setVillages([]);
              setVillagesLoadedFor('');
              updateLevel('province', event.target.value, provinces, {
                districtId: '', district: '', sectorId: '', sector: '', cellId: '', cell: '',
                villageId: '', village: '', customVillage: false, customVillageName: '',
              });
            }}
            className={selectClass}
          >
            <option value="">{loadingProvinces ? labels.loading : labels.selectProvince}</option>
            {provinces.map((province) => <option key={province.id} value={province.id}>{province.name}</option>)}
          </select>
        </label>

        <label>
          <span className={labelClass}>{labels.district}</span>
          <select
            required
            disabled={disabled || !value.provinceId || loadingDistricts}
            value={value.districtId}
            onChange={(event) => {
              setSectors([]);
              setSectorsLoadedFor('');
              setCells([]);
              setCellsLoadedFor('');
              setVillages([]);
              setVillagesLoadedFor('');
              updateLevel('district', event.target.value, districts, {
                sectorId: '', sector: '', cellId: '', cell: '', villageId: '', village: '',
                customVillage: false, customVillageName: '',
              });
            }}
            className={selectClass}
          >
            <option value="">{loadingDistricts ? labels.loading : labels.selectDistrict}</option>
            {districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}
          </select>
        </label>

        <label>
          <span className={labelClass}>{labels.sector}</span>
          <select
            required
            disabled={disabled || !value.districtId || loadingSectors}
            value={value.sectorId}
            onChange={(event) => {
              setCells([]);
              setCellsLoadedFor('');
              setVillages([]);
              setVillagesLoadedFor('');
              updateLevel('sector', event.target.value, sectors, {
                cellId: '', cell: '', villageId: '', village: '',
                customVillage: false, customVillageName: '',
              });
            }}
            className={selectClass}
          >
            <option value="">{loadingSectors ? labels.loading : labels.selectSector}</option>
            {sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
          </select>
        </label>

        <label>
          <span className={labelClass}>{labels.cell}</span>
          <select
            required
            disabled={disabled || !value.sectorId || loadingCells}
            value={value.cellId}
            onChange={(event) => {
              setVillages([]);
              setVillagesLoadedFor('');
              updateLevel('cell', event.target.value, cells, {
                villageId: '', village: '',
                customVillage: false, customVillageName: '',
              });
            }}
            className={selectClass}
          >
            <option value="">{loadingCells ? labels.loading : labels.selectCell}</option>
            {cells.map((cell) => <option key={cell.id} value={cell.id}>{cell.name}</option>)}
          </select>
        </label>

        {showVillage && <label>
          <span className={labelClass}>{labels.village}</span>
          <select
            required={!value.customVillage}
            disabled={disabled || !value.cellId || loadingVillages}
            value={value.customVillage ? '__custom__' : value.villageId}
            onChange={(event) => {
              if (event.target.value === '__custom__') {
                setError('');
                onChange({ ...value, villageId: '', village: '', customVillage: true, customVillageName: '' });
                return;
              }
              updateLevel('village', event.target.value, villages, {
                customVillage: false,
                customVillageName: '',
              });
            }}
            className={selectClass}
          >
            <option value="">{loadingVillages ? labels.loading : labels.selectVillage}</option>
            {villages.map((village) => <option key={village.id} value={village.id}>{village.name}</option>)}
              <option value="__custom__" disabled={!customVillagesAvailable}>{labels.villageNotListed}</option>
          </select>
        </label>}
        {showVillage && value.customVillage && (
            <label className="sm:col-span-2">
              <span className={labelClass}>{labels.customVillageName}</span>
              <input
                required
                minLength={2}
                maxLength={80}
                value={value.customVillageName || ''}
                onChange={(event) => onChange({
                  ...value,
                  village: event.target.value,
                  customVillageName: event.target.value,
                })}
                className={selectClass}
              />
            </label>
        )}
      </div>
      {error && <p role="alert" className="text-xs font-medium text-red-500">{error}</p>}
    </div>
  );
}
