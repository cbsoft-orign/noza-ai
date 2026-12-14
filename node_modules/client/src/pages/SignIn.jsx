import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AtSign, Lock, ArrowRight, Sun, Moon, HelpCircle, Search, X } from 'lucide-react';
import { useApp } from '../context/useApp';
import { apiUrl } from '../api';
import { getTranslations } from '../data/translations';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import logoImg from '../assets/nozalogo_b2dda888.png';

export default function SignIn() {
  const navigate = useNavigate();
  const { acceptAuthentication, theme, toggleTheme, lang } = useApp();
  const dark = theme === 'dark';
  const t = getTranslations(lang);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpQuery, setHelpQuery] = useState('');

  useEffect(() => {
    if (!helpOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setHelpOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [helpOpen]);

  const helpArticles = (t.auth.helpCenterQuestions ?? []).filter((article) =>
    `${article.question} ${article.answer}`.toLocaleLowerCase().includes(helpQuery.trim().toLocaleLowerCase())
  );

  const openHelpCenter = () => {
    setHelpQuery('');
    setHelpOpen(true);
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(res.status === 401 ? t.auth.invalidCredentials : (data.message || t.auth.shopNotFound));
        return;
      }
      acceptAuthentication(data.shop, data.user);
      navigate('/dashboard');
    } catch {
      setError(t.auth.backendUnavailable);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`min-h-screen flex items-center justify-center p-4 sm:p-6 selection:bg-teal-200 selection:text-teal-950 ${dark ? 'bg-[#07090a] text-white' : 'bg-slate-50 text-slate-900'} animate-fadeIn`}>
      <div className={`w-full max-w-md border rounded-2xl p-6 sm:p-8 ${dark ? 'bg-[#111516] border-[#202829]' : 'bg-white border-slate-200 shadow-sm'}`}>
        <div className="flex items-center justify-between gap-3 mb-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label={t.auth.backToHome}
            className="flex items-center focus:outline-none"
          >
            <img src={logoImg} alt="NOZA Logo" className="h-9 sm:h-10 w-auto object-contain" />
          </button>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? t.common.switchToLight : t.common.switchToDark}
              className={`p-2 rounded-xl transition ${dark ? 'text-slate-300 hover:bg-white/5' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {dark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="mb-6">
          <h1 className={`font-extrabold text-xl sm:text-2xl ${dark ? 'text-white' : 'text-slate-900'}`}>{t.auth.signInTitle}</h1>
          <p className={`text-xs sm:text-sm mt-1 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.auth.signInSubtitle}</p>
        </div>

        <form onSubmit={handleSignIn} className="space-y-4">
          {error && <p role="alert" className="text-xs sm:text-sm text-red-500 font-semibold">{error}</p>}
          <div>
            <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-slate-200' : 'text-slate-700'}`}>{t.auth.loginIdentifierLabel}</label>
            <div className="relative">
              <AtSign className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={t.auth.loginIdentifierPlaceholder}
                className={`w-full border rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                  dark ? 'bg-[#07090a] border-[#242D2F] text-white placeholder-slate-400' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
                required
                autoComplete="username"
              />
            </div>
            <p className={`text-[11px] mt-1.5 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.auth.loginIdentifierHint}</p>
          </div>

          <div>
            <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
              {t.auth.passwordLabel}
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.auth.passwordPlaceholder}
                autoComplete="current-password"
                maxLength={128}
                className={`w-full border rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                  dark ? 'bg-[#07090a] border-[#242D2F] text-white placeholder-slate-400' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className={`w-full py-3.5 rounded-xl font-bold text-sm sm:text-base transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${
              dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
            }`}
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <span>{t.auth.enterDashboard}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => navigate('/forgot-password')}
            className={`text-xs font-semibold hover:underline ${dark ? 'text-[#08d9c0]' : 'text-[#087e73]'}`}
          >
            {t.auth.forgotPassword}
          </button>
        </div>

        <div className="mt-6 text-center space-y-2">
          <p className={`text-xs sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {t.auth.noShopYet}{' '}
            <button onClick={() => navigate('/signup')} className={`font-bold hover:underline ${dark ? 'text-[#08d9c0]' : 'text-[#087e73]'}`}>
              {t.auth.createShopLink}
            </button>
          </p>
          <button
            type="button"
            onClick={openHelpCenter}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${dark ? 'text-[#08d9c0]' : 'text-[#087e73]'}`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            {t.auth.helpCenter}
          </button>
        </div>
      </div>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setHelpOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-center-title"
            className={`w-full max-w-xl max-h-[85vh] overflow-hidden rounded-2xl sm:rounded-3xl border shadow-2xl ${
              dark ? 'bg-[#111516] border-[#202829] text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between gap-4 p-5 sm:p-6 border-b border-slate-200/70 dark:border-[#202829]">
              <div>
                <h2 id="help-center-title" className="text-xl font-extrabold">{t.auth.helpCenter}</h2>
                <p className={`mt-1 text-sm ${dark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {t.auth.helpCenterSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label={t.auth.helpCenterClose}
                className={`rounded-lg p-2 transition ${dark ? 'text-slate-400 hover:bg-white/5 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[calc(85vh-88px)] overflow-y-auto p-5 sm:p-6 space-y-5">
              <label className="relative block">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="search"
                  value={helpQuery}
                  onChange={(event) => setHelpQuery(event.target.value)}
                  placeholder={t.auth.helpCenterSearchPlaceholder}
                  className={`w-full rounded-xl border py-3 pl-10 pr-4 text-sm focus:border-[#08D9C0] focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 ${
                    dark ? 'bg-[#07090a] border-[#202829] text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </label>

              <div className="space-y-2">
                {helpArticles.length ? helpArticles.map((article) => (
                  <details
                    key={article.question}
                    className={`group rounded-xl border px-4 py-3 ${dark ? 'border-[#202829] bg-[#0b0f10]' : 'border-slate-200 bg-slate-50'}`}
                  >
                    <summary className="cursor-pointer list-none pr-6 text-sm font-bold marker:hidden">
                      {article.question}
                    </summary>
                    <p className={`mt-2 text-sm leading-relaxed ${dark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {article.answer}
                    </p>
                  </details>
                )) : (
                  <p className={`rounded-xl border p-4 text-sm ${dark ? 'border-[#202829] text-slate-400' : 'border-slate-200 text-slate-600'}`}>
                    {t.auth.helpCenterNoResults}
                  </p>
                )}
              </div>

              <div className={`border-t pt-4 ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                <h3 className={`mb-3 text-xs font-bold uppercase tracking-wider ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.auth.helpCenterQuickLinks}
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/forgot-password')}
                    className="rounded-xl bg-[#08D9C0]/15 px-3.5 py-2 text-xs font-bold text-[#087e73] transition hover:bg-[#08D9C0]/25 dark:text-[#08d9c0]"
                  >
                    {t.auth.helpCenterResetPassword}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/signup')}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      dark ? 'border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'border-slate-200 text-slate-700 hover:border-[#087E73]'
                    }`}
                  >
                    {t.auth.helpCenterCreateShop}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
