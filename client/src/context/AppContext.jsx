import { useState, useEffect, useRef, useCallback } from 'react';
import { AppContext } from './appContext';
import { apiUrl } from '../api';
import { formatUnitAmount } from '../data/productUnits';
import { getTranslations } from '../data/translations';

const LANG_STORAGE_KEY = 'noza_lang';

function readSessionLang() {
  try {
    const stored = window.sessionStorage.getItem(LANG_STORAGE_KEY);
    return stored === 'rw' ? 'rw' : 'en';
  } catch {
    return 'en';
  }
}

export function AppProvider({ children }) {
  const [lang, setLangState] = useState(readSessionLang); // 'en' | 'rw'
  const [theme, setTheme] = useState('light'); // 'dark' | 'light'
  const [shop, setShop] = useState({
    id: '',
    name: '',
    phone: '',
    village: '',
    plan: 'free',
    credits: 0,
  });
  const [user, setUser] = useState({
    id: '',
    name: '',
    role: 'owner', // 'owner' | 'worker'
    phone: '',
  });
  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [activities, setActivities] = useState([]);
  const [backendStatus, setBackendStatus] = useState('checking');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [shopDataLoadedForId, setShopDataLoadedForId] = useState('');
  const [tourActive, setTourActive] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [tourPracticeActive, setTourPracticeActive] = useState(false);
  const authRequestVersion = useRef(0);
  const shopDataRefreshRef = useRef(null);

  const setLang = useCallback((nextLangOrUpdater) => {
    setLangState((prev) => {
      const resolved = typeof nextLangOrUpdater === 'function' ? nextLangOrUpdater(prev) : nextLangOrUpdater;
      return resolved === 'rw' ? 'rw' : 'en';
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.sessionStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage failures in restricted browsing contexts
    }
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const acceptAuthentication = (nextShop, nextUser) => {
    authRequestVersion.current += 1;
    shopDataRefreshRef.current = null;
    setShop(nextShop);
    setUser(nextUser);
    setShopDataLoadedForId('');
    setIsAuthenticated(true);
    setAuthLoading(false);
  };

  const logout = async () => {
    authRequestVersion.current += 1;
    shopDataRefreshRef.current = null;
    setTourActive(false);
    setTourPracticeActive(false);
    setShopDataLoadedForId('');
    try {
      await fetch(apiUrl('/api/auth/logout'), { method: 'POST', credentials: 'include' });
    } finally {
      setIsAuthenticated(false);
      setShop({ id: '', name: '', phone: '', village: '', plan: 'free', credits: 0 });
      setUser({ id: '', name: '', role: 'owner', phone: '' });
      setProducts([]);
      setSales([]);
    }
  };

  const refreshShopData = useCallback(async () => {
    if (!shop.id || !isAuthenticated) return;
    if (shopDataRefreshRef.current) return shopDataRefreshRef.current;

    const targetShopId = String(shop.id);
    const requestVersion = authRequestVersion.current;
    const request = (async () => {
      const res = await fetch(apiUrl(`/api/shop?shop_id=${encodeURIComponent(shop.id)}`), {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json();
      if (requestVersion !== authRequestVersion.current) return;
      if (!res.ok || !data.ok) {
        if (res.status === 401 || res.status === 403) {
          authRequestVersion.current += 1;
          setIsAuthenticated(false);
          setShop({ id: '', name: '', phone: '', village: '', plan: 'free', credits: 0 });
          setUser({ id: '', name: '', role: 'owner', phone: '' });
          setProducts([]);
          setSales([]);
          setShopDataLoadedForId('');
        }
        throw new Error(data.message || 'Could not refresh shop data.');
      }
      setShop(data.shop);
      setProducts(data.products);
      setSales(data.sales);
      setShopDataLoadedForId(targetShopId);
    })();

    shopDataRefreshRef.current = request;
    try {
      await request;
    } finally {
      if (shopDataRefreshRef.current === request) shopDataRefreshRef.current = null;
    }
  }, [shop.id, isAuthenticated]);

  useEffect(() => {
    fetch(apiUrl('/api/health'))
      .then((res) => res.json())
      .then((data) => setBackendStatus(data.ok ? 'connected' : 'offline'))
      .catch(() => setBackendStatus('offline'));

    const requestVersion = ++authRequestVersion.current;
    fetch(apiUrl('/api/auth/session'), { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        if (requestVersion !== authRequestVersion.current) return;
        if (data.authenticated) {
          setShop(data.shop);
          setUser(data.user);
          setIsAuthenticated(true);
        } else {
          setIsAuthenticated(false);
        }
      })
      .finally(() => {
        if (requestVersion === authRequestVersion.current) setAuthLoading(false);
      })
      .catch(() => {
        if (requestVersion !== authRequestVersion.current) return;
        setIsAuthenticated(false);
        setAuthLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!shop.id || !isAuthenticated) return;
    refreshShopData().catch((error) => console.error('Initial shop data refresh failed', error));
  }, [shop.id, isAuthenticated, refreshShopData]);

  useEffect(() => {
    if (!shop.id || !isAuthenticated) return;
    let active = true;
    const refreshVisibleShopData = () => {
      if (!active || document.visibilityState === 'hidden') return;
      refreshShopData().catch((error) => console.error('Automatic shop data refresh failed', error));
    };
    const intervalId = window.setInterval(refreshVisibleShopData, 30_000);
    window.addEventListener('focus', refreshVisibleShopData);
    document.addEventListener('visibilitychange', refreshVisibleShopData);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshVisibleShopData);
      document.removeEventListener('visibilitychange', refreshVisibleShopData);
    };
  }, [shop.id, isAuthenticated, refreshShopData]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const addProduct = async (newProd, options = {}) => {
    const { silent = false, onError } = options;
    const t = getTranslations(lang);
    const notifyError = (message) => {
      if (typeof onError === 'function') onError(message);
      if (!silent) alert(message);
    };
    const effectiveProductLimit =
      shop?.planCapabilities?.productLimit !== undefined
        ? shop.planCapabilities.productLimit
        : shop.plan === 'free'
          ? 10
          : null;
    if (effectiveProductLimit !== null && products.length >= effectiveProductLimit) {
      notifyError(
        shop.plan === 'free'
          ? t.context.freeLimitAlert
          : `${shop?.planCapabilities?.name || shop.plan} limit reached (${effectiveProductLimit} products)`
      );
      return false;
    }
    try {
      const res = await fetch(apiUrl('/api/products'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ shop_id: shop.id, ...newProd }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notifyError(data.message || t.context.addProductFailed);
        return false;
      }
      setProducts((prev) => [data.item, ...prev]);
      setActivities((prev) => [{
        id: Date.now(),
        type: 'stock',
        text: t.context.stockUpdated(data.item.name, formatUnitAmount(data.item.quantity, data.item.unit, lang)),
        time: t.common.justNow,
      }, ...prev]);
      return true;
    } catch {
      notifyError(t.context.addProductUnavailable);
      return false;
    }
  };

  const addStock = async (productId, quantity, options = {}) => {
    const { silent = false, onError } = options;
    const t = getTranslations(lang);
    const notifyError = (message) => {
      if (typeof onError === 'function') onError(message);
      if (!silent) alert(message);
    };
    try {
      const res = await fetch(apiUrl('/api/products'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ product_id: productId, quantity }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notifyError(data.message || t.context.addStockFailed);
        return false;
      }
      setProducts((prev) => prev.map((product) => (
        String(product.id) === String(data.item.id) ? data.item : product
      )));
      setActivities((prev) => [
        {
          id: Date.now(),
          type: 'stock',
          text: t.context.stockReceived(data.item.name, formatUnitAmount(quantity, data.item.unit, lang)),
          time: t.common.justNow,
        },
        ...prev,
      ]);
      return true;
    } catch {
      notifyError(t.context.addStockUnavailable);
      return false;
    }
  };

  const recordSale = async (productId, qty, soldBy = user.role, soldByUserId, paymentMethod = 'cash') => {
    const t = getTranslations(lang);
    const product = products.find((p) => String(p.id) === String(productId));
    if (!product) return false;
    try {
      const res = await fetch(apiUrl('/api/sales'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          shop_id: shop.id,
          product_id: product.id,
          quantity: qty,
          sold_by: soldBy,
          sold_by_user_id: soldByUserId,
          payment_method: paymentMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.message || t.context.recordSaleFailed);
        return false;
      }
      setSales((prev) => [data.item, ...prev]);
      setProducts((prev) => prev.map((p) => (String(p.id) === String(data.product.id) ? data.product : p)));
      setActivities((prev) => [
        {
          id: Date.now(),
          type: 'sale',
          text: t.context.newSale(
            (qty * product.selling_price).toLocaleString(),
            product.name,
            formatUnitAmount(qty, product.unit, lang),
          ),
          time: t.common.justNow,
        },
        ...prev,
      ]);
      return true;
    } catch {
      alert(t.context.recordSaleUnavailable);
      return false;
    }
  };

  const upgradePlan = (planType) => {
    const newPlan = planType === '5000_monthly' ? 'monthly' : 'daily';
    setShop((prev) => ({ ...prev, plan: newPlan, credits: newPlan === 'monthly' ? 200 : 25 }));
  };

  const updateShopCredits = useCallback((creditsRemaining) => {
    if (typeof creditsRemaining !== 'number' || !Number.isFinite(creditsRemaining)) return;
    setShop((prev) => ({ ...prev, credits: Math.max(0, Math.round(creditsRemaining)) }));
  }, []);

  const startTour = useCallback((initialStep = 0) => {
    setTourPracticeActive(false);
    setTourStepIndex(Math.max(0, Number(initialStep) || 0));
    setTourActive(true);
  }, []);

  const closeTour = useCallback((markSeen = true) => {
    setTourActive(false);
    setTourPracticeActive(false);
    if (!shop.id) return;
    try {
      window.localStorage.removeItem(`noza_tour_pending_${shop.id}`);
      if (markSeen) {
        window.localStorage.setItem(`noza_tour_seen_${shop.id}_${user.role || 'owner'}`, '1');
      }
    } catch {
      // Ignore storage failures
    }
  }, [shop.id, user.role]);

  useEffect(() => {
    if (!isAuthenticated || authLoading || !shop.id) return;
    const currentShopId = String(shop.id);
    if (shopDataLoadedForId !== currentShopId) return;

    let pendingTour = false;
    let alreadySeen = false;
    try {
      pendingTour = window.localStorage.getItem(`noza_tour_pending_${currentShopId}`) === '1';
      alreadySeen = window.localStorage.getItem(`noza_tour_seen_${currentShopId}_${user.role || 'owner'}`) === '1';
    } catch {
      return;
    }

    const isFreshEmptyShop = !alreadySeen && products.length === 0 && sales.length === 0;
    if (!pendingTour && !isFreshEmptyShop) return;

    const timerId = window.setTimeout(() => {
      try {
        window.localStorage.removeItem(`noza_tour_pending_${currentShopId}`);
      } catch {
        // Ignore storage failures
      }
      setTourPracticeActive(false);
      setTourStepIndex(0);
      setTourActive(true);
    }, 300);

    return () => window.clearTimeout(timerId);
  }, [isAuthenticated, authLoading, shop.id, shopDataLoadedForId, user.role, products.length, sales.length]);

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        theme,
        toggleTheme,
        shop,
        setShop,
        updateShopCredits,
        user,
        setUser,
        products,
        addProduct,
        addStock,
        sales,
        recordSale,
        activities,
        backendStatus,
        isAuthenticated,
        authLoading,
        acceptAuthentication,
        refreshShopData,
        logout,
        upgradePlan,
        tourActive,
        tourStepIndex,
        tourPracticeActive,
        setTourStepIndex,
        setTourPracticeActive,
        startTour,
        closeTour,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
