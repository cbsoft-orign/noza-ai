import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Award, Mic, Store, TrendingUp, Wifi } from 'lucide-react';

const QUICK_CHIPS = ['Gurisha umuceri 2', 'Gurisha ibirayi 5', 'Gurisha isukari 1'];

export default function HeroTillPhone({
  dark,
  lang,
  t,
  messages,
  totals,
  isTyping,
  onSendMessage,
}) {
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const chatRef = useRef(null);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages, isTyping]);

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInputText('');
  };

  const handleMic = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      onSendMessage('Gurisha ibirayi 5', true);
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = lang === 'rw' ? 'rw-RW' : 'en-US';
      recognition.interimResults = false;
      setIsRecording(true);
      recognition.onresult = (event) => {
        setIsRecording(false);
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) onSendMessage(transcript);
      };
      recognition.onerror = () => setIsRecording(false);
      recognition.onend = () => setIsRecording(false);
      recognition.start();
    } catch {
      setIsRecording(false);
      onSendMessage('Gurisha ibirayi 5', true);
    }
  };

  const dynamicIslandActive = isRecording || isTyping;

  return (
    <div className="phone-hero-stage relative w-full max-w-[348px] mx-auto lg:ml-auto py-3 sm:px-4 select-none [perspective:1200px]">
      {/* Top-Left Floating Metric Card (Today's Profit) */}
      <div
        key={`profit-${totals.profit}`}
        className={`hidden sm:flex items-center gap-3 absolute top-4 -left-6 lg:-left-10 z-30 rounded-2xl border px-4 py-3 shadow-lg backdrop-blur-sm animate-fadeIn ${
          dark
            ? 'bg-[#101516]/95 border-[#2A3537] text-white'
            : 'bg-white/95 border-slate-200/90 text-slate-900'
        }`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            dark
              ? 'bg-[#07090A] border border-[#242D2F] text-[#08D9C0]'
              : 'bg-teal-50 text-[#087E73]'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
        </div>
        <div>
          <span className={`block text-[11px] font-medium ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
            {t.landing.fcProfitLabel}
          </span>
          <b className={`text-sm sm:text-base font-extrabold tabular-nums ${dark ? 'text-[#08D9C0]' : 'text-slate-950'}`}>
            +{Math.round(totals.profit).toLocaleString()} RWF
          </b>
        </div>
      </div>

      {/* Animated Floating + 3D Tilted iPhone Pro Chassis */}
      <div className="animate-phoneFloat hover:[animation-play-state:paused] focus-within:[animation-play-state:paused]">
        <div className="phone-hero-tilt relative mx-auto w-full max-w-[322px]">
          {/* Side Hardware Buttons (iPhone Pro Chassis) */}
          <div
            aria-hidden="true"
            className={`hidden sm:block absolute -left-[3px] top-24 w-[3px] h-7 rounded-l-sm ${
              dark ? 'bg-[#32363c]' : 'bg-slate-400'
            }`}
          />
          <div
            aria-hidden="true"
            className={`hidden sm:block absolute -left-[3px] top-36 w-[3px] h-11 rounded-l-sm ${
              dark ? 'bg-[#32363c]' : 'bg-slate-400'
            }`}
          />
          <div
            aria-hidden="true"
            className={`hidden sm:block absolute -left-[3px] top-50 w-[3px] h-11 rounded-l-sm ${
              dark ? 'bg-[#32363c]' : 'bg-slate-400'
            }`}
          />
          <div
            aria-hidden="true"
            className={`hidden sm:block absolute -right-[3px] top-40 w-[3px] h-16 rounded-r-sm ${
              dark ? 'bg-[#32363c]' : 'bg-slate-400'
            }`}
          />

          {/* Outer Titanium Frame */}
          <div
            className={`rounded-[46px] p-[3px] shadow-2xl ${
              dark
                ? 'bg-[#2a2e33] border border-[#3a3f46]'
                : 'bg-slate-300 border border-slate-400/70'
            }`}
          >
            {/* Inner Display Bezel */}
            <div className="rounded-[43px] bg-[#0a0c0e] p-[7px]">
              {/* Live OLED Screen */}
              <div
                className={`relative rounded-[36px] overflow-hidden flex flex-col select-text ${
                  dark ? 'bg-[#07090A]' : 'bg-white'
                }`}
              >
                {/* Subtle Glass Corner Reflection */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full bg-white/[0.04]"
                />

                {/* iOS Status Bar + Dynamic Island */}
                <div
                  className={`px-5 pt-2.5 pb-1.5 flex items-center justify-between text-[11px] font-semibold ${
                    dark ? 'bg-[#101516] text-white' : 'bg-[#087E73] text-white'
                  }`}
                >
                  <span className="w-10 tracking-tight tabular-nums">9:41</span>

                  {/* Dynamic Island Live Activity */}
                  <div
                    aria-hidden="true"
                    className={`h-6 rounded-full bg-black flex items-center justify-between px-2 border border-white/10 transition-all duration-300 ${
                      dynamicIslandActive ? 'w-28' : 'w-24'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full transition-opacity duration-300 ${
                        isRecording
                          ? 'bg-red-500 animate-pulse opacity-100'
                          : isTyping
                          ? 'bg-[#08D9C0] animate-pulse opacity-100'
                          : 'opacity-0'
                      }`}
                    />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#111927] ring-1 ring-[#1e293b] flex items-center justify-center">
                      <span className="w-1 h-1 rounded-full bg-[#08D9C0]/60" />
                    </span>
                  </div>

                  {/* Signal + Wi-Fi + Battery */}
                  <div className="w-12 flex items-center justify-end gap-1.5">
                    <Wifi className="w-3 h-3" />
                    <div
                      aria-hidden="true"
                      className="w-5 h-2.5 rounded-[3px] border border-current p-[1px] flex items-center"
                    >
                      <div className="w-3.5 h-full rounded-[1px] bg-current" />
                    </div>
                  </div>
                </div>

                {/* App Header inside Phone */}
                <div
                  className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${
                    dark
                      ? 'bg-[#101516] border-[#202829] text-white'
                      : 'bg-[#087E73] border-[#076c63] text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-white/15 text-white'
                      }`}
                    >
                      <Store className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold leading-tight truncate">
                        {t.landing.phoneName}
                      </div>
                      <div className={`flex items-center gap-1.5 text-[10px] ${dark ? 'text-slate-400' : 'text-white/85'}`}>
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                            dark ? 'bg-[#08D9C0]' : 'bg-emerald-300'
                          }`}
                        />
                        <span>{t.landing.phoneStatus}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Chat Log */}
                <div
                  ref={chatRef}
                  className={`h-64 sm:h-72 overflow-y-auto p-3.5 flex flex-col gap-2.5 scroll-smooth ${
                    dark ? 'bg-[#07090A]' : 'bg-slate-50'
                  }`}
                >
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`animate-bubblePop max-w-[84%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                        msg.sender === 'user'
                          ? dark
                            ? 'self-end rounded-br-sm bg-[#08D9C0] text-slate-950 font-semibold'
                            : 'self-end rounded-br-sm bg-[#087E73] text-white font-medium'
                          : dark
                          ? 'self-start rounded-bl-sm bg-[#101516] border border-[#242D2F] text-slate-100'
                          : 'self-start rounded-bl-sm bg-white border border-slate-200 text-slate-800'
                      }`}
                    >
                      {msg.text}
                    </div>
                  ))}
                  {isTyping && (
                    <div
                      aria-label="NOZA is typing"
                      className={`self-start px-3 py-2 rounded-2xl rounded-bl-sm flex items-center gap-1 border ${
                        dark
                          ? 'bg-[#101516] border-[#242D2F]'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full animate-bounce ${
                          dark ? 'bg-[#08D9C0]' : 'bg-[#087E73]'
                        }`}
                        style={{ animationDelay: '0ms' }}
                      />
                      <span
                        className={`w-1.5 h-1.5 rounded-full animate-bounce ${
                          dark ? 'bg-[#08D9C0]' : 'bg-[#087E73]'
                        }`}
                        style={{ animationDelay: '120ms' }}
                      />
                      <span
                        className={`w-1.5 h-1.5 rounded-full animate-bounce ${
                          dark ? 'bg-[#08D9C0]' : 'bg-[#087E73]'
                        }`}
                        style={{ animationDelay: '240ms' }}
                      />
                    </div>
                  )}
                </div>

                {/* Quick Suggestion Chips */}
                <div
                  className={`px-3 py-2 flex flex-wrap gap-1.5 border-t ${
                    dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
                  }`}
                >
                  {QUICK_CHIPS.map((chipText) => (
                    <button
                      key={chipText}
                      type="button"
                      onClick={() => onSendMessage(chipText)}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition-all active:scale-95 ${
                        dark
                          ? 'bg-[#07090A] border-[#242D2F] text-slate-200 hover:border-[#08D9C0] hover:text-[#08D9C0]'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#087E73] hover:text-[#087E73]'
                      }`}
                    >
                      {chipText}
                    </button>
                  ))}
                </div>

                {/* Message Input + Voice Mic */}
                <form
                  onSubmit={handleSubmit}
                  className={`px-3 pt-2 pb-1.5 border-t flex items-center gap-2 ${
                    dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={handleMic}
                    aria-label="Record voice sale"
                    className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                      isRecording
                        ? 'bg-red-500 border-red-500 text-white animate-pulse'
                        : dark
                        ? 'bg-[#07090A] border-[#242D2F] text-[#08D9C0] hover:border-[#08D9C0]'
                        : 'bg-slate-50 border-slate-200 text-[#087E73] hover:border-[#087E73]'
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={inputText}
                    onChange={(event) => setInputText(event.target.value)}
                    placeholder={t.landing.phonePlaceholder}
                    aria-label="Type a sale command"
                    className={`min-w-0 flex-1 px-3 py-2 rounded-full border text-xs sm:text-sm focus:outline-none ${
                      dark
                        ? 'bg-[#07090A] border-[#242D2F] text-white placeholder-slate-400 focus:border-[#08D9C0]'
                        : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-[#087E73]'
                    }`}
                  />
                  <button
                    type="submit"
                    aria-label="Send sale command"
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                      dark
                        ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                        : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                    }`}
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                {/* iOS Home Indicator Bar */}
                <div className={`py-2 flex justify-center ${dark ? 'bg-[#101516]' : 'bg-white'}`}>
                  <span
                    aria-hidden="true"
                    className={`w-28 h-1 rounded-full ${dark ? 'bg-slate-600' : 'bg-slate-300'}`}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-Right Floating Metric Card (Worker of the Week) */}
      <div
        className={`hidden sm:flex items-center gap-3 absolute bottom-6 -right-4 lg:-right-6 z-30 rounded-2xl border px-4 py-3 shadow-lg backdrop-blur-sm ${
          dark
            ? 'bg-[#101516]/95 border-[#2A3537] text-white'
            : 'bg-white/95 border-slate-200/90 text-slate-900'
        }`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            dark
              ? 'bg-[#07090A] border border-[#242D2F] text-[#08D9C0]'
              : 'bg-teal-50 text-[#087E73]'
          }`}
        >
          <Award className="w-4 h-4" />
        </div>
        <div>
          <span className={`block text-[11px] font-medium ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
            {t.landing.fcWorkerLabel}
          </span>
          <b className="text-sm sm:text-base font-extrabold">Jean P.</b>
        </div>
      </div>

      {/* Mobile Compact Cards (stacked cleanly below phone so phone screen is unobstructed) */}
      <div className="grid grid-cols-2 gap-2.5 mt-3 sm:hidden">
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
            dark
              ? 'bg-[#101516] border-[#242D2F] text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <span className={`block text-[10px] truncate ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {t.landing.fcProfitLabel}
            </span>
            <b className={`text-xs font-bold tabular-nums ${dark ? 'text-[#08D9C0]' : 'text-slate-900'}`}>
              +{Math.round(totals.profit).toLocaleString()} RWF
            </b>
          </div>
        </div>

        <div
          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
            dark
              ? 'bg-[#101516] border-[#242D2F] text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73]'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <span className={`block text-[10px] truncate ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {t.landing.fcWorkerLabel}
            </span>
            <b className="text-xs font-bold truncate block">Jean P.</b>
          </div>
        </div>
      </div>
    </div>
  );
}
