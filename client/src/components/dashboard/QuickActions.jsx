import { Rocket, Package, ShoppingCart, FileText, Bot } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/useApp';
import { getTranslations } from '../../data/translations';

export default function QuickActions() {
  const navigate = useNavigate();
  const { theme, lang, user } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';

  const actions = [
    {
      id: 'add-product',
      label: t.dashboard.actionAddProduct,
      icon: Package,
      path: '/products',
      primary: false,
    },
    {
      id: 'record-sale',
      label: t.dashboard.actionRecordSale,
      icon: ShoppingCart,
      path: '/pos',
      primary: true,
    },
    {
      id: 'view-reports',
      label: t.dashboard.actionViewReports,
      icon: FileText,
      path: '/reports',
      primary: false,
    },
    {
      id: 'voice-ai',
      label: t.dashboard.actionVoiceAI,
      icon: Bot,
      path: '/pos#voice-assistant',
      primary: false,
    },
  ].filter((action) => user.role === 'owner' || ['record-sale'].includes(action.id));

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
          <Rocket className="w-4 h-4" />
        </div>
        <div>
          <h3 className={`font-bold text-sm sm:text-base ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.dashboard.quickActions}
          </h3>
          <p className={`text-[11px] sm:text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {t.dashboard.dailyShortcuts}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {actions.map((act) => {
          const IconC = act.icon;
          return (
            <button
              key={act.id}
              type="button"
              onClick={() => navigate(act.path)}
              className={`p-3.5 sm:p-4 rounded-xl border flex flex-col items-start justify-between gap-3 font-semibold transition-colors text-left ${
                act.primary
                  ? dark
                    ? 'bg-[#08D9C0] border-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                    : 'bg-[#087E73] border-[#087E73] text-white hover:bg-[#076c63]'
                  : dark
                  ? 'bg-[#07090A] border-[#242D2F] text-white hover:border-[#08D9C0]/60'
                  : 'bg-slate-50 border-slate-200 text-slate-900 hover:border-slate-300 hover:bg-slate-100'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  act.primary
                    ? dark
                      ? 'bg-slate-950/15 text-slate-950'
                      : 'bg-white/20 text-white'
                    : dark
                    ? 'bg-[#101516] border border-[#242D2F] text-[#08D9C0]'
                    : 'bg-white border border-slate-200 text-[#087E73]'
                }`}
              >
                <IconC className="w-4 h-4" />
              </div>
              <span className="text-xs sm:text-sm font-bold tracking-tight">
                {act.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
