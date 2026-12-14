import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { apiUrl } from '../api';
import { useApp } from '../context/useApp';
import { getTranslations } from '../data/translations';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { theme, lang } = useApp();
  const dark = theme === 'dark';
  const t = getTranslations(lang);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(token ? '' : t.auth.invalidResetLink);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (password !== confirmPassword) {
      setError(t.auth.passwordsDoNotMatch);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(apiUrl('/api/auth/reset-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        setError(data.message || t.auth.passwordResetFailed);
        return;
      }
      setMessage(data.message || t.auth.passwordResetSuccess);
      setPassword('');
      setConfirmPassword('');
    } catch {
      setError(t.auth.backendUnavailable);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={`min-h-screen flex items-center justify-center p-4 ${dark ? 'bg-[#07090a] text-white' : 'bg-slate-50 text-slate-900'}`}>
      <section className={`w-full max-w-md rounded-2xl border p-6 sm:p-8 ${dark ? 'bg-[#111516] border-[#202829]' : 'bg-white border-slate-200 shadow-sm'}`}>
        <h1 className="text-2xl font-extrabold">{t.auth.resetPasswordTitle}</h1>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && <p role="alert" className="text-sm font-semibold text-red-500">{error}</p>}
          {message && <p role="status" className="text-sm font-semibold text-emerald-500">{message}</p>}
          {!message && (
            <>
              <label className="block">
                <span className={`mb-1.5 block text-xs font-semibold uppercase tracking-wider ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                  {t.auth.newPasswordLabel}
                </span>
                <span className="relative block">
                  <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    className={`w-full rounded-xl border py-3 pl-10 pr-4 text-sm focus:border-[#08D9C0] focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 ${
                      dark ? 'bg-[#07090a] border-[#242D2F] text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                    required
                  />
                </span>
              </label>
              <label className="block">
                <span className={`mb-1.5 block text-xs font-semibold uppercase tracking-wider ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                  {t.auth.confirmPasswordLabel}
                </span>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  className={`w-full rounded-xl border px-4 py-3 text-sm focus:border-[#08D9C0] focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 ${
                    dark ? 'bg-[#07090a] border-[#242D2F] text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </label>
              <button
                type="submit"
                disabled={loading || !token}
                className={`w-full rounded-xl py-3 font-bold transition-colors disabled:opacity-50 ${
                  dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                }`}
              >
                {loading ? t.auth.savingPassword : t.auth.saveNewPassword}
              </button>
            </>
          )}
        </form>
        <p className="mt-5 text-center text-sm">
          <Link className={`font-semibold hover:underline ${dark ? 'text-[#08d9c0]' : 'text-[#087e73]'}`} to="/signin">
            {t.auth.backToSignIn}
          </Link>
        </p>
      </section>
    </main>
  );
}
