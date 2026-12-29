import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  Product,
  Category,
  PaymentSetting,
  ShippingZone,
  Review,
  SiteSettings,
  CartItem,
  Order,
  User,
  NotificationItem,
  ProductBnTranslation,
  SupportedTranslationLang,
} from '../types.ts';
import type { LanguageCode } from '../i18n.ts';
import { detectClientLocale } from '../localeDetection.ts';

export type AppRoute =
  | { page: 'home'; section?: string }
  | { page: 'categories' }
  | { page: 'shop'; filter?: string; categoryId?: number; search?: string }
  | { page: 'product'; productId: number }
  | { page: 'checkout' }
  | { page: 'account'; tab?: string; mode?: 'login' | 'register'; reason?: 'buy' }
  | { page: 'track'; orderNumber?: string }
  | { page: 'policy'; policyKey: string }
  | { page: 'admin' }
  | { page: 'upload' };

export interface ToastNotification {
  message: string;
  type: 'success' | 'error' | 'info';
}

export interface AddToCartOptions {
  colorId?: number | null;
  sizeId?: number | null;
  variationId?: number | null;
  quantity?: number;
  openDrawer?: boolean;
}

interface StoreContextType {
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
  route: AppRoute;
  navigate: (r: AppRoute) => void;
  authToken: string | null;
  adminToken: string | null;
  adminSessionChecking: boolean;
  user: User | null;
  setCustomerSession: (token: string, userData: User) => void;
  setAdminSession: (token: string) => void;
  logoutCustomer: () => void;
  logoutAdmin: () => void;
  pendingAfterAuthRoute: AppRoute | null;
  setPendingAfterAuthRoute: (r: AppRoute | null) => void;
  requireCustomerForPurchase: boolean;
  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (product: Product, opts?: AddToCartOptions) => { ok: boolean; error?: string };
  updateCartQuantity: (cartItemId: number, quantity: number) => void;
  removeFromCart: (cartItemId: number) => void;
  clearCart: () => void;
  wishlistIds: number[];
  toggleWishlist: (productId: number) => Promise<void>;
  notifications: NotificationItem[];
  refreshNotifications: () => Promise<void>;
  lastCompletedOrder: Order | null;
  setLastCompletedOrder: (order: Order | null) => void;
  hasPurchasedProduct: (productId: number) => boolean;
  markBuyerVerified: () => void;
  canShowCustomerDownload: boolean;
  isBuyerAppMode: boolean;
  refreshStore: (silent?: boolean) => Promise<void>;
  upsertProductInStore: (prod: Product) => void;
  mergeProductBnTranslations: (translations: Record<string, ProductBnTranslation>) => void;
  mergeProductTranslations: (
    lang: SupportedTranslationLang | string,
    translations: Record<string, ProductBnTranslation>
  ) => void;
  toast: ToastNotification | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const DEFAULT_RATES: Record<string, number> = {
  USD: 1,
  BDT: 120,
  EUR: 0.92,
  GBP: 0.79,
  SAR: 3.75,
  AED: 3.67,
  INR: 83.5,
  CAD: 1.36,
  AUD: 1.52,
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  BDT: '৳',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  SAR: 'SAR ',
  AED: 'AED ',
  CAD: 'CA$',
  AUD: 'A$',
};

function isValidLang(value: string | null): value is LanguageCode {
  return value === 'en' || value === 'bn' || value === 'ar' || value === 'es';
}

function parseRouteFromUrl(): AppRoute {
  if (typeof window === 'undefined') return { page: 'home' };
  const params = new URLSearchParams(window.location.search);
  const page = params.get('page');
  if (page === 'categories') return { page: 'categories' };
  if (page === 'shop') {
    const catRaw = params.get('categoryId');
    const categoryId = catRaw && Number.isFinite(Number(catRaw)) ? Number(catRaw) : undefined;
    return {
      page: 'shop',
      filter: params.get('filter') || undefined,
      categoryId,
      search: params.get('search') || undefined,
    };
  }
  if (page === 'product') {
    const idRaw = params.get('id') || params.get('productId');
    const productId = idRaw ? Number(idRaw) : NaN;
    if (Number.isFinite(productId) && productId > 0) {
      return { page: 'product', productId };
    }
    return { page: 'shop', filter: 'all' };
  }
  if (page === 'checkout') return { page: 'checkout' };
  if (page === 'account') {
    const mode = params.get('mode');
    const reason = params.get('reason');
    return {
      page: 'account',
      tab: params.get('tab') || undefined,
      mode: mode === 'login' || mode === 'register' ? mode : undefined,
      reason: reason === 'buy' ? 'buy' : undefined,
    };
  }
  if (page === 'track') {
    return {
      page: 'track',
      orderNumber: params.get('order') || params.get('orderNumber') || undefined,
    };
  }
  if (page === 'policy') {
    return {
      page: 'policy',
      policyKey: params.get('key') || params.get('policyKey') || 'about_story',
    };
  }
  if (page === 'admin') return { page: 'admin' };
  if (page === 'upload') return { page: 'upload' };
  const section = params.get('section') || undefined;
  return { page: 'home', section };
}

function buildUrlFromRoute(route: AppRoute): string {
  const params = new URLSearchParams();
  if (route.page === 'home') {
    if (route.section) {
      params.set('page', 'home');
      params.set('section', route.section);
    }
  } else if (route.page === 'categories') {
    params.set('page', 'categories');
  } else if (route.page === 'shop') {
    params.set('page', 'shop');
    if (route.filter) params.set('filter', route.filter);
    if (route.categoryId) params.set('categoryId', String(route.categoryId));
    if (route.search) params.set('search', route.search);
  } else if (route.page === 'product') {
    params.set('page', 'product');
    params.set('id', String(route.productId));
  } else if (route.page === 'checkout') {
    params.set('page', 'checkout');
  } else if (route.page === 'account') {
    params.set('page', 'account');
    if (route.tab) params.set('tab', route.tab);
    if (route.mode) params.set('mode', route.mode);
    if (route.reason) params.set('reason', route.reason);
  } else if (route.page === 'track') {
    params.set('page', 'track');
    if (route.orderNumber) params.set('order', route.orderNumber);
  } else if (route.page === 'policy') {
    params.set('page', 'policy');
    params.set('key', route.policyKey);
  } else if (route.page === 'admin') {
    params.set('page', 'admin');
  } else if (route.page === 'upload') {
    params.set('page', 'upload');
  }
  const qs = params.toString();
  return qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSetting[]>([]);
  const [shippingZones, setShippingZones] = useState<ShippingZone[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>(DEFAULT_RATES);
  const [currency, setCurrencyState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('shopnexa_currency');
      if (saved) return saved;
      const detected = detectClientLocale();
      return detected.currency || 'USD';
    } catch {
      return 'USD';
    }
  });
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = localStorage.getItem('shopnexa_lang');
      if (isValidLang(saved)) return saved;
      const detected = detectClientLocale();
      return detected.language || 'en';
    } catch {
      return 'en';
    }
  });
  const [detectedCountry, setDetectedCountry] = useState<string>(() => {
  try {
    return detectClientLocale().countryCode || 'US';
  } catch {
    return 'US';
  }
});
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromUrl());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem('shopnexa_admin_token') || null;
    } catch {
      return null;
    }
  });
  const [adminSessionChecking, setAdminSessionChecking] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('shopnexa_admin_token');
    } catch {
      return true;
    }
  });
  const [user, setUser] = useState<User | null>(null);
  const [pendingAfterAuthRoute, setPendingAfterAuthRoute] = useState<AppRoute | null>(null);
  const [requireCustomerForPurchase] = useState(false);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem('shopnexa_cart');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [lastCompletedOrder, setLastCompletedOrder] = useState<Order | null>(null);
  const [buyerVerified, setBuyerVerified] = useState<boolean>(() => {
    try {
      return localStorage.getItem('shopnexa_buyer_verified') === '1';
    } catch {
      return false;
    }
  });
  const [isBuyerAppMode] = useState(false);
  const [toast, setToast] = useState<ToastNotification | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const canShowCustomerDownload = !settings?.customer_download_buyers_only || buyerVerified || Boolean(lastCompletedOrder);

  const setCurrency = useCallback((c: string) => {
    const code = (c || 'USD').toUpperCase();
    setCurrencyState(code);
    try {
      localStorage.setItem('shopnexa_currency', code);
    } catch {}
  }, []);

  const setLanguage = useCallback((l: LanguageCode) => {
    setLanguageState(l);
    try {
      localStorage.setItem('shopnexa_lang', l);
    } catch {}
  }, []);

  const toBaseUsd = useCallback(
    (amount: number, fromCurrency = 'USD'): number => {
      const num = Number(amount) || 0;
      const code = (fromCurrency || 'USD').toUpperCase();
      if (code === 'USD') return num;
      const rate = exchangeRates[code] || DEFAULT_RATES[code] || 1;
      return rate > 0 ? num / rate : num;
    },
    [exchangeRates]
  );

  const formatPrice = useCallback(
    (amount: number, fromCurrency = 'USD'): string => {
      const baseUsd = toBaseUsd(amount, fromCurrency);
      const targetCode = (currency || 'USD').toUpperCase();
      const targetRate = exchangeRates[targetCode] || DEFAULT_RATES[targetCode] || 1;
      const converted = baseUsd * targetRate;
      const symbol = CURRENCY_SYMBOLS[targetCode] || `${targetCode} `;
      const decimals = targetCode === 'BDT' && Math.abs(converted - Math.round(converted)) < 0.005 ? 0 : 2;
      return `${symbol}${converted.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}`;
    },
    [currency, exchangeRates, toBaseUsd]
  );

  const navigate = useCallback((newRoute: AppRoute) => {
    setRoute(newRoute);
    try {
      const nextUrl = buildUrlFromRoute(newRoute);
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
    } catch {}
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRouteFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('shopnexa_cart', JSON.stringify(cart));
    } catch {}
  }, [cart]);

  const setCustomerSession = useCallback((token: string, userData: User) => {
    setAuthToken(token);
    setUser(userData);
    try {
      localStorage.setItem('shopnexa_customer_token', token);
      localStorage.setItem('shopnexa_customer_user', JSON.stringify(userData));
    } catch {}
  }, []);

  const setAdminSession = useCallback((token: string) => {
    setAdminToken(token);
    setAdminSessionChecking(false);
    try {
      localStorage.setItem('shopnexa_admin_token', token);
    } catch {}
  }, []);

  const logoutCustomer = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    try {
      localStorage.removeItem('shopnexa_customer_token');
      localStorage.removeItem('shopnexa_customer_user');
    } catch {}
    showToast('Logged out successfully', 'info');
  }, [showToast]);

  const logoutAdmin = useCallback(() => {
    let currentToken = '';
    try {
      currentToken = localStorage.getItem('shopnexa_admin_token') || '';
      localStorage.removeItem('shopnexa_admin_token');
    } catch {}
    setAdminToken(null);
    void fetch('/api/admin/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
      },
    }).catch(() => {});
    showToast('Admin logged out', 'info');
  }, [showToast]);

  const addToCart = useCallback(
    (product: Product, opts?: AddToCartOptions): { ok: boolean; error?: string } => {
      if (product.product_type !== 'own') {
        return { ok: false, error: 'This partner product is sold externally.' };
      }
      const quantity = Math.max(1, Number(opts?.quantity ?? 1) || 1);
      const colorId = opts?.colorId ?? null;
      const sizeId = opts?.sizeId ?? null;
      const variationId = opts?.variationId ?? null;

      const selectedColor =
        colorId != null ? product.colors?.find((c) => c.id === colorId) || null : null;
      const selectedSize =
        sizeId != null ? product.sizes?.find((s) => s.id === sizeId) || null : null;
      const selectedVariation =
        variationId != null ? product.variations?.find((v) => v.id === variationId) || null : null;

      const stockLimit = selectedVariation
        ? selectedVariation.stock
        : selectedColor && selectedColor.stock > 0
        ? selectedColor.stock
        : selectedSize && selectedSize.stock > 0
        ? selectedSize.stock
        : product.total_stock;

      if (stockLimit <= 0) {
        showToast('This product is out of stock', 'error');
        return { ok: false, error: 'Out of stock' };
      }

      setCart((prev) => {
        const existingIndex = prev.findIndex(
          (item) =>
            item.product_id === product.id &&
            item.color_id === colorId &&
            item.size_id === sizeId &&
            item.variation_id === variationId
        );
        if (existingIndex > -1) {
          const updated = [...prev];
          const existing = updated[existingIndex];
          updated[existingIndex] = {
            ...existing,
            quantity: Math.min(stockLimit, existing.quantity + quantity),
            product,
            selected_color: selectedColor,
            selected_size: selectedSize,
            selected_variation: selectedVariation,
          };
          return updated;
        }
        const newItem: CartItem = {
          id: Date.now() + Math.floor(Math.random() * 10000),
          product_id: product.id,
          color_id: colorId,
          size_id: sizeId,
          variation_id: variationId,
          quantity: Math.min(stockLimit, quantity),
          product,
          selected_color: selectedColor,
          selected_size: selectedSize,
          selected_variation: selectedVariation,
        };
        return [...prev, newItem];
      });

      if (opts?.openDrawer !== false) {
        setCartOpen(true);
      }
      showToast('Added to cart', 'success');
      return { ok: true };
    },
    [showToast]
  );

  const updateCartQuantity = useCallback((cartItemId: number, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((item) => item.id !== cartItemId));
    } else {
      setCart((prev) =>
        prev.map((item) => (item.id === cartItemId ? { ...item, quantity } : item))
      );
    }
  }, []);

  const removeFromCart = useCallback(
    (cartItemId: number) => {
      setCart((prev) => prev.filter((item) => item.id !== cartItemId));
      showToast('Removed from cart', 'info');
    },
    [showToast]
  );

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback(
    async (productId: number) => {
      setWishlistIds((prev) => {
        const exists = prev.includes(productId);
        const updated = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
        try {
          localStorage.setItem('shopnexa_wishlist', JSON.stringify(updated));
        } catch {}
        showToast(exists ? 'Removed from wishlist' : 'Added to wishlist', 'info');
        return updated;
      });
    },
    [showToast]
  );

  const hasPurchasedProduct = useCallback(
    (productId: number): boolean => {
      if (!lastCompletedOrder?.items) return false;
      return lastCompletedOrder.items.some((it) => it.product_id === productId);
    },
    [lastCompletedOrder]
  );

  const markBuyerVerified = useCallback(() => {
    setBuyerVerified(true);
    try {
      localStorage.setItem('shopnexa_buyer_verified', '1');
    } catch {}
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/customer/notifications', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setNotifications(data);
        } else if (Array.isArray(data?.notifications)) {
          setNotifications(data.notifications);
        }
      }
    } catch {}
  }, [authToken]);

  const refreshStore = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [bootstrapRes, ratesRes] = await Promise.all([
        fetch('/api/store/bootstrap'),
        fetch('/api/exchange-rates').catch(() => null),
      ]);
      if (bootstrapRes.ok) {
        const data = await bootstrapRes.json();
        if (data.settings) setSettings(data.settings);
        if (Array.isArray(data.categories)) setCategories(data.categories);
        if (Array.isArray(data.products)) setProducts(data.products);
        if (Array.isArray(data.paymentSettings)) setPaymentSettings(data.paymentSettings);
        if (Array.isArray(data.shippingZones)) setShippingZones(data.shippingZones);
        if (Array.isArray(data.reviews)) setReviews(data.reviews);
        if (data.exchangeRates && typeof data.exchangeRates === 'object') {
          setExchangeRates((prev) => ({ ...prev, ...data.exchangeRates }));
        }
        if (data.detectedCountry && typeof data.detectedCountry === 'string') {
          setDetectedCountry(data.detectedCountry);
        }
      }
      try {
        const locRes = await fetch('/api/visitor/locale').catch(() => null);
        if (locRes && locRes.ok) {
          const locData = await locRes.json();
          if (locData && typeof locData === 'object') {
            if (!localStorage.getItem('shopnexa_lang') && isValidLang(locData.language)) {
              setLanguageState(locData.language);
            }
            if (!localStorage.getItem('shopnexa_currency') && typeof locData.currency === 'string') {
              setCurrencyState(locData.currency);
            }
            if (typeof locData.countryCode === 'string') {
              setDetectedCountry(locData.countryCode);
            }
          }
        }
      } catch {}
      
      if (ratesRes && ratesRes.ok) {
        const ratesData = await ratesRes.json();
        const rawRates = ratesData?.rates || ratesData;
        if (rawRates && typeof rawRates === 'object') {
          setExchangeRates((prev) => ({ ...prev, ...rawRates }));
        }
      }
    } catch (err) {
      console.error('Failed to refresh store:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const upsertProductInStore = useCallback(
    (prod: Product) => {
      setProducts((prev) => {
        const idx = prev.findIndex((p) => p.id === prod.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = prod;
          return copy;
        }
        return [prod, ...prev];
      });
      showToast('Product updated successfully in store', 'success');
    },
    [showToast]
  );

  const mergeProductBnTranslations = useCallback(
    (translations: Record<string, ProductBnTranslation>) => {
      if (!translations || typeof translations !== 'object') return;
      setProducts((prev) =>
        prev.map((prod) => {
          const trData = translations[String(prod.id)];
          if (!trData) return prod;
          return {
            ...prod,
            bn_translation: { ...(prod.bn_translation || {}), ...trData },
            translations: {
              ...(prod.translations || {}),
              bn: { ...(prod.translations?.bn || {}), ...trData },
            },
          };
        })
      );
    },
    []
  );

  const mergeProductTranslations = useCallback(
    (
      lang: SupportedTranslationLang | string,
      translations: Record<string, ProductBnTranslation>
    ) => {
      if (!translations || typeof translations !== 'object') return;
      const safeLang = (lang === 'en' || lang === 'bn' || lang === 'ar' || lang === 'es'
        ? lang
        : 'en') as SupportedTranslationLang;
      setProducts((prev) =>
        prev.map((prod) => {
          const trData = translations[String(prod.id)];
          if (!trData) return prod;
          return {
            ...prod,
            bn_translation:
              safeLang === 'bn' ? { ...(prod.bn_translation || {}), ...trData } : prod.bn_translation,
            translations: {
              ...(prod.translations || {}),
              [safeLang]: { ...(prod.translations?.[safeLang] || {}), ...trData },
            },
          };
        })
      );
    },
    []
  );

  const syncAdminSession = useCallback(async () => {
    let stored = '';
    try {
      stored = localStorage.getItem('shopnexa_admin_token') || '';
    } catch {}
    try {
      const res = await fetch('/api/admin/auth/session', {
        method: 'GET',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...(stored ? { Authorization: `Bearer ${stored}` } : {}),
        },
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as
        | { authenticated?: boolean; token?: string }
        | null;
      if (!data || typeof data.authenticated !== 'boolean') return;
      if (data.authenticated && data.token) {
        if (data.token !== stored) {
          try {
            localStorage.setItem('shopnexa_admin_token', data.token);
          } catch {}
        }
        setAdminToken(data.token);
      } else {
        if (stored) {
          try {
            localStorage.removeItem('shopnexa_admin_token');
          } catch {}
        }
        setAdminToken(null);
      }
    } catch {
      // Keep existing local token on transient offline/network error so PWA doesn't log out falsely
    } finally {
      setAdminSessionChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshStore(false);
    try {
      const savedCustToken = localStorage.getItem('shopnexa_customer_token');
      const savedCustUser = localStorage.getItem('shopnexa_customer_user');
      if (savedCustToken && savedCustUser) {
        setAuthToken(savedCustToken);
        setUser(JSON.parse(savedCustUser));
      }
      const savedWishlist = localStorage.getItem('shopnexa_wishlist');
      if (savedWishlist) {
        const parsed = JSON.parse(savedWishlist);
        if (Array.isArray(parsed)) {
          setWishlistIds(parsed.map((v) => Number(v)).filter((n) => Number.isFinite(n)));
        }
      }
    } catch {}
    void syncAdminSession();
  }, [refreshStore, syncAdminSession]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'shopnexa_admin_token') {
        setAdminToken(e.newValue || null);
      }
    };
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      void syncAdminSession();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [syncAdminSession]);

  return (
    <StoreContext.Provider
      value={{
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
        adminSessionChecking,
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
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
}