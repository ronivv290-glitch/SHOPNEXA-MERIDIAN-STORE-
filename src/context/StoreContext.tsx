import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type {
  Category,
  Product,
  SiteSettings,
  PaymentSetting,
  ShippingZone,
  Review,
  User,
  CartItem,
  NotificationItem,
  Order,
  ProductBnTranslation,
} from '../types.ts';
import type { LanguageCode } from '../i18n.ts';
import { formatCurrency, convertCurrency, tr } from '../i18n.ts';
import { detectClientLocale, SUPPORTED_CURRENCY_CODES, type VisitorLocaleProfile } from '../localeDetection.ts';
import { needsProductLangFetch } from '../utils/productText.ts';
import {
  loadClientTranslationCache,
  translateProductInBrowser,
  saveClientTranslationToServer,
} from '../utils/browserTranslate.ts';

export type ActiveRoute =
  | { page: 'home'; section?: string }
  | { page: 'categories' }
  | { page: 'shop'; filter?: string; categoryId?: number; search?: string }
  | { page: 'product'; productId: number }
  | { page: 'checkout' }
  | { page: 'account'; tab?: string; mode?: 'login' | 'register'; reason?: 'buy' }
  | { page: 'track'; orderNumber?: string }
  | { page: 'admin' }
  | { page: 'upload' }
  | { page: 'policy'; policyKey: string };

interface StoreContextValue {
  loading: boolean;
  settings: SiteSettings | null;
  categories: Category[];
  products: Product[];
  paymentSettings: PaymentSetting[];
  shippingZones: ShippingZone[];
  reviews: Review[];
  exchangeRates: Record<string, number>;
  currency: string;
  setCurrency: (c: string) => void;
  language: LanguageCode;
  setLanguage: (l: LanguageCode) => void;
  detectedCountry: string;
  formatPrice: (amount: number, fromCurrency?: string) => string;
  toBaseUsd: (amount: number, fromCurrency?: string) => number;

  route: ActiveRoute;
  navigate: (next: ActiveRoute) => void;

  // Auth tokens kept strictly in JS memory
  authToken: string | null;
  adminToken: string | null;
  user: User | null;
  setCustomerSession: (token: string, user: User) => void;
  setAdminSession: (token: string) => void;
  logoutCustomer: () => void;
  logoutAdmin: () => void;
  pendingAfterAuthRoute: ActiveRoute | null;
  setPendingAfterAuthRoute: (next: ActiveRoute | null) => void;
  requireCustomerForPurchase: (nextRoute: ActiveRoute) => boolean;

  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (
    product: Product,
    opts?: { colorId?: number | null; sizeId?: number | null; variationId?: number | null; quantity?: number; openDrawer?: boolean }
  ) => { ok: boolean; error?: string };
  updateCartQuantity: (cartItemId: number, quantity: number) => void;
  removeFromCart: (cartItemId: number) => void;
  clearCart: () => void;

  wishlistIds: number[];
  toggleWishlist: (productId: number) => Promise<void>;

  notifications: NotificationItem[];
  refreshNotifications: () => Promise<void>;

  lastCompletedOrder: Order | null;
  setLastCompletedOrder: (order: Order | null) => void;
  hasPurchasedProduct: boolean;
  markBuyerVerified: () => void;
  canShowCustomerDownload: boolean;
  isBuyerAppMode: boolean;

  refreshStore: (bypassCache?: boolean) => Promise<void>;
  upsertProductInStore: (product: Product) => void;
  mergeProductBnTranslations: (map: Record<number, ProductBnTranslation>) => void;
  mergeProductTranslations: (lang: LanguageCode, map: Record<number, ProductBnTranslation>) => void;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function parseInitialRoute(): ActiveRoute {
  if (typeof window === 'undefined') return { page: 'home' };
  try {
    const pathname = window.location.pathname || '/';
    const productPathMatch = pathname.match(/^\/(?:product|p)\/(\d+)(?:[-/].*)?$/i);
    if (productPathMatch) {
      const pathProductId = Number(productPathMatch[1]);
      if (Number.isInteger(pathProductId) && pathProductId > 0) {
        return { page: 'product', productId: pathProductId };
      }
    }

    const params = new URLSearchParams(window.location.search);
    const productParam = Number(params.get('product'));
    if (Number.isInteger(productParam) && productParam > 0) {
      return { page: 'product', productId: productParam };
    }
    const policyParam = (params.get('policy') || '').trim();
    if (policyParam) {
      return { page: 'policy', policyKey: policyParam };
    }
    const pageParam = (params.get('page') || '').trim().toLowerCase();
    if (pageParam === 'categories' || pathname === '/categories') {
      return { page: 'categories' };
    }
    const categoryParam = Number(params.get('category'));
    if (pageParam === 'shop' || pathname === '/shop' || (Number.isInteger(categoryParam) && categoryParam > 0)) {
      return {
        page: 'shop',
        categoryId: Number.isInteger(categoryParam) && categoryParam > 0 ? categoryParam : undefined,
        filter: params.get('filter') || undefined,
        search: params.get('search') || undefined,
      };
    }
    if (pageParam === 'checkout' || pathname === '/checkout') {
      return { page: 'checkout' };
    }
    if (pageParam === 'account' || pathname === '/account') {
      const modeParam = params.get('mode');
      return {
        page: 'account',
        tab: params.get('tab') || undefined,
        mode: modeParam === 'register' || modeParam === 'login' ? modeParam : undefined,
        reason: params.get('reason') === 'buy' ? 'buy' : undefined,
      };
    }
    if (pageParam === 'track' || pathname === '/track') {
      return { page: 'track', orderNumber: params.get('order') || undefined };
    }
    if (pageParam === 'admin' || pathname === '/admin') {
      return { page: 'admin' };
    }
    if (pageParam === 'upload' || pathname === '/upload') {
      return { page: 'upload' };
    }
  } catch {
    // ignore malformed URL params
  }
  return { page: 'home' };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSetting[]>([]);
  const [shippingZones, setShippingZones] = useState<ShippingZone[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>({
    USD: 1,
    BDT: 119.5,
    EUR: 0.92,
    GBP: 0.79,
    AED: 3.67,
    SAR: 3.75,
    MYR: 4.45,
    SGD: 1.34,
    CAD: 1.39,
    AUD: 1.52,
    INR: 84.4,
  });

  const initialLocale = useMemo<VisitorLocaleProfile>(() => detectClientLocale(), []);
  const [detectedCountry, setDetectedCountry] = useState<string>(() => initialLocale.countryName);

  const [currency, setCurrencyState] = useState<string>(() => {
    try {
      const manual = localStorage.getItem('shopnexa_currency_manual') === '1';
      const saved = (localStorage.getItem('shopnexa_currency') || '').toUpperCase();
      if (manual && SUPPORTED_CURRENCY_CODES.has(saved)) return saved;
    } catch {
      // ignore
    }
    return initialLocale.currency;
  });
  const setCurrency = useCallback((next: string) => {
    const normalized = (next || 'USD').toUpperCase();
    setCurrencyState(normalized);
    try {
      localStorage.setItem('shopnexa_currency', normalized);
      localStorage.setItem('shopnexa_currency_manual', '1');
    } catch {
      // ignore
    }
  }, []);
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const manual = localStorage.getItem('shopnexa_language_manual') === '1';
      const saved = localStorage.getItem('shopnexa_language') as LanguageCode | null;
      if (manual && (saved === 'en' || saved === 'bn' || saved === 'ar' || saved === 'es')) {
        return saved;
      }
    } catch {
      // ignore
    }
    return initialLocale.language;
  });
  const setLanguage = useCallback((next: LanguageCode) => {
    setLanguageState(next);
    try {
      localStorage.setItem('shopnexa_language', next);
      localStorage.setItem('shopnexa_language_manual', '1');
    } catch {
      // ignore
    }
  }, []);
  const [route, setRoute] = useState<ActiveRoute>(() => parseInitialRoute());

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [pendingAfterAuthRoute, setPendingAfterAuthRoute] = useState<ActiveRoute | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('shopnexa_cart_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed as CartItem[];
      }
    } catch {
      // ignore invalid stored cart
    }
    return [];
  });
  const cartRef = useRef<CartItem[]>(cart);
  useEffect(() => {
    cartRef.current = cart;
    try {
      if (cart.length > 0) {
        localStorage.setItem('shopnexa_cart_v1', JSON.stringify(cart));
      } else {
        localStorage.removeItem('shopnexa_cart_v1');
      }
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [lastCompletedOrder, setLastCompletedOrderState] = useState<Order | null>(() => {
    try {
      const saved = sessionStorage.getItem('shopnexa_last_order_v1');
      return saved ? (JSON.parse(saved) as Order) : null;
    } catch {
      return null;
    }
  });
  const [hasPurchasedProduct, setHasPurchasedProduct] = useState<boolean>(() => {
    try {
      return localStorage.getItem('shopnexa_buyer_verified') === '1';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const isBuyerAppMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('buyer_app') === '1';

  const markBuyerVerified = useCallback(() => {
    setHasPurchasedProduct(true);
    try {
      localStorage.setItem('shopnexa_buyer_verified', '1');
    } catch {
      // ignore storage failure
    }
  }, []);

  const setLastCompletedOrder = useCallback(
    (order: Order | null) => {
      setLastCompletedOrderState(order);
      try {
        if (order) {
          sessionStorage.setItem('shopnexa_last_order_v1', JSON.stringify(order));
        } else {
          sessionStorage.removeItem('shopnexa_last_order_v1');
        }
      } catch {
        // ignore storage errors
      }
      if (order) {
        markBuyerVerified();
      }
    },
    [markBuyerVerified]
  );

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4000);
  }, []);

  const navigate = useCallback(
    (next: ActiveRoute) => {
      if (isBuyerAppMode && (next.page === 'admin' || next.page === 'upload')) {
        setRoute({ page: 'home' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setRoute(next);
      try {
        const nextParams = new URLSearchParams();
        if (new URLSearchParams(window.location.search).get('buyer_app') === '1') {
          nextParams.set('buyer_app', '1');
        }
        if (next.page === 'categories') {
          nextParams.set('page', 'categories');
        } else if (next.page === 'shop') {
          nextParams.set('page', 'shop');
          if (next.categoryId) nextParams.set('category', String(next.categoryId));
          if (next.filter) nextParams.set('filter', next.filter);
          if (next.search) nextParams.set('search', next.search);
        } else if (next.page === 'product') {
          nextParams.set('product', String(next.productId));
        } else if (next.page === 'checkout') {
          nextParams.set('page', 'checkout');
        } else if (next.page === 'account') {
          nextParams.set('page', 'account');
          if (next.tab) nextParams.set('tab', next.tab);
          if (next.mode) nextParams.set('mode', next.mode);
          if (next.reason) nextParams.set('reason', next.reason);
        } else if (next.page === 'track') {
          nextParams.set('page', 'track');
          if (next.orderNumber) nextParams.set('order', next.orderNumber);
        } else if (next.page === 'policy') {
          nextParams.set('policy', next.policyKey);
        } else if (next.page === 'admin') {
          nextParams.set('page', 'admin');
        } else if (next.page === 'upload') {
          nextParams.set('page', 'upload');
        }
        const qs = nextParams.toString();
        const targetUrl = qs ? `/?${qs}` : '/';
        const currentUrl = `${window.location.pathname || '/'}${window.location.search || ''}`;
        if (targetUrl !== currentUrl) {
          window.history.pushState(null, '', targetUrl);
        }
      } catch {
        // ignore history API errors
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [isBuyerAppMode]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setRoute(parseInitialRoute());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const refreshStore = useCallback(async (bypassCache = false) => {
    const reqInit: RequestInit = bypassCache ? { cache: 'no-store' } : { cache: 'no-cache' };
    // Non-blocking exchange rates fetch so slow FX upstream never stalls initial page render
    fetch('/api/exchange-rates', reqInit)
      .then((r) => (r.ok ? r.json() : null))
      .then((rateData) => {
        if (rateData?.rates) setExchangeRates(rateData.rates);
      })
      .catch(() => {});

    try {
      const bootUrl = bypassCache ? `/api/store/bootstrap?_=${Date.now()}` : '/api/store/bootstrap';
      const bootRes = await fetch(bootUrl, reqInit);
      if (bootRes.ok) {
        const data = await bootRes.json();
        setSettings(data.settings);
        setCategories(data.categories);
        const hydratedProducts = (data.products as Product[]).map((p) => {
          const nextTranslations = { ...(p.translations || {}) };
          for (const code of ['bn', 'es', 'en', 'ar'] as const) {
            const candidate: Product = { ...p, translations: nextTranslations };
            if (needsProductLangFetch(candidate, code)) {
              const cached = loadClientTranslationCache(p.id, code, p.updated_at || '');
              if (cached) {
                nextTranslations[code] = cached;
              }
            }
          }
          return {
            ...p,
            bn_translation: nextTranslations.bn || p.bn_translation,
            translations: nextTranslations,
          };
        });
        setProducts(hydratedProducts);
        setPaymentSettings(data.paymentSettings);
        setShippingZones(data.shippingZones);
        setReviews(data.reviews);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStore();
    fetch('/api/visitor/locale', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((loc: (VisitorLocaleProfile & { source?: string }) | null) => {
        if (!loc || loc.source !== 'geo-header') return;
        if (loc.countryName) {
          setDetectedCountry(loc.countryName);
        }
        try {
          if (localStorage.getItem('shopnexa_currency_manual') !== '1' && SUPPORTED_CURRENCY_CODES.has(loc.currency)) {
            setCurrencyState(loc.currency);
          }
          if (
            localStorage.getItem('shopnexa_language_manual') !== '1' &&
            (loc.language === 'en' || loc.language === 'bn' || loc.language === 'ar' || loc.language === 'es')
          ) {
            setLanguageState(loc.language);
          }
        } catch {
          if (SUPPORTED_CURRENCY_CODES.has(loc.currency)) setCurrencyState(loc.currency);
          setLanguageState(loc.language);
        }
      })
      .catch(() => {});
    fetch('/api/admin/auth/session', { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.authenticated && typeof data.token === 'string' && data.token) {
          setAdminToken(data.token);
        }
      })
      .catch(() => {});
  }, [refreshStore]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isPrivate =
      route.page === 'admin' ||
      route.page === 'upload' ||
      route.page === 'checkout' ||
      route.page === 'account';
    const robotsEl = document.querySelector('meta[name="robots"]');
    if (robotsEl) {
      robotsEl.setAttribute('content', isPrivate ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
    }

    const { protocol, hostname, origin, pathname, search } = window.location;
    if (protocol !== 'https:' || hostname === 'localhost' || hostname === '127.0.0.1') return;
    const rawParams = new URLSearchParams(search);
    const cleanParams = new URLSearchParams();
    for (const key of ['product', 'policy', 'page', 'category', 'filter']) {
      const val = rawParams.get(key);
      if (val) cleanParams.set(key, val);
    }
    const cleanQs = cleanParams.toString();
    const canonicalPath = pathname === '/' || !cleanQs ? pathname : '/';
    const canonicalUrl = cleanQs ? `${origin}${canonicalPath}?${cleanQs}` : `${origin}${pathname}`;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute('href', canonicalUrl);
    const ogUrlEl = document.querySelector('meta[property="og:url"]');
    if (ogUrlEl) ogUrlEl.setAttribute('content', canonicalUrl);
  }, [route]);

  const refreshNotifications = useCallback(async () => {
    if (!authToken) {
      setNotifications([]);
      return;
    }
    const res = await fetch('/api/notifications', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setNotifications(await res.json());
    }
  }, [authToken]);

  const syncCartToServer = useCallback(
    async (nextCart: CartItem[], tokenOverride?: string | null) => {
      const token = tokenOverride ?? authToken;
      if (!token) return;
      await fetch('/api/cart/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: nextCart.map((i) => ({
            product_id: i.product_id,
            color_id: i.color_id,
            size_id: i.size_id,
            variation_id: i.variation_id,
            quantity: i.quantity,
          })),
        }),
      });
    },
    [authToken]
  );

  const setCustomerSession = useCallback(
    (token: string, nextUser: User) => {
      setAuthToken(token);
      setUser(nextUser);
      void (async () => {
        const [wishRes, notifRes, ordersRes] = await Promise.all([
          fetch('/api/wishlist', { headers: { Authorization: `Bearer ${token}` } }),
          fetch('/api/notifications', { headers: { Authorization: `Bearer ${token}` } }),
          fetch('/api/orders/my', { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (wishRes.ok) setWishlistIds(await wishRes.json());
        if (notifRes.ok) setNotifications(await notifRes.json());
        if (ordersRes.ok) {
          const myOrders = await ordersRes.json();
          if (Array.isArray(myOrders) && myOrders.length > 0) {
            markBuyerVerified();
          }
        }
        if (cart.length > 0) {
          await syncCartToServer(cart, token);
        }
      })();
    },
    [cart, markBuyerVerified, syncCartToServer]
  );

  const setAdminSession = useCallback((token: string) => {
    setAdminToken(token);
  }, []);

  useEffect(() => {
    if (!adminToken) return;
    let remainingMs = 5 * 60 * 60 * 1000;
    try {
      const [encoded] = adminToken.split('.');
      if (encoded) {
        const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(b64)) as { exp?: number };
        if (typeof payload.exp === 'number') {
          remainingMs = payload.exp * 1000 - Date.now();
        }
      }
    } catch {
      // fall back to 5-hour timer
    }
    if (remainingMs <= 0) {
      setAdminToken(null);
      showToast(
        tr(language, 'Your 5-hour admin session expired. Please sign in again.', 'আপনার ৫ ঘণ্টার অ্যাডমিন লগইন মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।'),
        'info'
      );
      return;
    }
    const timer = window.setTimeout(() => {
      setAdminToken(null);
      showToast(
        tr(language, 'Your 5-hour admin session expired. Please sign in again.', 'আপনার ৫ ঘণ্টার অ্যাডমিন লগইন মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।'),
        'info'
      );
    }, remainingMs);
    return () => window.clearTimeout(timer);
  }, [adminToken, language, showToast]);

  const logoutCustomer = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setPendingAfterAuthRoute(null);
    setWishlistIds([]);
    setNotifications([]);
    showToast(tr(language, 'Signed out of customer account', 'কাস্টমার অ্যাকাউন্ট থেকে সাইন আউট হয়েছে'), 'info');
  }, [language, showToast]);

  const requireCustomerForPurchase = useCallback(
    (nextRoute: ActiveRoute): boolean => {
      if (user && authToken && user.role === 'customer') {
        return true;
      }
      setPendingAfterAuthRoute(nextRoute);
      showToast(
        tr(
          language,
          'Please register or sign in to buy this product.',
          'পণ্যটি কিনতে আগে রেজিস্টার করুন বা লগইন করুন।'
        ),
        'info'
      );
      navigate({ page: 'account', mode: 'register', reason: 'buy' });
      return false;
    },
    [user, authToken, language, showToast, navigate]
  );

  const logoutAdmin = useCallback(() => {
    const tokenToRevoke = adminToken;
    setAdminToken(null);
    void fetch('/api/admin/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: tokenToRevoke ? { Authorization: `Bearer ${tokenToRevoke}` } : undefined,
    }).catch(() => {});
    showToast(tr(language, 'Signed out of Admin Console', 'অ্যাডমিন কনসোল থেকে সাইন আউট হয়েছে'), 'info');
  }, [adminToken, language, showToast]);

  const resolveSelectionMaxStock = useCallback(
    (
      product: Product,
      selectedColor: Product['colors'][number] | null,
      selectedSize: Product['sizes'][number] | null,
      selectedVar: Product['variations'][number] | null
    ): number => {
      if (product.status === 'draft') return 0;
      if (selectedVar && selectedVar.is_available === false) return 0;
      if (selectedColor && selectedColor.is_available === false) return 0;
      if (selectedSize && selectedSize.is_available === false) return 0;

      const hasExplicitVarStock = product.variations.some((v) => v.stock > 0);
      const hasExplicitColorStock = product.colors.some((c) => c.stock > 0);
      const hasExplicitSizeStock = product.sizes.some((s) => s.stock > 0);

      const stockLimits = [
        selectedVar && hasExplicitVarStock ? selectedVar.stock : null,
        selectedColor && hasExplicitColorStock ? selectedColor.stock : null,
        selectedSize && hasExplicitSizeStock ? selectedSize.stock : null,
      ].filter((val): val is number => val !== null);

      return stockLimits.length > 0 ? Math.min(...stockLimits) : product.total_stock;
    },
    []
  );

  const addToCart = useCallback(
    (
      product: Product,
      opts?: { colorId?: number | null; sizeId?: number | null; variationId?: number | null; quantity?: number; openDrawer?: boolean }
    ): { ok: boolean; error?: string } => {
      if (product.product_type !== 'own') {
        return {
          ok: false,
          error: tr(language, 'Partner products are purchased via the Buy Now button.', 'পার্টনার পণ্য সরাসরি বাই নাও বাটনের মাধ্যমে কিনতে হবে।'),
        };
      }

      const colorId = opts?.colorId ?? (product.colors[0]?.id ?? null);
      const sizeId = opts?.sizeId ?? (product.sizes[0]?.id ?? null);
      const variationId = opts?.variationId ?? null;
      const qty = Math.max(1, opts?.quantity ?? 1);

      const selectedColor = colorId ? product.colors.find((c) => c.id === colorId) || null : null;
      const selectedSize = sizeId ? product.sizes.find((s) => s.id === sizeId) || null : null;
      const selectedVar = variationId ? product.variations.find((v) => v.id === variationId) || null : null;

      const maxStock = resolveSelectionMaxStock(product, selectedColor, selectedSize, selectedVar);

      if (maxStock <= 0) {
        showToast(tr(language, 'This variation is currently out of stock.', 'এই ভ্যারিয়েশনটি বর্তমানে স্টকে নেই।'), 'error');
        return { ok: false, error: tr(language, 'Out of stock', 'স্টক শেষ') };
      }

      const currentCart = cartRef.current;
      const existingIdx = currentCart.findIndex(
        (i) =>
          i.product_id === product.id &&
          i.color_id === colorId &&
          i.size_id === sizeId &&
          i.variation_id === variationId
      );

      let updatedCart: CartItem[];
      if (existingIdx >= 0) {
        const nextQty = currentCart[existingIdx].quantity + qty;
        if (nextQty > maxStock) {
          showToast(
            tr(language, `Only ${maxStock} units available in stock for this selection.`, `এই সিলেকশনের জন্য মাত্র ${maxStock}টি পণ্য স্টকে আছে।`),
            'error'
          );
          return { ok: false, error: tr(language, 'Exceeds stock', 'স্টক সীমা অতিক্রম করেছে') };
        }
        updatedCart = currentCart.map((item, idx) =>
          idx === existingIdx ? { ...item, quantity: nextQty } : item
        );
      } else {
        if (qty > maxStock) {
          showToast(
            tr(language, `Only ${maxStock} units available in stock for this selection.`, `এই সিলেকশনের জন্য মাত্র ${maxStock}টি পণ্য স্টকে আছে।`),
            'error'
          );
          return { ok: false, error: tr(language, 'Exceeds stock', 'স্টক সীমা অতিক্রম করেছে') };
        }
        updatedCart = [
          ...currentCart,
          {
            id: Date.now() + Math.floor(Math.random() * 1000),
            product_id: product.id,
            color_id: colorId,
            size_id: sizeId,
            variation_id: variationId,
            quantity: qty,
            product,
            selected_color: selectedColor,
            selected_size: selectedSize,
            selected_variation: selectedVar,
          },
        ];
      }

      cartRef.current = updatedCart;
      setCart(updatedCart);
      void syncCartToServer(updatedCart);

      const displayProductName =
        product.translations?.[language]?.name ||
        (language === 'bn' && product.bn_translation?.name ? product.bn_translation.name : product.name);
      showToast(tr(language, `${displayProductName} added to bag`, `${displayProductName} শপিং ব্যাগে যোগ হয়েছে`), 'success');
      if (opts?.openDrawer !== false) {
        setCartOpen(true);
      }
      return { ok: true };
    },
    [language, resolveSelectionMaxStock, showToast, syncCartToServer]
  );

  const updateCartQuantity = useCallback(
    (cartItemId: number, quantity: number) => {
      const next = cartRef.current.map((item) => {
        if (item.id !== cartItemId) return item;
        const maxStock = resolveSelectionMaxStock(
          item.product,
          item.selected_color || null,
          item.selected_size || null,
          item.selected_variation || null
        );
        const clamped = Math.min(Math.max(1, quantity), Math.max(1, maxStock));
        return { ...item, quantity: clamped };
      });
      cartRef.current = next;
      setCart(next);
      void syncCartToServer(next);
    },
    [resolveSelectionMaxStock, syncCartToServer]
  );

  const removeFromCart = useCallback(
    (cartItemId: number) => {
      setCart((prev) => {
        const next = prev.filter((i) => i.id !== cartItemId);
        void syncCartToServer(next);
        return next;
      });
    },
    [syncCartToServer]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    void syncCartToServer([]);
  }, [syncCartToServer]);

  const toggleWishlist = useCallback(
    async (productId: number) => {
      if (!authToken) {
        setWishlistIds((prev) =>
          prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
        );
        showToast(
          tr(language, 'Saved to wishlist. Sign in to sync across sessions.', 'উইশলিস্টে সেভ হয়েছে। সব ডিভাইসে সিঙ্ক করতে সাইন ইন করুন।'),
          'info'
        );
        return;
      }
      const res = await fetch('/api/wishlist/toggle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ productId }),
      });
      if (res.ok) {
        const data = await res.json();
        setWishlistIds((prev) =>
          data.wishlisted ? Array.from(new Set([...prev, productId])) : prev.filter((id) => id !== productId)
        );
        showToast(
          data.wishlisted
            ? tr(language, 'Saved to wishlist', 'উইশলিস্টে সেভ হয়েছে')
            : tr(language, 'Removed from wishlist', 'উইশলিস্ট থেকে সরানো হয়েছে'),
          'info'
        );
      }
    },
    [authToken, language, showToast]
  );

  const formatPrice = useCallback(
    (amount: number, fromCurrency = 'USD') => formatCurrency(amount, currency, exchangeRates, fromCurrency),
    [currency, exchangeRates]
  );

  const toBaseUsd = useCallback(
    (amount: number, fromCurrency = 'USD') => convertCurrency(amount, fromCurrency, 'USD', exchangeRates),
    [exchangeRates]
  );

  const canShowCustomerDownload = Boolean(
    settings && (settings.customer_download_buyers_only === false || hasPurchasedProduct)
  );

  const mergeProductTranslations = useCallback(
    (lang: LanguageCode, map: Record<number, ProductBnTranslation>) => {
      const keys = Object.keys(map);
      if (keys.length === 0) return;
      setProducts((prev) =>
        prev.map((p) => {
          const item = map[p.id];
          if (!item) return p;
          return {
            ...p,
            bn_translation: lang === 'bn' ? item : p.bn_translation,
            translations: {
              ...(p.translations || {}),
              [lang]: item,
            },
          };
        })
      );
    },
    []
  );

  const mergeProductBnTranslations = useCallback(
    (map: Record<number, ProductBnTranslation>) => mergeProductTranslations('bn', map),
    [mergeProductTranslations]
  );

  const upsertProductInStore = useCallback((saved: Product) => {
    if (!saved || typeof saved.id !== 'number') return;
    setProducts((prev) => {
      if (saved.status === 'draft') {
        return prev.filter((p) => p.id !== saved.id);
      }
      const exists = prev.some((p) => p.id === saved.id);
      if (exists) {
        return prev.map((p) => (p.id === saved.id ? saved : p));
      }
      return [saved, ...prev];
    });
  }, []);

  const translateRetryCooldownRef = useRef<Map<string, number>>(new Map());
  const lastLanguageRef = useRef<LanguageCode>(language);
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;

  useEffect(() => {
    if (lastLanguageRef.current !== language) {
      translateRetryCooldownRef.current.clear();
      lastLanguageRef.current = language;
    }
    const currentProducts = productsRef.current;
    if (currentProducts.length === 0) return;

    const now = Date.now();
    const missingIds = currentProducts
      .filter((p) => {
        if (!needsProductLangFetch(p, language)) return false;
        const lastTry = translateRetryCooldownRef.current.get(`${p.id}:${language}:${p.updated_at || ''}`) || 0;
        return now - lastTry > 15_000;
      })
      .map((p) => p.id);

    if (missingIds.length === 0) return;

    let cancelled = false;
    void (async () => {
      const CHUNK_SIZE = 2;
      for (let i = 0; i < missingIds.length; i += CHUNK_SIZE) {
        if (cancelled) break;
        const chunkIds = missingIds.slice(i, i + CHUNK_SIZE);
        for (const id of chunkIds) {
          const matched = currentProducts.find((x) => x.id === id);
          translateRetryCooldownRef.current.set(`${id}:${language}:${matched?.updated_at || ''}`, Date.now());
        }

        let serverMap: Record<number, ProductBnTranslation> = {};
        try {
          const res = await fetch('/api/products/translate-batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lang: language, ids: chunkIds }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.ok && data.translations && typeof data.translations === 'object') {
              serverMap = data.translations as Record<number, ProductBnTranslation>;
            }
          }
        } catch {
          // fall through to browser fallback cleanly
        }

        if (cancelled) break;

        const validServerMap: Record<number, ProductBnTranslation> = {};
        const needsBrowserIds: number[] = [];

        for (const pid of chunkIds) {
          const baseProd = productsRef.current.find((x) => x.id === pid) || currentProducts.find((x) => x.id === pid);
          if (!baseProd) continue;
          const trItem = serverMap[pid];
          if (trItem && trItem.source_hash !== 'retry_pending') {
            const candidate: Product = {
              ...baseProd,
              bn_translation: language === 'bn' ? trItem : baseProd.bn_translation,
              translations: { ...(baseProd.translations || {}), [language]: trItem },
            };
            if (!needsProductLangFetch(candidate, language)) {
              validServerMap[pid] = trItem;
              continue;
            }
          }
          if (trItem && trItem.source_hash !== 'retry_pending') {
            validServerMap[pid] = trItem;
          }
          needsBrowserIds.push(pid);
        }

        if (!cancelled && Object.keys(validServerMap).length > 0) {
          mergeProductTranslations(language, validServerMap);
        }

        for (const pid of needsBrowserIds) {
          if (cancelled) break;
          const baseProd = productsRef.current.find((x) => x.id === pid) || currentProducts.find((x) => x.id === pid);
          if (!baseProd) continue;
          const browserTr = await translateProductInBrowser(baseProd, language);
          if (!cancelled && browserTr) {
            mergeProductTranslations(language, { [pid]: browserTr });
            if (adminToken) {
              void saveClientTranslationToServer(pid, language, browserTr, adminToken);
            }
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [language, products, adminToken, mergeProductTranslations]);

  const contextValue = useMemo<StoreContextValue>(
    () => ({
      loading,
      settings,
      categories,
      products,
      paymentSettings,
      shippingZones,
      reviews,
      exchangeRates,
      currency,
      setCurrency,
      language,
      setLanguage,
      detectedCountry,
      formatPrice,
      toBaseUsd,
      route,
      navigate,
      authToken,
      adminToken,
      user,
      setCustomerSession,
      setAdminSession,
      logoutCustomer,
      logoutAdmin,
      pendingAfterAuthRoute,
      setPendingAfterAuthRoute,
      requireCustomerForPurchase,
      cart,
      cartOpen,
      setCartOpen,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      wishlistIds,
      toggleWishlist,
      notifications,
      refreshNotifications,
      lastCompletedOrder,
      setLastCompletedOrder,
      hasPurchasedProduct,
      markBuyerVerified,
      canShowCustomerDownload,
      isBuyerAppMode,
      refreshStore,
      upsertProductInStore,
      mergeProductBnTranslations,
      mergeProductTranslations,
      toast,
      showToast,
    }),
    [
      loading,
      settings,
      categories,
      products,
      paymentSettings,
      shippingZones,
      reviews,
      exchangeRates,
      currency,
      setCurrency,
      language,
      setLanguage,
      detectedCountry,
      formatPrice,
      toBaseUsd,
      route,
      navigate,
      authToken,
      adminToken,
      user,
      setCustomerSession,
      setAdminSession,
      logoutCustomer,
      logoutAdmin,
      pendingAfterAuthRoute,
      requireCustomerForPurchase,
      cart,
      cartOpen,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      wishlistIds,
      toggleWishlist,
      notifications,
      refreshNotifications,
      lastCompletedOrder,
      hasPurchasedProduct,
      markBuyerVerified,
      canShowCustomerDownload,
      isBuyerAppMode,
      refreshStore,
      upsertProductInStore,
      mergeProductBnTranslations,
      mergeProductTranslations,
      toast,
      showToast,
    ]
  );

  return <StoreContext.Provider value={contextValue}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
