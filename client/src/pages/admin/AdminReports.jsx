import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Download, RefreshCw } from 'lucide-react';
import { adminFetch, downloadCsvFile } from '../../context/adminApi';

export default function AdminReports() {
  const { dark, t } = useOutletContext();
  const [range, setRange] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { res, data } = await adminFetch(`/api/admin/analytics?range=${range}`);
      if (res.ok && data?.ok) {
        setAnalytics(data);
      } else if (res.status !== 401) {
        setError(data?.message || 'Unable to load performance analytics.');
      }
    } catch {
      setError('Network error while loading performance analytics.');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleDownloadCsv = () => {
    const series = analytics?.revenueSeries ?? [];
    downloadCsvFile(
      `noza-performance-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Subscription Revenue (RWF)', 'Shop GMV (RWF)', 'Sales Count', 'New Shops'],
      series.map((row) => [row.date, row.subscriptionRevenue, row.gmv, row.salesCount, row.newShops])
    );
  };

  const summary = analytics?.summary ?? {
    subscriptionRevenueRwf: 0,
    estimatedMrrRwf: 0,
    totalGmvRwf: 0,
    totalProfitRwf: 0,
    totalSalesCount: 0,
    retentionRatePct: 0,
    conversionRatePct: 0,
  };

  const surfaceClass = dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200';
  const mutedText = dark ? 'text-[#B4BABB]' : 'text-slate-500';

  const ranges = [
    { id: '7d', label: '7D' },
    { id: '30d', label: '30D' },
    { id: '90d', label: '90D' },
    { id: 'all', label: 'All' },
  ];

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.navReports}
          </h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Subscription revenue, shop GMV, conversion funnel, retention rate, and market activity breakdown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex items-center p-1 rounded-xl border ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-slate-100 border-slate-200'}`}>
            {ranges.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  range === r.id
                    ? dark
                      ? 'bg-[#08D9C0] text-black'
                      : 'bg-white text-slate-900 shadow-sm'
                    : dark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.admin.exportCsv}</span>
          </button>

          <button
            type="button"
            onClick={loadAnalytics}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {error && (
        <div role="alert" className="p-3.5 rounded-2xl border bg-red-500/10 border-red-500/40 text-red-500 text-xs sm:text-sm font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs ${mutedText}`}>Platform GMV ({range.toUpperCase()})</p>
          <p className={`text-2xl font-extrabold font-mono tabular-nums mt-1.5 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {loading ? '—' : `${summary.totalGmvRwf.toLocaleString()} RWF`}
          </p>
          <p className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            {summary.totalSalesCount.toLocaleString()} POS & Voice sales
          </p>
        </div>

        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs ${mutedText}`}>Merchant Net Profit</p>
          <p className={`text-2xl font-extrabold font-mono tabular-nums mt-1.5 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {loading ? '—' : `${summary.totalProfitRwf.toLocaleString()} RWF`}
          </p>
          <p className={`text-xs mt-1 ${mutedText}`}>Aggregated duka margin</p>
        </div>

        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs ${mutedText}`}>Subscription Revenue</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#08D9C0] mt-1.5">
            {loading ? '—' : `${summary.subscriptionRevenueRwf.toLocaleString()} RWF`}
          </p>
          <p className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            Est. MRR {summary.estimatedMrrRwf.toLocaleString()} RWF
          </p>
        </div>

        <div className={`p-5 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs ${mutedText}`}>Retention & Paid Conversion</p>
          <p className={`text-2xl font-extrabold font-mono tabular-nums mt-1.5 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {loading ? '—' : `${summary.retentionRatePct}%`}
          </p>
          <p className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
            {summary.conversionRatePct}% converted to paid tier
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 rounded-2xl border p-5 ${surfaceClass}`}>
          <h2 className={`text-base font-bold mb-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
            GMV & Subscription Revenue Trend
          </h2>
          <p className={`text-xs mb-4 ${mutedText}`}>
            Daily retail transaction volume vs. verified plan revenue
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics?.revenueSeries ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#202829' : '#E2E8F0'} vertical={false} />
                <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} stroke={dark ? '#747E80' : '#64748B'} fontSize={11} tickLine={false} />
                <YAxis stroke={dark ? '#747E80' : '#64748B'} fontSize={11} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? '#101516' : '#FFFFFF',
                    borderColor: dark ? '#202829' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: dark ? '#FFFFFF' : '#0F172A',
                  }}
                />
                <Area type="monotone" dataKey="gmv" name="Shop GMV (RWF)" stroke="#0EA5E9" fill="#0EA5E9" fillOpacity={0.15} strokeWidth={2} />
                <Area type="monotone" dataKey="subscriptionRevenue" name="Subscription Revenue (RWF)" stroke="#08D9C0" fill="#08D9C0" fillOpacity={0.22} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`rounded-2xl border p-5 ${surfaceClass}`}>
          <h2 className={`text-base font-bold mb-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
            Adoption & Conversion Funnel
          </h2>
          <p className={`text-xs mb-4 ${mutedText}`}>
            Shop progression from registration to monthly plans
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.conversionFunnel ?? []} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#202829' : '#E2E8F0'} horizontal={false} />
                <XAxis type="number" stroke={dark ? '#747E80' : '#64748B'} fontSize={11} />
                <YAxis type="category" dataKey="stage" width={120} stroke={dark ? '#B4BABB' : '#475569'} fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? '#101516' : '#FFFFFF',
                    borderColor: dark ? '#202829' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: dark ? '#FFFFFF' : '#0F172A',
                  }}
                />
                <Bar dataKey="count" name="Shops" fill="#08D9C0" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tier Distribution Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {(analytics?.planDistribution ?? []).map((tier) => (
          <div key={tier.tier} className={`p-5 rounded-2xl border flex items-center justify-between gap-4 ${surfaceClass}`}>
            <div>
              <p className={`text-xs font-semibold ${mutedText}`}>{tier.label}</p>
              <p className={`text-xs font-mono tabular-nums mt-1 ${mutedText}`}>
                {tier.revenueRwf.toLocaleString()} RWF total collected
              </p>
            </div>
            <span className={`text-2xl font-extrabold font-mono tabular-nums ${dark ? 'text-white' : 'text-slate-900'}`}>
              {loading ? '—' : tier.count}
            </span>
          </div>
        ))}
      </div>

      {/* Market Villages & Top Shops */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`rounded-2xl border p-5 ${surfaceClass}`}>
          <h2 className={`text-base font-bold mb-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
            Performance by Market / Village
          </h2>
          <p className={`text-xs mb-4 ${mutedText}`}>Active shops and GMV across Rwandan retail hubs</p>
          {(analytics?.villageStats ?? []).length === 0 ? (
            <p className={`py-8 text-center text-xs ${mutedText}`}>No village sales data yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                    <th className="py-2 pr-3 font-semibold">Market</th>
                    <th className="py-2 px-3 font-semibold text-right">Shops</th>
                    <th className="py-2 px-3 font-semibold text-right">Paid</th>
                    <th className="py-2 pl-3 font-semibold text-right">GMV</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                  {analytics.villageStats.map((v) => (
                    <tr key={v.village}>
                      <td className={`py-2.5 pr-3 font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>{v.village}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{v.shopsCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{v.paidCount}</td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold">
                        {Math.round(v.gmvRwf).toLocaleString()} RWF
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className={`rounded-2xl border p-5 ${surfaceClass}`}>
          <h2 className={`text-base font-bold mb-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
            Top Performing Shops
          </h2>
          <p className={`text-xs mb-4 ${mutedText}`}>Ranked by total sales volume in selected window</p>
          {(analytics?.topShops ?? []).length === 0 ? (
            <p className={`py-8 text-center text-xs ${mutedText}`}>No shop transactions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                    <th className="py-2 pr-3 font-semibold">Shop</th>
                    <th className="py-2 px-3 font-semibold">Plan</th>
                    <th className="py-2 px-3 font-semibold text-right">Sales</th>
                    <th className="py-2 pl-3 font-semibold text-right">GMV</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                  {analytics.topShops.map((shop) => (
                    <tr key={shop.id}>
                      <td className="py-2.5 pr-3">
                        <p className={`font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>{shop.name}</p>
                        <p className={`text-xs ${mutedText}`}>{shop.village}</p>
                      </td>
                      <td className="py-2.5 px-3 capitalize">{shop.plan}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{shop.sales_count}</td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold">
                        {shop.gmv_rwf.toLocaleString()} RWF
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
