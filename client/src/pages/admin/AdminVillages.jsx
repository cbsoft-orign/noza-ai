import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { MapPin, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { adminFetch } from '../../context/adminApi';
import RwandaLocationPicker from '../../components/common/RwandaLocationPicker';

const EMPTY_LOCATION = {
  provinceId: '', districtId: '', sectorId: '', cellId: '',
  province: '', district: '', sector: '', cell: '',
};

export default function AdminVillages() {
  const { dark, t } = useOutletContext();
  const [villages, setVillages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingVillage, setEditingVillage] = useState(null);
  const [deletingVillage, setDeletingVillage] = useState(null);
  const [villageName, setVillageName] = useState('');
  const [location, setLocation] = useState({ ...EMPTY_LOCATION });
  const [feedback, setFeedback] = useState(null);

  const loadVillages = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const { res, data: payload } = await adminFetch('/api/admin/villages');
      if (res.ok && payload?.ok) {
        setVillages(payload.villages ?? []);
      } else if (res.status !== 401) {
        setFeedback({ type: 'error', text: payload?.message || t.admin.villagesLoadFailed });
      }
    } catch {
      setFeedback({ type: 'error', text: t.admin.villagesLoadFailed });
    } finally {
      setLoading(false);
    }
  }, [t.admin.villagesLoadFailed]);

  useEffect(() => {
    let active = true;
    adminFetch('/api/admin/villages')
      .then(({ res, data: payload }) => {
        if (!active) return;
        if (res.ok && payload?.ok) {
          setVillages(payload.villages ?? []);
        } else if (res.status !== 401) {
          setFeedback({ type: 'error', text: payload?.message || t.admin.villagesLoadFailed });
        }
      })
      .catch(() => {
        if (active) setFeedback({ type: 'error', text: t.admin.villagesLoadFailed });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t.admin.villagesLoadFailed]);

  const openCreate = () => {
    setEditingVillage(null);
    setVillageName('');
    setLocation({ ...EMPTY_LOCATION });
    setFeedback(null);
    setFormOpen(true);
  };

  const openEdit = (village) => {
    setEditingVillage(village);
    setVillageName(village.name);
    setLocation({
      provinceId: village.address?.provinceId || '',
      districtId: village.address?.districtId || '',
      sectorId: village.address?.sectorId || '',
      cellId: village.cellId,
      province: village.address?.province || '',
      district: village.address?.district || '',
      sector: village.address?.sector || '',
      cell: village.address?.cell || '',
    });
    setFeedback(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingVillage(null);
    setVillageName('');
    setLocation({ ...EMPTY_LOCATION });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const name = villageName.trim();
    if (name.length < 2 || !location.cellId) {
      setFeedback({ type: 'error', text: t.admin.selectCellForVillage });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const isEditing = Boolean(editingVillage);
      const { res, data: payload } = await adminFetch('/api/admin/villages', {
        method: isEditing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...(isEditing ? { id: editingVillage.id } : {}),
          cellId: location.cellId,
          name,
        }),
      });
      if (res.ok && payload?.ok) {
        await loadVillages();
        closeForm();
        setFeedback({
          type: 'success',
          text: isEditing ? t.admin.villageUpdated : t.admin.villageCreated,
        });
      } else {
        setFeedback({ type: 'error', text: payload?.message || t.admin.villageSaveFailed });
      }
    } catch {
      setFeedback({ type: 'error', text: t.admin.villageSaveFailed });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingVillage) return;
    setSaving(true);
    setFeedback(null);
    try {
      const { res, data: payload } = await adminFetch('/api/admin/villages', {
        method: 'DELETE',
        body: JSON.stringify({ id: deletingVillage.id }),
      });
      if (res.ok && payload?.ok) {
        setVillages(payload.villages ?? []);
        setFeedback({ type: 'success', text: t.admin.villageDeleted });
        setDeletingVillage(null);
      } else {
        setFeedback({ type: 'error', text: payload?.message || t.admin.villageDeleteFailed });
      }
    } catch {
      setFeedback({ type: 'error', text: t.admin.villageDeleteFailed });
    } finally {
      setSaving(false);
    }
  };

  const surfaceClass = dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200';
  const mutedText = dark ? 'text-[#B4BABB]' : 'text-slate-500';
  const inputClass = `w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] ${
    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
  }`;
  const locationLabels = {
    province: t.auth.provinceLabel,
    district: t.auth.districtLabel,
    sector: t.auth.sectorLabel,
    cell: t.auth.cellLabel,
    village: t.auth.villageLabel,
    selectProvince: t.auth.selectProvince,
    selectDistrict: t.auth.selectDistrict,
    selectSector: t.auth.selectSector,
    selectCell: t.auth.selectCell,
    selectVillage: t.auth.selectVillage,
    villageNotListed: t.auth.villageNotListed,
    customVillageName: t.auth.customVillageName,
    loading: t.auth.locationLoading,
    loadError: t.auth.locationLoadError,
    customVillageUnavailable: t.auth.customVillageUnavailable,
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className={`text-2xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.villagesTitle}
          </h1>
          <p className={`mt-1 text-xs ${mutedText}`}>{t.admin.villagesSubtitle}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#08D9C0] px-3.5 py-2 text-xs font-bold text-black transition hover:bg-[#07c5ae]"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.admin.addVillage}
          </button>
          <button
            type="button"
            onClick={() => loadVillages()}
            disabled={loading}
            aria-label={t.admin.refreshVillages}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t.admin.refresh}
          </button>
        </div>
      </header>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border p-3.5 text-xs sm:text-sm font-medium ${
            feedback.type === 'error'
              ? 'bg-red-500/10 border-red-500/40 text-red-500'
              : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-500'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <section className={`overflow-hidden rounded-2xl border ${surfaceClass}`}>
        <div className={`flex items-center justify-between border-b px-5 py-4 ${dark ? 'border-[#202829]' : 'border-slate-100'}`}>
          <div>
            <h2 className={`text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{t.admin.villagesList}</h2>
            <p className={`mt-1 text-xs ${mutedText}`}>{t.admin.villagesCount(villages.length)}</p>
          </div>
          <MapPin className="h-5 w-5 text-[#08D9C0]" />
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((row) => (
              <div key={row} className={`h-14 animate-pulse rounded-xl ${dark ? 'bg-white/5' : 'bg-slate-100'}`} />
            ))}
          </div>
        ) : villages.length === 0 ? (
          <p className={`p-8 text-center text-sm ${mutedText}`}>{t.admin.noVillages}</p>
        ) : (
          <ul className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
            {villages.map((village) => (
              <li key={village.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${dark ? 'bg-white/5 text-slate-300' : 'bg-slate-100 text-slate-600'}`}>
                    <MapPin className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-semibold ${dark ? 'text-white' : 'text-slate-800'}`}>{village.name}</p>
                    <p className={`truncate text-xs ${mutedText}`}>
                      {[village.address?.cell, village.address?.sector, village.address?.district].filter(Boolean).join(', ')}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(village)}
                    aria-label={`${t.admin.editVillage}: ${village.name}`}
                    className={`rounded-lg border p-2 transition ${
                      dark ? 'border-[#202829] text-slate-300 hover:border-[#08D9C0] hover:text-[#08D9C0]' : 'border-slate-200 text-slate-600 hover:border-teal-300 hover:text-[#087E73]'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingVillage(village)}
                    aria-label={`${t.admin.deleteVillage}: ${village.name}`}
                    className={`rounded-lg border p-2 transition ${
                      dark ? 'border-[#202829] text-slate-400 hover:border-red-500 hover:text-red-400' : 'border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSave} className={`w-full max-w-2xl space-y-4 rounded-2xl border p-6 ${surfaceClass}`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                {editingVillage ? t.admin.editVillage : t.admin.addVillage}
              </h2>
              <button
                type="button"
                onClick={closeForm}
                aria-label={t.common.close}
                className={`rounded-lg p-1.5 ${dark ? 'text-slate-400 hover:bg-white/5' : 'text-slate-500 hover:bg-slate-100'}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <RwandaLocationPicker
              value={location}
              onChange={setLocation}
              dark={dark}
              disabled={saving}
              labels={locationLabels}
              showVillage={false}
            />
            <label className="block">
              <span className={`mb-1.5 block text-xs font-semibold ${mutedText}`}>{t.admin.villageName}</span>
              <input
                autoFocus
                required
                minLength={2}
                maxLength={80}
                value={villageName}
                onChange={(event) => setVillageName(event.target.value)}
                className={inputClass}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={closeForm}
                className={`rounded-xl border px-4 py-2 text-xs font-semibold ${dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'}`}
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={saving || villageName.trim().length < 2 || !location.cellId}
                className="rounded-xl bg-[#08D9C0] px-4 py-2 text-xs font-bold text-black transition hover:bg-[#07c5ae] disabled:opacity-50"
              >
                {saving ? t.common.processing : t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingVillage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className={`w-full max-w-md space-y-4 rounded-2xl border p-6 ${surfaceClass}`}>
            <div>
              <h2 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{t.admin.deleteVillage}</h2>
              <p className={`mt-2 text-sm ${mutedText}`}>{t.admin.confirmDeleteVillage(deletingVillage.name)}</p>
              <p className={`mt-2 text-xs ${mutedText}`}>{t.admin.deleteVillageNote}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingVillage(null)}
                className={`rounded-xl border px-4 py-2 text-xs font-semibold ${dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'}`}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {saving ? t.common.processing : t.admin.deleteVillage}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
