import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Check,
  X,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  Download,
  Plus,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import { adminFetch, downloadCsvFile } from '../../context/adminApi';

export default function AdminPayments() {
  const { dark, t } = useOutletContext();
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'plans'
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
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
  const [deletingItem, setDeletingItem] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Manual payment creation state
  const [shopsList, setShopsList] = useState([]);
  const [recordOpen, setRecordOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordForm, setRecordForm] = useState({
    shopId: '',
    type: '200_daily',
    amount: 200,
    momoRef: '',
    status: 'paid',
    note: '',
  });

  // Payment plans config state
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [savingPlanId, setSavingPlanId] = useState('');
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [createPlanOpen, setCreatePlanOpen] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState(null);
  const [createPlanForm, setCreatePlanForm] = useState({
    name: '',
    description: '',
    priceRwf: 0,
    credits: 0,
    durationDays: 30,
    productLimit: '',
    workerLimit: '',
    workerPerformanceEnabled: false,
    featuresText: '',
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('status', statusFilter);
      if (debouncedQuery) params.set('q', debouncedQuery);
      const { res, data: payload } = await adminFetch(`/api/admin/payments?${params.toString()}`);
      if (res.ok && payload?.ok) {
        setData(payload);
      } else if (res.status !== 401) {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to load payment records.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Unable to load payment records.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedQuery]);

  const loadPlans = useCallback(async () => {
    setLoadingPlans(true);
    try {
      const { res, data: payload } = await adminFetch('/api/admin/plans');
      if (res.ok && payload?.ok) {
        setPlans(
          (payload.plans ?? []).map((p) => ({
            ...p,
            featuresText: Array.isArray(p.features) ? p.features.join('\n') : '',
          }))
        );
      }
    } catch {
      // Non-fatal if plans load fails transiently
    } finally {
      setLoadingPlans(false);
    }
  }, []);

  const loadShopsForModal = useCallback(async () => {
    try {
      const { res, data: payload } = await adminFetch('/api/admin/shops');
      if (res.ok && payload?.ok) {
        const items = payload.items ?? [];
        setShopsList(items);
        setRecordForm((prev) => ({
          ...prev,
          shopId: prev.shopId || items[0]?.id || '',
        }));
      }
    } catch {
      // Ignore modal preload failure
    }
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const openRecordModal = () => {
    setFeedback(null);
    const purchasablePlans = plans.filter((p) => p.id !== 'free' && Number(p.priceRwf) > 0);
    const defaultPlan = purchasablePlans.find((p) => p.id === 'daily') ?? purchasablePlans[0] ?? plans.find((p) => p.id !== 'free');
    setRecordForm({
      shopId: shopsList[0]?.id || '',
      type: defaultPlan ? (defaultPlan.paymentType || defaultPlan.id) : '200_daily',
      amount: defaultPlan?.priceRwf ?? 200,
      momoRef: `MOMO-${Math.floor(100000 + Math.random() * 900000)}`,
      status: 'paid',
      note: '',
    });
    loadShopsForModal();
    setRecordOpen(true);
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    setRecording(true);
    setFeedback(null);
    try {
      const { res, data: payload } = await adminFetch('/api/admin/payments', {
        method: 'POST',
        body: JSON.stringify({
          shopId: recordForm.shopId,
          type: recordForm.type,
          amount: Number(recordForm.amount),
          momoRef: recordForm.momoRef,
          status: recordForm.status,
          note: recordForm.note || undefined,
        }),
      });
      if (res.ok && payload?.ok) {
        setRecordOpen(false);
        setFeedback({
          type: 'success',
          text:
            recordForm.status === 'paid'
              ? 'Payment recorded and shop subscription activated.'
              : 'Pending MoMo payment recorded.',
        });
        window.dispatchEvent(new CustomEvent('noza:admin-payments-updated'));
        await loadPayments();
      } else {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to record payment.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while recording payment.' });
    } finally {
      setRecording(false);
    }
  };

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
        window.dispatchEvent(new CustomEvent('noza:admin-payments-updated'));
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

  const handleDeletePayment = async () => {
    if (!deletingItem) return;
    setBusyId(deletingItem.id);
    setFeedback(null);
    try {
      const { res, data: resp } = await adminFetch(`/api/admin/payments/${deletingItem.id}`, {
        method: 'DELETE',
      });
      if (res.ok && resp?.ok) {
        setFeedback({ type: 'success', text: `Payment ${deletingItem.momo_ref} deleted.` });
        setDeletingItem(null);
        window.dispatchEvent(new CustomEvent('noza:admin-payments-updated'));
        await loadPayments();
      } else {
        setFeedback({ type: 'error', text: resp?.message || 'Unable to delete payment.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while deleting payment.' });
    } finally {
      setBusyId('');
    }
  };

  const updatePlanDraft = (planId, patch) => {
    setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, ...patch } : p)));
  };

  const handleSavePlan = async (plan) => {
    setSavingPlanId(plan.id);
    setFeedback(null);
    try {
      const features = String(plan.featuresText ?? '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const { res, data: payload } = await adminFetch(`/api/admin/plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: plan.name,
          description: plan.description,
          priceRwf: plan.id === 'free' ? 0 : Number(plan.priceRwf),
          credits: Number(plan.credits),
          durationDays: plan.id === 'free' ? 0 : Number(plan.durationDays),
          productLimit:
            plan.productLimit === '' || plan.productLimit === null
              ? null
              : Number(plan.productLimit),
          workerLimit:
            plan.workerLimit === '' || plan.workerLimit === null || plan.workerLimit === undefined
              ? null
              : Number(plan.workerLimit),
          workerPerformanceEnabled: Boolean(plan.workerPerformanceEnabled),
          active: plan.id === 'free' ? true : Boolean(plan.active),
          features: features.length > 0 ? features : undefined,
        }),
      });
      if (res.ok && payload?.ok) {
        setFeedback({ type: 'success', text: `Plan "${payload.plan.name}" updated.` });
        await loadPlans();
      } else {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to update plan.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while saving plan.' });
    } finally {
      setSavingPlanId('');
    }
  };

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    setCreatingPlan(true);
    setFeedback(null);
    try {
      const features = createPlanForm.featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const { res, data: payload } = await adminFetch('/api/admin/plans', {
        method: 'POST',
        body: JSON.stringify({
          name: createPlanForm.name,
          description: createPlanForm.description,
          priceRwf: Number(createPlanForm.priceRwf),
          credits: Number(createPlanForm.credits),
          durationDays: Number(createPlanForm.durationDays),
          productLimit: createPlanForm.productLimit === '' ? null : Number(createPlanForm.productLimit),
          workerLimit: createPlanForm.workerLimit === '' ? null : Number(createPlanForm.workerLimit),
          workerPerformanceEnabled: Boolean(createPlanForm.workerPerformanceEnabled),
          active: true,
          features,
        }),
      });
      if (res.ok && payload?.ok) {
        setCreatePlanOpen(false);
        setCreatePlanForm({
          name: '',
          description: '',
          priceRwf: 0,
          credits: 0,
          durationDays: 30,
          productLimit: '',
          workerLimit: '',
          workerPerformanceEnabled: false,
          featuresText: '',
        });
        setFeedback({ type: 'success', text: `Plan "${payload.plan.name}" created.` });
        await loadPlans();
      } else {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to create plan.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while creating plan.' });
    } finally {
      setCreatingPlan(false);
    }
  };

  const handleDeletePlan = async () => {
    if (!deletingPlan) return;
    setSavingPlanId(deletingPlan.id);
    setFeedback(null);
    try {
      const { res, data: payload } = await adminFetch(`/api/admin/plans/${deletingPlan.id}`, {
        method: 'DELETE',
      });
      if (res.ok && payload?.ok) {
        setDeletingPlan(null);
        setFeedback({ type: 'success', text: `Plan "${deletingPlan.name}" deleted.` });
        await loadPlans();
      } else {
        setFeedback({ type: 'error', text: payload?.message || 'Unable to delete plan.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while deleting plan.' });
    } finally {
      setSavingPlanId('');
    }
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `noza-plan-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Payment ID', 'Submitted At', 'Shop Name', 'Phone', 'Village', 'MoMo Ref', 'Plan Type', 'Amount (RWF)', 'Status', 'Reviewed By', 'Review Note'],
      (data.items || []).map((item) => [
        item.id,
        item.created_at || '',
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
            Verify MoMo submissions, record manual payments, and configure subscription plan pricing & credits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {activeTab === 'queue' && (
            <>
              <button
                type="button"
                onClick={openRecordModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record Payment</span>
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
            </>
          )}
          {activeTab === 'plans' && (
            <button
              type="button"
              onClick={() => setCreatePlanOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Plan</span>
            </button>
          )}
          <button
            type="button"
            onClick={activeTab === 'queue' ? loadPayments : loadPlans}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${(activeTab === 'queue' ? loading : loadingPlans) ? 'animate-spin' : ''}`} />
            <span>{t.admin.refresh}</span>
          </button>
        </div>
      </div>

      {/* Section Switcher */}
      <div className={`inline-flex items-center p-1 rounded-xl border ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-slate-100 border-slate-200'}`}>
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
            activeTab === 'queue'
              ? dark
                ? 'bg-[#08D9C0] text-black'
                : 'bg-white text-slate-900 shadow-sm'
              : dark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          MoMo Verification Queue
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition ${
            activeTab === 'plans'
              ? dark
                ? 'bg-[#08D9C0] text-black'
                : 'bg-white text-slate-900 shadow-sm'
              : dark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Payment Plans & Pricing</span>
        </button>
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

      {activeTab === 'queue' ? (
        <>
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
                      <th className="py-2.5 px-4 font-semibold">Payment Reference / Provider</th>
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
                            {item.created_at ? ` · ${item.created_at.replace('T', ' ').slice(0, 16)}` : ''}
                          </p>
                        </td>
                        <td className={`py-3 px-4 font-mono tabular-nums font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                          {item.momo_ref}
                        </td>
                        <td className={`py-3 px-4 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                          {item.plan_name ||
                            plans.find((p) => p.id === item.type || p.paymentType === item.type)?.name ||
                            (item.type === '5000_monthly' ? 'Monthly' : item.type === '200_daily' ? 'Daily' : item.type)}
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
                          {item.provider === 'pawapay'
                            ? `PawaPay${item.provider_status ? ` · ${item.provider_status}` : ''}${item.review_note ? ` · ${item.review_note}` : ''}`
                            : item.reviewed_by
                            ? `${item.reviewed_by}${item.review_note ? ` · ${item.review_note}` : ''}`
                            : item.review_note || '—'}
                        </td>
                        <td className="py-3 pl-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {item.provider === 'pawapay' ? (
                              <span className={`text-xs ${mutedText}`}>Provider-confirmed</span>
                            ) : item.status === 'pending' ? (
                              <>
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
                              </>
                            ) : (
                              <span className={`text-xs font-mono ${mutedText}`}>
                                {item.reviewed_at ? item.reviewed_at.slice(0, 10) : 'Completed'}
                              </span>
                            )}
                            {item.provider !== 'pawapay' && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => setDeletingItem(item)}
                                aria-label="Delete payment"
                                title="Delete payment record"
                                className={`p-1.5 rounded-lg border transition disabled:opacity-50 ${
                                  dark
                                    ? 'border-[#202829] text-slate-400 hover:text-red-400 hover:border-red-500/40'
                                    : 'border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-300'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Payment Plans Management Panel */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {loadingPlans ? (
            [1, 2, 3].map((i) => (
              <div key={i} className={`h-80 rounded-2xl border animate-pulse ${surfaceClass}`} />
            ))
          ) : plans.length === 0 ? (
            <div className={`col-span-full rounded-2xl border p-8 text-center text-sm ${mutedText} ${surfaceClass}`}>
              No payment plans configured.
            </div>
          ) : (
            plans.map((plan) => (
              <div key={plan.id} className={`rounded-2xl border p-5 flex flex-col justify-between space-y-4 ${surfaceClass}`}>
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#08D9C0]">
                      {plan.id} Tier
                    </span>
                    {plan.id !== 'free' && (
                      <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(plan.active)}
                          onChange={(e) => updatePlanDraft(plan.id, { active: e.target.checked })}
                          className="accent-[#08D9C0] w-4 h-4 rounded"
                        />
                        <span>{plan.active ? 'Active' : 'Disabled'}</span>
                      </label>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeletingPlan(plan)}
                    disabled={savingPlanId === plan.id}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                      dark
                        ? 'border-red-900/60 text-red-400 hover:border-red-500'
                        : 'border-red-200 text-red-600 hover:border-red-400'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete plan
                  </button>

                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Plan Name</label>
                    <input
                      type="text"
                      value={plan.name}
                      onChange={(e) => updatePlanDraft(plan.id, { name: e.target.value })}
                      className={`w-full px-3 py-2 rounded-xl border text-sm font-semibold ${
                        dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Description</label>
                    <input
                      type="text"
                      value={plan.description}
                      onChange={(e) => updatePlanDraft(plan.id, { description: e.target.value })}
                      className={`w-full px-3 py-2 rounded-xl border text-xs sm:text-sm ${
                        dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Price (RWF)</label>
                      <input
                        type="number"
                        min={0}
                        disabled={plan.id === 'free'}
                        value={plan.priceRwf}
                        onChange={(e) => updatePlanDraft(plan.id, { priceRwf: Number(e.target.value) })}
                        className={`w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums disabled:opacity-50 ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>AI Credits</label>
                      <input
                        type="number"
                        min={0}
                        value={plan.credits}
                        onChange={(e) => updatePlanDraft(plan.id, { credits: Number(e.target.value) })}
                        className={`w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Duration (Days)</label>
                      <input
                        type="number"
                        min={plan.id === 'free' ? 0 : 1}
                        disabled={plan.id === 'free'}
                        value={plan.durationDays}
                        onChange={(e) => updatePlanDraft(plan.id, { durationDays: Number(e.target.value) })}
                        className={`w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums disabled:opacity-50 ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>Product Limit</label>
                      <input
                        type="number"
                        min={1}
                        placeholder="Unlimited"
                        value={plan.productLimit ?? ''}
                        onChange={(e) =>
                          updatePlanDraft(plan.id, {
                            productLimit: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                    <div className="col-span-2">
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        Worker Limit (blank = Unlimited, 0 = None)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Unlimited"
                        value={plan.workerLimit ?? ''}
                        onChange={(e) =>
                          updatePlanDraft(plan.id, {
                            workerLimit: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-sm font-mono tabular-nums ${
                          dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                  </div>

                  <label
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${
                      plan.workerPerformanceEnabled
                        ? dark
                          ? 'bg-[#08D9C0]/10 border-[#08D9C0]/40'
                          : 'bg-teal-50 border-teal-200'
                        : dark
                        ? 'bg-[#07090A] border-[#202829]'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(plan.workerPerformanceEnabled)}
                      onChange={(e) => updatePlanDraft(plan.id, { workerPerformanceEnabled: e.target.checked })}
                      className="mt-0.5 accent-[#08D9C0] w-4 h-4 rounded shrink-0"
                    />
                    <span className="min-w-0">
                      <span className={`block text-xs font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                        Worker Performance Reports
                      </span>
                      <span className={`block text-[11px] mt-0.5 ${mutedText}`}>
                        Allow owners on this plan to view worker sales leaderboards &amp; top performer stats.
                      </span>
                    </span>
                  </label>

                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                      Features (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={plan.featuresText ?? ''}
                      onChange={(e) => updatePlanDraft(plan.id, { featuresText: e.target.value })}
                      className={`w-full px-3 py-2 rounded-xl border text-xs leading-relaxed ${
                        dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingPlanId === plan.id}
                  onClick={() => handleSavePlan(plan)}
                  className="w-full py-2.5 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition disabled:opacity-50"
                >
                  {savingPlanId === plan.id ? 'Saving...' : 'Save Plan Configuration'}
                </button>
              </div>
            ))
          )}
        </div>
      )}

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

      {/* Record Manual Payment Modal */}
      {recordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleRecordPayment}
            className={`w-full max-w-md rounded-2xl border p-6 space-y-4 ${surfaceClass}`}
          >
            <div className="flex items-center justify-between">
              <h3 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                Record MoMo Payment
              </h3>
              <button
                type="button"
                onClick={() => setRecordOpen(false)}
                className={`p-1.5 rounded-lg border ${dark ? 'border-[#202829] text-slate-400' : 'border-slate-200 text-slate-500'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Shop</label>
                <select
                  required
                  value={recordForm.shopId}
                  onChange={(e) => setRecordForm((f) => ({ ...f, shopId: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  {shopsList.map((shop) => (
                    <option key={shop.id} value={shop.id}>
                      {shop.name} ({shop.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Plan Tier</label>
                  <select
                    value={recordForm.type}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      const matchPlan = plans.find(
                        (p) => (p.paymentType || p.id) === nextType || p.id === nextType
                      );
                      setRecordForm((f) => ({
                        ...f,
                        type: nextType,
                        amount: matchPlan?.priceRwf ?? (nextType === '5000_monthly' ? 5000 : 200),
                      }));
                    }}
                    className={`w-full px-3 py-2 rounded-xl border text-sm ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  >
                    {(plans.filter((p) => p.id !== 'free').length > 0
                      ? plans.filter((p) => p.id !== 'free')
                      : [
                          { id: 'daily', paymentType: '200_daily', name: 'Daily Plan', priceRwf: 200 },
                          { id: 'monthly', paymentType: '5000_monthly', name: 'Monthly Plan', priceRwf: 5000 },
                        ]
                    ).map((plan) => {
                      const optionValue = plan.paymentType || plan.id;
                      return (
                        <option key={plan.id} value={optionValue}>
                          {plan.name} ({Number(plan.priceRwf).toLocaleString()} RWF)
                          {plan.active === false ? ' [Disabled]' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Amount (RWF)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={recordForm.amount}
                    onChange={(e) => setRecordForm((f) => ({ ...f, amount: Number(e.target.value) }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm font-mono ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>MoMo Reference</label>
                  <input
                    type="text"
                    required
                    value={recordForm.momoRef}
                    onChange={(e) => setRecordForm((f) => ({ ...f, momoRef: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm font-mono ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Initial Status</label>
                  <select
                    value={recordForm.status}
                    onChange={(e) => setRecordForm((f) => ({ ...f, status: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  >
                    <option value="paid">Approved (Paid)</option>
                    <option value="pending">Pending Verification</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Note (optional)</label>
                <input
                  type="text"
                  value={recordForm.note}
                  onChange={(e) => setRecordForm((f) => ({ ...f, note: e.target.value }))}
                  placeholder="Manual reconciliation reference"
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRecordOpen(false)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
                  dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'
                }`}
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={recording || !recordForm.shopId}
                className="px-4 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition disabled:opacity-50"
              >
                {recording ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Payment Plan Modal */}
      {createPlanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreatePlan}
            className={`w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border p-6 space-y-4 ${surfaceClass}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>Add Payment Plan</h3>
                <p className={`text-xs mt-1 ${mutedText}`}>This creates an admin-managed plan entry.</p>
              </div>
              <button
                type="button"
                onClick={() => setCreatePlanOpen(false)}
                className={`p-1.5 rounded-lg border ${dark ? 'border-[#202829] text-slate-400' : 'border-slate-200 text-slate-500'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Plan Name</label>
                <input
                  required
                  maxLength={80}
                  value={createPlanForm.name}
                  onChange={(e) => setCreatePlanForm((form) => ({ ...form, name: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Description</label>
                <textarea
                  required
                  maxLength={240}
                  rows={2}
                  value={createPlanForm.description}
                  onChange={(e) => setCreatePlanForm((form) => ({ ...form, description: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Price (RWF)</label>
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    required
                    value={createPlanForm.priceRwf}
                    onChange={(e) => setCreatePlanForm((form) => ({ ...form, priceRwf: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>AI Credits</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    required
                    value={createPlanForm.credits}
                    onChange={(e) => setCreatePlanForm((form) => ({ ...form, credits: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Duration (Days)</label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    required
                    value={createPlanForm.durationDays}
                    onChange={(e) => setCreatePlanForm((form) => ({ ...form, durationDays: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Product Limit</label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    placeholder="Unlimited"
                    value={createPlanForm.productLimit}
                    onChange={(e) => setCreatePlanForm((form) => ({ ...form, productLimit: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>
                    Worker Limit (blank = Unlimited, 0 = None)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    placeholder="Unlimited"
                    value={createPlanForm.workerLimit}
                    onChange={(e) => setCreatePlanForm((form) => ({ ...form, workerLimit: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                  />
                </div>
                <label
                  className={`flex items-center gap-2.5 rounded-xl border p-3 cursor-pointer mt-2 sm:mt-4 ${
                    dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(createPlanForm.workerPerformanceEnabled)}
                    onChange={(e) =>
                      setCreatePlanForm((form) => ({ ...form, workerPerformanceEnabled: e.target.checked }))
                    }
                    className="accent-[#08D9C0] w-4 h-4 rounded shrink-0"
                  />
                  <span className={`text-xs font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                    Enable Worker Performance Reports
                  </span>
                </label>
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Features (one per line)</label>
                <textarea
                  required
                  rows={3}
                  value={createPlanForm.featuresText}
                  onChange={(e) => setCreatePlanForm((form) => ({ ...form, featuresText: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border text-sm ${dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreatePlanOpen(false)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold ${dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'}`}
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={creatingPlan || !createPlanForm.featuresText.trim()}
                className="px-4 py-2 rounded-xl bg-[#08D9C0] text-black text-xs font-bold hover:bg-[#07c5ae] transition disabled:opacity-50"
              >
                {creatingPlan ? 'Creating...' : 'Create Plan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Payment Plan Confirmation Modal */}
      {deletingPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 ${surfaceClass}`}>
            <div>
              <h3 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>Delete Payment Plan</h3>
              <p className={`text-xs mt-1 ${mutedText}`}>
                Delete "{deletingPlan.name}"? This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingPlan(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold ${dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'}`}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={savingPlanId === deletingPlan.id}
                onClick={handleDeletePlan}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition disabled:opacity-50"
              >
                {savingPlanId === deletingPlan.id ? 'Deleting...' : 'Delete Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Payment Confirmation Modal */}
      {deletingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 ${surfaceClass}`}>
            <div>
              <h3 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                Delete Payment Record
              </h3>
              <p className={`text-xs mt-1 ${mutedText}`}>
                Delete MoMo reference <strong className="font-mono">{deletingItem.momo_ref}</strong> ({Number(deletingItem.amount).toLocaleString()} RWF) for {deletingItem.shop_name}?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
                  dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'
                }`}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={busyId === deletingItem.id}
                onClick={handleDeletePayment}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition disabled:opacity-50"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
