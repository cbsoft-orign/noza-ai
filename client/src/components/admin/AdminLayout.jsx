import { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CreditCard,
  BarChart3,
  Store,
  MapPin,
  Activity,
  FileText,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
} from 'lucide-react';
import { useApp } from '../../context/useApp';
import { adminFetch } from '../../context/adminApi';
import { getTranslations } from '../../data/translations';
import LanguageSwitcher from '../common/LanguageSwitcher';
import logoImg from '../../assets/nozalogo_b2dda888.png';

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme, lang } = useApp();
  const dark = theme === 'dark';
  const t = getTranslations(lang);

  const [checking, setChecking] = useState(true);
  const [admin, setAdmin] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  const refreshPendingCount = async () => {
    try {
      const { res, data } = await adminFetch('/api/admin/payments?status=pending');
      if (res.ok && data?.ok) {
        setPendingCount(data.counts?.pending ?? (data.items?.length || 0));
      }
    } catch {
      // Non-blocking badge refresh
    }
  };

  useEffect(() => {
    let active = true;
    adminFetch('/api/admin/auth/session')
      .then(({ res, data }) => {
        if (!active) return;
        if (!res.ok || !data?.authenticated) {
          navigate('/admin/login', { replace: true });
          return;
        }
        setAdmin(data.admin);
        refreshPendingCount();
      })
      .catch(() => {
        if (active) navigate('/admin/login', { replace: true });
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    const onUnauthorized = () => {
      setAdmin(null);
      navigate('/admin/login', { replace: true });
    };
    const onPaymentsUpdated = () => {
      refreshPendingCount();
    };
    window.addEventListener('noza:admin-unauthorized', onUnauthorized);
    window.addEventListener('noza:admin-payments-updated', onPaymentsUpdated);
    return () => {
      window.removeEventListener('noza:admin-unauthorized', onUnauthorized);
      window.removeEventListener('noza:admin-payments-updated', onPaymentsUpdated);
    };
  }, [navigate]);

  const handleSignOut = async () => {
    await adminFetch('/api/admin/auth/logout', { method: 'POST' }).catch(() => {});
    navigate('/admin/login', { replace: true });
  };

  const navItems = [
    { to: '/admin', label: t.admin.navOverview, icon: LayoutDashboard, end: true },
    { to: '/admin/payments', label: t.admin.navPayments, icon: CreditCard },
    { to: '/admin/reports', label: t.admin.navReports, icon: BarChart3 },
    { to: '/admin/shops', label: t.admin.navShops, icon: Store },
    { to: '/admin/villages', label: t.admin.navVillages, icon: MapPin },
    { to: '/admin/telemetry', label: t.admin.navTelemetry, icon: Activity },
    { to: '/admin/audit', label: t.admin.navAudit, icon: FileText },
  ];

  const activeNav = navItems.find((item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
  );

  if (checking) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center ${
          dark ? 'bg-[#07090A] text-white' : 'bg-slate-50 text-slate-900'
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#08D9C0] border-t-transparent rounded-full animate-spin" />
          <p className={`text-xs font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            {t.admin.signingIn}
          </p>
        </div>
      </div>
    );
  }

  if (!admin) return null;

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className={`px-5 py-4 border-b flex items-center justify-between ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <img src={logoImg} alt="NOZA" className="h-7 object-contain shrink-0" />
          <span className={`text-sm font-bold tracking-tight whitespace-nowrap ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.portalName}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          aria-label={t.common.close}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition whitespace-nowrap ${
                  isActive
                    ? dark
                      ? 'bg-[#08D9C0]/15 text-[#08D9C0]'
                      : 'bg-teal-50 text-[#087E73] font-semibold'
                    : dark
                    ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.to === '/admin/payments' && pendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-500">
                  {pendingCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className={`p-4 border-t space-y-3 ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
        <div className="min-w-0">
          <p className={`text-[11px] font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            {t.admin.portalName}
          </p>
          <p className={`text-xs font-semibold truncate ${dark ? 'text-white' : 'text-slate-900'}`}>
            {admin.email}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
            dark
              ? 'border-[#202829] text-slate-300 hover:border-red-500/40 hover:text-red-400'
              : 'border-slate-200 text-slate-700 hover:border-red-300 hover:text-red-600'
          }`}
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t.admin.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-screen flex transition-colors ${
        dark ? 'bg-[#07090A] text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:w-60 md:fixed md:inset-y-0 border-r z-30 ${
          dark ? 'bg-[#0C1011] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className={`relative w-64 max-w-xs h-full border-r z-10 ${
              dark ? 'bg-[#0C1011] border-[#202829]' : 'bg-white border-slate-200'
            }`}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 md:ml-60">
        <header
          className={`h-16 px-4 sm:px-6 border-b flex items-center justify-between gap-4 sticky top-0 z-20 ${
            dark ? 'bg-[#07090A]/95 border-[#202829]' : 'bg-white/95 border-slate-200'
          } backdrop-blur-md`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t.common.openMenu}
              className={`md:hidden p-2 rounded-xl border ${
                dark ? 'border-[#202829] text-slate-300' : 'border-slate-200 text-slate-700'
              }`}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className={`font-semibold whitespace-nowrap ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                {t.admin.portalName}
              </span>
              <span className={dark ? 'text-slate-600' : 'text-slate-300'}>/</span>
              <span className={`font-bold truncate ${dark ? 'text-white' : 'text-slate-900'}`}>
                {activeNav?.label || t.admin.navOverview}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet context={{ admin, dark, lang, t }} />
        </main>
      </div>
    </div>
  );
}
