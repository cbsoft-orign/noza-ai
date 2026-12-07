import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Download, LoaderCircle, MapPin, Package, Send, ShoppingBag } from 'lucide-react';
import { useApp } from '../context/useApp';
import { apiUrl } from '../api';
import { discreteProductUnits, formatUnitAmount, formatUnitLabel } from '../data/productUnits';

const EMPTY_PRODUCTS = [];

export default function CustomerShop() {
  const { shopId } = useParams();
  const { lang, theme } = useApp();
  const dark = theme === 'dark';
  const isKinyarwanda = lang === 'rw';
  const [catalog, setCatalog] = useState({ shopId: '', shop: null, products: [], loading: true, error: '' });
  const [cart, setCart] = useState({});
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [payerPhone, setPayerPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [startingPayment, setStartingPayment] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [orderAccessToken, setOrderAccessToken] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const [providerStatus, setProviderStatus] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [receiptError, setReceiptError] = useState('');
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const loading = catalog.shopId !== shopId || catalog.loading;
  const shop = catalog.shopId === shopId ? catalog.shop : null;
  const products = catalog.shopId === shopId ? catalog.products : EMPTY_PRODUCTS;

  useEffect(() => {
    let active = true;
    fetch(apiUrl(`/api/public-shop/${encodeURIComponent(shopId)}`), { cache: 'no-store', credentials: 'omit' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.message || 'Could not load this shop.');
        if (active) {
          setCatalog({ shopId, shop: data.shop, products: data.products, loading: false, error: '' });
        }
      })
      .catch((loadError) => {
        if (active) {
          setCatalog({ shopId, shop: null, products: [], loading: false, error: loadError.message || 'Could not load this shop.' });
        }
      });
    return () => {
      active = false;
    };
  }, [shopId]);

  useEffect(() => {
    setOrderAccessToken('');
    setOrderStatus('');
    setProviderStatus('');
    setInvoice(null);
    setReceiptError('');
    if (!shopId) return;

    try {
      const savedToken = sessionStorage.getItem(`noza:customer-order:${shopId}`);
      if (savedToken) {
        setOrderAccessToken(savedToken);
        setSubmitted(true);
      }
    } catch {
      setReceiptError('Order tracking is only available while this page remains open.');
    }
  }, [shopId]);

  useEffect(() => {
    if (!orderAccessToken) return undefined;
    let active = true;
    let timer;
    const checkOrder = async () => {
      try {
        const response = await fetch(apiUrl('/api/customer-orders/receipt'), {
          headers: { Authorization: `Bearer ${orderAccessToken}` },
          cache: 'no-store',
          credentials: 'omit',
        });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.message || 'Could not load order status.');
        if (!active) return;
        setReceiptError('');
        setOrderStatus(data.status);
        setProviderStatus(data.provider_status || '');
        if (data.status === 'confirmed') setInvoice(data.invoice);
        if (['pending', 'awaiting_payment', 'payment_pending', 'payment_received'].includes(data.status)) {
          timer = setTimeout(checkOrder, 5000);
        }
      } catch (error) {
        if (!active) return;
        setReceiptError(error.message || 'Could not load order status.');
        timer = setTimeout(checkOrder, 8000);
      }
    };
    checkOrder();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [orderAccessToken]);

  const selectedItems = useMemo(
    () => products
      .filter((product) => Number(cart[product.id]) > 0)
      .map((product) => ({ product, quantity: Number(cart[product.id]) })),
    [cart, products]
  );
  const total = selectedItems.reduce(
    (sum, { product, quantity }) => sum + Number(product.selling_price) * quantity,
    0
  );
  const text = isKinyarwanda
    ? {
        loading: 'Turimo gufungura iduka...',
        unavailable: 'Iri duka ntiriboneka.',
        catalog: 'Ibicuruzwa biri mu bubiko',
        available: 'Bihari',
        outOfStock: 'Byashize',
        quantity: 'Ingano',
        name: 'Izina ryawe (si ngombwa)',
        note: 'Andika ubutumwa (si ngombwa)',
        summary: 'Ibyo wahisemo',
        total: 'Igiteranyo',
        submit: 'Ohereza ubusabe',
        submitting: 'Birimo koherezwa...',
        empty: 'Hitamo nibura igicuruzwa kimwe kugira ngo ukomeze.',
        successTitle: 'Ubusabe bwawe bwoherejwe',
        successBody: 'Umukozi w’iduka azemeza ko ibicuruzwa bihari mbere yo kurangiza kugurisha.',
        secure: 'Nta konti cyangwa kwishyura bisabwa. Igurisha rirangira umukozi amaze kubyemeza.',
        pending: 'Tegereza umukozi w’iduka abyemeze.',
        rejected: 'Iduka ntiryashoboye kwemeza ubu busabe. Ongera ugenzure ibicuruzwa n’ububiko.',
        confirmed: 'Iduka ryemeje igurisha.',
        invoice: 'Inyemezabuguzi',
        downloadInvoice: 'Kuramo inyemezabuguzi (PDF)',
        downloadingInvoice: 'Inyemezabuguzi irategurwa...',
        invoiceError: 'Ntibyashobotse gutegura inyemezabuguzi. Ongera ugerageze.',
        cash: 'Amafaranga',
        momo: 'MTN MoMo',
        airtel: 'Airtel Money',
        phone: 'Nomero ya telefoni yo kwishyura',
        choosePayment: 'Uburyo bwo kwishyura',
        paymentWaiting: 'Emeza ubusabe bwo kwishyura kuri telefoni yawe.',
        paymentChecking: 'Turimo kugenzura niba ubusabe bwo kwishyura bwoherejwe. Komeza kuri uru rupapuro.',
        paymentFailed: 'Uburyo bwo kwishyura kuri telefoni ntibwashoboye kwishyura. Ongera ugenzure konti ya mobile money ugerageze nanone, cyangwa ubaze iduka.',
        retryPayment: 'Ongera ugerageze kwishyura',
        paymentReceived: 'Kwishyura kwemejwe. Tegereza umukozi urangize igurisha.',
        pay: 'Ishyura ubu',
        approvePayment: 'Emeza ubwishyu',
        paymentError: 'Ntibyashobotse gutangira kwishyura.',
        stockApproved: 'Ibicuruzwa byemejwe. Komeza wishyure.',
      }
    : {
        loading: 'Loading shop...',
        unavailable: 'This shop is unavailable.',
        catalog: 'Available products',
        available: 'available',
        outOfStock: 'Out of stock',
        quantity: 'Quantity',
        name: 'Your name (optional)',
        note: 'Add a note (optional)',
        summary: 'Your selection',
        total: 'Estimated total',
        submit: 'Send order request',
        submitting: 'Sending request...',
        empty: 'Choose at least one product to continue.',
        successTitle: 'Request sent',
        successBody: 'Shop staff will check availability and confirm your order before the sale is completed.',
        secure: 'No account or payment is required. The sale is only recorded after shop staff confirms it.',
        pending: 'Waiting for shop staff to confirm your order.',
        rejected: 'The shop could not confirm this request. Please check with staff about availability.',
        confirmed: 'The shop has confirmed this sale.',
        invoice: 'Your invoice',
        downloadInvoice: 'Download invoice (PDF)',
        downloadingInvoice: 'Preparing invoice...',
        invoiceError: 'Could not prepare your invoice. Please try again.',
        cash: 'Cash',
        momo: 'MTN MoMo',
        airtel: 'Airtel Money',
        phone: 'Mobile-money phone number',
        choosePayment: 'Payment method',
        paymentWaiting: 'Approve the payment request on your phone.',
        paymentChecking: 'We are checking whether PawaPay sent the request. Keep this page open; do not start another payment yet.',
        paymentFailed: 'The mobile-money provider could not process this payment. Check the wallet and try again, or contact the shop.',
        retryPayment: 'Try mobile payment again',
        paymentReceived: 'Payment verified. Waiting for shop staff to complete the sale.',
        pay: 'Pay now',
        approvePayment: 'Approve payment',
        paymentError: 'Could not start mobile-money payment.',
        stockApproved: 'Stock is approved. Continue to payment.',
      };

  const setProductQuantity = (product, value) => {
    setCart((current) => {
      const next = { ...current };
      if (value === '') {
        delete next[product.id];
      } else {
        next[product.id] = value;
      }
      return next;
    });
  };

  const submitOrder = async (event) => {
    event.preventDefault();
    if (selectedItems.length === 0) {
      setSubmitError(text.empty);
      return;
    }
    if (paymentMethod !== 'cash' && !/^(\+?250|0)?7\d{8}$/.test(payerPhone.replace(/[\s-]/g, ''))) {
      setSubmitError(text.phone);
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await fetch(apiUrl('/api/customer-orders'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          shop_id: shopId,
          customer_name: customerName,
          note,
          payment_method: paymentMethod,
          mobile_provider: paymentMethod === 'mtn_momo' ? 'MTN_MOMO_RWA' : paymentMethod === 'airtel_money' ? 'AIRTEL_RWA' : null,
          payer_phone: payerPhone,
          items: selectedItems.map(({ product, quantity }) => ({ product_id: product.id, quantity })),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.message || 'Could not send your request.');
      if (typeof data.access_token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.access_token)) {
        throw new Error('The order was submitted, but secure order tracking could not be started. Please contact the shop.');
      }
      setOrderAccessToken(data.access_token);
      setOrderStatus('pending');
      try {
        sessionStorage.setItem(`noza:customer-order:${shopId}`, data.access_token);
      } catch {
        setReceiptError('Order tracking is only available while this page remains open.');
      }
      setSubmitted(true);
      setCart({});
    } catch (submitError) {
      setSubmitError(submitError.message || 'Could not send your request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const startMobilePayment = async () => {
    setStartingPayment(true);
    setReceiptError('');
    try {
      const response = await fetch(apiUrl('/api/customer-orders/receipt'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${orderAccessToken}` },
        credentials: 'omit',
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.message || text.paymentError);
      setOrderStatus(data.status || 'payment_pending');
      setProviderStatus(data.provider_status || '');
    } catch (error) {
      setReceiptError(error.message || text.paymentError);
    } finally {
      setStartingPayment(false);
    }
  };

  const downloadInvoice = async () => {
    if (!invoice) return;
    setDownloadingInvoice(true);
    setReceiptError('');
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF();
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 18;
      const money = (amount) => `RWF ${Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
      const addTableHeading = (y) => {
        pdf.setFillColor(239, 247, 246);
        pdf.rect(margin, y - 6, pageWidth - margin * 2, 12, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(54, 75, 74);
        pdf.text('ITEM', margin + 2, y + 1);
        pdf.text('QTY', 116, y + 1, { align: 'right' });
        pdf.text('UNIT PRICE', 153, y + 1, { align: 'right' });
        pdf.text('AMOUNT', pageWidth - margin - 2, y + 1, { align: 'right' });
        pdf.setFont('helvetica', 'normal');
        return y + 12;
      };

      pdf.setFillColor(8, 126, 115);
      pdf.rect(0, 0, pageWidth, 48, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.text('NOZA  /  SALE CONFIRMED', margin, 15);
      pdf.setFontSize(23);
      pdf.text('INVOICE', margin, 31);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text(invoice.invoice_number, pageWidth - margin, 30, { align: 'right' });

      pdf.setTextColor(25, 39, 38);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.text(String(invoice.shop.name || 'Local shop'), margin, 62);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      if (invoice.shop.village) pdf.text(String(invoice.shop.village), margin, 68);
      pdf.setTextColor(90, 105, 104);
      pdf.text(`Issued ${new Date(invoice.issued_at).toLocaleString()}`, margin, 78);
      if (invoice.customer_name) pdf.text(`Customer: ${String(invoice.customer_name)}`, margin, 84);

      let y = addTableHeading(101);
      for (const item of invoice.items) {
        const nameLines = pdf.splitTextToSize(String(item.name || 'Item'), 82);
        const rowHeight = Math.max(12, nameLines.length * 5 + 5);
        if (y + rowHeight > pageHeight - 28) {
          pdf.addPage();
          y = addTableHeading(22);
        }
        pdf.setTextColor(35, 49, 48);
        pdf.setFontSize(9);
        pdf.text(nameLines, margin + 2, y);
        pdf.text(String(item.quantity), 116, y, { align: 'right' });
        pdf.text(money(item.unit_price), 153, y, { align: 'right' });
        pdf.text(money(item.line_total), pageWidth - margin - 2, y, { align: 'right' });
        y += rowHeight;
        pdf.setDrawColor(225, 233, 232);
        pdf.line(margin, y - 3, pageWidth - margin, y - 3);
      }

      if (y + 28 > pageHeight - margin) {
        pdf.addPage();
        y = 28;
      }
      pdf.setFillColor(239, 247, 246);
      pdf.roundedRect(margin, y + 2, pageWidth - margin * 2, 22, 3, 3, 'F');
      pdf.setTextColor(54, 75, 74);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.text('TOTAL', margin + 4, y + 16);
      pdf.setTextColor(8, 94, 86);
      pdf.setFontSize(13);
      pdf.text(money(invoice.total_amount), pageWidth - margin - 4, y + 17, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(110, 122, 121);
      pdf.text('Sale confirmed by shop staff. This document is not a payment receipt.', margin, pageHeight - 12);
      pdf.save(`${invoice.invoice_number}.pdf`);
    } catch (error) {
      console.error('Invoice download failed', error);
      setReceiptError(text.invoiceError);
    } finally {
      setDownloadingInvoice(false);
    }
  };

  const panelClass = `rounded-2xl border shadow-sm ${
    dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
  }`;

  return (
    <main className={`min-h-screen px-4 py-8 sm:px-6 ${dark ? 'bg-[#07090A] text-white' : 'bg-slate-50 text-slate-900'}`}>
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="rounded-3xl bg-gradient-to-br from-[#087E73] to-[#08D9C0] p-6 text-slate-950 shadow-lg sm:p-8">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-black/10 p-3"><ShoppingBag className="h-7 w-7" /></div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.18em] opacity-70">NOZA · {isKinyarwanda ? 'IDUKA' : 'SHOP'}</p>
              <h1 className="mt-1 break-words text-2xl font-extrabold sm:text-3xl">
                {loading ? text.loading : shop?.name || text.unavailable}
              </h1>
              {shop?.village && (
                <p className="mt-2 flex items-center gap-1.5 text-sm font-medium opacity-80">
                  <MapPin className="h-4 w-4" /> {shop.village}
                </p>
              )}
            </div>
          </div>
        </header>

        {loading ? (
          <div className={`${panelClass} flex items-center justify-center gap-3 p-10 text-sm text-slate-500`}>
            <LoaderCircle className="h-5 w-5 animate-spin text-[#087E73]" /> {text.loading}
          </div>
        ) : catalog.error && !shop ? (
          <div role="alert" className={`${panelClass} p-6 text-center text-sm text-rose-500`}>{catalog.error}</div>
        ) : submitted ? (
          <section className={`${panelClass} p-7 text-center sm:p-10`} role="status">
            <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
              orderStatus === 'confirmed' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-[#08D9C0]/10 text-[#087E73]'
            }`}>
              {orderStatus === 'confirmed' ? <CheckCircle2 className="h-8 w-8" /> : <LoaderCircle className="h-7 w-7 animate-spin" />}
            </div>
            <h2 className="mt-4 text-xl font-extrabold">{text.successTitle}</h2>
            <p className={`mx-auto mt-2 max-w-md text-sm leading-6 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {orderStatus === 'confirmed'
                ? text.confirmed
                : orderStatus === 'rejected'
                  ? text.rejected
                  : orderStatus === 'awaiting_payment'
                    ? ['FAILED', 'REJECTED'].includes(providerStatus)
                      ? text.paymentFailed
                      : text.stockApproved
                    : orderStatus === 'payment_pending'
                      ? ['ACCEPTED', 'DUPLICATE_IGNORED', 'PROCESSING', 'IN_RECONCILIATION'].includes(providerStatus)
                        ? text.paymentWaiting
                        : text.paymentChecking
                      : orderStatus === 'payment_received'
                        ? text.paymentReceived
                        : text.pending}
            </p>
            {orderStatus === 'confirmed' && invoice && (
              <div className={`mx-auto mt-7 max-w-lg rounded-2xl border p-5 text-left ${dark ? 'border-[#202829] bg-black/20' : 'border-slate-200 bg-slate-50'}`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#087E73]">{text.invoice}</p>
                    <p className="mt-1 truncate font-bold">{invoice.invoice_number}</p>
                    <p className="mt-1 text-xs text-slate-500">{new Date(invoice.issued_at).toLocaleString()}</p>
                  </div>
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                </div>
                <div className="mt-4 space-y-2 border-y border-slate-200/20 py-3 text-sm">
                  {invoice.items.map((item) => (
                    <div key={item.product_id} className="flex justify-between gap-4">
                      <span className="min-w-0 truncate">{item.name} × {item.quantity} {formatUnitLabel(item.unit)}</span>
                      <span className="shrink-0 font-semibold">RWF {Number(item.line_total).toLocaleString()}</span>
                    </div>
                  ))}
                  <div className="flex justify-between gap-4 pt-2 font-extrabold">
                    <span>{text.total}</span>
                    <span>RWF {Number(invoice.total_amount).toLocaleString()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadInvoice}
                  disabled={downloadingInvoice}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#087E73] to-[#08D9C0] px-4 py-3 text-sm font-extrabold text-black hover:opacity-95 disabled:opacity-60"
                >
                  {downloadingInvoice ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  {downloadingInvoice ? text.downloadingInvoice : text.downloadInvoice}
                </button>
              </div>
            )}
            {orderStatus === 'pending' && <p className="mx-auto mt-3 max-w-md text-xs text-slate-500">{text.successBody}</p>}
            {orderStatus === 'awaiting_payment' && (
              <button
                type="button"
                onClick={startMobilePayment}
                disabled={startingPayment}
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#087E73] to-[#08D9C0] px-5 py-3 text-sm font-bold text-black hover:opacity-90 disabled:opacity-60"
              >
                {startingPayment ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {startingPayment ? text.approvePayment : ['FAILED', 'REJECTED'].includes(providerStatus) ? text.retryPayment : text.pay}
              </button>
            )}
            {receiptError && <p role="alert" className="mx-auto mt-4 max-w-md text-sm text-rose-500">{receiptError}</p>}
            {orderStatus === 'rejected' && (
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(`noza:customer-order:${shopId}`);
                  } catch {
                    setReceiptError('Could not clear the saved order from this browser session.');
                  }
                  setOrderAccessToken('');
                  setOrderStatus('');
                  setSubmitted(false);
                }}
                className="mt-6 rounded-xl bg-[#08D9C0] px-5 py-3 text-sm font-bold text-black hover:opacity-90"
              >
                {isKinyarwanda ? 'Komeza guhaha' : 'Continue shopping'}
              </button>
            )}
          </section>
        ) : (
          <>
            <div className={`${panelClass} flex items-start gap-3 p-4 text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              <Package className="mt-0.5 h-5 w-5 shrink-0 text-[#087E73]" />
              <p>{text.secure}</p>
            </div>

            <form onSubmit={submitOrder} className="space-y-5">
              <section className={`${panelClass} p-4 sm:p-6`}>
                <h2 className="mb-4 text-lg font-bold">{text.catalog}</h2>
                {products.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">
                    {isKinyarwanda ? 'Nta bicuruzwa biriho ubu.' : 'No products are listed right now.'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/10">
                    {products.map((product) => {
                      const stock = Number(product.quantity);
                      const soldOut = stock <= 0;
                      const step = discreteProductUnits.has(product.unit) ? '1' : '0.01';
                      return (
                        <article key={product.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <h3 className="truncate font-semibold">{product.name}</h3>
                            <p className="mt-1 text-sm text-slate-500">
                              RWF {Number(product.selling_price).toLocaleString()} / {formatUnitLabel(product.unit)}
                            </p>
                            <p className={`mt-1 text-xs font-medium ${soldOut ? 'text-rose-500' : 'text-emerald-600'}`}>
                              {soldOut ? text.outOfStock : `${formatUnitAmount(stock, product.unit)} ${text.available}`}
                            </p>
                          </div>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                            <span>{text.quantity}</span>
                            <input
                              aria-label={`${text.quantity}: ${product.name}`}
                              type="number"
                              min="0"
                              max={stock}
                              step={step}
                              value={cart[product.id] ?? ''}
                              onChange={(event) => setProductQuantity(product, event.target.value)}
                              disabled={soldOut}
                              className={`w-28 rounded-xl border px-3 py-2.5 text-right text-sm font-bold disabled:opacity-50 ${
                                dark ? 'border-[#202829] bg-[#07090A] text-white' : 'border-slate-200 bg-slate-50 text-slate-900'
                              }`}
                            />
                          </label>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className={`${panelClass} space-y-4 p-4 sm:p-6`}>
                <h2 className="text-lg font-bold">{text.summary}</h2>
                {selectedItems.length > 0 && (
                  <div className="space-y-2 border-b border-slate-200/10 pb-4 text-sm">
                    {selectedItems.map(({ product, quantity }) => (
                      <div key={product.id} className="flex justify-between gap-4">
                        <span className="truncate">{product.name} × {quantity}</span>
                        <span className="shrink-0 font-semibold">RWF {(Number(product.selling_price) * quantity).toLocaleString()}</span>
                      </div>
                    ))}
                    <div className="flex justify-between gap-4 pt-2 font-extrabold">
                      <span>{text.total}</span><span>RWF {total.toLocaleString()}</span>
                    </div>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    maxLength={80}
                    placeholder={text.name}
                    aria-label={text.name}
                    className={`w-full rounded-xl border px-3.5 py-3 text-sm ${
                      dark ? 'border-[#202829] bg-[#07090A] text-white placeholder:text-slate-500' : 'border-slate-200 bg-slate-50 text-slate-900'
                    }`}
                  />
                  <input
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={240}
                    placeholder={text.note}
                    aria-label={text.note}
                    className={`w-full rounded-xl border px-3.5 py-3 text-sm ${
                      dark ? 'border-[#202829] bg-[#07090A] text-white placeholder:text-slate-500' : 'border-slate-200 bg-slate-50 text-slate-900'
                    }`}
                  />
                </div>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-bold">{text.choosePayment}</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[
                      ['cash', text.cash],
                      ['mtn_momo', text.momo],
                      ['airtel_money', text.airtel],
                    ].map(([value, label]) => (
                      <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold ${
                        paymentMethod === value ? 'border-[#08D9C0] bg-[#08D9C0]/10 text-[#087E73]' : dark ? 'border-[#202829]' : 'border-slate-200'
                      }`}>
                        <input
                          type="radio"
                          name="customer-payment-method"
                          value={value}
                          checked={paymentMethod === value}
                          onChange={() => setPaymentMethod(value)}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  {paymentMethod !== 'cash' && (
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={20}
                      required
                      value={payerPhone}
                      onChange={(event) => setPayerPhone(event.target.value)}
                      placeholder={text.phone}
                      aria-label={text.phone}
                      className={`w-full rounded-xl border px-3.5 py-3 text-sm ${
                        dark ? 'border-[#202829] bg-[#07090A] text-white placeholder:text-slate-500' : 'border-slate-200 bg-slate-50 text-slate-900'
                      }`}
                    />
                  )}
                </fieldset>
                {submitError && <p role="alert" className="text-sm font-semibold text-rose-500">{submitError}</p>}
                <button
                  type="submit"
                  disabled={submitting || products.length === 0}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#087E73] to-[#08D9C0] px-5 py-3.5 text-sm font-extrabold text-black shadow-lg shadow-[#08D9C0]/15 hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  {submitting ? text.submitting : text.submit}
                </button>
              </section>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
