import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Package,
  Plus,
  Search,
  Sparkles,
  AlertTriangle,
  PackagePlus,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useApp } from '../context/useApp';
import AIShelfScannerModal from '../components/products/AIShelfScannerModal';
import {
  discreteProductUnits,
  formatUnitAmount,
  formatUnitLabel,
  productUnits,
  suggestProductUnit,
} from '../data/productUnits';
import { getTranslations } from '../data/translations';

export default function Products() {
  const { shop, user, products, addProduct, addStock, updateShopCredits, theme, lang } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';
  const isOwner = user.role === 'owner';
  const effectiveProductLimit =
    shop?.planCapabilities?.productLimit !== undefined
      ? shop.planCapabilities.productLimit
      : shop?.plan === 'free'
        ? 10
        : null;

  const [searchParams] = useSearchParams();
  const searchFromUrl = searchParams.get('search') || '';
  const [searchState, setSearchState] = useState(() => ({ source: searchFromUrl, value: searchFromUrl }));
  const search = searchState.source === searchFromUrl ? searchState.value : searchFromUrl;

  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'low' | 'in'
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [productToRestock, setProductToRestock] = useState(null);
  const [restockQuantity, setRestockQuantity] = useState('');
  const [name, setName] = useState('');
  const [buyingPrice, setBuyingPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('piece');
  const [unitManuallySelected, setUnitManuallySelected] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanSuccessMessage, setScanSuccessMessage] = useState('');

  const normalizedSearch = search.trim().toLocaleLowerCase();

  const filteredProducts = products.filter((product) => {
    const matchesSearch = [product.name, product.name_kv].some((itemName) =>
      itemName?.toLocaleLowerCase().includes(normalizedSearch)
    );
    if (!matchesSearch) return false;

    if (statusFilter === 'low') {
      return product.quantity <= product.low_stock_threshold;
    }
    if (statusFilter === 'in') {
      return product.quantity > product.low_stock_threshold;
    }
    return true;
  });

  const lowStockCount = products.filter((p) => p.quantity <= p.low_stock_threshold).length;
  const inStockCount = products.filter((p) => p.quantity > p.low_stock_threshold).length;

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    const success = await addProduct({
      name,
      name_kv: name.toLowerCase(),
      buying_price: Number(buyingPrice) || 0,
      selling_price: Number(sellingPrice) || 0,
      quantity: Number(quantity) || 0,
      unit,
      low_stock_threshold: 3,
    });
    if (success) {
      setName('');
      setBuyingPrice('');
      setSellingPrice('');
      setQuantity('');
      setUnit('piece');
      setUnitManuallySelected(false);
      setIsAddModalOpen(false);
    }
  };

  const handleRestock = async (e) => {
    e.preventDefault();
    if (!productToRestock) return;
    const success = await addStock(productToRestock.id, Number(restockQuantity));
    if (success) {
      setRestockQuantity('');
      setProductToRestock(null);
    }
  };

  const openAddProduct = () => {
    setName('');
    setBuyingPrice('');
    setSellingPrice('');
    setQuantity('');
    setUnit('piece');
    setUnitManuallySelected(false);
    setIsAddModalOpen(true);
  };

  const openScanner = () => {
    setScanSuccessMessage('');
    setIsScannerOpen(true);
  };

  useEffect(() => {
    const onTourOpenScanner = () => {
      setScanSuccessMessage('');
      setIsScannerOpen(true);
    };
    window.addEventListener('noza:tour-open-scanner', onTourOpenScanner);
    return () => window.removeEventListener('noza:tour-open-scanner', onTourOpenScanner);
  }, []);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 animate-fadeIn">
      {/* Top Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className={`text-2xl sm:text-3xl font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.products.title}
          </h2>
          <p className={`text-xs sm:text-sm mt-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
            {t.products.subtitle}
          </p>
        </div>
        {isOwner && <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <span
            className={`px-2.5 py-2 rounded-lg border text-xs font-semibold ${
              Number(shop.credits ?? 0) <= 0
                ? dark
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
                : dark
                ? 'bg-[#101516] border-[#242D2F] text-slate-200'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            {t.voice.aiCreditsRemaining(Number(shop.credits ?? 0))}
          </span>
          <button
            type="button"
            data-tour="products-scanner-btn"
            onClick={openScanner}
            className={`px-3.5 sm:px-4 py-2.5 rounded-lg border text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
              dark
                ? 'bg-[#101516] border-[#2A3537] text-slate-100 hover:border-[#08D9C0]'
                : 'bg-white border-slate-300 text-slate-800 hover:border-[#087E73]'
            }`}
          >
            <Sparkles className={`w-4 h-4 shrink-0 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
            <span>{t.products.aiShelfScanner}</span>
          </button>
          <button
            type="button"
            onClick={openAddProduct}
            className={`px-4 sm:px-5 py-2.5 rounded-lg font-semibold text-xs sm:text-sm transition-colors flex items-center gap-2 ${
              dark
                ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                : 'bg-[#087E73] text-white hover:bg-[#076c63]'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0 stroke-[3]" />
            <span>{t.products.addProduct}</span>
          </button>
        </div>}
      </div>

      {/* Plan Product Limit Meter */}
      {isOwner && effectiveProductLimit !== null && <div
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#087E73]/20 border border-[#08D9C0]/30 flex items-center justify-center text-[#08D9C0] shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <p className={`text-xs sm:text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
              {shop.plan === 'free' && effectiveProductLimit === 10
                ? t.products.freePlanUsage(products.length)
                : `${shop?.planCapabilities?.name || shop.plan}: ${products.length}/${effectiveProductLimit}`}
            </p>
            <p className={`text-[11px] sm:text-xs ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
              {t.products.freePlanUpgradeHint}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div
            className={`flex-1 sm:w-36 rounded-full h-2.5 overflow-hidden border ${
              dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <div
              className="bg-[#08D9C0] h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, (products.length / effectiveProductLimit) * 100)}%` }}
            />
          </div>
          <span className={`text-xs font-bold shrink-0 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {products.length}/{effectiveProductLimit}
          </span>
        </div>
      </div>}

      {/* AI Shelf Scan Import Success Banner */}
      {scanSuccessMessage && (
        <div
          className={`p-3.5 sm:p-4 rounded-xl border flex items-center justify-between gap-3 animate-fadeIn ${
            dark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{scanSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanSuccessMessage('')}
            className={`p-1 rounded-lg ${dark ? 'text-emerald-300 hover:text-white' : 'text-emerald-700 hover:text-emerald-950'}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Catalog Container */}
      <div
        className={`border rounded-xl overflow-hidden ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        {/* Search & Filter Toolbar */}
        <div
          className={`p-3.5 sm:p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            dark ? 'border-[#202829]' : 'border-slate-200'
          }`}
        >
          <div data-tour="products-search-bar" className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearchState({ source: searchFromUrl, value: e.target.value })}
              placeholder={t.products.searchPlaceholder}
              className={`w-full rounded-xl pl-9 pr-8 py-2 text-xs sm:text-sm transition focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] border ${
                dark
                  ? 'bg-[#07090A] border-[#202829] text-white placeholder-slate-400'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
              }`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearchState({ source: searchFromUrl, value: '' })}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 ${dark ? 'text-slate-300 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition shrink-0 active:scale-95 ${
                statusFilter === 'all'
                  ? 'bg-[#08D9C0] text-black font-bold'
                  : dark
                  ? 'bg-[#07090A] text-slate-300 hover:text-white border border-[#202829]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {lang === 'rw' ? 'Byose' : 'All'} ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('low')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition shrink-0 active:scale-95 ${
                statusFilter === 'low'
                  ? 'bg-amber-500 text-black font-bold'
                  : dark
                  ? 'bg-[#07090A] text-amber-400 hover:bg-amber-500/10 border border-amber-500/30'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
              }`}
            >
              {t.products.lowStock} ({lowStockCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('in')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition shrink-0 active:scale-95 ${
                statusFilter === 'in'
                  ? 'bg-emerald-500 text-black font-bold'
                  : dark
                  ? 'bg-[#07090A] text-emerald-400 hover:bg-emerald-500/10 border border-emerald-500/30'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
              }`}
            >
              {t.products.inStock} ({inStockCount})
            </button>
          </div>
        </div>

        {/* ============================================================ */}
        {/* MOBILE VIEW (< md): Ergonomic Product Cards */}
        {/* ============================================================ */}
        <div className={`block md:hidden divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-200'}`}>
          {filteredProducts.length === 0 ? (
            <div className={`py-12 text-center text-xs sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {normalizedSearch ? t.products.noMatch : t.products.noProducts}
            </div>
          ) : (
            filteredProducts.map((p) => {
              const margin = isOwner ? p.selling_price - p.buying_price : 0;
              const isLow = p.quantity <= p.low_stock_threshold;
              return (
                <div key={p.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className={`break-words font-bold text-sm sm:text-base ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {p.name}
                      </h4>
                      <p className={`text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {formatUnitLabel(p.unit, lang)}
                      </p>
                    </div>
                    {isLow ? (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                          dark
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" /> {t.products.lowStock}
                      </span>
                    ) : (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                          dark
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        }`}
                      >
                        {t.products.inStock}
                      </span>
                    )}
                  </div>

                  <div className={`grid ${isOwner ? 'grid-cols-3' : 'grid-cols-2'} gap-2 py-2 px-3 rounded-xl text-xs ${dark ? 'bg-[#0B0F10]' : 'bg-slate-50'}`}>
                    <div>
                      <span className={`text-[11px] block uppercase font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.products.colSelling}</span>
                      <span className={`break-words font-bold text-xs sm:text-sm ${dark ? 'text-white' : 'text-slate-900'}`}>
                        RWF {p.selling_price.toLocaleString()}
                      </span>
                    </div>
                    {isOwner && <div>
                      <span className={`text-[11px] block uppercase font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.products.colMargin}</span>
                      <span className={`break-words font-bold text-xs sm:text-sm ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
                        +RWF {margin.toLocaleString()}
                      </span>
                    </div>}
                    <div>
                      <span className={`text-[11px] block uppercase font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.products.colStock}</span>
                      <span className={`break-words font-bold text-xs sm:text-sm ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {formatUnitAmount(p.quantity, p.unit, lang)}
                      </span>
                    </div>
                  </div>

                  {isOwner && <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setProductToRestock(p);
                        setRestockQuantity('');
                      }}
                      className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                        dark
                          ? 'border-[#2A3537] text-slate-100 hover:border-[#08D9C0]'
                          : 'border-slate-300 text-slate-800 hover:border-[#087E73]'
                      }`}
                    >
                      <PackagePlus className="w-4 h-4" />
                      <span>{t.products.addStockBtn}</span>
                    </button>
                  </div>}
                </div>
              );
            })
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
                <th className="py-4 px-6">{t.products.colName}</th>
                {isOwner && <th className="py-4 px-6">{t.products.colCost}</th>}
                <th className="py-4 px-6">{t.products.colSelling}</th>
                {isOwner && <th className="py-4 px-6">{t.products.colMargin}</th>}
                <th className="py-4 px-6">{t.products.colStock}</th>
                <th className="py-4 px-6">{t.products.colStatus}</th>
                {isOwner && <th className="py-4 px-6 text-right">{t.products.colActions}</th>}
              </tr>
            </thead>
            <tbody className={`divide-y text-sm ${dark ? 'divide-[#202829]' : 'divide-slate-200'}`}>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={isOwner ? 7 : 4} className={`py-12 text-center ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {normalizedSearch ? t.products.noMatch : t.products.noProducts}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const margin = isOwner ? p.selling_price - p.buying_price : 0;
                  const isLow = p.quantity <= p.low_stock_threshold;
                  return (
                    <tr
                      key={p.id}
                      className={`transition ${dark ? 'hover:bg-[#07090A]/50' : 'hover:bg-slate-50'}`}
                    >
                      <td className={`py-4 px-6 font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {p.name}{' '}
                        <span className={`text-xs font-normal ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
                          ({formatUnitLabel(p.unit, lang)})
                        </span>
                      </td>
                      {isOwner && <td className={`py-4 px-6 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                        RWF {p.buying_price.toLocaleString()} / {formatUnitLabel(p.unit, lang)}
                      </td>}
                      <td className={`py-4 px-6 font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                        RWF {p.selling_price.toLocaleString()}{' '}
                        <span className={`font-normal text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>/ {formatUnitLabel(p.unit, lang)}</span>
                      </td>
                      {isOwner && <td className={`py-4 px-6 font-semibold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
                        +RWF {margin.toLocaleString()}
                      </td>}
                      <td className={`py-4 px-6 font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                        {formatUnitAmount(p.quantity, p.unit, lang)}
                      </td>
                      <td className="py-4 px-6">
                        {isLow ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold ${
                              dark
                                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3" /> {t.products.lowStock}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold ${
                              dark
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            }`}
                          >
                            {t.products.inStock}
                          </span>
                        )}
                      </td>
                      {isOwner && <td className="py-4 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setProductToRestock(p);
                            setRestockQuantity('');
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                            dark
                              ? 'border-[#2A3537] text-slate-100 hover:border-[#08D9C0]'
                              : 'border-slate-300 text-slate-800 hover:border-[#087E73]'
                          }`}
                        >
                          <PackagePlus className="w-3.5 h-3.5" />
                          {t.products.addStockBtn}
                        </button>
                      </td>}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================ */}
      {/* ADD PRODUCT MODAL (Scrollable, mobile-responsive) */}
      {/* ============================================================ */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-3 sm:p-4 animate-fadeIn">
          <div
            className={`border rounded-2xl p-5 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-xl ${
              dark ? 'bg-[#101516] border-[#202829] text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-bold">{t.products.modalAddTitle}</h3>
                <p className={`text-xs mt-0.5 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.products.modalAddSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className={`p-1.5 rounded-lg ${dark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                  {t.products.productNameLabel}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!unitManuallySelected) setUnit(suggestProductUnit(e.target.value));
                  }}
                  placeholder={t.products.productNamePlaceholder}
                  className={`w-full rounded-lg px-4 py-2.5 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white placeholder-slate-400' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                  }`}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                    {t.products.costPerUnit(formatUnitLabel(unit, lang))}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={buyingPrice}
                    onChange={(e) => setBuyingPrice(e.target.value)}
                    placeholder="900"
                    className={`w-full rounded-lg px-4 py-2.5 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white placeholder-slate-400' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                    {t.products.sellingPerUnit(formatUnitLabel(unit, lang))}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    placeholder="1250"
                    className={`w-full rounded-lg px-4 py-2.5 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white placeholder-slate-400' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                    }`}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                    {t.products.startingStock(formatUnitLabel(unit, lang))}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step={discreteProductUnits.has(unit) ? '1' : '0.01'}
                    inputMode="decimal"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="10"
                    className={`w-full rounded-lg px-4 py-2.5 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white placeholder-slate-400' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                    }`}
                    required
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                    {t.products.soldBy}
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => {
                      setUnit(e.target.value);
                      setUnitManuallySelected(true);
                    }}
                    className={`w-full rounded-xl px-3 py-2.5 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  >
                    {productUnits.map((productUnit) => (
                      <option key={productUnit.value} value={productUnit.value}>
                        {lang === 'rw' ? productUnit.labelRw : productUnit.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                {t.products.unitHint}
              </p>

              <div className={`flex items-center justify-end gap-3 pt-4 border-t ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
                    dark ? 'bg-[#07090A] text-[#B4BABB] hover:text-white' : 'bg-slate-100 text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#08D9C0] text-slate-950 font-semibold text-xs sm:text-sm hover:bg-[#07c8b1] transition-colors"
                >
                  {t.products.createProductBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* RESTOCK MODAL */}
      {/* ============================================================ */}
      {productToRestock && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-xl ${
              dark ? 'bg-[#101516] border-[#202829] text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between mb-2">
              <h3 className="text-lg font-bold">{t.products.restockTitle}</h3>
              <button
                type="button"
                onClick={() => setProductToRestock(null)}
                className={`p-1 rounded-lg ${dark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className={`text-xs sm:text-sm mb-4 ${dark ? 'text-slate-400' : 'text-slate-600'}`}>
              {productToRestock.name} · {t.products.currentStock}{' '}
              <strong className={dark ? 'text-white' : 'text-slate-900'}>
                {formatUnitAmount(productToRestock.quantity, productToRestock.unit, lang)}
              </strong>
            </p>
            <form onSubmit={handleRestock} className="space-y-4">
              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {t.products.qtyReceived(formatUnitLabel(productToRestock.unit, lang))}
                </label>
                <input
                  type="number"
                  min={discreteProductUnits.has(productToRestock.unit) ? '1' : '0.01'}
                  step={discreteProductUnits.has(productToRestock.unit) ? '1' : '0.01'}
                  inputMode="decimal"
                  value={restockQuantity}
                  onChange={(e) => setRestockQuantity(e.target.value)}
                  placeholder="e.g. 10"
                  className={`w-full rounded-lg px-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white placeholder-slate-400' : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                  required
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setProductToRestock(null)}
                  className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
                    dark ? 'text-slate-300 hover:bg-white/5' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#08D9C0] text-slate-950 font-semibold text-xs sm:text-sm hover:bg-[#07c8b1] transition-colors"
                >
                  {t.products.confirmStock}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ============================================================ */}
      {/* AI PAPER & SHELF SCANNER MODAL */}
      {/* ============================================================ */}
      <AIShelfScannerModal
        isOpen={isScannerOpen}
        onClose={() => {
          setIsScannerOpen(false);
          window.dispatchEvent(new CustomEvent('noza:tour-practice-ended'));
        }}
        dark={dark}
        lang={lang}
        shop={shop}
        products={products}
        addProduct={addProduct}
        addStock={addStock}
        updateShopCredits={updateShopCredits}
        onImported={({ created, restocked }) => {
          setScanSuccessMessage(t.products.importSuccessSummary(created, restocked));
        }}
      />
    </div>
  );
}
