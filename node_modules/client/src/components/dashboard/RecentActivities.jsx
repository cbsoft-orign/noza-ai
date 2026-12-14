import { Zap, Package, User, ShoppingCart } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { getTranslations } from '../../data/translations';

export default function RecentActivities() {
  const { activities, theme, lang } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';

  return (
    <div
      className={`border rounded-2xl p-4 sm:p-6 flex flex-col justify-between transition-colors ${
        dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
      }`}
    >
      <div className="flex items-center gap-2.5 sm:gap-3 mb-4 sm:mb-5">
        <div
          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
            dark ? 'bg-[#07090A] border-[#242D2F] text-[#08D9C0]' : 'bg-slate-50 border-slate-200 text-[#087E73]'
          }`}
        >
          <Zap className="w-4 h-4" />
        </div>
        <div>
          <h3 className={`font-bold text-sm sm:text-base ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.dashboard.recentActivities}
          </h3>
          <p className={`text-[11px] sm:text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {t.dashboard.liveEventLog}
          </p>
        </div>
      </div>

      <div className="space-y-2.5 sm:space-y-3">
        {activities.length === 0 ? (
          <p className={`text-xs sm:text-sm py-8 text-center ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {t.dashboard.noActivities}
          </p>
        ) : (
          activities.slice(0, 4).map((act, idx) => (
            <div
              key={act.id || idx}
              className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition ${
                dark ? 'bg-[#07090A] border-[#202829]' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                    dark ? 'bg-[#101516] border-[#242D2F] text-[#08D9C0]' : 'bg-white border-slate-200 text-[#087E73]'
                  }`}
                >
                  {act.type === 'sale' ? (
                    <ShoppingCart className="w-4 h-4" />
                  ) : act.type === 'customer' ? (
                    <User className="w-4 h-4" />
                  ) : (
                    <Package className="w-4 h-4" />
                  )}
                </div>
                <p className={`text-xs sm:text-sm font-semibold truncate ${dark ? 'text-white' : 'text-slate-800'}`}>
                  {act.text}
                </p>
              </div>
              <span className={`text-[11px] ${dark ? 'text-slate-300' : 'text-slate-500'} shrink-0`}>
                {act.time}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
