import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, X, Clock, CheckCircle2, XCircle, Search, RefreshCw, Download } from 'lucide-react';
import { adminFetch, downloadCsvFile } from '../../context/adminApi';

export default function AdminPayments() {
  const { dark, t } = useOutletContext();
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    items: [],
    counts: { all: 0, pending: 0, paid: 0, rejected: 0 },
    pendingAmountRwf: 0,
    paidAmountRwf: 0,
  });
  const [busyId, setBusyId] = useState('');
  const [rejectingItem, setRejectingItem] = useState(null);
  const [rejectNote, setRejectNote] = useState('');
  const [feedback, setFeedback] = useState(null);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('status', statusFilter);
      if (query.trim()) params.set('q', query.trim());
      const { res, data: payload } = await adminFetch(`/api/admin/payments?${params.toString()}`);
      if (res.ok && payload?.ok) {
        setData(payload);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Unable to load payment records.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, query]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const submitReview = async (paymentId, action, note) => {
    setBusyId(paymentId);
    setFeedback(null);
    try {
      const { res, data: resp } = await adminFetch(`/api/admin/payments/${paymentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, note }),
      });
      if (res.ok && resp?.ok) {
        setFeedback({
          type: 'success',
          text:
            action === 'approve'
              ? 'MoMo payment approved and subscription activated.'
              : 'MoMo payment rejected.',
        });
        setRejectingItem(null);
        setRejectNote('');
        await loadPayments();
      } else {
        setFeedback({ type: 'error', text: resp?.message || 'Review update failed.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while updating payment.' });
    } finally {
      setBusyId('');
    }
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `noza-plan-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Payment ID', 'Shop Name', 'Phone', 'Village', 'MoMo Ref', 'Plan Type', 'Amount (RWF)', 'Status', 'Reviewed By', 'Review Note'],
      (data.items || []).map((item) => [
        item.id,
        item.shop_name,
        item.shop_phone,
        item.shop_village,
        item.momo_ref,
        item.type,
        item.amount,
        item.status,
        item.reviewed_by || '',
        item.review_note || '',
      ])
    );
  };

  const surfaceClass = dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200';
  const mutedText = dark ? 'text-[#B4BABB]' : 'text-slate-500';

  const statusTabs = [
    { id: 'all', label: `${t.admin.all} (${data.counts?.all ?? 0})` },
    { id: 'pending', label: `${t.admin.pending} (${data.counts?.pending ?? 0})` },
    { id: 'paid', label: `${t.admin.paid} (${data.counts?.paid ?? 0})` },
    { id: 'rejected', label: `${t.admin.rejected} (${data.counts?.rejected ?? 0})` },
  ];

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.navPayments}
          </h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Verify shop MTN MoMo payment references, approve upgrades, or reject invalid submissions.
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
            onClick={loadPayments}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.admin.refresh}</span>
          </button>
        </div>
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={`p-4 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs ${mutedText}`}>Awaiting Verification</p>
          <p className="text-xl font-extrabold font-mono tabular-nums text-amber-500 mt-1">
            {Number(data.pendingAmountRwf || 0).toLocaleString()} RWF
          </p>
        </div>
        <div className={`p-4 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs ${mutedText}`}>Approved Subscription Revenue</p>
          <p className={`text-xl font-extrabold font-mono tabular-nums mt-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {Number(data.paidAmountRwf || 0).toLocaleString()} RWF
          </p>
        </div>
        <div className={`p-4 rounded-2xl border ${surfaceClass}`}>
          <p className={`text-xs ${mutedText}`}>Total Requests</p>
          <p className={`text-xl font-extrabold font-mono tabular-nums mt-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {data.counts?.all ?? 0}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-medium ${
            feedback.type === 'error'
              ? 'bg-red-500/10 border-red-500/40 text-red-500'
              : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-500'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filter Toolbar + Table */}
      <div className={`rounded-2xl border p-5 space-y-4 ${surfaceClass}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border ${dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-100 border-slate-200'}`}>
            {statusTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  statusFilter === tab.id
                    ? dark
                      ? 'bg-[#101516] text-[#08D9C0]'
                      : 'bg-white text-slate-900 shadow-sm'
                    : dark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shop, phone, MoMo ref..."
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
            No plan payments found for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 pr-4 font-semibold">Shop</th>
                  <th className="py-2.5 px-4 font-semibold">MoMo Ref</th>
                  <th className="py-2.5 px-4 font-semibold">Plan</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold">Reviewer / Note</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                {data.items.map((item) => (
                  <tr key={item.id} className={dark ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-50'}>
                    <td className="py-3 pr-4">
                      <p className={`font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>{item.shop_name}</p>
                      <p className={`text-xs font-mono ${mutedText}`}>
                        {item.shop_phone} · {item.shop_village}
                      </p>
                    </td>
                    <td className={`py-3 px-4 font-mono tabular-nums font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {item.momo_ref}
                    </td>
                    <td className={`py-3 px-4 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {item.type === '5000_monthly' ? 'Monthly (30d)' : 'Daily (24h)'}
                    </td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {Number(item.amount).toLocaleString()} RWF
                    </td>
                    <td className="py-3 px-4">
                      {item.status === 'paid' ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-500 font-semibold">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{t.admin.paid}</span>
                        </span>
                      ) : item.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1.5 text-red-500 font-semibold">
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>{t.admin.rejected}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-amber-500 font-semibold">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>{t.admin.pending}</span>
                        </span>
                      )}
                    </td>
                    <td className={`py-3 px-4 text-xs ${mutedText}`}>
                      {item.reviewed_by ? `${item.reviewed_by}${item.review_note ? ` · ${item.review_note}` : ''}` : item.review_note || '—'}
                    </td>
                    <td className="py-3 pl-4 text-right">
                      {item.status === 'pending' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => submitReview(item.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#08D9C0] text-black font-bold text-xs hover:bg-[#07c5ae] transition disabled:opacity-50"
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
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition disabled:opacity-50 ${
                              dark ? 'border-[#202829] text-red-400 hover:border-red-500/50' : 'border-slate-200 text-red-600 hover:border-red-300'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{t.admin.reject}</span>
                          </button>
                        </div>
                      ) : (
                        <span className={`text-xs font-mono ${mutedText}`}>
                          {item.reviewed_at ? item.reviewed_at.slice(0, 10) : 'Completed'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
                onClick={() => submitReview(rejectingItem.id, 'reject', rejectNote || 'Reference not verified')}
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
