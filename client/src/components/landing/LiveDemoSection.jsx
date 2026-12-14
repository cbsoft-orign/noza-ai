import { useState } from 'react';
import { Check, Globe, RotateCcw, TrendingUp, Wallet } from 'lucide-react';

const MARKET_ROWS = [
  { id: 'rice', en: 'Rice', rw: 'Umuceri', a: 1450, b: 1400, c: 1500 },
  { id: 'potatoes', en: 'Potatoes', rw: 'Ibirayi', a: 320, b: 300, c: 340 },
  { id: 'sugar', en: 'Sugar', rw: 'Isukari', a: 1250, b: 1280, c: 1200 },
];

const SALES_PRESETS = [
  { value: 20000, label: '20K' },
  { value: 100000, label: '100K' },
  { value: 250000, label: '250K' },
  { value: 500000, label: '500K' },
];

export default function LiveDemoSection({
  dark,
  lang,
  t,
  stockItems,
  totals,
  logs,
  dailyPlanPrice = 200,
  monthlyPlanPrice = 5000,
  onResetDemo,
}) {
  const [dailySales, setDailySales] = useState(100000);
  const [marginPct, setMarginPct] = useState(20);

  const monthlyProfit = Math.round(dailySales * (marginPct / 100) * 30);
  const monthlyPlanSavings = dailyPlanPrice * 30 - monthlyPlanPrice;

  return (
    <section id="demo" className="py-12 sm:py-16 scroll-mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
          {t.landing.demoEyebrow}
        </p>
        <h2 className={`text-2xl sm:text-3xl font-bold tracking-tight max-w-2xl ${dark ? 'text-white' : 'text-slate-950'}`}>
          {t.landing.demoTitle}
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 mt-8 items-start">
          {/* Left Panel: Live Stock Board */}
          <div
            className={`rounded-xl border p-5 sm:p-6 ${
              dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2.5">
                <TrendingUp className={`w-5 h-5 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
                <h3 className={`text-lg sm:text-xl font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {t.landing.stockTitle}
                </h3>
              </div>
              {totals.items > 0 && typeof onResetDemo === 'function' && (
                <button
                  type="button"
                  onClick={onResetDemo}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors ${
                    dark
                      ? 'border-[#242D2F] bg-[#07090A] text-slate-300 hover:border-[#08D9C0] hover:text-[#08D9C0]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-[#087E73] hover:text-[#087E73]'
                  }`}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t.landing.resetDemo}</span>
                </button>
              )}
            </div>
            <p className={`text-xs sm:text-sm mb-6 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {t.landing.stockHint}
            </p>

            {/* KPIs */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mb-6">
              <div className={`rounded-xl p-3 border ${dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`block text-[11px] font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.landing.kpiSales}
                </span>
                <b className={`text-xs sm:text-base font-bold tabular-nums break-words ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {totals.sales.toLocaleString()} RWF
                </b>
              </div>
              <div className={`rounded-xl p-3 border ${dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`block text-[11px] font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.landing.kpiProfit}
                </span>
                <b className={`text-xs sm:text-base font-bold tabular-nums break-words ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
                  {Math.round(totals.profit).toLocaleString()} RWF
                </b>
              </div>
              <div className={`rounded-xl p-3 border ${dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`block text-[11px] font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.landing.kpiItems}
                </span>
                <b className={`text-xs sm:text-base font-bold tabular-nums ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {totals.items}
                </b>
              </div>
            </div>

            {/* Live Stock Bars */}
            <div className="space-y-4">
              {Object.values(stockItems).map((item) => {
                const pct = Math.max(0, Math.min(100, (item.stock / item.max) * 100));
                const isLow = pct < 30;
                return (
                  <div key={item.id}>
                    <div className="flex items-center justify-between text-xs sm:text-sm font-semibold mb-1.5">
                      <span className={dark ? 'text-white' : 'text-slate-900'}>
                        {lang === 'rw' ? item.rw : item.en}
                      </span>
                      <span className={`tabular-nums ${isLow ? 'text-amber-500' : dark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {item.stock} {item.unit} {t.landing.leftUnit}
                      </span>
                    </div>
                    <div className={`h-2.5 rounded-full overflow-hidden ${dark ? 'bg-[#07090A]' : 'bg-slate-100'}`}>
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isLow ? 'bg-amber-500' : dark ? 'bg-[#08D9C0]' : 'bg-[#087E73]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Sale Log */}
            <div className={`mt-6 pt-4 border-t ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
              {logs.length === 0 ? (
                <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.landing.emptyLog}
                </p>
              ) : (
                <div className="max-h-32 overflow-y-auto space-y-1.5">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className={`text-xs py-1.5 border-b border-dashed last:border-b-0 ${
                        dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      {entry.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Profit Calculator + Village Market Compare */}
          <div className="space-y-5">
            {/* Profit Calculator */}
            <div
              className={`rounded-xl border p-5 sm:p-6 ${
                dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-1">
                <Wallet className={`w-5 h-5 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
                <h3 className={`text-lg sm:text-xl font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {t.landing.calcTitle}
                </h3>
              </div>
              <p className={`text-xs sm:text-sm mb-5 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                {t.landing.calcHint}
              </p>

              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold mb-2">
                    <label htmlFor="landingSalesRange" className={dark ? 'text-slate-200' : 'text-slate-800'}>
                      {t.landing.calcSales}
                    </label>
                    <span className={`tabular-nums ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
                      {dailySales.toLocaleString()} RWF
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {SALES_PRESETS.map((preset) => {
                      const active = dailySales === preset.value;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => setDailySales(preset.value)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                            active
                              ? dark
                                ? 'bg-[#08D9C0] border-[#08D9C0] text-slate-950'
                                : 'bg-[#087E73] border-[#087E73] text-white'
                              : dark
                              ? 'bg-[#07090A] border-[#242D2F] text-slate-300 hover:border-[#08D9C0]'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-[#087E73]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    id="landingSalesRange"
                    type="range"
                    min="20000"
                    max="1000000"
                    step="10000"
                    value={dailySales}
                    onChange={(event) => setDailySales(Number(event.target.value))}
                    className={`w-full cursor-pointer ${dark ? 'accent-[#08D9C0]' : 'accent-[#087E73]'}`}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs sm:text-sm font-semibold mb-2">
                    <label htmlFor="landingMarginRange" className={dark ? 'text-slate-200' : 'text-slate-800'}>
                      {t.landing.calcMargin}
                    </label>
                    <span className={dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}>
                      {marginPct}%
                    </span>
                  </div>
                  <input
                    id="landingMarginRange"
                    type="range"
                    min="5"
                    max="60"
                    step="1"
                    value={marginPct}
                    onChange={(event) => setMarginPct(Number(event.target.value))}
                    className={`w-full cursor-pointer ${dark ? 'accent-[#08D9C0]' : 'accent-[#087E73]'}`}
                  />
                </div>

                <div
                  className={`rounded-xl p-4 border ${
                    dark
                      ? 'bg-[#07090A] border-[#202829] text-white'
                      : 'bg-teal-50/70 border-teal-200 text-slate-900'
                  }`}
                >
                  <p className={`text-xs font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {t.landing.calcMonthlyLabel}
                  </p>
                  <p className={`text-2xl sm:text-3xl font-bold mt-1 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
                    {monthlyProfit.toLocaleString()} RWF
                  </p>
                  {monthlyPlanSavings > 0 && (
                    <p className={`text-xs mt-1 ${dark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {t.landing.calcSavingsNote(monthlyPlanSavings.toLocaleString())}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Village Price Compare Table */}
            <div
              className={`rounded-xl border p-5 sm:p-6 ${
                dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-1">
                <Globe className={`w-5 h-5 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
                <h3 className={`text-lg sm:text-xl font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {t.landing.mktTitle}
                </h3>
              </div>
              <p className={`text-xs sm:text-sm mb-4 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                {t.landing.mktHint}
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[360px]">
                  <thead>
                    <tr className={`border-b ${dark ? 'border-[#202829] text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                      <th className="py-2.5 pr-3 font-bold uppercase text-[11px] tracking-wider">{t.landing.mktItem}</th>
                      <th className="py-2.5 px-2 font-bold uppercase text-[11px] tracking-wider">{t.landing.mktA}</th>
                      <th className="py-2.5 px-2 font-bold uppercase text-[11px] tracking-wider">{t.landing.mktB}</th>
                      <th className="py-2.5 pl-2 font-bold uppercase text-[11px] tracking-wider">{t.landing.mktC}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MARKET_ROWS.map((row) => {
                      const lowest = Math.min(row.a, row.b, row.c);
                      const prices = [row.a, row.b, row.c];
                      return (
                        <tr
                          key={row.id}
                          className={`border-b last:border-b-0 transition-colors ${
                            dark
                              ? 'border-[#202829] hover:bg-white/[0.02]'
                              : 'border-slate-100 hover:bg-slate-50/70'
                          }`}
                        >
                          <td className={`py-3 pr-3 font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                            {lang === 'rw' ? row.rw : row.en}
                          </td>
                          {prices.map((price, idx) => {
                            const isBest = price === lowest;
                            return (
                              <td
                                key={idx}
                                className={`py-3 px-2 whitespace-nowrap tabular-nums ${
                                  isBest
                                    ? `font-bold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`
                                    : dark
                                    ? 'text-slate-300'
                                    : 'text-slate-600'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <span>{price.toLocaleString()} RWF</span>
                                  {isBest && (
                                    <span
                                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        dark
                                          ? 'bg-[#08D9C0]/15 text-[#08D9C0]'
                                          : 'bg-teal-50 text-[#087E73]'
                                      }`}
                                    >
                                      <Check className="w-2.5 h-2.5 shrink-0" />
                                      <span>{t.landing.lowestLabel}</span>
                                    </span>
                                  )}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <p className={`text-[11px] mt-3 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                {t.landing.mktNote}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
