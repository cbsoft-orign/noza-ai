import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight, ArrowLeft, ShieldCheck, Sun, Moon } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { adminFetch } from '../../context/adminApi';
import { getTranslations } from '../../data/translations';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import logoImg from '../../assets/nozalogo_b2dda888.png';

export default function AdminLogin() {
  const navigate = useNavigate();
  const { theme, toggleTheme, lang } = useApp();
  const dark = theme === 'dark';
  const t = getTranslations(lang);

  const [checking, setChecking] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [email, setEmail] = useState('admin@noza.rw');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    adminFetch('/api/admin/auth/session')
      .then(({ res, data }) => {
        if (!active) return;
        if (res.ok && data?.authenticated) {
          navigate('/admin', { replace: true });
          return;
        }
        if (!res.ok && res.status !== 401) {
          setError(data?.message || t.auth.backendUnavailable);
        }
        setSetupRequired(Boolean(data?.setupRequired));
        if (data?.configuredEmailHint) {
          setEmail(data.configuredEmailHint);
        }
      })
      .catch(() => {
        if (active) setError(t.auth.backendUnavailable);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [navigate, t.auth.backendUnavailable]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (setupRequired) {
      if (password.length < 8) {
        setError(t.admin.passwordTooShort);
        return;
      }
      if (password !== confirmPassword) {
        setError(t.admin.passwordMismatch);
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = setupRequired ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const { res, data } = await adminFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      if (res.ok && data?.ok) {
        navigate('/admin', { replace: true });
      } else {
        if (data?.setupRequired) {
          setSetupRequired(true);
        }
        setError(data?.message || 'Authentication failed.');
      }
    } catch {
      setError(t.auth.backendUnavailable);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 relative transition-colors ${
        dark ? 'bg-[#07090A] text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="w-full max-w-md flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={() => navigate('/')}
          className={`flex items-center gap-2 text-xs sm:text-sm font-medium transition whitespace-nowrap shrink-0 ${
            dark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.admin.backToHome}</span>
        </button>

        <div className="flex items-center gap-2">
          <LanguageSwitcher compact />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={dark ? t.common.switchToLight : t.common.switchToDark}
            className={`p-2 rounded-xl border transition ${
              dark
                ? 'bg-[#101516] border-[#202829] text-slate-300 hover:text-white'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {dark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div
        className={`w-full max-w-md border rounded-3xl p-6 sm:p-8 transition-colors ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div className="text-center mb-6">
          <img src={logoImg} alt="NOZA Logo" className="h-12 object-contain mx-auto mb-3" />
          <p className={`text-xs font-semibold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
            {t.admin.portalName} · {t.admin.portalSubtitle}
          </p>
          <h1 className={`text-2xl font-extrabold mt-2 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {setupRequired ? t.admin.setupTitle : t.admin.loginTitle}
          </h1>
          <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
            {setupRequired ? t.admin.setupSubtitle : t.admin.loginSubtitle}
          </p>
        </div>

        {checking ? (
          <div className="py-10 flex flex-col items-center gap-3">
            <div className="w-7 h-7 border-2 border-[#08D9C0] border-t-transparent rounded-full animate-spin" />
            <span className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {t.admin.signingIn}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-500 text-xs font-medium"
              >
                {error}
              </div>
            )}

            {setupRequired && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                  dark ? 'bg-[#07090A] border-[#202829] text-slate-300' : 'bg-teal-50/70 border-teal-200 text-teal-900'
                }`}
              >
                <ShieldCheck className="w-4 h-4 text-[#08D9C0] shrink-0 mt-0.5" />
                <span>
                  No server environment password is set yet. Claim your Super Admin credentials once to lock this console.
                </span>
              </div>
            )}

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                {t.admin.emailLabel}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@noza.rw"
                  autoComplete="email"
                  required
                  className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark
                      ? 'bg-[#07090A] border-[#202829] text-white placeholder-[#747E80]'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>
            </div>

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                {t.admin.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={setupRequired ? 'new-password' : 'current-password'}
                  required
                  className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark
                      ? 'bg-[#07090A] border-[#202829] text-white placeholder-[#747E80]'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>
            </div>

            {setupRequired && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {t.admin.confirmPasswordLabel}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    required
                    className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                      dark
                        ? 'bg-[#07090A] border-[#202829] text-white placeholder-[#747E80]'
                        : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-[#08D9C0] text-black font-bold text-sm hover:bg-[#07c5ae] transition flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submitting ? (
                <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>{setupRequired ? t.admin.setupBtn : t.admin.signInBtn}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
