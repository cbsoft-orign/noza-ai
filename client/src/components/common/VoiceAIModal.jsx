import { useState, useEffect } from 'react';
import { Mic, MicOff, X } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { getTranslations } from '../../data/translations';

export default function VoiceAIModal({ isOpen, onClose }) {
  const { theme, lang } = useApp();
  const dark = theme === 'dark';
  const t = getTranslations(lang);
  const [listening, setListening] = useState(isOpen);
  const [transcript, setTranscript] = useState(() => t.voice.initialTranscript);
  const [aiResponse, setAiResponse] = useState(() => t.voice.initialAiResponse);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        setTranscript('Gurisha umuceri 2');
        setAiResponse('Umuceri 2 wagurishijwe - Inyungu 600 RWF');
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 flex items-center justify-center z-50 p-4 animate-fadeIn ${dark ? 'bg-black/80' : 'bg-slate-900/35'}`}>
      <div className={`border rounded-2xl p-6 sm:p-8 w-full max-w-lg flex flex-col items-center text-center relative shadow-xl ${dark ? 'bg-[#101516] border-[#242D2F]' : 'bg-white border-slate-200'}`}>
        <button
          onClick={onClose}
          aria-label={t.voice.closeModalAria}
          className={`absolute top-4 right-4 p-2 rounded-lg transition ${dark ? 'bg-[#07090A] border border-[#242D2F] text-slate-300 hover:text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
        >
          <X className="w-5 h-5" />
        </button>

        <h3 className={`text-xl font-semibold mb-2 ${dark ? 'text-white' : 'text-slate-900'}`}>{t.voice.modalTitle}</h3>
        <p className={`text-sm mb-6 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.voice.modalSubtitle}</p>

        {/* Microphone Circle */}
        <div className="relative w-32 h-32 flex items-center justify-center my-4">
          <div className={`relative w-28 h-28 rounded-full border-2 flex items-center justify-center ${dark ? 'bg-[#07090A] border-[#08D9C0]/60' : 'bg-teal-50 border-teal-200'}`}>
            <Mic className={`w-10 h-10 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
          </div>
        </div>

        {/* Voice Wave Animation Bars */}
        <div className="flex items-center justify-center gap-1.5 h-9 my-3 w-full">
          {[40, 70, 95, 60, 85, 100, 50, 75, 90, 45, 65, 80].map((h, i) => (
            <span
              key={i}
              className={`w-1.5 rounded-full transition-all duration-300 ${dark ? 'bg-[#08D9C0]' : 'bg-[#087E73]'} ${listening ? 'animate-pulse' : 'opacity-40'}`}
              style={{ height: listening ? `${h}%` : '20%', animationDelay: `${i * 100}ms` }}
            />
          ))}
        </div>

        <div className={`w-full border rounded-xl p-4 my-4 text-left space-y-2 ${dark ? 'bg-[#07090A] border-[#242D2F]' : 'bg-slate-50 border-slate-200'}`}>
          <p className={`text-[11px] uppercase tracking-wider ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.voice.detectedTranscript}</p>
          <p className={`text-sm font-semibold italic ${dark ? 'text-white' : 'text-slate-900'}`}>"{transcript}"</p>
          <hr className={dark ? 'border-[#242D2F]' : 'border-slate-200'} />
          <p className={`text-[11px] uppercase tracking-wider ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>{t.voice.aiResponse}</p>
          <p className={`text-sm font-semibold ${dark ? 'text-white' : 'text-[#087E73]'}`}>{aiResponse}</p>
        </div>

        <div className="flex items-center gap-4 mt-4">
          <button
            onClick={() => setListening(!listening)}
            className={`px-5 py-2.5 rounded-lg font-semibold text-sm flex items-center gap-2 transition ${
              listening
                ? dark ? 'bg-amber-500/15 border border-amber-500/40 text-amber-300' : 'bg-amber-50 border border-amber-300 text-amber-800'
                : dark ? 'bg-[#08D9C0] text-slate-950' : 'bg-[#087E73] text-white'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{listening ? t.voice.pauseListening : t.voice.resumeListening}</span>
          </button>
          <button
            onClick={onClose}
            className={`px-5 py-2.5 rounded-lg border font-medium text-sm transition ${dark ? 'bg-[#07090A] border-[#242D2F] text-white hover:border-slate-500' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}
          >
            {t.common.done}
          </button>
        </div>
      </div>
    </div>
  );
}
