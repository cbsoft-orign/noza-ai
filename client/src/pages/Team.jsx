import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, UserPlus, Phone, Mail, X, CheckCircle2, Pencil, Trash2, Lock, TrendingUp } from 'lucide-react';
import { useApp } from '../context/useApp';
import { getTranslations } from '../data/translations';
import { apiUrl } from '../api';

export default function Team() {
  const navigate = useNavigate();
  const { user, shop, theme, lang } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';
  const [workers, setWorkers] = useState([]);
  const [entitlements, setEntitlements] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [workerName, setWorkerName] = useState('');
  const [workerPhone, setWorkerPhone] = useState('');
  const [workerEmail, setWorkerEmail] = useState('');
  const [workerPassword, setWorkerPassword] = useState('');
  const [editingWorker, setEditingWorker] = useState(null);
  const [deletingWorker, setDeletingWorker] = useState(null);
  const [successToast, setSuccessToast] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [loadingWorkers, setLoadingWorkers] = useState(true);
  const [savingWorker, setSavingWorker] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const closeWorkerModal = () => {
    setIsModalOpen(false);
    setEditingWorker(null);
    setWorkerPassword('');
    setErrorMessage('');
    window.dispatchEvent(new CustomEvent('noza:tour-practice-ended'));
  };

  const effectiveWorkerLimit =
    entitlements?.workerLimit !== undefined
      ? entitlements.workerLimit
      : shop?.planCapabilities?.workerLimit !== undefined
      ? shop.planCapabilities.workerLimit
      : null;
  const effectivePlanName = entitlements?.planName || shop?.planCapabilities?.name || shop.plan || 'Free';
  const workerPerformanceEnabled =
    entitlements?.workerPerformanceEnabled !== undefined
      ? Boolean(entitlements.workerPerformanceEnabled)
      : shop?.planCapabilities?.workerPerformanceEnabled !== undefined
      ? Boolean(shop.planCapabilities.workerPerformanceEnabled)
      : shop?.plan === 'monthly';
  const atWorkerLimit = effectiveWorkerLimit !== null && workers.length >= effectiveWorkerLimit;

  const openAddWorker = () => {
    if (atWorkerLimit) {
      setErrorMessage(t.team.workerLimitReached(effectiveWorkerLimit, effectivePlanName));
      return;
    }
    setEditingWorker(null);
    setWorkerName('');
    setWorkerPhone('');
    setWorkerEmail('');
    setWorkerPassword('');
    setErrorMessage('');
    setIsModalOpen(true);
  };

  useEffect(() => {
    const onTourOpenAddWorker = () => {
      setEditingWorker(null);
      setWorkerName('');
      setWorkerPhone('');
      setWorkerEmail('');
      setWorkerPassword('');
      setErrorMessage('');
      setIsModalOpen(true);
    };
    window.addEventListener('noza:tour-open-add-worker', onTourOpenAddWorker);
    return () => window.removeEventListener('noza:tour-open-add-worker', onTourOpenAddWorker);
  }, []);

  const openEditWorker = (worker) => {
    setEditingWorker(worker);
    setWorkerName(worker.name);
    setWorkerPhone(worker.phone);
    setWorkerEmail(worker.email);
    setWorkerPassword('');
    setErrorMessage('');
    setIsModalOpen(true);
  };

  useEffect(() => {
    let active = true;
    fetch(apiUrl('/api/team'), { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.message || 'Could not load workers.');
        if (active) {
          setWorkers(data.workers ?? []);
          if (data.entitlements) setEntitlements(data.entitlements);
        }
      })
      .catch((error) => {
        if (active) setErrorMessage(error.message || 'Could not load workers.');
      })
      .finally(() => {
        if (active) setLoadingWorkers(false);
      });
    return () => { active = false; };
  }, []);

  const handleSaveWorker = async (e) => {
    e.preventDefault();
    if (!workerName.trim() || !workerPhone.trim() || !workerEmail.trim() ||
      (!editingWorker && workerPassword.length < 8) ||
      (editingWorker && workerPassword && workerPassword.length < 8)) return;
    setErrorMessage('');
    setSavingWorker(true);
    try {
      const res = await fetch(apiUrl('/api/team'), {
        method: editingWorker ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          workerId: editingWorker?.id,
          name: workerName,
          phone: workerPhone,
          email: workerEmail,
          password: workerPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || t.team.workerSaveFailed);
      setWorkers((prev) => editingWorker
        ? prev.map((worker) => worker.id === data.worker.id ? data.worker : worker)
        : [...prev, data.worker]);
      setWorkerName('');
      setWorkerPhone('');
      setWorkerEmail('');
      setWorkerPassword('');
      setIsModalOpen(false);
      window.dispatchEvent(new CustomEvent('noza:tour-practice-ended'));
      setSuccessToast(editingWorker
        ? t.team.workerUpdated(data.worker.name)
        : t.team.workerAdded(data.worker.name));
      setEditingWorker(null);
      setTimeout(() => setSuccessToast(''), 4000);
    } catch (error) {
      setErrorMessage(error.message || t.team.workerSaveFailed);
    } finally {
      setSavingWorker(false);
    }
  };

  const handleDeleteWorker = async () => {
    if (!deletingWorker) return;
    setErrorMessage('');
    setDeleting(true);
    try {
      const res = await fetch(apiUrl('/api/team'), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ workerId: deletingWorker.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || t.team.workerDeleteFailed);
      setWorkers((prev) => prev.filter((worker) => worker.id !== deletingWorker.id));
      setSuccessToast(t.team.workerDeleted(deletingWorker.name));
      setDeletingWorker(null);
      setTimeout(() => setSuccessToast(''), 4000);
    } catch (error) {
      setErrorMessage(error.message || t.team.workerDeleteFailed);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className={`text-2xl sm:text-3xl font-extrabold ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.team.title}
          </h2>
          <p className={`text-xs sm:text-sm mt-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
            {t.team.subtitle(shop.name)}
          </p>
        </div>
        {user.role === 'owner' && (
          <button
            type="button"
            data-tour="team-add-btn"
            onClick={openAddWorker}
            disabled={atWorkerLimit && !loadingWorkers}
            className={`px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
              dark
                ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                : 'bg-[#087E73] text-white hover:bg-[#076c63]'
            }`}
          >
            <UserPlus className="w-4 h-4 stroke-[2.5]" />
            <span>{t.team.addWorker}</span>
          </button>
        )}
      </div>

      {/* Plan Worker Quota & Performance Entitlement Card */}
      {user.role === 'owner' && !loadingWorkers && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
          }`}
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md ${
                  dark ? 'bg-[#07090A] border border-[#242D2F] text-[#08D9C0]' : 'bg-teal-50 text-[#087E73] border border-teal-200/70'
                }`}
              >
                {effectivePlanName}
              </span>
              <span className={`text-xs sm:text-sm font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
                {effectiveWorkerLimit === null
                  ? t.team.workerQuotaUnlimited(workers.length)
                  : effectiveWorkerLimit === 0
                  ? t.team.workerQuotaDisabled
                  : t.team.workerQuotaUsage(workers.length, effectiveWorkerLimit)}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {workerPerformanceEnabled ? (
                <>
                  <TrendingUp className={`w-3.5 h-3.5 shrink-0 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
                  <span className={dark ? 'text-slate-300' : 'text-slate-600'}>{t.team.workerPerfIncluded}</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                  <span className={dark ? 'text-slate-300' : 'text-slate-600'}>{t.team.workerPerfLocked}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {workerPerformanceEnabled ? (
              <button
                type="button"
                onClick={() => navigate('/reports')}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
                  dark
                    ? 'border-[#242D2F] bg-[#07090A] text-[#08D9C0] hover:border-[#08D9C0]'
                    : 'border-slate-200 bg-slate-50 text-[#087E73] hover:border-[#087E73]'
                }`}
              >
                {t.team.viewReportsBtn}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/billing')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  dark
                    ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                    : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                }`}
              >
                {t.team.upgradePlanBtn}
              </button>
            )}
            {atWorkerLimit && workerPerformanceEnabled && (
              <button
                type="button"
                onClick={() => navigate('/billing')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  dark
                    ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                    : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                }`}
              >
                {t.team.upgradePlanBtn}
              </button>
            )}
          </div>
        </div>
      )}

      {successToast && (
        <div
          role="status"
          className={`p-4 rounded-xl border font-semibold text-xs sm:text-sm flex items-center gap-2.5 animate-fadeIn ${
            dark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successToast}</span>
        </div>
      )}
      {errorMessage && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-semibold text-red-500">
          {errorMessage}
        </p>
      )}

      {/* Authorized Personnel List */}
      <div
        className={`border rounded-2xl overflow-hidden transition-colors ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div
          className={`p-4 sm:p-6 border-b flex items-center gap-3 ${
            dark ? 'border-[#202829]' : 'border-slate-200'
          }`}
        >
          <div className="w-8 h-8 rounded-lg bg-[#087E73]/20 text-[#08D9C0] flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
          <h3 className={`font-bold text-sm sm:text-base ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.team.authorizedPersonnel}
          </h3>
        </div>

        <div className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
          {/* Shop Owner Tile */}
          <div
            className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
              dark ? 'hover:bg-[#07090A]/50' : 'hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-[#087E73]/20 border border-[#08D9C0]/40 flex items-center justify-center text-[#08D9C0] font-bold text-base shrink-0">
                {user.name.charAt(0)}
              </div>
              <div>
                <p className={`font-bold text-sm sm:text-base ${dark ? 'text-white' : 'text-slate-900'}`}>
                  {user.name} ({t.common.you})
                </p>
                <a
                  href={`tel:${shop.phone}`}
                  className={`text-xs flex items-center gap-1.5 mt-0.5 hover:underline ${
                    dark ? 'text-[#B4BABB]' : 'text-slate-500'
                  }`}
                >
                  <Phone className="w-3 h-3 text-[#08D9C0]" /> {shop.phone}
                </a>
                {user.email && (
                  <span className={`text-xs flex items-center gap-1.5 mt-0.5 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    <Mail className="w-3 h-3" /> {user.email}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="px-3 py-1 rounded-full bg-[#08D9C0]/10 border border-[#08D9C0]/30 text-xs font-bold text-[#08D9C0] uppercase">
                {t.team.shopOwnerBadge}
              </span>
            </div>
          </div>

          {/* Worker Tiles */}
          {loadingWorkers ? (
            <p className={`p-5 text-sm ${dark ? 'text-slate-400' : 'text-slate-500'}`}>Loading workers...</p>
          ) : workers.length === 0 ? (
            <p className={`p-5 text-sm ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {lang === 'rw' ? 'Nta mukozi urashyirwamo.' : 'No workers added yet.'}
            </p>
          ) : workers.map((w) => (
            <div
              key={w.id}
              className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                dark ? 'hover:bg-[#07090A]/50' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl border flex items-center justify-center font-bold text-base shrink-0 ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-100 border-slate-200 text-slate-800'
                  }`}
                >
                  {w.name.charAt(0)}
                </div>
                <div>
                  <p className={`font-bold text-sm sm:text-base ${dark ? 'text-white' : 'text-slate-900'}`}>
                    {w.name}
                  </p>
                  <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                    <a
                      href={`tel:${w.phone}`}
                      className={`text-xs flex items-center gap-1.5 hover:underline ${
                        dark ? 'text-[#08D9C0]' : 'text-[#087E73]'
                      }`}
                    >
                      <Phone className="w-3 h-3" /> {w.phone}
                    </a>
                    <span className={`text-xs flex items-center gap-1.5 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                      <Mail className="w-3 h-3" /> {w.email}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                {user.role === 'owner' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditWorker(w)}
                      aria-label={t.team.editWorker}
                      title={t.team.editWorker}
                      className={`rounded-xl border p-2 transition ${
                        dark ? 'border-[#202829] text-slate-300 hover:bg-white/5' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMessage('');
                        setDeletingWorker(w);
                      }}
                      aria-label={t.team.deleteWorker}
                      title={t.team.deleteWorker}
                      className="rounded-xl border border-rose-500/30 p-2 text-rose-500 transition hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
                <a
                  href={`tel:${w.phone}`}
                  className={`p-2 rounded-xl border text-xs font-semibold sm:hidden flex items-center gap-1 ${
                    dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" /> Call
                </a>
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-semibold uppercase ${
                    dark ? 'bg-[#747E80]/10 border-[#747E80]/30 text-[#B4BABB]' : 'bg-slate-100 border-slate-200 text-slate-600'
                  }`}
                >
                  {t.team.workerBadge}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add or Edit Worker Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div
            className={`border rounded-3xl p-5 sm:p-6 w-full max-w-md shadow-2xl ${
              dark ? 'bg-[#101516] border-[#202829] text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg sm:text-xl font-bold">
                {editingWorker ? t.team.editWorker : t.team.modalTitle}
              </h3>
              <button
                type="button"
                onClick={closeWorkerModal}
                className={`p-1.5 rounded-lg ${dark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWorker} className="space-y-4">
              {errorMessage && (
                <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-semibold text-red-500">
                  {errorMessage}
                </p>
              )}
              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                  {t.team.workerNameLabel}
                </label>
                <input
                  type="text"
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="Jean Bosco"
                  className={`w-full rounded-xl px-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                  {t.team.workerEmailLabel}
                </label>
                <input
                  type="email"
                  value={workerEmail}
                  onChange={(e) => setWorkerEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  className={`w-full rounded-xl px-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                  {t.team.workerPhoneLabel}
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={workerPhone}
                  onChange={(e) => setWorkerPhone(e.target.value)}
                  placeholder="250788111222"
                  className={`w-full rounded-xl px-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                  required
                />
                <p className={`text-[11px] mt-1 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Format: 25078... or 078... (WhatsApp enabled)
                </p>
              </div>

              <div>
                <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {t.team.workerPasswordLabel}
                </label>
                <input
                  type="password"
                  value={workerPassword}
                  onChange={(e) => setWorkerPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={editingWorker && !workerPassword ? undefined : 8}
                  maxLength={128}
                  className={`w-full rounded-xl px-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark ? 'bg-[#07090A] border-[#242D2F] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                  required={!editingWorker}
                />
                <p className={`text-[11px] mt-1 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {editingWorker ? t.team.workerPasswordOptional : t.team.workerPasswordHint}
                </p>
              </div>

              <div className={`flex items-center justify-end gap-3 pt-4 border-t ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
                <button
                  type="button"
                  onClick={closeWorkerModal}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition ${
                    dark ? 'bg-[#07090A] text-slate-200 hover:text-white' : 'bg-slate-100 text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingWorker}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors disabled:opacity-50 disabled:pointer-events-none ${
                    dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                  }`}
                >
                  {savingWorker
                    ? (lang === 'rw' ? 'Birabikwa...' : 'Saving...')
                    : editingWorker ? t.team.updateWorker : t.team.saveWorker}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingWorker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-worker-title"
            className={`w-full max-w-sm rounded-2xl border p-5 shadow-2xl ${
              dark ? 'border-[#202829] bg-[#101516] text-white' : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            <h3 id="delete-worker-title" className="text-lg font-bold">{t.team.deleteWorker}</h3>
            <p className={`mt-2 text-sm ${dark ? 'text-slate-400' : 'text-slate-600'}`}>
              {t.team.confirmDeleteWorker(deletingWorker.name)}
            </p>
            {errorMessage && (
              <p role="alert" className="mt-3 text-sm font-semibold text-rose-500">{errorMessage}</p>
            )}
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingWorker(null)}
                disabled={deleting}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
                  dark ? 'bg-[#07090A] text-slate-300' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleDeleteWorker}
                disabled={deleting}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {deleting ? t.team.deletingWorker : t.team.deleteWorker}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
