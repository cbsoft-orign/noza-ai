import { User, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/useApp';
import { getTranslations } from '../../data/translations';

export default function UserProfile() {
  const { user, shop, theme, lang } = useApp();
  const navigate = useNavigate();
  const t = getTranslations(lang);
  const roleLabel = user?.role === 'worker' ? t.team.workerBadge : t.common.admin;

  return (
    <div
      onClick={() => navigate('/settings')}
      className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between ${
        theme === 'dark'
          ? 'bg-[#101516] border-[#242D2F] hover:border-slate-500 text-white'
          : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
      }`}
    >
      <div className="flex items-center gap-2.5 overflow-hidden">
        <div className={`w-9 h-9 rounded-full ${theme === 'dark' ? 'bg-[#07090A] border-[#2A3537] text-slate-200' : 'bg-slate-100 border-slate-300 text-slate-800'} border flex items-center justify-center shrink-0`}>
          <User className="w-4 h-4" />
        </div>
        <div className="overflow-hidden">
          <p className="text-sm font-medium truncate">{user.name}</p>
          <p className={`text-[11px] truncate uppercase tracking-wider ${theme === 'dark' ? 'text-slate-300' : 'text-slate-600'}`}>{roleLabel} • {shop.name}</p>
        </div>
      </div>
      <ChevronDown className={`w-4 h-4 ${theme === 'dark' ? 'text-slate-300' : 'text-slate-500'}`} />
    </div>
  );
}
