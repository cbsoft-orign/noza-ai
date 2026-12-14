import { useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { getTranslations } from '../../data/translations';

export default function WelcomeHeader() {
  const { lang, user, shop, theme } = useApp();
  const navigate = useNavigate();
  const t = getTranslations(lang);
  const dark = theme === 'dark';

  return (
    <div
      data-tour="dashboard-welcome"
      className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4"
    >
      <div>
        <h2 className={`text-2xl sm:text-3xl font-bold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
          {t.dashboard.welcomeBack}{' '}
          <span className={dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}>
            {user.name || 'Owner'}!
          </span>
        </h2>
        <p className={`text-xs sm:text-sm mt-1 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
          {t.dashboard.subtitle(shop.name || 'Duka', shop.village || 'Kigali')}
        </p>
      </div>

      {user.role === 'owner' && (
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => navigate('/billing')}
          className={`px-3.5 py-1.5 rounded-xl border flex items-center gap-2 transition ${
            dark ? 'bg-[#101516] border-[#242D2F] hover:border-[#08D9C0]/60' : 'bg-white border-slate-200 hover:border-[#087E73]/50'
          }`}
        >
          <span className={`text-[11px] ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.dashboard.planLabel}</span>
          <span className={`text-xs font-bold uppercase flex items-center gap-1 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
            <Sparkles className="w-3 h-3" />
            {shop.plan}{t.dashboard.planSuffix ? ` ${t.dashboard.planSuffix}` : ''}
          </span>
        </button>

        <div
          className={`px-3.5 py-1.5 rounded-xl border flex items-center gap-2 ${
            dark ? 'bg-[#101516] border-[#242D2F]' : 'bg-white border-slate-200'
          }`}
        >
          <span className={`text-[11px] ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.dashboard.creditsLabel}</span>
          <span className={`text-xs font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.dashboard.creditsLeft(shop.credits)}
          </span>
        </div>
        </div>
      )}
    </div>
  );
}
