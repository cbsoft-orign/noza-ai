import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Search, RefreshCw, Download, X, ShieldAlert, CheckCircle2, Plus, Minus, Trash2, Pencil } from 'lucide-react';
import { adminFetch, downloadCsvFile } from '../../context/adminApi';
import RwandaLocationPicker from '../../components/common/RwandaLocationPicker';

const EMPTY_LOCATION = {
  provinceId: '', districtId: '', sectorId: '', cellId: '', villageId: '',
  province: '', district: '', sector: '', cell: '', village: '',
  customVillage: false, customVillageName: '',
};

export default function AdminShops() {
  const { dark, t } = useOutletContext();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ items: [], totalCount: 0, activeCount: 0, suspendedCount: 0 });
  const [listError, setListError] = useState('');
  const [listBanner, setListBanner] = useState(null);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [customCreditsDelta, setCustomCreditsDelta] = useState(25);
  const [planOverride, setPlanOverride] = useState('free');
  const [suspendReason, setSuspendReason] = useState('');
  const [editProfile, setEditProfile] = useState({ name: '', phone: '', credits: 0 });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [plans, setPlans] = useState([]);
  const [createForm, setCreateForm] = useState({
    name: '',
    phone: '',
    location: { ...EMPTY_LOCATION },
    ownerName: '',
    plan: 'free',
    credits: 20,
    status: 'active',
  });
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const loadShops = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set('plan', planFilter);
      params.set('status', statusFilter);
      if (debouncedQuery) params.set('q', debouncedQuery);
      const { res, data: payload } = await adminFetch(`/api/admin/shops?${params.toString()}`);
      if (res.ok && payload?.ok) {
        setData(payload);
        setListError('');
      } else if (res.status !== 401) {
        setListError(payload?.message || 'Unable to load shops directory.');
      }
    } catch {
      setListError('Network error while loading shops directory.');
    } finally {
      setLoading(false);
    }
  }, [planFilter, statusFilter, debouncedQuery]);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  useEffect(() => {
    let active = true;
    adminFetch('/api/admin/plans')
      .then(({ res, data: payload }) => {
        if (active && res.ok && payload?.ok && Array.isArray(payload.plans)) {
          setPlans(payload.plans);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const openShopDetail = async (shopId, preserveFeedback = false) => {
    setSelectedId(shopId);
    setLoadingDetail(true);
    setConfirmDeleteOpen(false);
    if (!preserveFeedback) {
      setFeedback(null);
    }
    try {
      const { res, data: payload } = await adminFetch(`/api/admin/shops/${shopId}`);
      if (res.ok && payload?.ok) {
        setDetail(payload);
        setPlanOverride(payload.shop.plan);
        setSuspendReason(payload.shop.suspended_reason || '');
        setEditProfile({
          name: payload.shop.name || '',
          phone: payload.shop.phone || '',
          credits: Number(payload.shop.credits ?? 0),
        });
      } else if (res.status !== 401) {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to load shop detail.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while loading shop detail.' });
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCreateShop = async (e) => {
    e.preventDefault();
    setCreating(true);
    setListBanner(null);
    if (!createForm.location.provinceId || !createForm.location.districtId ||
      !createForm.location.sectorId || !createForm.location.cellId ||
      (!createForm.location.villageId && createForm.location.customVillageName.trim().length < 2)) {
      setListBanner({ type: 'error', text: t.auth.selectFullLocation });
      setCreating(false);
      return;
    }
    try {
      const { res, data: payload } = await adminFetch('/api/admin/shops', {
        method: 'POST',
        body: JSON.stringify({
          name: createForm.name,
          phone: createForm.phone,
          location: {
            provinceId: createForm.location.provinceId,
            districtId: createForm.location.districtId,
            sectorId: createForm.location.sectorId,
            cellId: createForm.location.cellId,
            villageId: createForm.location.villageId,
          },
          customVillageName: createForm.location.customVillage
            ? createForm.location.customVillageName.trim()
            : undefined,
          ownerName: createForm.ownerName || undefined,
          plan: createForm.plan,
          credits: Number(createForm.credits),
          status: createForm.status,
        }),
      });
      if (res.ok && payload?.ok) {
        setCreateOpen(false);
        setCreateForm({
          name: '',
          phone: '',
          location: { ...EMPTY_LOCATION },
          ownerName: '',
          plan: 'free',
          credits: 20,
          status: 'active',
        });
        setListBanner({ type: 'success', text: `Shop "${payload.shop.name}" created.` });
        await loadShops();
      } else {
        setListBanner({ type: 'error', text: payload?.message || 'Failed to create shop.' });
      }
    } catch {
      setListBanner({ type: 'error', text: 'Network error while creating shop.' });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteShop = async () => {
    if (!selectedId) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const { res, data: payload } = await adminFetch(`/api/admin/shops/${selectedId}`, {
        method: 'DELETE',
      });
      if (res.ok && payload?.ok) {
        const deletedName = detail?.shop?.name || selectedId;
        setSelectedId('');
        setDetail(null);
        setConfirmDeleteOpen(false);
        setListBanner({ type: 'success', text: `Shop "${deletedName}" deleted.` });
        await loadShops();
      } else {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to delete shop.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while deleting shop.' });
    } finally {
      setDeleting(false);
    }
  };

  const applyShopUpdate = async (patch, successMessage) => {
    if (!selectedId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const { res, data: payload } = await adminFetch(`/api/admin/shops/${selectedId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res.ok && payload?.ok) {
        setFeedback({ type: 'success', text: successMessage });
        await Promise.all([loadShops(), openShopDetail(selectedId, true)]);
      } else {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to update shop.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while updating shop.' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `noza-shops-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Shop ID', 'Name', 'Phone', 'Village', 'Plan', 'Status', 'Credits', 'Products', 'Sales', 'GMV (RWF)', 'Profit (RWF)'],
      (data.items || []).map((s) => [
        s.id,
        s.name,
        s.phone,
        s.village,
        s.plan,
        s.status,
        s.credits,
        s.products_count,
        s.sales_count,
        s.gmv_rwf,
        s.profit_rwf,
      ])
    );
  };

  const surfaceClass = dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200';
  const mutedText = dark ? 'text-[#B4BABB]' : 'text-slate-500';

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.navShops}
          </h1>
          <p className={`text-xs mt-1 font-mono tabular-nums ${mutedText}`}>
            {data.totalCount} total · {data.activeCount} active · {data.suspendedCount} suspended
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setListBanner(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Shop</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.admin.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadShops();
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.admin.refresh}</span>
          </button>
        </div>
      </div>

      {listBanner && (
        <div
          role={listBanner.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-medium ${
            listBanner.type === 'error'
              ? 'bg-red-500/10 border-red-500/40 text-red-500'
              : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-500'
          }`}
        >
          {listBanner.text}
        </div>
      )}

      {/* Filters & Table */}
      {listError && (
        <div role="alert" className="p-3.5 rounded-2xl border bg-red-500/10 border-red-500/40 text-red-500 text-xs sm:text-sm font-medium">
          {listError}
        </div>
      )}

      <div className={`rounded-2xl border p-5 space-y-4 ${surfaceClass}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className={`inline-flex flex-wrap items-center p-1 rounded-xl border ${dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-100 border-slate-200'}`}>
              {['all', ...(plans.length > 0 ? plans.map((p) => p.id) : ['free', 'daily', 'monthly'])].map((plan) => (
                <button
                  key={plan}
                  type="button"
                  onClick={() => setPlanFilter(plan)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition ${
                    planFilter === plan
                      ? dark
                        ? 'bg-[#101516] text-[#08D9C0]'
                        : 'bg-white text-slate-900 shadow-sm'
                      : dark
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {plan === 'all' ? t.admin.all : plans.find((p) => p.id === plan)?.name || plan}
                </button>
              ))}
            </div>

            <div className={`inline-flex items-center p-1 rounded-xl border ${dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-100 border-slate-200'}`}>
              {['all', 'active', 'suspended'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition ${
                    statusFilter === st
                      ? dark
                        ? 'bg-[#101516] text-[#08D9C0]'
                        : 'bg-white text-slate-900 shadow-sm'
                      : dark
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? t.admin.all : st === 'active' ? t.admin.active : t.admin.suspended}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shop, phone, village..."
              className={`w-full rounded-xl pl-10 pr-4 py-2 text-xs sm:text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] ${
                dark ? 'bg-[#07090A] border-[#202829] text-white placeholder-[#747E80]' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
              }`}
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((row) => (
              <div key={row} className={`h-11 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
            ))}
          </div>
        ) : (data.items ?? []).length === 0 ? (
          <div className={`py-10 text-center text-xs sm:text-sm ${mutedText}`}>
            {t.admin.noShopsFound}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 pr-4 font-semibold">Shop</th>
                  <th className="py-2.5 px-4 font-semibold">Plan</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Credits</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Products</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Sales</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">GMV</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                {data.items.map((shop) => (
                  <tr
                    key={shop.id}
                    onClick={() => openShopDetail(shop.id)}
                    className={`cursor-pointer transition ${
                      dark ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 pr-4">
                      <p className={`font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {shop.name}
                      </p>
                      <p className={`text-xs font-mono ${mutedText}`}>
                        {shop.phone} · {[shop.village, shop.cell, shop.sector, shop.district].filter(Boolean).join(', ')}
                      </p>
                    </td>
                    <td className="py-3 px-4 capitalize font-medium">{shop.plan}</td>
                    <td className="py-3 px-4">
                      {shop.status === 'suspended' ? (
                        <span className="inline-flex items-center gap-1.5 text-red-500 font-semibold">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>{t.admin.suspended}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-emerald-500 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t.admin.active}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{shop.credits}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{shop.products_count}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{shop.sales_count}</td>
                    <td className="py-3 pl-4 text-right font-mono tabular-nums font-semibold">
                      {shop.gmv_rwf.toLocaleString()} RWF
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Shop Detail & Control Slide-Over Drawer */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="flex-1" onClick={() => setSelectedId('')} />
          <div
            className={`w-full max-w-lg h-full overflow-y-auto border-l p-6 space-y-6 ${
              dark ? 'bg-[#0C1011] border-[#202829] text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className={`flex items-start justify-between gap-4 pb-4 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
              <div>
                <h2 className="text-lg font-extrabold">{detail?.shop?.name || 'Shop Controls'}</h2>
                <p className={`text-xs font-mono mt-0.5 ${mutedText}`}>
                  {detail?.shop
                    ? `${detail.shop.phone} · ${[detail.shop.village, detail.shop.cell, detail.shop.sector, detail.shop.district].filter(Boolean).join(', ')}`
                    : 'Loading...'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId('')}
                className={`p-1.5 rounded-lg border ${dark ? 'border-[#202829] text-slate-400 hover:text-white' : 'border-slate-200 text-slate-500'}`}
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-xl border text-xs font-medium ${
                  feedback.type === 'error'
                    ? 'bg-red-500/10 border-red-500/40 text-red-500'
                    : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-500'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {loadingDetail || !detail ? (
              <div className="space-y-3">
                <div className={`h-20 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
                <div className={`h-32 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
              </div>
            ) : (
              <>
                <div className={`grid grid-cols-2 gap-3 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                  <div>
                    <p className={`text-xs ${mutedText}`}>Total GMV</p>
                    <p className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
                      {detail.shop.gmv_rwf.toLocaleString()} RWF
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedText}`}>AI Credits Remaining</p>
                    <p className="text-lg font-extrabold font-mono tabular-nums text-[#08D9C0] mt-0.5">
                      {detail.shop.credits}
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedText}`}>Products / Sales</p>
                    <p className="text-sm font-mono tabular-nums font-semibold mt-0.5">
                      {detail.shop.products_count} items · {detail.shop.sales_count} sales
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedText}`}>Current Status</p>
                    <p className={`text-sm font-semibold mt-0.5 ${detail.shop.status === 'suspended' ? 'text-red-500' : 'text-emerald-500'}`}>
                      {detail.shop.status === 'suspended' ? t.admin.suspended : t.admin.active}
                    </p>
                  </div>
                </div>

                {/* Edit Shop Profile */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyShopUpdate(
                      {
                        name: editProfile.name,
                        phone: editProfile.phone,
                        credits: Number(editProfile.credits),
                      },
                      'Shop profile saved.'
                    );
                  }}
                  className={`space-y-3 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#08D9C0] flex items-center gap-1.5">
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Shop Details</span>
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Shop Name</label>
                      <input
                        type="text"
                        required
                        value={editProfile.name}
                        onChange={(e) => setEditProfile((p) => ({ ...p, name: e.target.value }))}
                        className={`w-full px-3 py-2 rounded-xl border text-xs sm:text-sm ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Phone</label>
                      <input
                        type="tel"
                        required
                        value={editProfile.phone}
                        onChange={(e) => setEditProfile((p) => ({ ...p, phone: e.target.value }))}
                        className={`w-full px-3 py-2 rounded-xl border text-xs sm:text-sm font-mono ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Shop Location</label>
                      <p className={`px-3 py-2 text-xs sm:text-sm ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                        {[detail.shop.village, detail.shop.cell, detail.shop.sector, detail.shop.district].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Credits Balance</label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={editProfile.credits}
                        onChange={(e) => setEditProfile((p) => ({ ...p, credits: Number(e.target.value) }))}
                        className={`w-full px-3 py-2 rounded-xl border text-xs sm:text-sm font-mono ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition disabled:opacity-50"
                  >
                    {t.admin.saveChanges}
                  </button>
                </form>

                {/* Adjust AI Credits */}
                <div className={`space-y-2.5 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#08D9C0]">{t.admin.creditsAdjust}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {[10, 25, 100].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        disabled={saving}
                        onClick={() => applyShopUpdate({ creditsDelta: amt }, `Added +${amt} AI credits.`)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition ${
                          dark ? 'border-[#202829] hover:border-[#08D9C0]' : 'border-slate-200 hover:border-[#087E73]'
                        }`}
                      >
                        <Plus className="w-3 h-3" />
                        <span>{amt}</span>
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <input
                        type="number"
                        value={customCreditsDelta}
                        onChange={(e) => setCustomCreditsDelta(Number(e.target.value))}
                        className={`w-20 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${
                          dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-50 border-slate-200'
                        }`}
                      />
                      <button
                        type="button"
                        disabled={saving || !customCreditsDelta}
                        onClick={() =>
                          applyShopUpdate(
                            { creditsDelta: customCreditsDelta },
                            `Adjusted credits by ${customCreditsDelta}.`
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#08D9C0] text-black text-xs font-bold"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => applyShopUpdate({ creditsDelta: -10 }, 'Deducted 10 AI credits.')}
                        className={`p-1.5 rounded-lg border text-xs ${dark ? 'border-[#202829]' : 'border-slate-200'}`}
                        title="Deduct 10 credits"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Plan Tier Override */}
                <div className={`space-y-2.5 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#08D9C0]">{t.admin.planOverride}</p>
                  <div className="flex items-center gap-2">
                    <select
                      value={planOverride}
                      onChange={(e) => setPlanOverride(e.target.value)}
                      className={`flex-1 px-3 py-2 rounded-xl border text-sm ${
                        dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    >
                      {(plans.length > 0
                        ? plans
                        : [
                            { id: 'free', name: 'Free Tier', priceRwf: 0 },
                            { id: 'daily', name: 'Daily', priceRwf: 200 },
                            { id: 'monthly', name: 'Monthly', priceRwf: 5000 },
                          ]
                      ).map((plan) => (
                        <option key={plan.id} value={plan.id}>
                          {plan.name}{Number(plan.priceRwf) > 0 ? ` (${Number(plan.priceRwf).toLocaleString()} RWF)` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={saving || planOverride === detail.shop.plan}
                      onClick={() => applyShopUpdate({ plan: planOverride }, `Shop plan updated to ${planOverride}.`)}
                      className="px-4 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold disabled:opacity-40"
                    >
                      {t.admin.saveChanges}
                    </button>
                  </div>
                </div>

                {/* Account Status Control */}
                <div className={`space-y-2.5 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                  <p className="text-xs font-bold uppercase tracking-wider text-red-500">Account Access Control</p>
                  <input
                    type="text"
                    value={suspendReason}
                    onChange={(e) => setSuspendReason(e.target.value)}
                    placeholder="Reason for suspension (optional)"
                    className={`w-full px-3 py-2 rounded-xl border text-xs sm:text-sm ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                  {detail.shop.status === 'suspended' ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        applyShopUpdate({ status: 'active', suspendedReason: null }, 'Shop reactivated.')
                      }
                      className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition"
                    >
                      {t.admin.reactivate}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        applyShopUpdate(
                          { status: 'suspended', suspendedReason: suspendReason || 'Suspended by Super Admin' },
                          'Shop account suspended.'
                        )
                      }
                      className="w-full py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition"
                    >
                      {t.admin.suspend}
                    </button>
                  )}
                </div>

                {/* Recent Payments */}
                <div className={`space-y-2 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                  <p className="text-xs font-bold uppercase tracking-wider">Recent MoMo Submissions</p>
                  {detail.recentPayments.length === 0 ? (
                    <p className={`text-xs ${mutedText}`}>No MoMo submissions from this shop.</p>
                  ) : (
                    <div className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                      {detail.recentPayments.slice(0, 5).map((p) => (
                        <div key={p.id} className="py-2 flex items-center justify-between text-xs">
                          <span className="font-mono">{p.momo_ref}</span>
                          <span className="font-mono tabular-nums">
                            {Number(p.amount).toLocaleString()} RWF · <strong className="capitalize">{p.status}</strong>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Products Inventory Snapshot */}
                <div className={`space-y-2 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                  <p className="text-xs font-bold uppercase tracking-wider">
                    Registered Products ({detail.shop.products_count})
                  </p>
                  {(detail.products ?? []).length === 0 ? (
                    <p className={`text-xs ${mutedText}`}>No products added by this shop yet.</p>
                  ) : (
                    <div className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                      {detail.products.slice(0, 8).map((prod) => (
                        <div key={prod.id} className="py-2 flex items-center justify-between text-xs gap-3">
                          <span className="font-medium truncate">{prod.name}</span>
                          <span className={`font-mono tabular-nums shrink-0 ${mutedText}`}>
                            {prod.quantity} {prod.unit} · {Number(prod.selling_price).toLocaleString()} RWF
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Sales Snapshot */}
                <div className={`space-y-2 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                  <p className="text-xs font-bold uppercase tracking-wider">
                    Recent Sales ({detail.shop.sales_count})
                  </p>
                  {(detail.recentSales ?? []).length === 0 ? (
                    <p className={`text-xs ${mutedText}`}>No sales recorded by this shop yet.</p>
                  ) : (
                    <div className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                      {detail.recentSales.slice(0, 6).map((sale) => (
                        <div key={sale.id} className="py-2 flex items-center justify-between text-xs gap-3">
                          <span className={`font-mono ${mutedText}`}>
                            {sale.created_at.replace('T', ' ').slice(0, 16)} · {sale.sold_by}
                          </span>
                          <span className="font-mono tabular-nums font-semibold">
                            {Number(sale.quantity_sold)} × {Number(sale.selling_price_at_time).toLocaleString()} RWF
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Danger Zone: Delete Shop */}
                <div className="space-y-3 pt-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-red-500">Danger Zone</p>
                  {!confirmDeleteOpen ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className={`w-full py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                        dark
                          ? 'border-red-500/40 text-red-400 hover:bg-red-500/10'
                          : 'border-red-200 text-red-600 hover:bg-red-50'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Shop Permanently</span>
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/10 space-y-3">
                      <p className="text-xs text-red-500 font-medium">
                        Delete &ldquo;{detail.shop.name}&rdquo; and all its products, sales, and payments? This cannot be undone.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={handleDeleteShop}
                          className="flex-1 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-50"
                        >
                          {deleting ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteOpen(false)}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold ${
                            dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700 bg-white'
                          }`}
                        >
                          {t.common.cancel}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create Shop Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreateShop}
            className={`w-full max-w-lg rounded-2xl border p-6 space-y-4 ${surfaceClass}`}
          >
            <div className="flex items-center justify-between">
              <h3 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                Register New Shop
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className={`p-1.5 rounded-lg border ${dark ? 'border-[#202829] text-slate-400' : 'border-slate-200 text-slate-500'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Shop Name</label>
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Duka Kigali"
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Phone Number</label>
                <input
                  type="tel"
                  required
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="250788000123"
                  className={`w-full px-3 py-2 rounded-xl border text-sm font-mono ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>
              <div className="sm:col-span-2">
                <p className={`mb-2 text-xs font-semibold ${mutedText}`}>{t.auth.shopLocationLabel}</p>
                <RwandaLocationPicker
                  value={createForm.location}
                  onChange={(location) => setCreateForm((form) => ({ ...form, location }))}
                  dark={dark}
                  disabled={creating}
                  labels={{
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
                  }}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Owner Name (optional)</label>
                <input
                  type="text"
                  value={createForm.ownerName}
                  onChange={(e) => setCreateForm((f) => ({ ...f, ownerName: e.target.value }))}
                  placeholder="Jean Bosco"
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Initial Plan</label>
                <select
                  value={createForm.plan}
                  onChange={(e) => {
                    const nextPlan = e.target.value;
                    const matched = plans.find((p) => p.id === nextPlan);
                    setCreateForm((f) => ({
                      ...f,
                      plan: nextPlan,
                      credits: matched?.credits ?? (nextPlan === 'monthly' ? 200 : nextPlan === 'daily' ? 25 : 20),
                    }));
                  }}
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  {(plans.length > 0
                    ? plans
                    : [
                        { id: 'free', name: 'Free Tier' },
                        { id: 'daily', name: 'Daily' },
                        { id: 'monthly', name: 'Monthly' },
                      ]
                  ).map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Initial AI Credits</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={createForm.credits}
                  onChange={(e) => setCreateForm((f) => ({ ...f, credits: Number(e.target.value) }))}
                  className={`w-full px-3 py-2 rounded-xl border text-sm font-mono ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
                  dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'
                }`}
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create Shop'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
