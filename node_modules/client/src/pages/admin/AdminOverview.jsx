import { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Check, X, RefreshCw, ArrowRight, Clock, CheckCircle2 } from 'lucide-react';
import { adminFetch } from '../../context/adminApi';

export default function AdminOverview() {
  const { dark, t } = useOutletContext();
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState(null);
  const [pendingPayments, setPendingPayments] = useState([]);
  const [busyId, setBusyId] = useState('');
  const [rejectingItem, setRejectingItem] = useState(null);
  const [rejectNote, setRejectNote] = useState('');
  const [banner, setBanner] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [analyticsRes, paymentsRes] = await Promise.all([
        adminFetch('/api/admin/analytics?range=30d'),
        adminFetch('/api/admin/payments?status=pending'),
      ]);
      if (analyticsRes.res.ok && analyticsRes.data?.ok) {
        setAnalytics(analyticsRes.data);
      } else if (analyticsRes.res.status !== 401) {
        setBanner({ type: 'error', text: analyticsRes.data?.message || 'Unable to load platform analytics.' });
      }
      if (paymentsRes.res.ok && paymentsRes.data?.ok) {
        setPendingPayments(paymentsRes.data.items ?? []);
      } else if (paymentsRes.res.status !== 401) {
        setBanner({ type: 'error', text: paymentsRes.data?.message || 'Unable to load pending payments.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Unable to load platform overview.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReview = async (paymentId, action, note) => {
    setBusyId(paymentId);
    setBanner(null);
    try {
      const { res, data } = await adminFetch(`/api/admin/payments/${paymentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, note }),
      });
      if (res.ok && data?.ok) {
        setBanner({
          type: 'success',
          text:
            action === 'approve'
              ? 'Payment approved and shop plan upgraded.'
              : 'Payment marked as rejected.',
        });
        setRejectingItem(null);
        setRejectNote('');
        window.dispatchEvent(new CustomEvent('noza:admin-payments-updated'));
        await loadData();
      } else {
        setBanner({ type: 'error', text: data?.message || 'Action failed.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Network error while updating payment.' });
    } finally {
      setBusyId('');
    }
  };

  const summary = analytics?.summary ?? {
    totalShops: 0,
    activeShops: 0,
    paidShops: 0,
    pendingPaymentsCount: 0,
    pendingPaymentsAmountRwf: 0,
    subscriptionRevenueRwf: 0,
    estimatedMrrRwf: 0,
    totalGmvRwf: 0,
    retentionRatePct: 0,
    conversionRatePct: 0,
    voiceTotalCount: 0,
    voiceSuccessRatePct: 100,
    whatsappTotalCount: 0,
  };

  const surfaceClass = dark
    ? 'bg-[#101516] border-[#202829]'
    : 'bg-white border-slate-200';
  const mutedText = dark ? 'text-[#B4BABB]' : 'text-slate-500';

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.navOverview}
          </h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            {analytics?.dataSource === 'supabase' ? t.admin.dataSourceSupabase : t.admin.dataSourceMemory} · 30-day rolling snapshot
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap shrink-0 self-start sm:self-auto ${
            dark
              ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]'
              : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.admin.refresh}</span>
        </button>
      </div>

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-medium flex items-center gap-2.5 ${
            banner.type === 'error'
              ? 'bg-red-500/10 border-red-500/40 text-red-500'
              : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-500'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{banner.text}</span>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs font-medium ${mutedText}`}>{t.admin.kpiRevenue}</p>
          <p className={`text-2xl font-extrabold font-mono tabular-nums mt-2 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {loading ? '—' : `${summary.subscriptionRevenueRwf.toLocaleString()} RWF`}
          </p>
          <p className={`text-xs mt-1.5 font-mono tabular-nums ${mutedText}`}>
            Est. MRR {summary.estimatedMrrRwf.toLocaleString()} RWF · {summary.paidShops} paid
          </p>
        </div>

        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs font-medium ${mutedText}`}>{t.admin.kpiPending}</p>
          <p className={`text-2xl font-extrabold font-mono tabular-nums mt-2 ${summary.pendingPaymentsCount > 0 ? 'text-amber-500' : dark ? 'text-white' : 'text-slate-900'}`}>
            {loading ? '—' : summary.pendingPaymentsCount}
          </p>
          <p className={`text-xs mt-1.5 font-mono tabular-nums ${mutedText}`}>
            {summary.pendingPaymentsAmountRwf.toLocaleString()} RWF awaiting review
          </p>
        </div>

        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs font-medium ${mutedText}`}>{t.admin.kpiRetention}</p>
          <p className={`text-2xl font-extrabold font-mono tabular-nums mt-2 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {loading ? '—' : `${summary.activeShops} / ${summary.totalShops}`}
          </p>
          <p className={`text-xs mt-1.5 font-mono tabular-nums ${mutedText}`}>
            {summary.retentionRatePct}% active retention · {summary.conversionRatePct}% paid
          </p>
        </div>

        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs font-medium ${mutedText}`}>{t.admin.kpiUsage}</p>
          <p className={`text-2xl font-extrabold font-mono tabular-nums mt-2 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {loading ? '—' : (summary.voiceTotalCount + summary.whatsappTotalCount).toLocaleString()}
          </p>
          <p className={`text-xs mt-1.5 font-mono tabular-nums ${mutedText}`}>
            {summary.voiceSuccessRatePct}% voice success · {summary.whatsappTotalCount} WhatsApp
          </p>
        </div>
      </div>

      {/* Pending MoMo Approvals Queue */}
      <section className={`rounded-2xl border p-5 ${surfaceClass}`}>
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className={`text-base font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
              Pending MoMo Payment Approvals
            </h2>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              Verify incoming MTN MoMo transaction references before activating shop subscriptions.
            </p>
          </div>
          <Link
            to="/admin/payments"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#08D9C0] hover:underline whitespace-nowrap shrink-0"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="space-y-2">
            <div className={`h-11 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
            <div className={`h-11 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
          </div>
        ) : pendingPayments.length === 0 ? (
          <div className={`py-8 text-center text-xs sm:text-sm ${mutedText}`}>
            {t.admin.noPendingPayments}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 pr-4 font-semibold">Shop</th>
                  <th className="py-2.5 px-4 font-semibold">MoMo Reference</th>
                  <th className="py-2.5 px-4 font-semibold">Tier</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                {pendingPayments.slice(0, 6).map((item) => (
                  <tr key={item.id} className={dark ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-50'}>
                    <td className="py-3 pr-4">
                      <p className={`font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {item.shop_name}
                      </p>
                      <p className={`text-xs font-mono ${mutedText}`}>
                        {item.shop_phone} · {item.shop_village}
                        {item.created_at ? ` · ${item.created_at.replace('T', ' ').slice(0, 16)}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-amber-500 font-semibold">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.momo_ref}</span>
                      </span>
                    </td>
                    <td className={`py-3 px-4 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {item.plan_name || (item.type === '5000_monthly' ? 'Monthly' : item.type === '200_daily' ? 'Daily' : item.type)}
                    </td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {Number(item.amount).toLocaleString()} RWF
                    </td>
                    <td className="py-3 pl-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleReview(item.id, 'approve')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#08D9C0] text-black font-bold text-xs hover:bg-[#07c5ae] transition disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t.admin.approve}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => {
                            setRejectingItem(item);
                            setRejectNote('');
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold transition disabled:opacity-50 ${
                            dark
                              ? 'border-[#202829] text-red-400 hover:border-red-500/50'
                              : 'border-slate-200 text-red-600 hover:border-red-300'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t.admin.reject}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Revenue & GMV Trend + Tier Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 rounded-2xl border p-5 ${surfaceClass}`}>
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className={`text-base font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                Platform Revenue & Shop GMV (30 Days)
              </h2>
              <p className={`text-xs mt-0.5 ${mutedText}`}>
                Daily subscription cash collected vs. retail POS sales volume across all shops
              </p>
            </div>
            <Link
              to="/admin/reports"
              className="text-xs font-semibold text-[#08D9C0] hover:underline whitespace-nowrap shrink-0"
            >
              Full Report
            </Link>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics?.revenueSeries ?? []}>
                <defs>
                  <linearGradient id="adminSubGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#08D9C0" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#08D9C0" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="adminGmvGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#202829' : '#E2E8F0'} vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => String(v).slice(5)}
                  stroke={dark ? '#747E80' : '#64748B'}
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  stroke={dark ? '#747E80' : '#64748B'}
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? '#101516' : '#FFFFFF',
                    borderColor: dark ? '#202829' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: dark ? '#FFFFFF' : '#0F172A',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="gmv"
                  name="Shop GMV (RWF)"
                  stroke="#0EA5E9"
                  strokeWidth={2}
                  fill="url(#adminGmvGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="subscriptionRevenue"
                  name="Subscription Revenue (RWF)"
                  stroke="#08D9C0"
                  strokeWidth={2}
                  fill="url(#adminSubGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`rounded-2xl border p-5 flex flex-col justify-between ${surfaceClass}`}>
          <div>
            <h2 className={`text-base font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
              Subscription Tiers
            </h2>
            <p className={`text-xs mt-0.5 mb-5 ${mutedText}`}>
              Distribution of registered shops across plans
            </p>

            <div className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
              {(analytics?.planDistribution ?? []).map((tier) => (
                <div key={tier.tier} className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className={`text-sm font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {tier.label}
                    </p>
                    <p className={`text-xs font-mono tabular-nums ${mutedText}`}>
                      {tier.revenueRwf.toLocaleString()} RWF collected
                    </p>
                  </div>
                  <span className={`text-lg font-extrabold font-mono tabular-nums ${dark ? 'text-white' : 'text-slate-900'}`}>
                    {tier.count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className={`pt-4 mt-4 border-t flex items-center justify-between text-xs ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
            <span className={mutedText}>Total Shop GMV (30d)</span>
            <span className={`font-mono tabular-nums font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
              {summary.totalGmvRwf.toLocaleString()} RWF
            </span>
          </div>
        </div>
      </div>

      {/* Reject Reason Modal */}
      {rejectingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 ${surfaceClass}`}>
            <div>
              <h3 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                Reject MoMo Payment
              </h3>
              <p className={`text-xs mt-1 ${mutedText}`}>
                {rejectingItem.shop_name} · {rejectingItem.momo_ref} · {Number(rejectingItem.amount).toLocaleString()} RWF
              </p>
            </div>

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                Rejection Reason (visible in shop billing history)
              </label>
              <input
                type="text"
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="e.g. MoMo transaction reference not received"
                className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:outline-none focus:ring-2 focus:ring-red-500/30 ${
                  dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectingItem(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
                  dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'
                }`}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={busyId === rejectingItem.id}
                onClick={() => handleReview(rejectingItem.id, 'reject', rejectNote.trim() || 'Reference not verified')}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
