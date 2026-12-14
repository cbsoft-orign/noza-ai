import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Clock3, CreditCard } from 'lucide-react';
import { getTranslations } from '../../data/translations';

const MINUTE_MS = 60 * 1000;

function getPlanName(shop, t) {
  if (shop?.planCapabilities?.name) return shop.planCapabilities.name;
  if (shop?.plan === 'monthly') return t.dashboard.monthlyPlanName;
  if (shop?.plan === 'daily') return t.dashboard.dailyPlanName;
  if (!shop?.plan || shop.plan === 'free') return t.billing.freePlan;
  return shop.plan;
}

function formatRemainingTime(milliseconds, t) {
  const totalMinutes = Math.max(1, Math.ceil(milliseconds / MINUTE_MS));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return t.dashboard.remainingTime(days, hours, minutes);
}

export default function SubscriptionStatus({ shop, theme, lang }) {
  const navigate = useNavigate();
  const t = getTranslations(lang);
  const dark = theme === 'dark';
  const isFree = shop.plan === 'free';
  const expiryDate = shop.plan_expires_at ? new Date(shop.plan_expires_at) : null;
  const validExpiry = expiryDate && Number.isFinite(expiryDate.getTime());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const expired = validExpiry && expiryDate.getTime() <= now;
  const remaining = validExpiry && !expired
    ? formatRemainingTime(expiryDate.getTime() - now, t)
    : null;
  const formattedExpiry = validExpiry
    ? new Intl.DateTimeFormat(lang === 'rw' ? 'rw-RW' : 'en-RW', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(expiryDate)
    : null;
  const statusLabel = isFree
    ? t.dashboard.freePlanStatus
    : expired
      ? t.dashboard.subscriptionExpired
      : remaining
        ? t.dashboard.subscriptionActive
        : t.dashboard.subscriptionStatusUnavailable;
  const isActive = !isFree && !expired && Boolean(remaining);

  return (
    <section
      aria-label={t.dashboard.subscriptionPlan}
      className={`rounded-2xl border p-5 sm:p-6 shadow-sm ${
        dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
      }`}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#08D9C0]/15 text-[#08D9C0]">
            <CreditCard className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className={`text-xs font-semibold uppercase tracking-wider ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {t.dashboard.subscriptionPlan}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h3 className={`text-lg font-extrabold ${dark ? 'text-white' : 'text-slate-900'}`}>
                {getPlanName(shop, t)}
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  expired
                    ? 'bg-red-500/10 text-red-500'
                    : isActive
                      ? 'bg-emerald-500/10 text-emerald-500'
                      : dark ? 'bg-slate-700/50 text-slate-300' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {isActive && <CheckCircle2 className="h-3 w-3" />}
                {statusLabel}
              </span>
            </div>
          </div>
        </div>

        <div className={`sm:min-w-52 sm:text-right ${expired ? 'text-red-500' : dark ? 'text-white' : 'text-slate-900'}`}>
          <p className={`flex items-center gap-1.5 text-xs font-medium sm:justify-end ${dark && !expired ? 'text-slate-400' : expired ? 'text-red-500' : 'text-slate-500'}`}>
            <Clock3 className="h-3.5 w-3.5" />
            {t.dashboard.timeRemaining}
          </p>
          <p className="mt-1 text-xl font-black tabular-nums">
            {isFree
              ? t.dashboard.noExpiry
              : expired
                ? t.dashboard.subscriptionExpired
                : remaining || t.dashboard.expiryUnavailable}
          </p>
        </div>
      </div>

      <div className={`mt-5 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between ${
        dark ? 'border-[#202829]' : 'border-slate-100'
      }`}>
        <p className={`flex items-center gap-2 text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
          <CalendarClock className="h-4 w-4 shrink-0" />
          <span>
            {isFree
              ? t.dashboard.freePlanNote
              : validExpiry
                ? `${expired ? t.dashboard.expiredOn : t.dashboard.expiresOn} ${formattedExpiry}`
                : t.dashboard.expiryUnavailable}
          </span>
        </p>
        <button
          type="button"
          onClick={() => navigate('/billing')}
          className="shrink-0 rounded-xl bg-[#08D9C0] px-4 py-2.5 text-xs font-bold text-black transition hover:bg-[#07c5ae] active:scale-95"
        >
          {t.dashboard.managePlan}
        </button>
      </div>
    </section>
  );
}
