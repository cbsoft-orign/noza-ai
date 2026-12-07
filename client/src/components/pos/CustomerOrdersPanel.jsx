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
        approve: 'Emeza stock',
        approving: 'Emeza stock kugira ngo wishyure',
        awaitingPayment: 'Gutegereza ko umukiriya yishyura',
        paymentPending: 'Ubusabe bwo kwishyura bwoherejwe',
        paymentReceived: 'Ubwishyu bwemejwe na PawaPay',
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
        approve: 'Approve stock',
        approving: 'Approve stock to enable payment',
        awaitingPayment: 'Waiting for customer payment',
        paymentPending: 'Payment request sent',
        paymentReceived: 'PawaPay payment verified',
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
  const panelClass = `rounded-2xl border shadow-sm ${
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

  const handleAction = async (orderId, action) => {
    setBusyOrderId(orderId);
    setError('');
    let actionSucceeded = false;
    try {
      const response = await fetch(apiUrl('/api/customer-orders'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ order_id: orderId, action }),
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
          <div>
            <h3 className={`font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{t.title}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{t.subtitle}</p>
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
        {error && <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-sm font-medium text-rose-500">{error}</p>}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500">
            <LoaderCircle className="h-4 w-4 animate-spin" /> {isKinyarwanda ? 'Birimo gufunguka...' : 'Loading requests...'}
          </div>
        ) : orders.length === 0 ? (
          <p className="py-5 text-center text-sm text-slate-500">{t.empty}</p>
        ) : orders.map((order) => {
          const items = Array.isArray(order.items) ? order.items : [];
          const isMobile = order.payment_method !== 'cash';
          const needsApproval = isMobile && order.status === 'pending';
          const canConfirm = (!isMobile && order.status === 'pending') || order.status === 'payment_received';
          const canReject = ['pending', 'awaiting_payment'].includes(order.status) &&
            !['pending', 'paid'].includes(order.payment_status);
          const paymentLabel = order.payment_method === 'mtn_momo'
            ? t.momo
            : order.payment_method === 'airtel_money'
              ? t.airtel
              : t.cash;
          return (
            <article key={order.id} className={`rounded-xl border p-4 ${dark ? 'border-[#202829] bg-[#07090A]' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className={`font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                    {order.customer_name || t.unnamed}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(order.created_at).toLocaleString()}
                  </p>
                </div>
                <p className="text-right text-xs text-slate-500">
                  {t.total}<br /><strong className={dark ? 'text-white' : 'text-slate-900'}>RWF {Number(order.total_amount).toLocaleString()}</strong>
                </p>
              </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2.5 py-1 font-bold ${dark ? 'bg-[#087E73]/20 text-[#08D9C0]' : 'bg-emerald-50 text-emerald-700'}`}>{paymentLabel}</span>
                  {order.status === 'awaiting_payment' && <span className="text-amber-600">{t.awaitingPayment}</span>}
                  {order.status === 'payment_pending' && <span className="text-amber-600">{t.paymentPending}</span>}
                  {order.status === 'payment_received' && <span className="font-bold text-emerald-600">{t.paymentReceived}</span>}
                </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {items.map((item) => (
                  <li key={item.product_id} className="flex justify-between gap-3">
                    <span className="truncate">{item.name} · {formatUnitAmount(Number(item.quantity), item.unit)}</span>
                    <span className="shrink-0 text-slate-500">RWF {Number(item.line_total).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
              {order.note && <p className="mt-3 rounded-lg bg-black/5 p-2.5 text-xs text-slate-500">{order.note}</p>}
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
                {needsApproval && (
                  <button
                    type="button"
                    onClick={() => handleAction(order.id, 'approve')}
                    disabled={busyOrderId === order.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#08D9C0] px-3.5 py-2 text-xs font-extrabold text-black hover:opacity-90 disabled:opacity-50"
                  >
                    {busyOrderId === order.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    {t.approve}
                  </button>
                )}
                {canConfirm && (
                <button
                  type="button"
                  onClick={() => handleAction(order.id, 'confirm')}
                  disabled={busyOrderId === order.id}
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
