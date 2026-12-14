import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList, Download, LoaderCircle, RefreshCw } from 'lucide-react';
import { apiUrl } from '../api';
import { useApp } from '../context/useApp';
import { formatUnitAmount } from '../data/productUnits';

const ORDER_STATUSES = [
  'pending',
  'awaiting_payment',
  'payment_pending',
  'payment_received',
  'confirmed',
  'rejected',
];

function getDateRange(period, customStart, customEnd) {
  if (period === 'all') return { from: '', to: '' };
  if (period === 'custom') {
    if (!customStart || !customEnd || customStart > customEnd) return null;
    const start = new Date(`${customStart}T00:00:00`);
    const end = new Date(`${customEnd}T00:00:00`);
    end.setDate(end.getDate() + 1);
    return { from: start.toISOString(), to: end.toISOString() };
  }

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  if (period === 'day') {
    end.setDate(end.getDate() + 1);
  } else if (period === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setDate(end.getDate() + 7);
  } else {
    start.setDate(1);
    end.setTime(start.getTime());
    end.setMonth(end.getMonth() + 1);
  }
  return { from: start.toISOString(), to: end.toISOString() };
}

export default function CustomerOrders() {
  const { theme, lang } = useApp();
  const dark = theme === 'dark';
  const isKinyarwanda = lang === 'rw';
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState('all');
  const [period, setPeriod] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [pdfLanguage, setPdfLanguage] = useState(lang === 'rw' ? 'rw' : 'en');
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    const onRefreshOrders = () => {
      setRefreshKey((current) => current + 1);
    };
    window.addEventListener('noza:tour-refresh-orders', onRefreshOrders);
    return () => window.removeEventListener('noza:tour-refresh-orders', onRefreshOrders);
  }, []);
  const pageSize = 50;

  const t = isKinyarwanda
    ? {
        title: 'Ubusabe bw’abakiriya bwabitswe',
        subtitle: 'Reba ubusabe bwose, ibyemejwe n’ibyanze.',
        status: 'Imiterere',
        all: 'Byose',
        allTime: 'Igihe cyose',
        day: 'Uyu munsi',
        week: 'Iki cyumweru',
        month: 'Uku kwezi',
        custom: 'Itariki wahisemo',
        from: 'Kuva',
        to: 'Kugeza',
        invalidRange: 'Hitamo amatariki aboneye.',
        pending: 'Birategereje',
        awaiting_payment: 'Birategereje ubwishyu',
        payment_pending: 'Ubwishyu burategerejwe',
        payment_received: 'Ubwishyu bwakiriwe',
        confirmed: 'Byemejwe',
        rejected: 'Byanzwe',
        paymentMethod: 'Uburyo bwo kwishyura',
        notRecorded: 'Ntibirandikwa',
        cash: 'Amafaranga',
        momo: 'MTN MoMo',
        airtel: 'Airtel Money',
        total: 'Igiteranyo',
        items: 'Ibicuruzwa',
        note: 'Icyitonderwa',
        unnamed: 'Umukiriya',
        count: 'Ubusabe',
        refresh: 'Ongera urebe',
        downloadPdf: 'Kuramo PDF',
        downloadingPdf: 'PDF irategurwa...',
        pdfLanguage: 'Ururimi rwa PDF',
        previous: 'Ibyabanje',
        next: 'Ibikurikira',
        empty: 'Nta busabe bwabonetse.',
        failed: 'Ntibyashobotse gufungura ubusabe bwabitswe.',
      }
    : {
        title: 'Saved customer orders',
        subtitle: 'Browse all customer requests, including confirmed and rejected orders.',
        status: 'Status',
        all: 'All orders',
        allTime: 'All time',
        day: 'Today',
        week: 'This week',
        month: 'This month',
        custom: 'Date range',
        from: 'From',
        to: 'To',
        invalidRange: 'Choose a valid date range.',
        pending: 'Pending',
        awaiting_payment: 'Awaiting payment',
        payment_pending: 'Payment pending',
        payment_received: 'Payment received',
        confirmed: 'Confirmed',
        rejected: 'Rejected',
        paymentMethod: 'Payment method',
        notRecorded: 'Not recorded',
        cash: 'Cash',
        momo: 'MTN MoMo',
        airtel: 'Airtel Money',
        total: 'Total',
        items: 'Items',
        note: 'Note',
        unnamed: 'Customer',
        count: 'orders',
        refresh: 'Refresh',
        downloadPdf: 'Download PDF',
        downloadingPdf: 'Preparing PDF...',
        pdfLanguage: 'PDF language',
        previous: 'Previous',
        next: 'Next',
        empty: 'No saved orders found.',
        failed: 'Could not load saved orders.',
      };

  const fetchHistoryPage = useCallback(async (targetPage) => {
    const params = new URLSearchParams({
      view: 'history',
      page: String(targetPage),
      status,
    });
    if (dateRange?.from) params.set('from', dateRange.from);
    if (dateRange?.to) params.set('to', dateRange.to);
    const response = await fetch(apiUrl(`/api/customer-orders?${params}`), {
      credentials: 'include',
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || t.failed);
    return data;
  }, [dateRange, status, t.failed]);

  useEffect(() => {
    let active = true;
    const loadOrders = async () => {
      if (!dateRange) {
        setOrders([]);
        setTotal(0);
        setHasMore(false);
        setError('');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const data = await fetchHistoryPage(page);
        if (!active) return;
        setOrders(Array.isArray(data.items) ? data.items : []);
        setTotal(Number(data.total) || 0);
        setHasMore(Boolean(data.has_more));
      } catch (loadError) {
        if (active) setError(loadError.message || t.failed);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOrders();
    return () => {
      active = false;
    };
  }, [dateRange, fetchHistoryPage, page, refreshKey, t.failed]);

  const panelClass = `rounded-2xl border shadow-sm ${
    dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
  }`;
  const statusLabel = (orderStatus) => t[orderStatus] || orderStatus;
  const statusTone = (orderStatus) => {
    if (orderStatus === 'confirmed' || orderStatus === 'payment_received') {
      return dark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700';
    }
    if (orderStatus === 'rejected') {
      return dark ? 'bg-rose-500/15 text-rose-300' : 'bg-rose-50 text-rose-700';
    }
    return dark ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-700';
  };
  const paymentLabel = (order) => {
    if (!['confirmed', 'payment_received'].includes(order.status)) return t.notRecorded;
    if (order.payment_method === 'mtn_momo') return t.momo;
    if (order.payment_method === 'airtel_money') return t.airtel;
    return t.cash;
  };
  const exportPdf = async () => {
    setExporting(true);
    setError('');
    try {
      const allOrders = [];
      let exportPage = 1;
      let hasMoreOrders = true;
      while (hasMoreOrders) {
        const data = await fetchHistoryPage(exportPage);
        allOrders.push(...(Array.isArray(data.items) ? data.items : []));
        hasMoreOrders = Boolean(data.has_more);
        exportPage += 1;
      }

      const pdfLanguageText = pdfLanguage === 'rw'
        ? {
            title: 'Raporo y\'ubusabe bw\'abakiriya',
            downloaded: 'Byakuweho',
            period: 'Igihe',
            status: 'Imiterere',
            dateRange: 'Amatariki',
            allStatus: 'Byose',
            orders: 'Ubusabe bwose',
            confirmed: 'Byemejwe',
            cash: 'Amafaranga yakiriwe',
            mobile: 'Amafaranga ya telefoni',
            customer: 'Umukiriya',
            payment: 'Uburyo bwo kwishyura',
            items: 'Ibicuruzwa',
            note: 'Icyitonderwa',
            total: 'Igiteranyo',
            notRecorded: 'Ntibirandikwa',
            cashMethod: 'Amafaranga',
            momo: 'MTN MoMo',
            airtel: 'Airtel Money',
            statuses: {
              pending: 'Birategereje',
              awaiting_payment: 'Birategereje ubwishyu',
              payment_pending: 'Ubwishyu burategerejwe',
              payment_received: 'Ubwishyu bwakiriwe',
              confirmed: 'Byemejwe',
              rejected: 'Byanzwe',
            },
            periods: {
              all: 'Igihe cyose',
              day: 'Uyu munsi',
              week: 'Iki cyumweru',
              month: 'Uku kwezi',
              custom: 'Amatariki wahisemo',
            },
          }
        : {
            title: 'Customer Orders Report',
            downloaded: 'Downloaded',
            period: 'Period',
            status: 'Status',
            dateRange: 'Date range',
            allStatus: 'All statuses',
            orders: 'Total orders',
            confirmed: 'Confirmed sales',
            cash: 'Cash received',
            mobile: 'Mobile money received',
            customer: 'Customer',
            payment: 'Payment method',
            items: 'Items',
            note: 'Note',
            total: 'Order total',
            notRecorded: 'Not recorded',
            cashMethod: 'Cash',
            momo: 'MTN MoMo',
            airtel: 'Airtel Money',
            statuses: {
              pending: 'Pending',
              awaiting_payment: 'Awaiting payment',
              payment_pending: 'Payment pending',
              payment_received: 'Payment received',
              confirmed: 'Confirmed',
              rejected: 'Rejected',
            },
            periods: {
              all: 'All time',
              day: 'Today',
              week: 'This week',
              month: 'This month',
              custom: 'Custom date range',
            },
          };
      const pdfLocale = pdfLanguage === 'rw' ? 'rw-RW' : 'en-US';
      const downloadedAt = new Date();
      const confirmedOrders = allOrders.filter((order) => order.status === 'confirmed');
      const cashTotal = confirmedOrders.reduce(
        (sum, order) => sum + (order.payment_method === 'cash' ? Number(order.total_amount) : 0),
        0,
      );
      const mobileTotal = confirmedOrders.reduce(
        (sum, order) => sum + (['mtn_momo', 'airtel_money'].includes(order.payment_method) ? Number(order.total_amount) : 0),
        0,
      );
      const pdfPaymentLabel = (order) => {
        if (!['confirmed', 'payment_received'].includes(order.status)) return pdfLanguageText.notRecorded;
        if (order.payment_method === 'mtn_momo') return pdfLanguageText.momo;
        if (order.payment_method === 'airtel_money') return pdfLanguageText.airtel;
        return pdfLanguageText.cashMethod;
      };
      const pdfStatusLabel = (orderStatus) => pdfLanguageText.statuses[orderStatus] || orderStatus;
      const money = (amount) => `RWF ${Number(amount).toLocaleString(pdfLocale, { maximumFractionDigits: 2 })}`;
      const periodLabel = pdfLanguageText.periods[period];
      const filterStatusLabel = status === 'all' ? pdfLanguageText.allStatus : pdfStatusLabel(status);
      const downloadedLabel = downloadedAt.toLocaleString(pdfLocale, { dateStyle: 'medium', timeStyle: 'short' });

      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const margin = 14;
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const contentWidth = pageWidth - margin * 2;
      let y = margin;
      const headerHeight = 34;
      const footerHeight = 12;
      const drawHeader = (continued = false) => {
        pdf.setFillColor(6, 43, 42);
        pdf.rect(0, 0, pageWidth, headerHeight, 'F');
        pdf.setTextColor(8, 217, 192);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.text('NOZA AI', margin, 11);
        pdf.setTextColor(255, 255, 255);
        pdf.setFontSize(16);
        pdf.text(continued ? `${pdfLanguageText.title} (continued)` : pdfLanguageText.title, margin, 21);
        pdf.setTextColor(205, 226, 224);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.text(`${pdfLanguageText.downloaded}: ${downloadedLabel}`, margin, 29);
      };
      const wrapped = (value, width, size) => {
        pdf.setFontSize(size);
        return pdf.splitTextToSize(String(value), width);
      };
      const drawText = (lines, x, baseline, size, bold = false, color = [35, 55, 54]) => {
        pdf.setFont('helvetica', bold ? 'bold' : 'normal');
        pdf.setFontSize(size);
        pdf.setTextColor(...color);
        pdf.text(lines, x, baseline);
      };
      drawHeader();
      y = headerHeight + 9;
      drawText(
        wrapped(`${pdfLanguageText.period}: ${periodLabel}    |    ${pdfLanguageText.status}: ${filterStatusLabel}`, contentWidth, 9),
        margin,
        y,
        9,
        true,
      );
      y += 6;
      if (dateRange?.from && dateRange?.to) {
        const fromLabel = new Date(dateRange.from).toLocaleDateString(pdfLocale);
        const toLabel = new Date(new Date(dateRange.to).getTime() - 1).toLocaleDateString(pdfLocale);
        drawText(wrapped(`${pdfLanguageText.dateRange}: ${fromLabel} - ${toLabel}`, contentWidth, 8), margin, y, 8);
        y += 6;
      }
      const metrics = [
        [pdfLanguageText.orders, allOrders.length.toLocaleString(pdfLocale)],
        [pdfLanguageText.confirmed, confirmedOrders.length.toLocaleString(pdfLocale)],
        [pdfLanguageText.cash, money(cashTotal)],
        [pdfLanguageText.mobile, money(mobileTotal)],
      ];
      const metricGap = 3;
      const metricWidth = (contentWidth - metricGap * (metrics.length - 1)) / metrics.length;
      const metricY = y;
      metrics.forEach(([label, value], index) => {
        const x = margin + index * (metricWidth + metricGap);
        pdf.setFillColor(239, 247, 246);
        pdf.setDrawColor(217, 231, 229);
        pdf.roundedRect(x, metricY, metricWidth, 19, 2, 2, 'FD');
        drawText(wrapped(label, metricWidth - 5, 7), x + 2.5, metricY + 6, 7, false, [79, 104, 101]);
        drawText(wrapped(value, metricWidth - 5, 9), x + 2.5, metricY + 14, 9, true, [6, 96, 87]);
      });
      y = metricY + 26;

      allOrders.forEach((order) => {
        const items = Array.isArray(order.items) ? order.items : [];
        const padding = 4;
        const innerWidth = contentWidth - padding * 2;
        const orderHeader = wrapped(
          `#${String(order.id).slice(0, 8).toUpperCase()}    |    ${pdfStatusLabel(order.status)}`,
          innerWidth,
          9,
        );
        const customerLine = wrapped(
          `${pdfLanguageText.customer}: ${order.customer_name || (pdfLanguage === 'rw' ? 'Umukiriya' : 'Customer')}    |    ${new Date(order.created_at).toLocaleString(pdfLocale)}`,
          innerWidth,
          8,
        );
        const paymentLine = wrapped(`${pdfLanguageText.payment}: ${pdfPaymentLabel(order)}`, innerWidth, 8);
        const itemLines = items.map((item) => wrapped(
          `- ${item.name}: ${formatUnitAmount(Number(item.quantity), item.unit, pdfLanguage)}    ${money(item.line_total)}`,
          innerWidth - 2,
          8,
        ));
        const noteLines = order.note ? wrapped(`${pdfLanguageText.note}: ${order.note}`, innerWidth, 8) : [];
        const contentLineHeight = 4.3;
        const cardHeight = padding * 2 + 5 +
          (orderHeader.length + customerLine.length + paymentLine.length + 1 + itemLines.reduce((sum, lines) => sum + lines.length, 0) +
            noteLines.length + 1) * contentLineHeight + 5;

        if (y + cardHeight > pageHeight - footerHeight - 3) {
          pdf.addPage();
          drawHeader(true);
          y = headerHeight + 8;
        }

        pdf.setFillColor(248, 250, 250);
        pdf.setDrawColor(218, 228, 227);
        pdf.roundedRect(margin, y, contentWidth, cardHeight, 2, 2, 'FD');
        let textY = y + padding + 4;
        drawText(orderHeader, margin + padding, textY, 9, true, [6, 96, 87]);
        textY += orderHeader.length * contentLineHeight;
        drawText(customerLine, margin + padding, textY, 8);
        textY += customerLine.length * contentLineHeight;
        drawText(paymentLine, margin + padding, textY, 8);
        textY += paymentLine.length * contentLineHeight + 1;
        drawText(wrapped(pdfLanguageText.items, innerWidth, 8), margin + padding, textY, 8, true);
        textY += contentLineHeight;
        itemLines.forEach((lines) => {
          drawText(lines, margin + padding + 2, textY, 8);
          textY += lines.length * contentLineHeight;
        });
        if (noteLines.length) {
          textY += 1;
          drawText(noteLines, margin + padding, textY, 8, false, [79, 104, 101]);
          textY += noteLines.length * contentLineHeight;
        }
        textY += 2;
        pdf.setDrawColor(217, 231, 229);
        pdf.line(margin + padding, textY - 2, margin + contentWidth - padding, textY - 2);
        drawText(
          wrapped(`${pdfLanguageText.total}: ${money(order.total_amount)}`, innerWidth, 9),
          margin + padding,
          textY + 2,
          9,
          true,
          [6, 96, 87],
        );
        y += cardHeight + 4;
      });

      const pageCount = pdf.getNumberOfPages();
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        pdf.setPage(pageNumber);
        pdf.setDrawColor(217, 231, 229);
        pdf.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(94, 116, 113);
        pdf.text(`NOZA AI  |  ${pdfLanguageText.downloaded}: ${downloadedLabel}`, margin, pageHeight - 6);
        pdf.text(`${pageNumber} / ${pageCount}`, pageWidth - margin, pageHeight - 6, { align: 'right' });
      }

      pdf.save(`noza-customer-orders-${pdfLanguage}-${downloadedAt.toISOString().slice(0, 10)}.pdf`);
    } catch (exportError) {
      setError(exportError.message || t.failed);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 animate-fadeIn">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#087E73]/15 text-[#08D9C0]">
            <ClipboardList className="h-6 w-6" />
          </span>
          <div>
            <h1 className={`text-xl font-extrabold sm:text-2xl ${dark ? 'text-white' : 'text-slate-900'}`}>{t.title}</h1>
            <p className="mt-1 text-sm text-slate-500">{t.subtitle}</p>
          </div>
        </div>
        <div data-tour="orders-controls" className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label className="flex flex-1 items-center gap-2 text-sm sm:flex-none">
            <span className="text-xs font-semibold text-slate-500">{isKinyarwanda ? 'Igihe' : 'Period'}</span>
            <select
              value={period}
              onChange={(event) => {
                const nextPeriod = event.target.value;
                setPeriod(nextPeriod);
                setDateRange(getDateRange(nextPeriod, customStart, customEnd));
                setPage(1);
              }}
              className={`min-w-36 rounded-xl border px-3 py-2.5 text-sm ${
                dark ? 'border-[#202829] bg-[#101516] text-white' : 'border-slate-200 bg-white text-slate-900'
              }`}
            >
              <option value="all">{t.allTime}</option>
              <option value="day">{t.day}</option>
              <option value="week">{t.week}</option>
              <option value="month">{t.month}</option>
              <option value="custom">{t.custom}</option>
            </select>
          </label>
          <label className="flex flex-1 items-center gap-2 text-sm sm:flex-none">
            <span className="text-xs font-semibold text-slate-500">{t.status}</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className={`min-w-36 rounded-xl border px-3 py-2.5 text-sm ${
                dark ? 'border-[#202829] bg-[#101516] text-white' : 'border-slate-200 bg-white text-slate-900'
              }`}
            >
              <option value="all">{t.all}</option>
              {ORDER_STATUSES.map((orderStatus) => (
                <option key={orderStatus} value={orderStatus}>{statusLabel(orderStatus)}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={loading}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold disabled:opacity-50 ${
              dark
                ? 'border-[#242D2F] text-[#08D9C0] hover:bg-white/5'
                : 'border-slate-300 text-[#087E73] hover:bg-slate-50'
            }`}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> {t.refresh}
          </button>
          <label className="flex items-center gap-2 text-sm">
            <span className={`text-xs font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.pdfLanguage}</span>
            <select
              value={pdfLanguage}
              onChange={(event) => setPdfLanguage(event.target.value)}
              className={`rounded-xl border px-3 py-2.5 text-sm ${
                dark ? 'border-[#202829] bg-[#101516] text-white' : 'border-slate-200 bg-white text-slate-900'
              }`}
            >
              <option value="en">English</option>
              <option value="rw">Ikinyarwanda</option>
            </select>
          </label>
          <button
            type="button"
            onClick={exportPdf}
            disabled={exporting || loading || !dateRange || total === 0}
            className={`inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold disabled:opacity-50 ${
              dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
            }`}
          >
            {exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {exporting ? t.downloadingPdf : t.downloadPdf}
          </button>
        </div>
      </header>

      {period === 'custom' && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs font-semibold text-slate-500">
            {t.from}
            <input
              type="date"
              value={customStart}
              max={customEnd || undefined}
              onChange={(event) => {
                const nextStart = event.target.value;
                setCustomStart(nextStart);
                setDateRange(getDateRange('custom', nextStart, customEnd));
                setPage(1);
              }}
              className={`rounded-xl border px-3 py-2.5 text-sm ${
                dark ? 'border-[#202829] bg-[#101516] text-white' : 'border-slate-200 bg-white text-slate-900'
              }`}
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-500">
            {t.to}
            <input
              type="date"
              value={customEnd}
              min={customStart || undefined}
              onChange={(event) => {
                const nextEnd = event.target.value;
                setCustomEnd(nextEnd);
                setDateRange(getDateRange('custom', customStart, nextEnd));
                setPage(1);
              }}
              className={`rounded-xl border px-3 py-2.5 text-sm ${
                dark ? 'border-[#202829] bg-[#101516] text-white' : 'border-slate-200 bg-white text-slate-900'
              }`}
            />
          </label>
          {!dateRange && <p className="pb-2 text-xs font-semibold text-rose-500">{t.invalidRange}</p>}
        </div>
      )}

      <section className={`${panelClass} overflow-hidden`}>
        <div className={`flex items-center justify-between border-b px-4 py-3 sm:px-5 ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
          <p className="text-sm font-semibold text-slate-500">{total.toLocaleString()} {t.count}</p>
          {total > 0 && (
            <p className="text-xs text-slate-500">
              {t.status}: {status === 'all' ? t.all : statusLabel(status)}
            </p>
          )}
        </div>

        {error && <p role="alert" className="m-4 rounded-xl bg-rose-500/10 p-3 text-sm font-medium text-rose-500">{error}</p>}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <LoaderCircle className="h-4 w-4 animate-spin" /> {isKinyarwanda ? 'Birimo gufunguka...' : 'Loading orders...'}
          </div>
        ) : orders.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">{t.empty}</p>
        ) : (
          <div className="divide-y divide-slate-200/10">
            {orders.map((order) => {
              const items = Array.isArray(order.items) ? order.items : [];
              return (
                <article key={order.id} className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`truncate font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {order.customer_name || t.unnamed}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {new Date(order.created_at).toLocaleString()} · #{String(order.id).slice(0, 8).toUpperCase()}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusTone(order.status)}`}>
                        {statusLabel(order.status)}
                      </span>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        dark ? 'bg-white/5 text-slate-300' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {t.paymentMethod}: {paymentLabel(order)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                    <div>
                      <p className="mb-1.5 text-xs font-semibold text-slate-500">{t.items}</p>
                      <ul className="space-y-1.5 text-sm">
                        {items.map((item, index) => (
                          <li key={`${item.product_id || item.name}-${index}`} className="flex justify-between gap-3">
                            <span className="min-w-0 truncate">
                              {item.name} · {formatUnitAmount(Number(item.quantity), item.unit)}
                            </span>
                            <span className="shrink-0 text-slate-500">
                              RWF {Number(item.line_total).toLocaleString()}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {order.note && (
                        <p className="mt-3 text-xs text-slate-500">
                          <span className="font-semibold">{t.note}:</span> {order.note}
                        </p>
                      )}
                    </div>
                    <p className={`text-left text-sm font-extrabold sm:min-w-36 sm:text-right ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {t.total}: RWF {Number(order.total_amount).toLocaleString()}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <footer className={`flex items-center justify-between border-t px-4 py-3 sm:px-5 ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page === 1 || loading}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40 ${
              dark ? 'text-slate-300 hover:bg-white/5' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ChevronLeft className="h-4 w-4" /> {t.previous}
          </button>
          <span className="text-xs font-medium text-slate-500">
            {page} / {Math.max(1, Math.ceil(total / pageSize))}
          </span>
          <button
            type="button"
            onClick={() => setPage((current) => current + 1)}
            disabled={!hasMore || loading}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40 ${
              dark ? 'text-slate-300 hover:bg-white/5' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.next} <ChevronRight className="h-4 w-4" />
          </button>
        </footer>
      </section>
    </div>
  );
}
