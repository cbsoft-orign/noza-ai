import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Compass,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../context/useApp';
import { getTranslations } from '../../data/translations';

const OWNER_STEPS = [
  {
    id: 'dashboard',
    route: '/dashboard',
    target: 'dashboard-welcome',
    translationKey: 'dashboard',
    actionType: 'next-step',
  },
  {
    id: 'products-scanner',
    route: '/products',
    target: 'products-scanner-btn',
    translationKey: 'productsScanner',
    actionType: 'open-scanner',
  },
  {
    id: 'pos-checkout',
    route: '/pos',
    target: 'pos-checkout',
    translationKey: 'posCheckout',
    actionType: 'focus-checkout',
  },
  {
    id: 'pos-voice',
    route: '/pos',
    target: 'pos-voice',
    translationKey: 'posVoice',
    actionType: 'run-sample-command',
  },
  {
    id: 'orders',
    route: '/orders',
    target: 'orders-controls',
    translationKey: 'orders',
    actionType: 'refresh-orders',
  },
  {
    id: 'reports',
    route: '/reports',
    target: 'reports-actions',
    translationKey: 'reports',
    actionType: 'focus-reports',
  },
  {
    id: 'team',
    route: '/team',
    target: 'team-add-btn',
    translationKey: 'team',
    actionType: 'open-add-worker',
  },
  {
    id: 'settings-qr',
    route: '/settings',
    target: 'settings-qr',
    translationKey: 'settingsQr',
    actionType: 'copy-shop-link',
  },
  {
    id: 'billing',
    route: '/billing',
    target: 'billing-plans',
    translationKey: 'billing',
    actionType: 'finish',
  },
];

const WORKER_STEPS = [
  {
    id: 'dashboard',
    route: '/dashboard',
    target: 'dashboard-welcome',
    translationKey: 'dashboard',
    actionType: 'next-step',
  },
  {
    id: 'products-worker',
    route: '/products',
    target: 'products-search-bar',
    translationKey: 'productsWorker',
    actionType: 'next-step',
  },
  {
    id: 'pos-checkout',
    route: '/pos',
    target: 'pos-checkout',
    translationKey: 'posCheckout',
    actionType: 'focus-checkout',
  },
  {
    id: 'orders',
    route: '/orders',
    target: 'orders-controls',
    translationKey: 'orders',
    actionType: 'refresh-orders',
  },
];

const SPOTLIGHT_PADDING = 8;

export default function InteractiveTour() {
  const {
    theme,
    lang,
    user,
    tourActive,
    tourStepIndex,
    tourPracticeActive,
    setTourStepIndex,
    setTourPracticeActive,
    closeTour,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const t = getTranslations(lang);
  const dark = theme === 'dark';

  const steps = useMemo(
    () => (user?.role === 'worker' ? WORKER_STEPS : OWNER_STEPS),
    [user?.role],
  );
  const safeIndex = Math.min(Math.max(0, tourStepIndex), steps.length - 1);
  const activeStep = steps[safeIndex];
  const stepCopy = t.tour?.steps?.[activeStep.translationKey] || {
    title: activeStep.id,
    description: '',
    actionLabel: t.tour?.next || 'Next',
  };

  const [targetRect, setTargetRect] = useState(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [actionDonePulse, setActionDonePulse] = useState(false);
  const cardRef = useRef(null);
  const [cardHeight, setCardHeight] = useState(250);

  const measureTarget = useCallback(() => {
    if (!tourActive || tourPracticeActive || !activeStep) {
      setTargetRect(null);
      return null;
    }
    const el = document.querySelector(`[data-tour="${activeStep.target}"]`);
    if (!el) {
      setTargetRect(null);
      return null;
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setTargetRect(null);
      return null;
    }
    const nextRect = {
      top: Math.max(4, r.top - SPOTLIGHT_PADDING),
      left: Math.max(4, r.left - SPOTLIGHT_PADDING),
      width: Math.min(window.innerWidth - 8, r.width + SPOTLIGHT_PADDING * 2),
      height: Math.min(window.innerHeight - 8, r.height + SPOTLIGHT_PADDING * 2),
      bottom: Math.min(window.innerHeight - 4, r.bottom + SPOTLIGHT_PADDING),
      right: Math.min(window.innerWidth - 4, r.right + SPOTLIGHT_PADDING),
    };
    setTargetRect(nextRect);
    return el;
  }, [tourActive, tourPracticeActive, activeStep]);

  // Listen for practice-mode end event (e.g., when a modal triggered by the tour closes)
  useEffect(() => {
    const handlePracticeEnded = () => {
      setTourPracticeActive(false);
    };
    window.addEventListener('noza:tour-practice-ended', handlePracticeEnded);
    return () => window.removeEventListener('noza:tour-practice-ended', handlePracticeEnded);
  }, [setTourPracticeActive]);

  // Navigate to the active step route & locate/scroll the target element into view
  useEffect(() => {
    if (!tourActive || !activeStep) return;

    if (location.pathname !== activeStep.route) {
      navigate(activeStep.route);
      return;
    }

    if (tourPracticeActive) return;

    let cancelled = false;
    let attempts = 0;
    let scrollTimeoutId = null;

    const locate = () => {
      if (cancelled) return;
      const el = document.querySelector(`[data-tour="${activeStep.target}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        measureTarget();
        scrollTimeoutId = window.setTimeout(() => {
          if (!cancelled) measureTarget();
        }, 320);
        return;
      }
      attempts += 1;
      if (attempts < 30) {
        window.setTimeout(locate, 80);
      } else {
        measureTarget();
      }
    };

    const initialTimer = window.setTimeout(locate, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      if (scrollTimeoutId) window.clearTimeout(scrollTimeoutId);
    };
  }, [tourActive, tourPracticeActive, activeStep, location.pathname, navigate, measureTarget]);

  // Keep spotlight aligned on scroll / resize / DOM changes
  useEffect(() => {
    if (!tourActive || tourPracticeActive) return;

    const updateViewportAndRect = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      measureTarget();
    };

    window.addEventListener('resize', updateViewportAndRect);
    window.addEventListener('scroll', updateViewportAndRect, true);

    const observer = new MutationObserver(() => {
      measureTarget();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: false });

    return () => {
      window.removeEventListener('resize', updateViewportAndRect);
      window.removeEventListener('scroll', updateViewportAndRect, true);
      observer.disconnect();
    };
  }, [tourActive, tourPracticeActive, measureTarget]);

  // Measure card height for smart flip positioning
  useEffect(() => {
    if (!cardRef.current) return;
    const measured = cardRef.current.getBoundingClientRect().height;
    if (measured > 0) setCardHeight(measured);
  }, [safeIndex, tourActive, tourPracticeActive, lang, viewport.width]);

  // Allow Escape key to exit cleanly
  useEffect(() => {
    if (!tourActive) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (tourPracticeActive) {
          setTourPracticeActive(false);
        } else {
          closeTour(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourActive, tourPracticeActive, setTourPracticeActive, closeTour]);

  if (!tourActive || !activeStep) return null;

  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;

  const goToStep = (nextIdx) => {
    setActionDonePulse(false);
    setTourPracticeActive(false);
    setTourStepIndex(Math.min(Math.max(0, nextIdx), steps.length - 1));
  };

  const handleNext = () => {
    if (isLast) {
      closeTour(true);
      return;
    }
    goToStep(safeIndex + 1);
  };

  const handleBack = () => {
    if (isFirst) return;
    goToStep(safeIndex - 1);
  };

  const triggerStepAction = () => {
    setActionDonePulse(true);
    window.setTimeout(() => setActionDonePulse(false), 1200);

    switch (activeStep.actionType) {
      case 'next-step':
        handleNext();
        break;
      case 'open-scanner':
        setTourPracticeActive(true);
        window.dispatchEvent(new CustomEvent('noza:tour-open-scanner'));
        break;
      case 'focus-checkout': {
        const container = document.querySelector('[data-tour="pos-checkout"]');
        const focusEl = container?.querySelector('select, input, button');
        if (focusEl && typeof focusEl.focus === 'function') {
          focusEl.focus();
        }
        break;
      }
      case 'run-sample-command':
        window.dispatchEvent(
          new CustomEvent('noza:tour-run-sample', { detail: { text: 'Reba ububiko' } }),
        );
        break;
      case 'refresh-orders':
        window.dispatchEvent(new CustomEvent('noza:tour-refresh-orders'));
        break;
      case 'focus-reports': {
        const container = document.querySelector('[data-tour="reports-actions"]');
        const btn = container?.querySelector('button');
        if (btn && typeof btn.focus === 'function') {
          btn.focus();
        }
        break;
      }
      case 'open-add-worker':
        setTourPracticeActive(true);
        window.dispatchEvent(new CustomEvent('noza:tour-open-add-worker'));
        break;
      case 'copy-shop-link':
        window.dispatchEvent(new CustomEvent('noza:tour-copy-shop-link'));
        break;
      case 'finish':
        closeTour(true);
        break;
      default:
        handleNext();
        break;
    }
  };

  // Practice-mode slim floating pill so modals are 100% unblocked on PC and mobile
  if (tourPracticeActive) {
    return (
      <div className="fixed bottom-20 md:bottom-5 right-3 left-3 sm:left-auto sm:right-5 z-[90] flex justify-center sm:justify-end pointer-events-none">
        <div
          className={`pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-xl border shadow-xl max-w-md w-full sm:w-auto ${
            dark
              ? 'bg-[#101516] border-[#08D9C0]/60 text-white'
              : 'bg-white border-[#087E73]/50 text-slate-900'
          }`}
          role="dialog"
          aria-label={t.tour.badge}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className={`w-4 h-4 shrink-0 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
            <span className="text-xs font-semibold truncate">{t.tour.practiceActive}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTourPracticeActive(false)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                dark
                  ? 'border-[#242D2F] text-slate-200 hover:bg-white/5'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.tour.resumeTour}
            </button>
            <button
              type="button"
              onClick={handleNext}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
                dark
                  ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                  : 'bg-[#087E73] text-white hover:bg-[#076c63]'
              }`}
            >
              <span>{isLast ? t.tour.finish : t.tour.next}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => closeTour(true)}
              aria-label={t.tour.skip}
              className={`p-1 rounded-lg ${dark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Responsive card coordinates
  const isMobile = viewport.width < 640;
  const cardWidth = isMobile ? viewport.width - 24 : Math.min(390, viewport.width - 32);

  let cardStyle;
  if (isMobile) {
    const targetMidY = targetRect ? targetRect.top + targetRect.height / 2 : viewport.height * 0.35;
    const placeAtTop = targetMidY > viewport.height * 0.48;
    cardStyle = {
      left: '12px',
      right: '12px',
      ...(placeAtTop ? { top: '68px' } : { bottom: '80px' }),
    };
  } else if (targetRect) {
    const spaceBelow = viewport.height - targetRect.bottom - 16;
    const spaceAbove = targetRect.top - 16;
    let top;
    if (spaceBelow >= cardHeight + 12 || spaceBelow >= spaceAbove) {
      top = Math.min(targetRect.bottom + 14, viewport.height - cardHeight - 16);
    } else {
      top = Math.max(16, targetRect.top - cardHeight - 14);
    }
    top = Math.max(16, Math.min(top, viewport.height - cardHeight - 16));
    const left = Math.max(16, Math.min(targetRect.left, viewport.width - cardWidth - 16));
    cardStyle = {
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      width: `${cardWidth}px`,
    };
  } else {
    cardStyle = {
      top: `${Math.max(72, Math.round((viewport.height - cardHeight) / 2))}px`,
      left: `${Math.round((viewport.width - cardWidth) / 2)}px`,
      width: `${cardWidth}px`,
    };
  }

  return (
    <div className="fixed inset-0 z-[85] pointer-events-none" aria-live="polite">
      {/* Backdrop Panels (4-quadrant cutout leaves spotlight area 100% clickable) */}
      {targetRect ? (
        <>
          <div
            className="fixed left-0 right-0 top-0 bg-slate-950/60 pointer-events-auto transition-all duration-200"
            style={{ height: `${Math.max(0, targetRect.top)}px` }}
          />
          <div
            className="fixed left-0 bg-slate-950/60 pointer-events-auto transition-all duration-200"
            style={{
              top: `${targetRect.top}px`,
              width: `${Math.max(0, targetRect.left)}px`,
              height: `${targetRect.height}px`,
            }}
          />
          <div
            className="fixed right-0 bg-slate-950/60 pointer-events-auto transition-all duration-200"
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.right}px`,
              height: `${targetRect.height}px`,
            }}
          />
          <div
            className="fixed left-0 right-0 bottom-0 bg-slate-950/60 pointer-events-auto transition-all duration-200"
            style={{ top: `${targetRect.bottom}px` }}
          />

          {/* Crisp Spotlight Highlight Ring */}
          <div
            className={`fixed rounded-2xl border-2 pointer-events-none transition-all duration-200 ${
              dark ? 'border-[#08D9C0]' : 'border-[#087E73]'
            }`}
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.left}px`,
              width: `${targetRect.width}px`,
              height: `${targetRect.height}px`,
            }}
          />
        </>
      ) : (
        <div className="fixed inset-0 bg-slate-950/60 pointer-events-auto" />
      )}

      {/* Floating Tour Card */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-label={stepCopy.title}
        style={cardStyle}
        className={`fixed pointer-events-auto rounded-2xl border p-4 sm:p-5 shadow-xl transition-all duration-200 ${
          dark
            ? 'bg-[#101516] border-[#2B3739] text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Top Meta Bar */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                dark
                  ? 'bg-[#08D9C0]/15 text-[#08D9C0]'
                  : 'bg-teal-50 text-[#087E73]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t.tour.badge}</span>
            </span>
            <span className={`text-[11px] font-semibold ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {t.tour.stepCounter(safeIndex + 1, steps.length)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => closeTour(true)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors ${
              dark ? 'text-slate-400 hover:text-white hover:bg-white/5' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <span>{t.tour.skip}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Clickable Step Dots */}
        <div className="flex items-center gap-1.5 mb-3">
          {steps.map((step, idx) => {
            const isCurrent = idx === safeIndex;
            const isDone = idx < safeIndex;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => goToStep(idx)}
                aria-label={t.tour.stepCounter(idx + 1, steps.length)}
                className={`h-1.5 rounded-full transition-all ${
                  isCurrent
                    ? `flex-1 ${dark ? 'bg-[#08D9C0]' : 'bg-[#087E73]'}`
                    : isDone
                    ? `w-4 ${dark ? 'bg-[#08D9C0]/50' : 'bg-[#087E73]/50'}`
                    : `w-3 ${dark ? 'bg-[#242D2F] hover:bg-slate-600' : 'bg-slate-200 hover:bg-slate-300'}`
                }`}
              />
            );
          })}
        </div>

        {/* Step Content */}
        <h3 className={`text-base sm:text-lg font-bold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
          {stepCopy.title}
        </h3>
        <p className={`mt-1 text-xs sm:text-sm leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
          {stepCopy.description}
        </p>

        {targetRect && (
          <p className={`mt-2 text-[11px] font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            {t.tour.interactHint}
          </p>
        )}

        {/* Primary Action + Navigation Row */}
        <div className="mt-4 flex flex-col gap-2.5">
          {stepCopy.actionLabel && activeStep.actionType !== 'finish' && (
            <button
              type="button"
              onClick={triggerStepAction}
              className={`w-full py-2.5 px-3.5 rounded-xl font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 ${
                actionDonePulse
                  ? dark
                    ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-300'
                    : 'bg-emerald-50 border border-emerald-300 text-emerald-800'
                  : dark
                  ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                  : 'bg-[#087E73] text-white hover:bg-[#076c63]'
              }`}
            >
              {actionDonePulse ? <Check className="w-4 h-4 shrink-0" /> : <Play className="w-3.5 h-3.5 shrink-0 fill-current" />}
              <span>{stepCopy.actionLabel}</span>
            </button>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleBack}
              disabled={isFirst}
              className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed ${
                dark
                  ? 'border-[#242D2F] text-slate-200 hover:bg-white/5'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{t.tour.back}</span>
            </button>

            <button
              type="button"
              onClick={handleNext}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
                isLast
                  ? dark
                    ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]'
                    : 'bg-[#087E73] text-white hover:bg-[#076c63]'
                  : dark
                  ? 'bg-white/10 text-white hover:bg-white/15'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <span>{isLast ? t.tour.finish : t.tour.next}</span>
              {isLast ? <Check className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
