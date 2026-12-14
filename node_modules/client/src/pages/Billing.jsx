import { useState, useEffect, useCallback } from 'react';
import { CreditCard, CheckCircle2, Clock, XCircle, Zap, Smartphone, Check } from 'lucide-react';
import { useApp } from '../context/useApp';
import { apiUrl } from '../api';
import { getTranslations } from '../data/translations';

const PAYMENT_PROVIDERS = [
  {
    provider: 'MTN_MOMO_RWA',
    name: 'MTN MoMo',
    description: 'Mobile Money',
    logo: '/payment-providers/mtn-rwanda.jpg',
  },
  {
    provider: 'AIRTEL_RWA',
    name: 'Airtel Money',
    description: 'Mobile Money',
    logo: '/payment-providers/airtel-rwanda.png',
  },
];

function getPlanPaymentKey(plan) {
  return plan?.paymentType || plan?.id || '';
}

function isPlanPurchasable(plan) {
  return Boolean(plan && plan.active !== false && plan.id !== 'free' && Number(plan.priceRwf) > 0);
}

export default function Billing() {
  const { shop, refreshShopData, theme, lang } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';
  const [selectedPlan, setSelectedPlan] = useState('');
  const [phone, setPhone] = useState(shop.phone || '');
  const [provider, setProvider] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [processing, setProcessing] = useState(false);
  const [payments, setPayments] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plansError, setPlansError] = useState('');

  useEffect(() => {
    if (shop.phone) {
      setPhone((prev) => prev || shop.phone);
    }
  }, [shop.phone]);

  const loadPlans = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/plans'), { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok || !Array.isArray(data.plans)) {
        throw new Error(data.message || 'Could not load payment plans.');
      }
      setPlans(data.plans);
      const availablePaymentTypes = data.plans
        .filter(isPlanPurchasable)
        .map(getPlanPaymentKey);
      setSelectedPlan((current) =>
        availablePaymentTypes.includes(current) ? current : availablePaymentTypes[0] || ''
      );
      setPlansError('');
    } catch (error) {
      console.error('Payment plan refresh failed', error);
      setPlansError(lang === 'rw'
        ? 'Ntibyashobotse kuvugurura amakuru ya gahunda z’ubwishyu.'
        : 'Could not refresh payment plan details. The displayed information may be outdated.');
    } finally {
      setLoadingPlans(false);
    }
  }, [lang]);

  const loadPayments = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/payments'), { credentials: 'include' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setPayments(data.items ?? []);
      }
    } catch {
      // Ignore offline history fetch error
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
    loadPayments();
  }, [loadPlans, loadPayments]);

  const hasPendingPayments = payments.some((p) => p.provider === 'pawapay' && p.status === 'pending');

  useEffect(() => {
    const syncBillingStatus = () => {
      if (document.visibilityState === 'hidden') return;
      loadPlans();
      loadPayments();
      refreshShopData().catch(() => {});
    };

    window.addEventListener('focus', syncBillingStatus);
    document.addEventListener('visibilitychange', syncBillingStatus);
    const intervalId = hasPendingPayments ? window.setInterval(syncBillingStatus, 10_000) : null;
    const planIntervalId = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') loadPlans();
    }, 30_000);

    return () => {
      window.removeEventListener('focus', syncBillingStatus);
      document.removeEventListener('visibilitychange', syncBillingStatus);
      if (intervalId) window.clearInterval(intervalId);
      window.clearInterval(planIntervalId);
    };
  }, [hasPendingPayments, loadPayments, loadPlans, refreshShopData]);

  const freeCfg = plans.find((plan) => plan.id === 'free');
  const dailyCfg = plans.find((plan) => plan.id === 'daily');
  const monthlyCfg = plans.find((plan) => plan.id === 'monthly');
  const dailyActive = Boolean(dailyCfg && dailyCfg.active !== false);
  const monthlyActive = Boolean(monthlyCfg && monthlyCfg.active !== false);
  const customPlans = plans.filter((plan) => !['free', 'daily', 'monthly'].includes(plan.id));
  const selectedPlanConfig = plans.find(
    (plan) => getPlanPaymentKey(plan) === selectedPlan || plan.id === selectedPlan
  );

  const formatWorkerLimit = (cfg, fallback) => {
    const limit = cfg?.workerLimit !== undefined ? cfg.workerLimit : fallback;
    if (limit === null) return t.landing.unlimitedWorkers;
    if (limit === 0) return t.landing.noWorkersIncluded;
    return t.landing.workerLimitCount(limit);
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setProcessing(true);
    try {
      const res = await fetch(apiUrl('/api/payments'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          phone: phone || shop.phone,
          type: selectedPlan,
          provider,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        const refUsed = data.payment?.provider_deposit_id || data.payment?.momo_ref || '';
        const providerName = PAYMENT_PROVIDERS.find((item) => item.provider === provider)?.name || provider;
        if (data.providerAccepted) {
          setSuccessMsg(t.billing.pendingSubmitted(providerName, refUsed));
        } else {
          setErrorMsg(t.billing.paymentStatusUnknown);
        }
        await Promise.all([loadPayments(), refreshShopData()]);
        setTimeout(() => setSuccessMsg(''), 7000);
      } else {
        setErrorMsg(data.message || t.billing.paymentFailed);
      }
    } catch {
      setErrorMsg(t.billing.paymentStatusUnknown);
      loadPayments();
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8 animate-fadeIn">
      <div>
        <h2 className={`text-2xl sm:text-3xl font-extrabold ${dark ? 'text-white' : 'text-slate-900'}`}>
          {t.billing.title}
        </h2>
        <p className={`text-xs sm:text-sm mt-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
          {t.billing.subtitle}
        </p>
      </div>

      {successMsg && (
        <div
          role="status"
          className={`p-4 rounded-xl border font-semibold text-xs sm:text-sm flex items-center gap-2.5 animate-fadeIn ${
            dark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className={`p-4 rounded-xl border font-semibold text-xs sm:text-sm ${
            dark ? 'bg-red-500/10 border-red-500/40 text-red-300' : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {errorMsg}
        </div>
      )}
      {plansError && (
        <p role="status" className={`text-xs sm:text-sm ${dark ? 'text-amber-300' : 'text-amber-800'}`}>
          {plansError}
        </p>
      )}

      {/* Plan Cards */}
      <div data-tour="billing-plans" className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {loadingPlans && plans.length === 0 && [0, 1, 2].map((item) => (
          <div
            key={item}
            className={`h-80 rounded-2xl border animate-pulse ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'}`}
          />
        ))}
        {!loadingPlans && plans.length === 0 && (
          <p className={`col-span-full rounded-2xl border p-6 text-center text-sm ${dark ? 'bg-[#101516] border-[#202829] text-[#B4BABB]' : 'bg-white border-slate-200 text-slate-600'}`}>
            {t.billing.noPlansAvailable}
          </p>
        )}
        {/* Starter Free Plan */}
        {freeCfg && <div
          className={`p-5 sm:p-6 rounded-2xl border transition-colors flex flex-col justify-between ${
            shop.plan === 'free'
              ? 'border-[#08D9C0]'
              : dark
              ? 'border-[#202829]'
              : 'border-slate-200'
          } ${dark ? 'bg-[#101516]' : 'bg-white'}`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-bold uppercase tracking-wider ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
                {t.billing.starter}
              </span>
              {shop.plan === 'free' && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#08D9C0]/20 text-[#08D9C0]">
                  {t.billing.currentActive}
                </span>
              )}
            </div>
            <h3 className={`text-xl sm:text-2xl font-black ${dark ? 'text-white' : 'text-slate-900'}`}>
              {freeCfg?.name || t.billing.freePlan}
            </h3>
            <p className={`text-xs sm:text-sm mt-2 leading-relaxed ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
              {freeCfg?.description || t.billing.freeDesc}
            </p>
            <ul className={`space-y-2 mt-5 text-xs sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
              {(freeCfg?.features?.length ? freeCfg.features : [t.billing.freeFeat1, t.billing.freeFeat2, t.billing.freeFeat3]).map((feat) => (
                <li key={feat} className="flex items-center gap-2"><Check className="w-4 h-4 text-[#08D9C0] shrink-0" /> {feat}</li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                {formatWorkerLimit(freeCfg, 1)}
              </span>
              {freeCfg?.workerPerformanceEnabled && (
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73]'}`}>
                  {t.landing.workerPerformanceIncluded}
                </span>
              )}
            </div>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-[#202829]">
            <span className="text-xs font-bold text-[#08D9C0] block text-center">
              {shop.plan === 'free' ? t.billing.currentActive : 'Free Tier'}
            </span>
          </div>
        </div>}

        {/* Daily Mobile Money Plan */}
        {dailyCfg && <div
          onClick={() => dailyActive && setSelectedPlan('200_daily')}
          className={`p-5 sm:p-6 rounded-3xl border transition-all flex flex-col justify-between shadow-sm relative ${
            !dailyActive ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
          } ${
            selectedPlan === '200_daily'
              ? 'border-[#08D9C0] ring-2 ring-[#08D9C0] shadow-lg shadow-[#08D9C0]/15'
              : dark
              ? 'border-[#202829] hover:border-slate-700'
              : 'border-slate-200 hover:border-slate-300'
          } ${dark ? 'bg-[#101516]' : 'bg-white'}`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#08D9C0]">
                {dailyCfg?.name || t.billing.popularDaily}
              </span>
              <div className="flex items-center gap-2">
                {shop.plan === 'daily' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#08D9C0]/20 text-[#08D9C0]">
                    {t.billing.currentActive}
                  </span>
                )}
                {selectedPlan === '200_daily' && (
                  <div className="w-5 h-5 rounded-full bg-[#08D9C0] text-black flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                )}
              </div>
            </div>
            <h3 className={`text-xl sm:text-2xl font-black ${dark ? 'text-white' : 'text-slate-900'}`}>
              {dailyCfg.priceRwf.toLocaleString()} RWF <span className={`text-xs font-normal ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>{dailyCfg.durationDays ? `/ ${dailyCfg.durationDays}d` : t.billing.perDay}</span>
            </h3>
            <p className={`text-xs sm:text-sm mt-2 leading-relaxed ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
              {dailyCfg?.description || t.billing.dailyDesc}
            </p>
            <ul className={`space-y-2 mt-5 text-xs sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
              {(dailyCfg?.features?.length ? dailyCfg.features : [t.billing.dailyFeat1, t.billing.dailyFeat2, t.billing.dailyFeat3]).map((feat) => (
                <li key={feat} className="flex items-center gap-2"><Check className="w-4 h-4 text-[#08D9C0] shrink-0" /> {feat}</li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                {formatWorkerLimit(dailyCfg, 3)}
              </span>
              {dailyCfg?.workerPerformanceEnabled && (
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73]'}`}>
                  {t.landing.workerPerformanceIncluded}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={!dailyActive}
            onClick={(e) => {
              e.stopPropagation();
              if (dailyActive) setSelectedPlan('200_daily');
            }}
            className={`w-full py-3 rounded-xl font-bold text-xs sm:text-sm transition-all mt-6 active:scale-95 disabled:opacity-50 ${
              selectedPlan === '200_daily'
                ? 'bg-[#08D9C0] text-black shadow-md shadow-[#08D9C0]/20'
                : dark
                ? 'bg-[#07090A] border border-[#202829] text-white hover:border-[#08D9C0]'
                : 'bg-slate-100 border border-slate-200 text-slate-800 hover:border-[#087E73]'
            }`}
          >
            {dailyActive ? t.billing.selectDaily : 'Unavailable'}
          </button>
        </div>}

        {/* Monthly Mobile Money Plan */}
        {monthlyCfg && <div
          onClick={() => monthlyActive && setSelectedPlan('5000_monthly')}
          className={`p-5 sm:p-6 rounded-3xl border transition-all flex flex-col justify-between shadow-sm relative ${
            !monthlyActive ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
          } ${
            selectedPlan === '5000_monthly'
              ? 'border-[#08D9C0] ring-2 ring-[#08D9C0] shadow-lg shadow-[#08D9C0]/15'
              : dark
              ? 'border-[#202829] hover:border-slate-700'
              : 'border-slate-200 hover:border-slate-300'
          } ${dark ? 'bg-[#101516]' : 'bg-white'}`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                {monthlyCfg?.name || t.billing.bestValue}
              </span>
              <div className="flex items-center gap-2">
                {shop.plan === 'monthly' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#08D9C0]/20 text-[#08D9C0]">
                    {t.billing.currentActive}
                  </span>
                )}
                {selectedPlan === '5000_monthly' && (
                  <div className="w-5 h-5 rounded-full bg-[#08D9C0] text-black flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                )}
              </div>
            </div>
            <h3 className={`text-xl sm:text-2xl font-black ${dark ? 'text-white' : 'text-slate-900'}`}>
              {monthlyCfg.priceRwf.toLocaleString()} RWF <span className={`text-xs font-normal ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>{monthlyCfg.durationDays ? `/ ${monthlyCfg.durationDays}d` : t.billing.perMonth}</span>
            </h3>
            <p className={`text-xs sm:text-sm mt-2 leading-relaxed ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
              {monthlyCfg?.description || t.billing.monthlyDesc}
            </p>
            <ul className={`space-y-2 mt-5 text-xs sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
              {(monthlyCfg?.features?.length ? monthlyCfg.features : [t.billing.monthlyFeat1, t.billing.monthlyFeat2, t.billing.monthlyFeat3]).map((feat) => (
                <li key={feat} className="flex items-center gap-2"><Check className="w-4 h-4 text-[#08D9C0] shrink-0" /> {feat}</li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                {formatWorkerLimit(monthlyCfg, null)}
              </span>
              {(monthlyCfg ? monthlyCfg.workerPerformanceEnabled : true) && (
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73]'}`}>
                  {t.landing.workerPerformanceIncluded}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={!monthlyActive}
            onClick={(e) => {
              e.stopPropagation();
              if (monthlyActive) setSelectedPlan('5000_monthly');
            }}
            className={`w-full py-3 rounded-xl font-bold text-xs sm:text-sm transition-all mt-6 active:scale-95 disabled:opacity-50 ${
              selectedPlan === '5000_monthly'
                ? 'bg-[#08D9C0] text-black shadow-md shadow-[#08D9C0]/20'
                : dark
                ? 'bg-[#07090A] border border-[#202829] text-white hover:border-[#08D9C0]'
                : 'bg-slate-100 border border-slate-200 text-slate-800 hover:border-[#087E73]'
            }`}
          >
            {monthlyActive ? t.billing.selectMonthly : 'Unavailable'}
          </button>
        </div>}

        {customPlans.map((plan) => {
          const customPlanKey = getPlanPaymentKey(plan);
          const customPurchasable = isPlanPurchasable(plan);
          const isSelected = Boolean(customPlanKey && selectedPlan === customPlanKey);
          return (
            <div
              key={plan.id}
              onClick={() => customPurchasable && setSelectedPlan(customPlanKey)}
              className={`p-5 sm:p-6 rounded-3xl border transition-all flex flex-col justify-between shadow-sm relative ${
                !customPurchasable ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${
                isSelected
                  ? 'border-[#08D9C0] ring-2 ring-[#08D9C0] shadow-lg shadow-[#08D9C0]/15'
                  : dark
                  ? 'border-[#202829] hover:border-slate-700'
                  : 'border-slate-200 hover:border-slate-300'
              } ${dark ? 'bg-[#101516]' : 'bg-white'}`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#08D9C0]">
                    {plan.name}
                  </span>
                  <div className="flex items-center gap-2">
                    {shop.plan === plan.id && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#08D9C0]/20 text-[#08D9C0]">
                        {t.billing.currentActive}
                      </span>
                    )}
                    {isSelected && (
                      <div className="w-5 h-5 rounded-full bg-[#08D9C0] text-black flex items-center justify-center">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    )}
                    {plan.active === false && (
                      <span className={`text-[10px] font-bold ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {t.billing.unavailable}
                      </span>
                    )}
                  </div>
                </div>
                <h3 className={`text-xl sm:text-2xl font-black ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {Number(plan.priceRwf).toLocaleString()} RWF
                  <span className={`text-xs font-normal ml-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
                    {plan.durationDays ? `/ ${plan.durationDays}d` : ''}
                  </span>
                </h3>
                <p className={`text-xs sm:text-sm mt-2 leading-relaxed ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                  {plan.description}
                </p>
                <ul className={`space-y-2 mt-5 text-xs sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {(plan.features || []).map((feature) => (
                    <li key={`${plan.id}-${feature}`} className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-[#08D9C0] shrink-0" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                    {formatWorkerLimit(plan, null)}
                  </span>
                  {plan.workerPerformanceEnabled && (
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dark ? 'bg-[#07090A] border border-[#202829] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73]'}`}>
                      {t.landing.workerPerformanceIncluded}
                    </span>
                  )}
                </div>
              </div>
              {customPurchasable ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedPlan(customPlanKey);
                  }}
                  className={`w-full py-3 rounded-xl font-bold text-xs sm:text-sm transition-all mt-6 active:scale-95 ${
                    isSelected
                      ? 'bg-[#08D9C0] text-black shadow-md shadow-[#08D9C0]/20'
                      : dark
                      ? 'bg-[#07090A] border border-[#202829] text-white hover:border-[#08D9C0]'
                      : 'bg-slate-100 border border-slate-200 text-slate-800 hover:border-[#087E73]'
                  }`}
                >
                  {lang === 'rw' ? `Hitamo ${plan.name}` : `Select ${plan.name}`}
                </button>
              ) : (
                <p className={`mt-6 pt-4 border-t text-center text-xs font-semibold ${dark ? 'border-[#202829] text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                  {plan.active === false ? t.billing.unavailable : t.billing.onlinePurchaseUnavailable}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Mobile Money Payment Form */}
      <div
        className={`border rounded-3xl p-5 sm:p-8 max-w-xl mx-auto shadow-sm transition-colors ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-[#087E73]/20 border border-[#08D9C0]/30 flex items-center justify-center text-[#08D9C0] shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h3 className={`font-bold text-base sm:text-lg ${dark ? 'text-white' : 'text-slate-900'}`}>
              {t.billing.payTitle}
            </h3>
            <p className={`text-xs ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
              {t.billing.selectedPrefix}{' '}
              {selectedPlanConfig
                ? `${Number(selectedPlanConfig.priceRwf).toLocaleString()} RWF ${selectedPlanConfig.name}`
                : t.billing.noPurchasablePlans}
            </p>
          </div>
        </div>

        <form onSubmit={handlePayment} className="space-y-4">
          <fieldset>
            <legend className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
              {t.billing.providerLabel}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              {PAYMENT_PROVIDERS.map((item) => {
                const selected = provider === item.provider;
                return (
                  <button
                    key={item.provider}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setProvider(item.provider)}
                    className={`relative min-h-32 rounded-2xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#08D9C0] ${
                      selected
                        ? 'border-[#08D9C0] bg-[#087E73]/15 ring-2 ring-[#08D9C0]/50'
                        : dark
                        ? 'border-[#202829] bg-[#07090A] hover:border-slate-600'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-400'
                    }`}
                  >
                    {selected && (
                      <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#08D9C0] text-black">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                    <span className="flex h-14 items-center justify-center rounded-xl bg-white px-3">
                      <img
                        src={item.logo}
                        alt={`${item.name} logo`}
                        loading="lazy"
                        decoding="async"
                        className="max-h-10 max-w-full object-contain"
                      />
                    </span>
                    <span className={`mt-2 block text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {item.name}
                    </span>
                    <span className={`mt-0.5 block text-[11px] ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
                      {item.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
              {t.billing.shopPhoneLabel}
            </label>
            <div className="relative">
              <Smartphone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="250788000001"
                className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                  dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
                required
              />
            </div>
          </div>

          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-center gap-3 ${
              dark ? 'bg-[#07090A] border-[#202829] text-slate-300' : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            <Smartphone className="w-5 h-5 text-amber-400 shrink-0" />
            <p className="leading-relaxed">
              {lang === 'rw'
                ? 'Uzakira ubutumwa bwo kwemeza kwishyura kuri Mobile Money wahisemo. Ipaki izafunguka ari uko PawaPay yemeje ko amafaranga yakiriwe.'
                : 'Approve the mobile-money prompt on your phone. Your plan activates only after PawaPay confirms the funds were collected.'}
            </p>
          </div>

          <button
            type="submit"
            disabled={processing || hasPendingPayments || !provider || !selectedPlan}
            className={`w-full py-3.5 rounded-xl font-bold text-sm sm:text-base transition-colors flex items-center justify-center gap-2 mt-4 disabled:opacity-50 ${
              dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
            }`}
          >
            {processing ? (
              <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <Zap className="w-5 h-5" />
            )}
            <span>{processing ? t.common.processing : hasPendingPayments ? t.billing.pendingExists : t.billing.authorizeBtn}</span>
          </button>
        </form>
      </div>

      {/* Payment History & Provider Status */}
      <div
        className={`border rounded-3xl p-5 sm:p-6 transition-colors ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h3 className={`font-bold text-base sm:text-lg ${dark ? 'text-white' : 'text-slate-900'}`}>
              {t.billing.historyTitle}
            </h3>
            <p className={`text-xs ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
              {t.billing.historySubtitle}
            </p>
          </div>
        </div>

        {loadingHistory ? (
          <div className="space-y-2 py-4">
            <div className={`h-10 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
            <div className={`h-10 rounded-xl animate-pulse ${dark ? 'bg-[#1A2123]' : 'bg-slate-100'}`} />
          </div>
        ) : payments.length === 0 ? (
          <p className={`text-xs sm:text-sm py-6 text-center ${dark ? 'text-[#747E80]' : 'text-slate-500'}`}>
            {t.billing.historyEmpty}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 pr-4 font-semibold">{t.billing.colRef}</th>
                  <th className="py-2.5 px-4 font-semibold">{t.billing.colPlan}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t.billing.colAmount}</th>
                  <th className="py-2.5 px-4 font-semibold">{t.billing.colStatus}</th>
                  <th className="py-2.5 pl-4 font-semibold">{t.billing.colReviewed}</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                {payments.map((p) => (
                  <tr key={p.id} className={dark ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-50'}>
                    <td className={`py-3 pr-4 font-mono tabular-nums font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {p.momo_ref}
                    </td>
                    <td className={`py-3 px-4 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {p.plan_name ||
                        plans.find((plan) => plan.id === p.type || plan.paymentType === p.type)?.name ||
                        (p.type === '5000_monthly' ? 'Monthly' : p.type === '200_daily' ? 'Daily' : p.type)}
                    </td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {Number(p.amount).toLocaleString()} RWF
                    </td>
                    <td className="py-3 px-4">
                      {p.status === 'paid' ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-500 font-semibold">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{t.billing.statusPaid}</span>
                        </span>
                      ) : p.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1.5 text-red-500 font-semibold">
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>{t.billing.statusRejected}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-amber-500 font-semibold">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>{p.provider === 'pawapay' ? t.billing.statusPending : t.billing.statusManualPending}</span>
                        </span>
                      )}
                    </td>
                    <td className={`py-3 pl-4 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                      {p.review_note || '—'}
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
