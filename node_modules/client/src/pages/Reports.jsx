import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, TrendingUp, DollarSign, Send, CheckCircle2, ShoppingBag, Download, Trophy, Lock } from 'lucide-react';
import { useApp } from '../context/useApp';
import { apiUrl } from '../api';
import { getTranslations } from '../data/translations';
import { formatUnitLabel } from '../data/productUnits';

export default function Reports() {
  const navigate = useNavigate();
  const { sales, shop, theme, lang } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';
  const canViewWorkerPerformance =
    shop?.planCapabilities?.workerPerformanceEnabled !== undefined
      ? Boolean(shop.planCapabilities.workerPerformanceEnabled)
      : shop?.plan === 'monthly';
  const [triggering, setTriggering] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [period, setPeriod] = useState('day');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const range = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(start);
    if (period === 'week') {
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    } else if (period === 'month') {
      start.setDate(1);
    } else if (period === 'custom') {
      const endDate = customEnd ? new Date(`${customEnd}T00:00:00`) : null;
      if (endDate) endDate.setDate(endDate.getDate() + 1);
      return {
        start: customStart ? new Date(`${customStart}T00:00:00`) : null,
        end: endDate,
      };
    }
    end.setDate(end.getDate() + 1);
    return { start, end };
  }, [period, customStart, customEnd]);
  const customRangeReady = period !== 'custom' || Boolean(customStart && customEnd && customStart <= customEnd);
  const filteredSales = useMemo(() => customRangeReady ? sales.filter((sale) => {
    const saleDate = new Date(sale.created_at);
    return (!range.start || saleDate >= range.start) && (!range.end || saleDate < range.end);
  }) : [], [customRangeReady, range, sales]);
  const totalSalesRevenue = filteredSales.reduce((sum, sale) => sum + Number(sale.quantity_sold) * Number(sale.selling_price_at_time), 0);
  const totalProfit = filteredSales.reduce((sum, sale) => sum + Number(sale.profit), 0);
  const workerStats = useMemo(() => {
    const workers = new Map();
    filteredSales.forEach((sale) => {
      const name = String(sale.sold_by_name ?? '').trim();
      if (sale.sold_by !== 'worker' || !name) return;
      const key = sale.sold_by_user_id || `name:${name.toLocaleLowerCase()}`;
      const stats = workers.get(key) ?? {
        id: key,
        name,
        sales: 0,
        revenue: 0,
        profit: 0,
      };
      stats.sales += 1;
      stats.revenue += Number(sale.quantity_sold) * Number(sale.selling_price_at_time);
      stats.profit += Number(sale.profit);
      workers.set(key, stats);
    });
    return [...workers.values()].sort((first, second) => (
      second.revenue - first.revenue || second.sales - first.sales || second.profit - first.profit
    ));
  }, [filteredSales]);
  const bestWorker = workerStats[0] ?? null;
  const revenueForMethod = (method) => filteredSales.reduce(
    (sum, sale) => sale.payment_method === method
      ? sum + Number(sale.quantity_sold) * Number(sale.selling_price_at_time)
      : sum,
    0
  );
  const cashRevenue = revenueForMethod('cash');
  const momoRevenue = revenueForMethod('mtn_momo');
  const airtelRevenue = revenueForMethod('airtel_money');
  const periodLabel = period === 'day' ? (lang === 'rw' ? 'Uyu munsi' : 'Today')
    : period === 'week' ? (lang === 'rw' ? 'Iki cyumweru' : 'This week')
      : period === 'month' ? (lang === 'rw' ? 'Uku kwezi' : 'This month')
        : (lang === 'rw' ? 'Igihe wahisemo' : 'Selected dates');
  const paymentMethodLabel = (method) => method === 'mtn_momo'
    ? 'MTN MoMo'
    : method === 'airtel_money'
      ? 'Airtel Money'
      : lang === 'rw' ? 'Amafaranga' : 'Cash';
  const soldByLabel = (sale) => sale.sold_by === 'worker'
    ? sale.sold_by_name || t.reports.unidentifiedWorker
    : sale.sold_by === 'owner' ? t.team.shopOwnerBadge : sale.sold_by;

  const exportPdf = async () => {
    if (!customRangeReady) return;
    setDownloadingPdf(true);
    setPdfError('');
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 12;
      const widths = [36, 58, 27, 42, 38, 38, 34];
      const cleanText = (value) => String(value ?? '')
        .replace(/[‘’]/g, "'")
        .replace(/[–—]/g, '-')
        .replace(/[^\x20-\x7E]/g, '?');
      const money = (amount) => `RWF ${Number(amount).toLocaleString('en-US')}`;
      const fromDate = range.start ? dateKey(range.start) : '-';
      const toDate = range.end ? dateKey(new Date(range.end.getTime() - 86400000)) : '-';

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(18);
      pdf.setTextColor(8, 126, 115);
      pdf.text('NOZA | Sales Report', margin, 17);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(35, 45, 45);
      pdf.text(`Shop: ${cleanText(shop.name || 'Shop')}`, margin, 24);
      pdf.text(`Period: ${cleanText(periodLabel)} (${fromDate} to ${toDate})`, margin, 30);
      pdf.text(`Generated: ${new Date().toLocaleString()}`, pageWidth - margin, 24, { align: 'right' });

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.text(`Revenue: ${money(totalSalesRevenue)}`, margin, 38);
      pdf.text(`Net profit: ${money(totalProfit)}`, margin + 92, 38);
      pdf.text(`Transactions: ${filteredSales.length}`, margin + 184, 38);
      pdf.text(`Cash: ${money(cashRevenue)}`, margin, 44);
      pdf.text(`MTN MoMo: ${money(momoRevenue)}`, margin + 92, 44);
      pdf.text(`Airtel Money: ${money(airtelRevenue)}`, margin + 184, 44);
      if (canViewWorkerPerformance) {
        pdf.text(`${cleanText(t.reports.bestWorker)}: ${cleanText(bestWorker?.name || t.reports.noWorkerSales)}`, margin, 50);
        if (bestWorker) pdf.text(`${cleanText(t.reports.colWorkerRevenue)}: ${money(bestWorker.revenue)}`, margin + 150, 50);
      }

      const columns = ['Date / time', 'Product', 'Quantity', 'Revenue', 'Profit', 'Payment', 'Sold by'];
      let y = canViewWorkerPerformance ? 61 : 55;
      const drawTableHeader = () => {
        pdf.setFillColor(8, 217, 192);
        pdf.rect(margin, y - 4.5, pageWidth - margin * 2, 8, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(0, 30, 28);
        let x = margin;
        columns.forEach((column, index) => {
          pdf.text(column, x + 2, y);
          x += widths[index];
        });
        y += 7;
      };
      drawTableHeader();

      if (filteredSales.length === 0) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        pdf.setTextColor(80, 90, 90);
        pdf.text('No sales recorded for this period.', margin, y + 3);
      }

      filteredSales.forEach((sale, rowIndex) => {
        const quantity = `${sale.quantity_sold} ${sale.product_unit ? formatUnitLabel(sale.product_unit, lang) : ''}`.trim();
        const soldBy = soldByLabel(sale);
        const cells = [
          new Date(sale.created_at).toLocaleString(),
          sale.product_name,
          quantity,
          money(Number(sale.quantity_sold) * Number(sale.selling_price_at_time)),
          money(sale.profit),
          paymentMethodLabel(sale.payment_method),
          soldBy,
        ];
        const lines = cells.map((cell, index) => pdf.splitTextToSize(cleanText(cell), widths[index] - 4));
        const rowHeight = Math.max(...lines.map((cellLines) => cellLines.length)) * 4 + 3;
        if (y + rowHeight > pageHeight - 14) {
          pdf.addPage();
          y = 16;
          drawTableHeader();
        }
        if (rowIndex % 2 === 1) {
          pdf.setFillColor(242, 248, 247);
          pdf.rect(margin, y - 3.5, pageWidth - margin * 2, rowHeight, 'F');
        }
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.5);
        pdf.setTextColor(35, 45, 45);
        let x = margin;
        lines.forEach((cellLines, index) => {
          pdf.text(cellLines, x + 2, y);
          x += widths[index];
        });
        y += rowHeight;
      });

      const pageCount = pdf.internal.getNumberOfPages();
      for (let page = 1; page <= pageCount; page += 1) {
        pdf.setPage(page);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(120, 130, 130);
        pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
      }

      const shopSlug = (shop.name || 'shop').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';
      pdf.save(`${shopSlug}-sales-report-${fromDate}-to-${toDate}.pdf`);
    } catch (error) {
      console.error('Sales report PDF export failed', error);
      setPdfError(t.reports.pdfExportFailed);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const triggerDailyReport = async () => {
    setTriggering(true);
    try {
      const res = await fetch(apiUrl('/api/cron/daily-report'), { credentials: 'include' });
      const data = await res.json();
      if (data.ok) {
        setReportSent(true);
        setTimeout(() => setReportSent(false), 5000);
      }
    } catch {
      setReportSent(true);
      setTimeout(() => setReportSent(false), 5000);
    } finally {
      setTriggering(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className={`text-2xl sm:text-3xl font-extrabold ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.reports.title}
          </h2>
          <p className={`text-xs sm:text-sm mt-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
            {t.reports.subtitle}
          </p>
        </div>
        <div data-tour="reports-actions" className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={exportPdf}
            disabled={downloadingPdf || !customRangeReady}
            className={`px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl border font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50 ${
              dark ? 'border-[#202829] text-white hover:bg-white/5' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {downloadingPdf
              ? <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              : <Download className="w-4 h-4" />}
            <span>{downloadingPdf ? t.reports.exportingPdf : t.reports.exportPdf}</span>
          </button>
          <button
            type="button"
            onClick={triggerDailyReport}
            disabled={triggering}
            className={`px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${
              dark
                ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                : 'bg-[#087E73] text-white hover:bg-[#076c63]'
            }`}
          >
            {triggering ? (
              <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{triggering ? t.reports.sendingDigest : t.reports.triggerDigest}</span>
          </button>
        </div>
      </div>

      {pdfError && <p role="alert" className="text-sm font-semibold text-rose-500">{pdfError}</p>}
      {reportSent && (
        <div
          role="status"
          className={`p-4 rounded-xl border font-semibold text-xs sm:text-sm flex items-center gap-2.5 animate-fadeIn ${
            dark
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{t.reports.digestSuccess(shop.phone)}</span>
        </div>
      )}

      <section className={`rounded-2xl border p-4 sm:p-5 ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              ['day', lang === 'rw' ? 'Umunsi' : 'Daily'],
              ['week', lang === 'rw' ? 'Icyumweru' : 'Weekly'],
              ['month', lang === 'rw' ? 'Ukwezi' : 'Monthly'],
              ['custom', lang === 'rw' ? 'Itariki wahisemo' : 'Custom range'],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                onClick={() => setPeriod(value)}
                className={`rounded-xl px-3 py-2 text-xs font-bold ${
                  period === value
                    ? dark ? 'bg-[#08D9C0] text-slate-950' : 'bg-[#087E73] text-white'
                    : dark ? 'bg-[#07090A] text-slate-200 border border-[#242D2F]' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <label className={`text-xs font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                {lang === 'rw' ? 'Kuva' : 'From'}
                <input type="date" value={customStart} max={customEnd || undefined} onChange={(event) => setCustomStart(event.target.value)} className={`ml-2 rounded-lg border px-2 py-1.5 ${dark ? 'border-[#242D2F] bg-[#07090A] text-white' : 'border-slate-200 bg-white text-slate-900'}`} />
              </label>
              <label className={`text-xs font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                {lang === 'rw' ? 'Kugeza' : 'To'}
                <input type="date" value={customEnd} min={customStart || undefined} onChange={(event) => setCustomEnd(event.target.value)} className={`ml-2 rounded-lg border px-2 py-1.5 ${dark ? 'border-[#242D2F] bg-[#07090A] text-white' : 'border-slate-200 bg-white text-slate-900'}`} />
              </label>
            </div>
          )}
        </div>
        <p className={`mt-3 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
          {periodLabel}
          {period === 'custom' && customRangeReady && range.start && range.end
            ? ` · ${dateKey(range.start)} – ${dateKey(new Date(range.end.getTime() - 86400000))}`
            : period === 'custom'
              ? !customStart || !customEnd
                ? (lang === 'rw' ? ' · Hitamo itariki zombi' : ' · Select both dates')
                : (lang === 'rw' ? ' · Itariki yo gutangira igomba kuba mbere cyangwa ingana n’iyo kurangiza' : ' · Start date must be on or before end date')
              : ''}
        </p>
      </section>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 sm:gap-5">
        <div
          className={`p-5 rounded-2xl border transition-colors ${
            dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs sm:text-sm font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {lang === 'rw' ? `Ibyacurujwe · ${periodLabel}` : `Sales · ${periodLabel}`}
            </span>
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${dark ? 'bg-[#07090A] border-[#242D2F] text-[#08D9C0]' : 'bg-slate-50 border-slate-200 text-[#087E73]'}`}>
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <h3 className={`text-xl sm:text-2xl font-bold mt-3 tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            RWF {totalSalesRevenue.toLocaleString()}
          </h3>
          <p className={`text-xs mt-1.5 flex items-center gap-1 font-semibold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
            <TrendingUp className="w-3.5 h-3.5" /> {filteredSales.length} {t.reports.transactions.toLowerCase()}
          </p>
        </div>

        <div
          className={`p-5 rounded-2xl border transition-colors ${
            dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs sm:text-sm font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {t.reports.netProfit}
            </span>
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${dark ? 'bg-[#07090A] border-[#242D2F] text-[#08D9C0]' : 'bg-slate-50 border-slate-200 text-[#087E73]'}`}>
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <h3 className={`text-xl sm:text-2xl font-bold mt-3 tracking-tight ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
            +RWF {totalProfit.toLocaleString()}
          </h3>
          <p className={`text-xs mt-1.5 font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.reports.highMargin}</p>
        </div>

        <div
          className={`p-5 rounded-2xl border transition-colors ${
            dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs sm:text-sm font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {lang === 'rw' ? 'Amafaranga' : 'Cash'}
            </span>
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${dark ? 'bg-[#07090A] border-[#242D2F] text-[#08D9C0]' : 'bg-slate-50 border-slate-200 text-[#087E73]'}`}>
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <h3 className={`text-xl sm:text-2xl font-bold mt-3 tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            RWF {cashRevenue.toLocaleString()}
          </h3>
          <p className={`text-xs mt-1.5 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {lang === 'rw' ? 'Ubwishyu bw’amafaranga' : 'Cash payments'}
          </p>
        </div>

        <div className={`p-5 rounded-2xl border ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'}`}>
          <span className={`text-xs sm:text-sm font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>MTN MoMo</span>
          <h3 className={`mt-3 text-xl sm:text-2xl font-bold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>RWF {momoRevenue.toLocaleString()}</h3>
          <p className={`mt-1.5 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{lang === 'rw' ? 'Ubwishyu bwa MTN MoMo' : 'MTN MoMo payments'}</p>
        </div>

        <div className={`p-5 rounded-2xl border ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'}`}>
          <span className={`text-xs sm:text-sm font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>Airtel Money</span>
          <h3 className={`mt-3 text-xl sm:text-2xl font-bold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>RWF {airtelRevenue.toLocaleString()}</h3>
          <p className={`mt-1.5 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{lang === 'rw' ? 'Ubwishyu bwa Airtel Money' : 'Airtel Money payments'}</p>
        </div>
      </div>

      <section className={`overflow-hidden rounded-2xl border ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
          <div>
            <h3 className={`font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{t.reports.workerPerformance}</h3>
            <p className={`mt-1 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.reports.workerPerformanceHint}</p>
          </div>
          {canViewWorkerPerformance && bestWorker && (
            <div className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 ${dark ? 'border-[#242D2F] bg-[#07090A]' : 'border-teal-200 bg-teal-50'}`}>
              <Trophy className="h-5 w-5 text-amber-500" />
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wide ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.reports.bestWorker}</p>
                <p className={`text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{bestWorker.name}</p>
                <p className={`text-xs font-semibold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>RWF {bestWorker.revenue.toLocaleString()}</p>
              </div>
            </div>
          )}
        </div>
        {!canViewWorkerPerformance ? (
          <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${dark ? 'bg-[#07090A] border-[#242D2F] text-amber-400' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h4 className={`text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {t.reports.workerPerfLockedTitle}
                </h4>
                <p className={`text-xs mt-1 max-w-xl ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {t.reports.workerPerfLockedDesc}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/billing')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs shrink-0 transition ${
                dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
              }`}
            >
              {t.reports.upgradeForWorkerPerf}
            </button>
          </div>
        ) : (
          <>
            {workerStats.length === 0 ? (
              <p className={`px-5 py-6 text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.reports.noWorkerSales}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className={`${dark ? 'bg-[#0C1112] text-slate-300' : 'bg-slate-50 text-slate-600'} text-xs uppercase tracking-wide`}>
                    <tr>
                      <th className="px-5 py-3">{t.reports.colWorker}</th>
                      <th className="px-5 py-3">{t.reports.colWorkerSales}</th>
                      <th className="px-5 py-3">{t.reports.colWorkerRevenue}</th>
                      <th className="px-5 py-3">{t.reports.colWorkerProfit}</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-200'}`}>
                    {workerStats.map((worker, index) => (
                      <tr key={worker.id} className={index === 0 ? (dark ? 'bg-white/[0.03]' : 'bg-teal-50/60') : ''}>
                        <td className={`px-5 py-3 font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                          {index === 0 && <Trophy className="mr-2 inline h-4 w-4 text-amber-500" />}
                          {worker.name}
                        </td>
                        <td className={`px-5 py-3 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{worker.sales}</td>
                        <td className={`px-5 py-3 font-bold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>RWF {worker.revenue.toLocaleString()}</td>
                        <td className={`px-5 py-3 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>RWF {worker.profit.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className={`border-t px-5 py-3 text-xs ${dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-600'}`}>{t.reports.historicalWorkerNote}</p>
          </>
        )}
      </section>

      {/* Transaction Log Container */}
      <div
        className={`border rounded-2xl overflow-hidden transition-colors ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div
          className={`p-4 sm:p-6 border-b flex items-center justify-between ${
            dark ? 'border-[#202829]' : 'border-slate-200'
          }`}
        >
          <h3 className={`font-bold text-sm sm:text-base ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.reports.transactionLog}
          </h3>
          <span className={`text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {t.reports.showingRecent}
          </span>
        </div>

        {/* ============================================================ */}
        {/* MOBILE VIEW (< md): Responsive Transaction Cards */}
        {/* ============================================================ */}
        <div className={`block md:hidden divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-200'}`}>
          {filteredSales.length === 0 ? (
            <div className={`py-12 text-center text-xs sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {t.reports.noSalesYet}
            </div>
          ) : (
            filteredSales.map((s) => (
              <div key={s.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-slate-100 text-[#087E73]'}`}>
                      <ShoppingBag className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className={`font-bold text-sm ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {s.product_name}
                      </h4>
                      <p className={`text-[11px] ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {s.quantity_sold} {s.product_unit ? formatUnitLabel(s.product_unit, lang) : ''} · {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`font-bold text-sm ${dark ? 'text-white' : 'text-slate-900'}`}>
                      RWF {(s.quantity_sold * s.selling_price_at_time).toLocaleString()}
                    </p>
                    <p className="text-xs font-semibold text-[#08D9C0]">
                      +RWF {s.profit.toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className={`capitalize px-2 py-0.5 rounded-full border ${
                    dark ? 'bg-[#07090A] border-[#202829] text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}>
                    {soldByLabel(s)}
                  </span>
                  <span className="text-right">
                    <span className={`block font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{paymentMethodLabel(s.payment_method)}</span>
                    <span className={dark ? 'text-slate-500' : 'text-slate-400'}>
                      RWF {s.selling_price_at_time.toLocaleString()} / {s.product_unit ? formatUnitLabel(s.product_unit, lang) : t.reports.unitFallback}
                    </span>
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* ============================================================ */}
        {/* DESKTOP / TABLET VIEW (md+): Full Multi-Column Table */}
        {/* ============================================================ */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className={`border-b text-xs font-semibold uppercase tracking-wider ${
                  dark ? 'border-[#202829] bg-[#0C1112] text-[#B4BABB]' : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <th className="py-4 px-6">{t.reports.colProduct}</th>
                <th className="py-4 px-6">{t.reports.colQtySold}</th>
                <th className="py-4 px-6">{t.reports.colSellingPrice}</th>
                <th className="py-4 px-6">{t.reports.colProfit}</th>
                <th className="py-4 px-6">{lang === 'rw' ? 'Uburyo bwo kwishyura' : 'Payment method'}</th>
                <th className="py-4 px-6">{t.reports.colSoldBy}</th>
                <th className="py-4 px-6">{t.reports.colTimestamp}</th>
              </tr>
            </thead>
            <tbody className={`divide-y text-sm ${dark ? 'divide-[#202829]' : 'divide-slate-200'}`}>
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan="7" className={`py-12 text-center ${dark ? 'text-[#747E80]' : 'text-slate-400'}`}>
                    {t.reports.noSalesYet}
                  </td>
                </tr>
              ) : (
                filteredSales.map((s) => (
                  <tr
                    key={s.id}
                    className={`transition ${dark ? 'hover:bg-[#07090A]/50' : 'hover:bg-slate-50'}`}
                  >
                    <td className={`py-4 px-6 font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {s.product_name}
                    </td>
                    <td className={`py-4 px-6 font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {s.quantity_sold} {s.product_unit ? formatUnitLabel(s.product_unit, lang) : ''}
                    </td>
                    <td className={`py-4 px-6 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                      RWF {s.selling_price_at_time.toLocaleString()} / {s.product_unit ? formatUnitLabel(s.product_unit, lang) : t.reports.unitFallback}
                    </td>
                    <td className="py-4 px-6 text-[#08D9C0] font-semibold">
                      +RWF {s.profit.toLocaleString()}
                    </td>
                    <td className={`py-4 px-6 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                      {paymentMethodLabel(s.payment_method)}
                    </td>
                    <td className={`py-4 px-6 capitalize ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                      {soldByLabel(s)}
                    </td>
                    <td className={`py-4 px-6 text-xs ${dark ? 'text-[#747E80]' : 'text-slate-400'}`}>
                      {new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
