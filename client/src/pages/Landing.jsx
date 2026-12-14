import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  MapPin,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  Pause,
  Play,
  ShoppingCart,
  Smartphone,
  Star,
  Store,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/useApp';
import { apiUrl } from '../api';
import { getTranslations } from '../data/translations';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import HeroTillPhone from '../components/landing/HeroTillPhone';
import LiveDemoSection from '../components/landing/LiveDemoSection';
import logoImg from '../assets/nozalogo_b2dda888.png';

const INITIAL_STOCK = {
  umuceri: { id: 'umuceri', en: 'Rice', rw: 'Umuceri', keys: ['umuceri', 'rice'], price: 1400, cost: 1100, stock: 50, max: 50, unit: 'kg' },
  ibirayi: { id: 'ibirayi', en: 'Potatoes', rw: 'Ibirayi', keys: ['ibirayi', 'potato'], price: 300, cost: 220, stock: 120, max: 120, unit: 'kg' },
  isukari: { id: 'isukari', en: 'Sugar', rw: 'Isukari', keys: ['isukari', 'sugar'], price: 1200, cost: 1000, stock: 30, max: 30, unit: 'kg' },
};

function parseDemoSale(text) {
  const match = String(text || '')
    .toLowerCase()
    .match(/(?:gurisha|sell|ncuruza)\s+([a-zé]+)\s+([\d.]+)/);
  if (!match) return null;
  const keyword = match[1];
  const qty = Number.parseFloat(match[2]);
  if (!Number.isFinite(qty) || qty <= 0) return null;
  const itemKey = Object.keys(INITIAL_STOCK).find((key) =>
    INITIAL_STOCK[key].keys.some((w) => keyword.includes(w)),
  );
  if (!itemKey) return null;
  return { key: itemKey, qty };
}

export default function Landing() {
  const navigate = useNavigate();
  const { theme, toggleTheme, lang } = useApp();
  const dark = theme === 'dark';
  const t = getTranslations(lang);

  const [stockItems, setStockItems] = useState(INITIAL_STOCK);
  const [totals, setTotals] = useState({ sales: 0, profit: 0, items: 0 });
  const [logs, setLogs] = useState([]);
  const [chatMessages, setChatMessages] = useState([{ id: 'hello', sender: 'bot', isHello: true }]);
  const [isTyping, setIsTyping] = useState(false);
  const [dbPlans, setDbPlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansFailed, setPlansFailed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [videoPaused, setVideoPaused] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const heroVideoRef = useRef(null);

  useEffect(() => {
    let active = true;

    const loadLivePlans = async () => {
      try {
        const res = await fetch(apiUrl('/api/plans'), { cache: 'no-store' });
        const data = await res.json();
        if (!active) return;
        if (res.ok && data?.ok && Array.isArray(data.plans)) {
          setDbPlans(data.plans);
          setPlansFailed(false);
        } else {
          setPlansFailed(true);
        }
      } catch {
        if (active) setPlansFailed(true);
      } finally {
        if (active) setPlansLoading(false);
      }
    };

    loadLivePlans();

    const syncOnVisible = () => {
      if (document.visibilityState !== 'hidden') {
        loadLivePlans();
      }
    };

    window.addEventListener('focus', syncOnVisible);
    document.addEventListener('visibilitychange', syncOnVisible);
    const intervalId = window.setInterval(syncOnVisible, 30_000);

    return () => {
      active = false;
      window.removeEventListener('focus', syncOnVisible);
      document.removeEventListener('visibilitychange', syncOnVisible);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const videoEl = heroVideoRef.current;
    if (!videoEl) return;
    if (videoPaused) {
      videoEl.pause();
    } else {
      videoEl.play().catch(() => {
        // Ignore autoplay restrictions
      });
    }
  }, [videoPaused]);

  const stockRef = useRef(stockItems);
  useEffect(() => {
    stockRef.current = stockItems;
  }, [stockItems]);

  const timersRef = useRef([]);
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  const handleSendDemoMessage = useCallback(
    (rawText, fromMicFallback = false) => {
      const currentT = getTranslations(lang);
      const userId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      setChatMessages((prev) => [
        ...prev,
        ...(fromMicFallback
          ? [{ id: `${userId}-listen`, sender: 'bot', text: currentT.landing.botListening }]
          : []),
        { id: userId, sender: 'user', text: rawText },
      ]);

      const parsed = parseDemoSale(rawText);
      const t1 = window.setTimeout(() => {
        setIsTyping(true);
        const t2 = window.setTimeout(() => {
          setIsTyping(false);

          if (!parsed) {
            setChatMessages((prev) => [
              ...prev,
              { id: `b-${Date.now()}`, sender: 'bot', text: currentT.landing.botUnknown },
            ]);
            return;
          }

          const currentItem = stockRef.current[parsed.key];
          const itemLabel = lang === 'rw' ? currentItem.rw : currentItem.en;

          if (currentItem.stock < parsed.qty) {
            setChatMessages((prev) => [
              ...prev,
              { id: `b-${Date.now()}`, sender: 'bot', text: currentT.landing.botOut(itemLabel) },
            ]);
            return;
          }

          const nextStock = Number((currentItem.stock - parsed.qty).toFixed(2));
          const saleRevenue = Math.round(parsed.qty * currentItem.price);
          const saleProfit = Math.round(parsed.qty * (currentItem.price - currentItem.cost));

          setStockItems((prev) => ({
            ...prev,
            [parsed.key]: { ...prev[parsed.key], stock: nextStock },
          }));
          setTotals((prev) => ({
            sales: prev.sales + saleRevenue,
            profit: prev.profit + saleProfit,
            items: Number((prev.items + parsed.qty).toFixed(2)),
          }));
          const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          setLogs((prev) => [
            {
              id: `log-${Date.now()}`,
              text: `${timeStr} · ${itemLabel} × ${parsed.qty} · +${saleProfit.toLocaleString()} RWF`,
            },
            ...prev,
          ]);

          setChatMessages((prev) => [
            ...prev,
            {
              id: `b-${Date.now()}`,
              sender: 'bot',
              text: currentT.landing.botOk(
                parsed.qty,
                itemLabel,
                saleRevenue.toLocaleString(),
                saleProfit.toLocaleString(),
                nextStock,
                currentItem.unit,
              ),
            },
          ]);

          if (nextStock < 15) {
            const t3 = window.setTimeout(() => {
              setChatMessages((prev) => [
                ...prev,
                { id: `low-${Date.now()}`, sender: 'bot', text: currentT.landing.botLow(itemLabel) },
              ]);
            }, 450);
            timersRef.current.push(t3);
          }
        }, 550);
        timersRef.current.push(t2);
      }, 150);
      timersRef.current.push(t1);
    },
    [lang],
  );

  const handleResetDemo = useCallback(() => {
    timersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    timersRef.current = [];
    setStockItems(INITIAL_STOCK);
    setTotals({ sales: 0, profit: 0, items: 0 });
    setLogs([]);
    setIsTyping(false);
    setChatMessages([{ id: `hello-${Date.now()}`, sender: 'bot', isHello: true }]);
  }, []);

  const renderedMessages = chatMessages.map((msg) =>
    msg.isHello ? { ...msg, text: t.landing.botHello } : msg,
  );

  const bentoFeatures = [
    {
      id: 'f1',
      icon: ShoppingCart,
      title: t.landing.feature1Title,
      desc: t.landing.feature1Desc,
    },
    {
      id: 'f2',
      icon: Mic,
      title: t.landing.feature2Title,
      desc: t.landing.feature2Desc,
    },
    {
      id: 'f3',
      icon: Bell,
      title: t.landing.feature3Title,
      desc: t.landing.feature3Desc,
    },
    {
      id: 'f4',
      icon: Users,
      title: t.landing.feature4Title,
      desc: t.landing.feature4Desc,
    },
    {
      id: 'f5',
      icon: MapPin,
      title: t.landing.feature5Title,
      desc: t.landing.feature5Desc,
    },
    {
      id: 'f6',
      icon: Smartphone,
      title: t.landing.feature6Title,
      desc: t.landing.feature6Desc,
    },
  ];

  const steps = [
    { num: '01', icon: Store, title: t.landing.step1Title, desc: t.landing.step1Desc },
    { num: '02', icon: MessageSquare, title: t.landing.step2Title, desc: t.landing.step2Desc },
    { num: '03', icon: BarChart3, title: t.landing.step3Title, desc: t.landing.step3Desc },
  ];

  const fallbackPlans = [
    {
      id: 'free',
      name: t.landing.freeBadge,
      description: t.billing?.freeDesc || 'Get started with up to 10 products and starter AI credits.',
      priceRwf: 0,
      credits: 20,
      durationDays: 0,
      productLimit: 10,
      active: true,
      features: [t.landing.productLimitCount(10), t.landing.creditsIncluded(20), 'POS & stock tracking'],
    },
    {
      id: 'daily',
      name: t.landing.plan1Name,
      description: t.landing.plan1Sub,
      priceRwf: 200,
      credits: 25,
      durationDays: 1,
      productLimit: null,
      active: true,
      features: t.landing.plan1Features,
    },
    {
      id: 'monthly',
      name: t.landing.plan2Name,
      description: t.landing.plan2Sub,
      priceRwf: 5000,
      credits: 200,
      durationDays: 30,
      productLimit: null,
      active: true,
      features: t.landing.plan2Features,
    },
  ];

  const activeDbPlans = dbPlans.filter((plan) => plan.active !== false);
  const displayedPlans = activeDbPlans.length > 0 ? activeDbPlans : plansFailed ? fallbackPlans : [];
  const dailyCfg = displayedPlans.find((plan) => plan.id === 'daily');
  const monthlyCfg = displayedPlans.find((plan) => plan.id === 'monthly');
  const dailyPrice = dailyCfg?.priceRwf ?? 200;
  const monthlyPrice = monthlyCfg?.priceRwf ?? 5000;

  const paidPlans = displayedPlans.filter((plan) => Number(plan.priceRwf) > 0);
  const featuredPlanId =
    monthlyCfg?.id ||
    paidPlans.reduce((best, plan) => (plan.durationDays > (best?.durationDays ?? 0) ? plan : best), null)?.id ||
    null;

  const formatPlanPeriod = (plan) => {
    if (plan.id === 'free' || Number(plan.priceRwf) === 0) return t.landing.freePeriodLabel;
    if (plan.durationDays === 1) return t.landing.perDayLabel;
    if (plan.durationDays === 30) return t.landing.perMonthLabel;
    return t.landing.perDaysLabel(plan.durationDays);
  };

  const sectionLinks = [
    { href: '#features', label: t.landing.navFeatures },
    { href: '#demo', label: t.landing.navDemo },
    { href: '#how-it-works', label: t.landing.navHowItWorks },
    { href: '#pricing', label: t.landing.navPricing },
  ];

  return (
    <div
      className={`min-h-screen flex flex-col selection:bg-teal-200 selection:text-teal-950 ${
        dark ? 'bg-[#07090A] text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Top Navbar */}
      <header
        className={`sticky top-0 z-40 border-b transition-colors ${
          dark ? 'border-[#202829] bg-[#07090A]' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 shrink-0"
            aria-label="NOZA home"
          >
            <img src={logoImg} alt="NOZA Logo" className="h-8 sm:h-9 object-contain" />
          </button>

          {/* Desktop Section Navigation Links */}
          <nav aria-label="Landing sections" className="hidden md:flex items-center gap-6 lg:gap-7">
            {sectionLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={`text-sm font-semibold transition-colors whitespace-nowrap ${
                  dark
                    ? 'text-slate-300 hover:text-[#08D9C0]'
                    : 'text-slate-600 hover:text-[#087E73]'
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? t.common.switchToLight : t.common.switchToDark}
              className={`p-2 rounded-xl border transition ${
                dark
                  ? 'border-[#202829] bg-[#101516] text-slate-300 hover:border-[#08D9C0]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {dark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => navigate('/signin')}
              className={`hidden sm:inline-flex px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition ${
                dark
                  ? 'bg-[#101516] border-[#202829] text-white hover:border-[#08D9C0]'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.landing.signIn}
            </button>
            <button
              type="button"
              onClick={() => navigate('/signup')}
              className={`px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 ${
                dark
                  ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                  : 'bg-[#087E73] text-white hover:bg-[#076c63]'
              }`}
            >
              <span>{t.landing.createShop}</span>
              <ArrowRight className="w-4 h-4 hidden sm:block" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={t.common.openMenu}
              aria-expanded={mobileNavOpen}
              className={`md:hidden p-2 rounded-xl border transition ${
                dark
                  ? 'border-[#202829] bg-[#101516] text-slate-200 hover:border-[#08D9C0]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Section Links Drawer */}
        {mobileNavOpen && (
          <nav
            aria-label="Mobile landing sections"
            className={`md:hidden border-t px-4 py-3 flex flex-col gap-1 ${
              dark ? 'border-[#202829] bg-[#0B0F10]' : 'border-slate-200 bg-white'
            }`}
          >
            {sectionLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileNavOpen(false)}
                className={`px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  dark
                    ? 'text-slate-200 hover:bg-[#101516] hover:text-[#08D9C0]'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-[#087E73]'
                }`}
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                navigate('/signin');
              }}
              className={`sm:hidden mt-1 px-3 py-2.5 rounded-xl text-left text-sm font-semibold border transition-colors ${
                dark
                  ? 'border-[#202829] text-slate-200 hover:border-[#08D9C0]'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.landing.signIn}
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Split Section with Background Video */}
        <section className={`relative overflow-hidden py-10 sm:py-14 lg:py-16 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
          <video
            ref={heroVideoRef}
            src="/videos/noza-hero.mp4"
            poster="/videos/noza-hero-poster.jpg"
            autoPlay={!videoPaused}
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none select-none"
          />

          {/* Clean Solid Scrim Preserving Light/Dark Readability */}
          <div
            aria-hidden="true"
            className={`absolute inset-0 pointer-events-none transition-colors ${
              dark ? 'bg-[#07090A]/82' : 'bg-slate-50/88'
            }`}
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              {/* Left Copy & Metrics */}
              <div className="lg:col-span-7">
                <span
                  className={`inline-block px-3 py-1 rounded-md border text-xs font-semibold mb-4 ${
                    dark
                      ? 'bg-[#101516] border-[#242D2F] text-[#08D9C0]'
                      : 'bg-teal-50 border-teal-200 text-[#087E73]'
                  }`}
                >
                  {t.landing.badge}
                </span>

                <h1
                  className={`text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12] ${
                    dark ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  <span>{t.landing.heroTitlePrefix}</span>
                  <br />
                  <span>{t.landing.heroTitleMiddle}</span>
                  <br />
                  <span className={dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}>
                    {t.landing.heroTitleHighlight}
                  </span>
                </h1>

                <p
                  className={`text-sm sm:text-base max-w-xl mt-4 leading-relaxed ${
                    dark ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  {t.landing.heroSubtitle}
                </p>

                {/* Primary CTAs */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-6">
                  <button
                    type="button"
                    onClick={() => navigate('/dashboard')}
                    className={`px-5 py-3 rounded-lg font-semibold text-sm transition-colors flex items-center justify-center gap-2 ${
                      dark
                        ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                        : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                    }`}
                  >
                    <Store className="w-4 h-4" />
                    <span>{t.landing.launchDashboard}</span>
                  </button>
                  <a
                    href="#demo"
                    className={`px-5 py-3 rounded-lg border font-semibold text-sm transition-colors flex items-center justify-center gap-2 ${
                      dark
                        ? 'bg-[#101516] border-[#242D2F] text-white hover:border-[#08D9C0]'
                        : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Play className={`w-4 h-4 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
                    <span>{t.landing.testVoiceTill}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => navigate('/signin')}
                    className={`sm:hidden px-5 py-2.5 rounded-lg border font-semibold text-sm transition-colors ${
                      dark
                        ? 'bg-[#101516] border-[#242D2F] text-slate-200'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    {t.landing.signIn}
                  </button>
                </div>

                {/* Key Metrics Row */}
                <div
                  className={`grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 mt-8 pt-6 border-t ${
                    dark ? 'border-[#242D2F]' : 'border-slate-300/80'
                  }`}
                >
                  <div>
                    <b className={`block text-xl sm:text-2xl font-bold ${dark ? 'text-white' : 'text-slate-950'}`}>
                      {t.landing.stat1Value}
                    </b>
                    <span className={`text-xs ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {t.landing.stat1Label}
                    </span>
                  </div>
                  <div>
                    <b className={`block text-xl sm:text-2xl font-bold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
                      {dailyPrice.toLocaleString()} RWF
                    </b>
                    <span className={`text-xs ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {t.landing.stat2Label}
                    </span>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <b className={`block text-xl sm:text-2xl font-bold ${dark ? 'text-white' : 'text-slate-950'}`}>
                      {t.landing.stat3Value}
                    </b>
                    <span className={`text-xs ${dark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {t.landing.stat3Label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Interactive Phone Preview */}
              <div className="lg:col-span-5">
                <HeroTillPhone
                  dark={dark}
                  lang={lang}
                  t={t}
                  messages={renderedMessages}
                  totals={totals}
                  isTyping={isTyping}
                  onSendMessage={handleSendDemoMessage}
                />
              </div>
            </div>
          </div>

          {/* Subtle Background Video Play/Pause Accessibility Toggle */}
          <button
            type="button"
            onClick={() => setVideoPaused((prev) => !prev)}
            aria-label={videoPaused ? 'Play background video' : 'Pause background video'}
            title={videoPaused ? 'Play background video' : 'Pause background video'}
            className={`absolute bottom-3 right-3 z-20 w-7 h-7 rounded-full border flex items-center justify-center transition ${
              dark
                ? 'bg-[#101516] border-[#242D2F] text-slate-300 hover:border-[#08D9C0]'
                : 'bg-white border-slate-300 text-slate-600 hover:border-[#087E73]'
            }`}
          >
            {videoPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          </button>
        </section>

        {/* Features Grid */}
        <section
          id="features"
          className={`py-12 sm:py-16 border-b scroll-mt-16 ${
            dark ? 'border-[#202829] bg-[#0B0F10]' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
              {t.landing.featuresEyebrow}
            </p>
            <h2 className={`text-2xl sm:text-3xl font-bold tracking-tight max-w-2xl ${dark ? 'text-white' : 'text-slate-950'}`}>
              {t.landing.featuresTitle}
            </h2>
            <p className={`text-sm mt-2 max-w-2xl ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {t.landing.featuresSubtitle}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 mt-8">
              {bentoFeatures.map((feature, idx) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.id}
                    className={`rounded-xl border p-5 transition-all duration-200 hover:shadow-sm ${
                      dark
                        ? 'bg-[#101516] border-[#202829] hover:border-[#08D9C0]/45'
                        : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-[#087E73]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3.5">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                          dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-white border border-slate-200 text-[#087E73]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className={`text-[11px] font-semibold tabular-nums ${dark ? 'text-slate-500' : 'text-slate-400'}`}>
                        0{idx + 1}
                      </span>
                    </div>
                    <h3 className={`text-base font-bold mb-1.5 ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {feature.title}
                    </h3>
                    <p className={`text-xs sm:text-sm leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {feature.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive Demo + Profit Calculator + Village Market Compare */}
        <LiveDemoSection
          dark={dark}
          lang={lang}
          t={t}
          stockItems={stockItems}
          totals={totals}
          logs={logs}
          dailyPlanPrice={dailyPrice}
          monthlyPlanPrice={monthlyPrice}
          onResetDemo={handleResetDemo}
        />

        {/* How It Works (3 Steps) */}
        <section
          id="how-it-works"
          className={`py-12 sm:py-16 border-y scroll-mt-16 ${
            dark ? 'border-[#202829] bg-[#0B0F10]' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
              {t.landing.howEyebrow}
            </p>
            <h2 className={`text-2xl sm:text-3xl font-bold tracking-tight max-w-2xl ${dark ? 'text-white' : 'text-slate-950'}`}>
              {t.landing.howTitle}
            </h2>

            <div className="relative grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 mt-8">
              <div
                aria-hidden="true"
                className={`hidden md:block absolute top-10 left-[16%] right-[16%] h-px border-t border-dashed ${
                  dark ? 'border-[#2B3739]' : 'border-slate-300'
                }`}
              />
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.num}
                    className={`relative z-10 rounded-xl border p-5 sm:p-6 transition-all duration-200 ${
                      dark
                        ? 'bg-[#101516] border-[#202829] hover:border-[#08D9C0]/40'
                        : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-[#087E73]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3.5">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                          dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-white border border-slate-200 text-[#087E73]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wider ${
                          dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-white border border-slate-200 text-[#087E73]'
                        }`}
                      >
                        {step.num}
                      </span>
                    </div>
                    <h3 className={`text-base font-bold mb-1.5 ${dark ? 'text-white' : 'text-slate-900'}`}>
                      {step.title}
                    </h3>
                    <p className={`text-xs sm:text-sm leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {step.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Pricing (Live Payment Plans from DB) */}
        <section id="pricing" className="py-12 sm:py-16 scroll-mt-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
              {t.landing.pricingEyebrow}
            </p>
            <h2 className={`text-2xl sm:text-3xl font-bold tracking-tight max-w-2xl ${dark ? 'text-white' : 'text-slate-950'}`}>
              {t.landing.pricingTitle}
            </h2>
            <p className={`text-sm mt-2 max-w-2xl ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {t.landing.pricingSubtitle}
            </p>

            {plansFailed && dbPlans.length === 0 && (
              <p role="status" className={`mt-3 text-xs sm:text-sm ${dark ? 'text-amber-300' : 'text-amber-800'}`}>
                {t.landing.pricingFallbackNote}
              </p>
            )}

            {plansLoading && displayedPlans.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 mt-8">
                {[0, 1, 2].map((skeletonIdx) => (
                  <div
                    key={skeletonIdx}
                    className={`h-72 rounded-xl border p-5 animate-pulse ${
                      dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className={`h-5 w-28 rounded mb-3 ${dark ? 'bg-[#202829]' : 'bg-slate-200'}`} />
                    <div className={`h-8 w-36 rounded mb-4 ${dark ? 'bg-[#202829]' : 'bg-slate-200'}`} />
                    <div className={`h-4 w-full rounded mb-2 ${dark ? 'bg-[#202829]' : 'bg-slate-100'}`} />
                    <div className={`h-4 w-4/5 rounded ${dark ? 'bg-[#202829]' : 'bg-slate-100'}`} />
                  </div>
                ))}
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 gap-4 sm:gap-5 mt-8 ${
                  displayedPlans.length === 1
                    ? 'max-w-md'
                    : displayedPlans.length === 2
                    ? 'md:grid-cols-2 max-w-4xl'
                    : 'md:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {displayedPlans.map((plan) => {
                  const isFeatured = plan.id === featuredPlanId;
                  const isFree = plan.id === 'free' || Number(plan.priceRwf) === 0;
                  const productLimitText =
                    plan.productLimit === null || plan.productLimit === undefined
                      ? t.landing.unlimitedProducts
                      : t.landing.productLimitCount(plan.productLimit);
                  const workerLimitText =
                    plan.workerLimit === null || plan.workerLimit === undefined
                      ? t.landing.unlimitedWorkers
                      : Number(plan.workerLimit) === 0
                      ? t.landing.noWorkersIncluded
                      : t.landing.workerLimitCount(plan.workerLimit);

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-xl p-5 sm:p-6 flex flex-col justify-between transition-colors ${
                        isFeatured
                          ? dark
                            ? 'border-2 bg-[#101516] border-[#08D9C0]'
                            : 'border-2 bg-white border-[#087E73]'
                          : dark
                          ? 'border bg-[#101516] border-[#202829]'
                          : 'border bg-white border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2 min-h-[24px]">
                          <h3 className={`text-lg font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
                            {plan.name}
                          </h3>
                          {isFeatured ? (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                                dark ? 'bg-[#08D9C0]/15 text-[#08D9C0]' : 'bg-teal-50 text-[#087E73] border border-teal-200'
                              }`}
                            >
                              <Star className="w-3 h-3 fill-current" />
                              <span>{t.landing.plan2Ribbon}</span>
                            </span>
                          ) : isFree ? (
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                                dark ? 'bg-[#07090A] border border-[#242D2F] text-slate-300' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {t.landing.freeBadge}
                            </span>
                          ) : null}
                        </div>

                        <p className={`text-xs sm:text-sm leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                          {plan.description}
                        </p>

                        <div className={`text-3xl font-bold mt-4 ${dark ? 'text-white' : 'text-slate-950'}`}>
                          {isFree ? t.landing.freePriceLabel : Number(plan.priceRwf).toLocaleString()}{' '}
                          <span className={`text-xs font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {formatPlanPeriod(plan)}
                          </span>
                        </div>

                        {/* Live Plan Quotas */}
                        <div className="flex flex-wrap gap-2 mt-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              dark
                                ? 'bg-[#07090A] text-[#08D9C0] border border-[#202829]'
                                : 'bg-teal-50 text-[#087E73] border border-teal-200/70'
                            }`}
                          >
                            {t.landing.creditsIncluded(Number(plan.credits || 0))}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              dark
                                ? 'bg-[#07090A] text-slate-300 border border-[#202829]'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {productLimitText}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              dark
                                ? 'bg-[#07090A] text-slate-300 border border-[#202829]'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {workerLimitText}
                          </span>
                          {plan.workerPerformanceEnabled && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                dark
                                  ? 'bg-[#07090A] text-[#08D9C0] border border-[#202829]'
                                  : 'bg-teal-50 text-[#087E73] border border-teal-200/70'
                              }`}
                            >
                              {t.landing.workerPerformanceIncluded}
                            </span>
                          )}
                        </div>

                        <ul className="mt-4 space-y-2 mb-6">
                          {(Array.isArray(plan.features) ? plan.features : []).map((item) => (
                            <li
                              key={item}
                              className={`flex items-start gap-2 text-xs sm:text-sm ${dark ? 'text-slate-200' : 'text-slate-700'}`}
                            >
                              <Check
                                className={`w-4 h-4 mt-0.5 shrink-0 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={() => navigate('/signup')}
                        className={`w-full py-2.5 rounded-lg font-semibold text-sm transition-colors ${
                          isFeatured
                            ? dark
                              ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                              : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                            : dark
                            ? 'border border-[#242D2F] bg-[#07090A] text-white hover:border-[#08D9C0]'
                            : 'border border-slate-300 bg-slate-50 text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        {isFree ? t.landing.startFreeBtn : t.landing.choosePlanBtn}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="pb-12 sm:pb-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div
              className={`rounded-xl border p-6 sm:p-10 text-center ${
                dark
                  ? 'bg-[#101516] border-[#202829]'
                  : 'bg-white border-slate-200'
              }`}
            >
              <h2 className={`text-xl sm:text-3xl font-bold max-w-2xl mx-auto ${dark ? 'text-white' : 'text-slate-950'}`}>
                {t.landing.ctaTitle}
              </h2>
              <p className={`text-sm max-w-xl mx-auto mt-3 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                {t.landing.ctaSubtitle}
              </p>
              <button
                type="button"
                onClick={() => navigate('/signup')}
                className={`mt-6 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg font-semibold text-sm transition-colors ${
                  dark
                    ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                    : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                }`}
              >
                <span>{t.landing.ctaBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className={`border-t py-6 sm:py-8 text-xs ${
          dark ? 'border-[#202829] bg-[#07090A] text-slate-300' : 'border-slate-200 bg-white text-slate-600'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-center sm:text-left">
            <img src={logoImg} alt="NOZA" className="h-5 object-contain" />
            <span>·</span>
            <span>{t.landing.footer}</span>
          </div>
          <div className="flex items-center gap-4">
            <span>© 2026 NOZA</span>
            <button
              type="button"
              onClick={() => navigate('/admin/login')}
              className={`font-semibold transition hover:underline whitespace-nowrap shrink-0 ${
                dark ? 'text-slate-300 hover:text-[#08D9C0]' : 'text-slate-600 hover:text-[#087E73]'
              }`}
            >
              {t?.admin?.portalName || 'Super Admin'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
