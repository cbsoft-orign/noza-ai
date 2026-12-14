import { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, LoaderCircle, RefreshCw, X } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { apiUrl } from '../../api';
import { formatUnitAmount } from '../../data/productUnits';

export default function CustomerOrdersPanel() {
  const { lang, theme, refreshShopData } = useApp();
  const dark = theme === 'dark';
  const isKinyarwanda = lang === 'rw';
  const [orders, setOrders] = useState([]);
  const [paymentSelections, setPaymentSelections] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState('');
  const [error, setError] = useState('');
  const t = isKinyarwanda
    ? {
        title: 'Ubusabe bw’abakiriya',
        subtitle: 'Emeza ibicuruzwa bibitswe na QR kugira ngo urangize igurisha.',
        refresh: 'Ongera urebe',
        empty: 'Nta busabe bushya buhari.',
        confirm: 'Emeza igurisha',
        awaitingPayment: 'Gutegereza ko umukiriya yishyura',
        paymentPending: 'Ubusabe bwo kwishyura bwoherejwe',
        paymentReceived: 'Ubwishyu bwemejwe na PawaPay',
        paymentNotRecorded: 'Ntibirandikwa',
        cash: 'Amafaranga',
        momo: 'MTN MoMo',
        airtel: 'Airtel Money',
        reject: 'Hakana',
        total: 'Igiteranyo',
        unnamed: 'Umukiriya',
        actionRefreshFailed: 'Igikorwa cyakozwe, ariko urutonde ntirwavuguruwe. Kanda kongera kureba.',
        refreshInventoryFailed: 'Igurisha ryemejwe, ariko stock ntiyavuguruwe kuri iyi paji. Ongera uyifungure.',
        failed: 'Ntibyashobotse kuvugurura ubusabe.',
        confirmed: 'Iri gurisha ntiryemejwe.',
        confirmError: 'Ntibyashobotse kwemeza iri gurisha.',
        rejectError: 'Ntibyashobotse guhakana ubu busabe.',
      }
    : {
        title: 'QR order requests',
        subtitle: 'Review stock and confirm customer requests to record each sale.',
        refresh: 'Refresh',
        empty: 'No pending customer requests.',
        confirm: 'Confirm sale',
        awaitingPayment: 'Waiting for customer payment',
        paymentPending: 'Payment request sent',
        paymentReceived: 'PawaPay payment verified',
        paymentNotRecorded: 'Not recorded yet',
        cash: 'Cash',
        momo: 'MTN MoMo',
        airtel: 'Airtel Money',
        reject: 'Reject',
        total: 'Estimated total',
        unnamed: 'Customer',
        actionRefreshFailed: 'Action completed, but the order list did not refresh. Use Refresh to reload it.',
        refreshInventoryFailed: 'Sale confirmed, but the inventory view did not refresh. Reload this page to update stock.',
        failed: 'Could not refresh customer orders.',
        confirmed: 'Order was not confirmed.',
        confirmError: 'Could not confirm this sale.',
        rejectError: 'Could not reject this request.',
      };
  const panelClass = `rounded-xl border ${
    dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
  }`;

  const loadOrders = useCallback(async () => {
    const response = await fetch(apiUrl('/api/customer-orders'), { credentials: 'include', cache: 'no-store' });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || t.failed);
    setOrders(data.items);
    setError('');
  }, [t.failed]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        await loadOrders();
      } catch (loadError) {
        if (active) setError(loadError.message || t.failed);
      } finally {
        if (active) setLoading(false);
      }
    };
    refresh();
    const intervalId = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [loadOrders, t.failed]);

  const handleAction = async (orderId, action, paymentMethod) => {
    setBusyOrderId(orderId);
    setError('');
    let actionSucceeded = false;
    try {
      const response = await fetch(apiUrl('/api/customer-orders'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ order_id: orderId, action, payment_method: paymentMethod }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        if (['approve', 'confirm'].includes(action) && response.status === 409) throw new Error(data.message || t.confirmed);
        throw new Error(data.message || (action === 'reject' ? t.rejectError : t.confirmError));
      }
      actionSucceeded = true;
      await loadOrders();
      if (action === 'confirm') {
        try {
          await refreshShopData();
        } catch (refreshError) {
          console.error('Shop inventory refresh failed after customer order confirmation', refreshError);
          setError(t.refreshInventoryFailed);
        }
      }
    } catch (actionError) {
      setError(actionSucceeded
        ? t.actionRefreshFailed
        : actionError.message || (action === 'reject' ? t.rejectError : t.confirmError));
      if (!actionSucceeded) {
        try {
          await loadOrders();
        } catch (loadError) {
          console.error('Customer order refresh failed after action error', loadError);
        }
      }
    } finally {
      setBusyOrderId('');
    }
  };

  return (
    <section className={`${panelClass} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/10 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#087E73]/15 text-[#08D9C0]">
            <Clock3 className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 className={`font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{t.title}</h3>
            <p className={`mt-0.5 text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>{t.subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => loadOrders().catch((loadError) => setError(loadError.message || t.failed))}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/20 px-3 py-2 text-xs font-semibold text-[#08D9C0] hover:bg-[#08D9C0]/10"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {t.refresh}
        </button>
      </div>

      <div className="space-y-3 p-4 sm:p-6">
        {error && <p role="alert" className={`rounded-lg bg-rose-500/10 p-3 text-sm font-medium ${dark ? 'text-rose-300' : 'text-rose-600'}`}>{error}</p>}
        {loading ? (
          <div className={`flex items-center justify-center gap-2 py-6 text-sm ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            <LoaderCircle className="h-4 w-4 animate-spin" /> {isKinyarwanda ? 'Birimo gufunguka...' : 'Loading requests...'}
          </div>
        ) : orders.length === 0 ? (
          <p className={`py-5 text-center text-sm ${dark ? 'text-slate-400' : 'text-slate-500'}`}>{t.empty}</p>
        ) : orders.map((order) => {
          const items = Array.isArray(order.items) ? order.items : [];
          const canChoosePayment = ['pending', 'awaiting_payment', 'payment_pending'].includes(order.status);
          const canConfirm = canChoosePayment || order.status === 'payment_received';
          const canReject = ['pending', 'awaiting_payment'].includes(order.status) &&
            !['pending', 'paid'].includes(order.payment_status);
          const recordedMethod = canChoosePayment ? paymentSelections[order.id] : order.payment_method;
          const paymentLabel = !recordedMethod
            ? t.paymentNotRecorded
            : recordedMethod === 'mtn_momo'
            ? t.momo
            : recordedMethod === 'airtel_money'
              ? t.airtel
              : t.cash;
          return (
            <article key={order.id} className={`rounded-lg border p-4 ${dark ? 'border-[#202829] bg-[#07090A]' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`break-words font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                    {order.customer_name || t.unnamed}
                  </p>
                  <p className={`mt-1 text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {new Date(order.created_at).toLocaleString()}
                  </p>
                </div>
                <p className={`text-right text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.total}<br /><strong className={dark ? 'text-white' : 'text-slate-900'}>RWF {Number(order.total_amount).toLocaleString()}</strong>
                </p>
              </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2.5 py-1 font-bold ${dark ? 'bg-[#087E73]/20 text-[#08D9C0]' : 'bg-emerald-50 text-emerald-700'}`}>{paymentLabel}</span>
                  {order.status === 'awaiting_payment' && <span className={dark ? 'text-amber-300' : 'text-amber-700'}>{t.awaitingPayment}</span>}
                  {order.status === 'payment_pending' && <span className={dark ? 'text-amber-300' : 'text-amber-700'}>{t.paymentPending}</span>}
                  {order.status === 'payment_received' && <span className={`font-bold ${dark ? 'text-emerald-300' : 'text-emerald-700'}`}>{t.paymentReceived}</span>}
                </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {items.map((item) => (
                  <li key={item.product_id} className="flex min-w-0 justify-between gap-3">
                    <span className="min-w-0 flex-1 truncate">{item.name} · {formatUnitAmount(Number(item.quantity), item.unit)}</span>
                    <span className={`shrink-0 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>RWF {Number(item.line_total).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
              {order.note && <p className={`mt-3 break-words rounded-lg bg-black/5 p-2.5 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{order.note}</p>}
              {canChoosePayment && (
                <label className="mt-4 block">
                  <span className={`mb-1.5 block text-xs font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {isKinyarwanda ? 'Uburyo umukiriya yakoresheje yishyura' : 'Payment received by'}
                  </span>
                  <select
                    value={paymentSelections[order.id] || ''}
                    onChange={(event) => setPaymentSelections((current) => ({
                      ...current,
                      [order.id]: event.target.value,
                    }))}
                    className={`w-full rounded-lg border px-3 py-2 text-sm ${
                      dark ? 'border-[#202829] bg-[#101516] text-white' : 'border-slate-200 bg-white text-slate-900'
                    }`}
                  >
                    <option value="">{isKinyarwanda ? 'Hitamo uburyo bwo kwishyura' : 'Select payment method'}</option>
                    <option value="cash">{t.cash}</option>
                    <option value="mtn_momo">{t.momo}</option>
                    <option value="airtel_money">{t.airtel}</option>
                  </select>
                </label>
              )}
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                {canReject && (
                <button
                  type="button"
                  onClick={() => handleAction(order.id, 'reject')}
                  disabled={busyOrderId === order.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" /> {t.reject}
                </button>
                )}
                {canConfirm && (
                <button
                  type="button"
                  onClick={() => handleAction(
                    order.id,
                    'confirm',
                    canChoosePayment ? paymentSelections[order.id] : order.payment_method,
                  )}
                  disabled={busyOrderId === order.id || (canChoosePayment && !paymentSelections[order.id])}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#08D9C0] px-3.5 py-2 text-xs font-extrabold text-black hover:opacity-90 disabled:opacity-50"
                >
                  {busyOrderId === order.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  {t.confirm}
                </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
