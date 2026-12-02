import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { RefreshCw, Search } from 'lucide-react';
import { adminFetch } from '../../context/adminApi';

export default function AdminAuditLog() {
  const { dark, t } = useOutletContext();
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { res, data } = await adminFetch('/api/admin/telemetry?range=all');
      if (res.ok && data?.ok) {
        setLogs(data.auditLogs ?? []);
      } else if (res.status !== 401) {
        setError(data?.message || 'Unable to load admin audit log.');
      }
    } catch {
      setError('Network error while loading admin audit log.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const filtered = logs.filter((entry) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.action.toLowerCase().includes(q) ||
      entry.admin_email.toLowerCase().includes(q) ||
      entry.target_id.toLowerCase().includes(q) ||
      JSON.stringify(entry.details || {}).toLowerCase().includes(q)
    );
  });

  const surfaceClass = dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200';
  const mutedText = dark ? 'text-[#B4BABB]' : 'text-slate-500';

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.navAudit}
          </h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Immutable record of payment approvals, credit adjustments, plan overrides, and shop access changes.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition self-start sm:self-auto ${
            dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.admin.refresh}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-2xl border bg-red-500/10 border-red-500/40 text-red-500 text-xs sm:text-sm font-medium">
          {error}
        </div>
      )}

      <div className={`rounded-2xl border p-5 space-y-4 ${surfaceClass}`}>
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by action, admin, or target..."
            className={`w-full rounded-xl pl-10 pr-4 py-2 text-xs sm:text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] ${
              dark ? 'bg-[#07090A] border-[#202829] text-white placeholder-[#747E80]' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
            }`}
          />
        </div>

        {loading ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((row) => (
              <div key={row} className={`h-10 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <p className={`py-10 text-center text-xs sm:text-sm ${mutedText}`}>{t.admin.noAuditLogsYet}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 pr-4 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-4 font-semibold">Operator</th>
                  <th className="py-2.5 px-4 font-semibold">Action</th>
                  <th className="py-2.5 px-4 font-semibold">Target</th>
                  <th className="py-2.5 pl-4 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                {filtered.map((entry) => (
                  <tr key={entry.id}>
                    <td className={`py-3 pr-4 font-mono tabular-nums text-xs ${mutedText}`}>
                      {entry.created_at.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-3 px-4 font-medium">{entry.admin_email}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#08D9C0]">{entry.action}</td>
                    <td className={`py-3 px-4 font-mono text-xs ${mutedText}`}>
                      {entry.target_type} · {entry.target_id}
                    </td>
                    <td className={`py-3 pl-4 font-mono text-xs ${mutedText}`}>
                      {Object.keys(entry.details || {}).length > 0 ? JSON.stringify(entry.details) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
