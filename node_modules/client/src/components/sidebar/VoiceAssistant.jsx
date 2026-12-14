import { ChevronRight, Mic } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../../context/useApp';
import { getTranslations } from '../../data/translations';

export default function VoiceAssistant({ onNavigate }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, lang } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';

  const handleClick = () => {
    onNavigate?.();
    if (location.pathname === '/pos' && location.hash === '#voice-assistant') {
      document.getElementById('voice-assistant')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      navigate('/pos#voice-assistant');
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`w-full p-3 rounded-xl border transition text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E73] ${
        dark
          ? 'bg-[#101516] border-[#242D2F] hover:border-[#08D9C0]/60 text-white'
          : 'bg-white border-slate-200 hover:border-[#087E73]/60 hover:bg-slate-50 text-slate-900'
      } flex items-center justify-between`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${dark ? 'bg-[#161D1E] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73]'}`}>
          <Mic className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wide truncate">{t.nav.voiceAssistant}</p>
          <p className={`text-[11px] truncate ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.nav.voiceAssistantSub}</p>
        </div>
      </div>
      <ChevronRight className={`w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition ${dark ? 'text-slate-300' : 'text-slate-500'}`} />
    </button>
  );
}
