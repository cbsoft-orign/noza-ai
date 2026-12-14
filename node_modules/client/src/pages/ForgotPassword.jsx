import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { apiUrl } from '../api';
import { useApp } from '../context/useApp';
import { getTranslations } from '../data/translations';

export default function ForgotPassword() {
  const { theme, lang } = useApp();
  const dark = theme === 'dark';
  const t = getTranslations(lang);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const response = await fetch(apiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        setError(data.message || t.auth.resetRequestFailed);
        return;
      }
      setMessage(data.message || t.auth.resetRequestSuccess);
    } catch {
      setError(t.auth.backendUnavailable);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={`min-h-screen flex items-center justify-center p-4 ${dark ? 'bg-[#07090a] text-white' : 'bg-slate-50 text-slate-900'}`}>
      <section className={`w-full max-w-md rounded-2xl border p-6 sm:p-8 ${dark ? 'bg-[#111516] border-[#202829]' : 'bg-white border-slate-200 shadow-sm'}`}>
        <h1 className="text-2xl font-extrabold">{t.auth.forgotPassword}</h1>
        <p className={`mt-2 text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{t.auth.resetRequestHint}</p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && <p role="alert" className="text-sm font-semibold text-red-500">{error}</p>}
          {message && <p role="status" className="text-sm font-semibold text-emerald-500">{message}</p>}
          <label className="block">
            <span className={`mb-1.5 block text-xs font-semibold uppercase tracking-wider ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
              {t.auth.emailLabel}
            </span>
            <span className="relative block">
              <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                maxLength={254}
                className={`w-full rounded-xl border py-3 pl-10 pr-4 text-sm focus:border-[#08D9C0] focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 ${
                  dark ? 'bg-[#07090a] border-[#242D2F] text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
                required
              />
            </span>
          </label>
          <button
            type="submit"
            disabled={loading}
            className={`w-full rounded-xl py-3 font-bold transition-colors disabled:opacity-50 ${
              dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
            }`}
          >
            {loading ? t.auth.sendingResetLink : t.auth.sendResetLink}
          </button>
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
