import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Search, RefreshCw, Download, X, ShieldAlert, CheckCircle2, Plus, Minus } from 'lucide-react';
import { adminFetch, downloadCsvFile } from '../../context/adminApi';

export default function AdminShops() {
  const { dark, t } = useOutletContext();
  const [query, setQuery] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ items: [], totalCount: 0, activeCount: 0, suspendedCount: 0 });
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [customCreditsDelta, setCustomCreditsDelta] = useState(25);
  const [planOverride, setPlanOverride] = useState('free');
  const [suspendReason, setSuspendReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const loadShops = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('plan', planFilter);
      params.set('status', statusFilter);
      if (query.trim()) params.set('q', query.trim());
      const { res, data: payload } = await adminFetch(`/api/admin/shops?${params.toString()}`);
      if (res.ok && payload?.ok) {
        setData(payload);
      }
    } finally {
      setLoading(false);
    }
  }, [planFilter, statusFilter, query]);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  const openShopDetail = async (shopId) => {
    setSelectedId(shopId);
    setLoadingDetail(true);
    setFeedback(null);
    try {
      const { res, data: payload } = await adminFetch(`/api/admin/shops/${shopId}`);
      if (res.ok && payload?.ok) {
        setDetail(payload);
        setPlanOverride(payload.shop.plan);
        setSuspendReason(payload.shop.suspended_reason || '');
      }
    } finally {
      setLoadingDetail(false);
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
        await Promise.all([loadShops(), openShopDetail(selectedId)]);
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
            onClick={loadShops}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.admin.refresh}</span>
          </button>
        </div>
      </div>

      {/* Filters & Table */}
      <div className={`rounded-2xl border p-5 space-y-4 ${surfaceClass}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className={`inline-flex items-center p-1 rounded-xl border ${dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-100 border-slate-200'}`}>
              {['all', 'free', 'daily', 'monthly'].map((plan) => (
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
                  {plan === 'all' ? t.admin.all : plan}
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
                        {shop.phone} · {shop.village}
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
                  {detail?.shop ? `${detail.shop.phone} · ${detail.shop.village}` : 'Loading...'}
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
                      className={`flex-1 px-3 py-2 rounded-xl border text-sm capitalize ${
                        dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    >
                      <option value="free">Free Tier</option>
                      <option value="daily">Daily (200 RWF)</option>
                      <option value="monthly">Monthly (5,000 RWF)</option>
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
                <div className="space-y-2">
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
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
