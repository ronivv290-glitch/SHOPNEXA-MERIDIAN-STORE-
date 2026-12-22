import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { Product, Category, PaymentSettings, ShippingZone, Review, StoreSettings, CartItem, ToastNotification, Order } from '../types';
import { translateProductInBrowser } from '../utils/browserTranslate';

interface StoreContextType {
  loading: boolean;
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  paymentSettings: PaymentSettings;
  shippingZones: ShippingZone[];
  reviews: Review[];
  exchangeRates: Record<string, number>;
  currency: string;
  setCurrency: (c: string) => void;
  language: string;
  setLanguage: (l: string) => void;
  detectedCountry: string;
  formatPrice: (amountUsd: number) => string;
  toBaseUsd: (amount: number) => number;
  route: string;
  navigate: (r: string) => void;
  authToken: string | null;
  adminToken: string | null;
  user: any;
  setCustomerSession: (token: string, userData: any) => void;
  setAdminSession: (token: string) => void;
  logoutCustomer: () => void;
  logoutAdmin: () => void;
  pendingAfterAuthRoute: string | null;
  setPendingAfterAuthRoute: (r: string | null) => void;
  requireCustomerForPurchase: boolean;
  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (product: Product, quantity?: number, selectedOptions?: any) => void;
  updateCartQuantity: (productId: string, quantity: number, selectedOptions?: any) => void;
  removeFromCart: (productId: string, selectedOptions?: any) => void;
  clearCart: () => void;
  wishlistIds: string[];
  toggleWishlist: (productId: string) => void;
  notifications: any[];
  refreshNotifications: () => void;
  lastCompletedOrder: Order | null;
  setLastCompletedOrder: (order: Order | null) => void;
  hasPurchasedProduct: (productId: string) => boolean;
  markBuyerVerified: (orderId: string) => void;
  canShowCustomerDownload: boolean;
  isBuyerAppMode: boolean;
  refreshStore: () => Promise<void>;
  upsertProductInStore: (prod: Product) => void;
  mergeProductBnTranslations: (translations: Record<string, any>) => void;
  mergeProductTranslations: (lang: string, translations: Record<string, any>) => void;
  toast: ToastNotification | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<StoreSettings>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>({});
  const [shippingZones, setShippingZones] = useState<ShippingZone[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>({});
  const [currency, setCurrency] = useState('BDT');
  const [language, setLanguage] = useState('bn');
  const [detectedCountry, setDetectedCountry] = useState('BD');
  const [route, setRoute] = useState('home');
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);
  const [pendingAfterAuthRoute, setPendingAfterAuthRoute] = useState<string | null>(null);
  const [requireCustomerForPurchase] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [lastCompletedOrder, setLastCompletedOrder] = useState<Order | null>(null);
  const [canShowCustomerDownload] = useState(true);
  const [isBuyerAppMode] = useState(false);
  const [toast, setToast] = useState<ToastNotification | null>(null);

  const productsRef = useRef(products);
  productsRef.current = products;

  const formatPrice = useCallback((amountUsd: number) => {
    const rate = exchangeRates[currency] || 117;
    const converted = amountUsd * rate;
    return currency === 'BDT' ? `৳${converted.toFixed(2)}` : `$${amountUsd.toFixed(2)}`;
  }, [exchangeRates, currency]);

  const toBaseUsd = useCallback((amount: number) => {
    const rate = exchangeRates[currency] || 117;
    return amount / rate;
  }, [exchangeRates, currency]);

  const navigate = useCallback((newRoute: string) => {
    setRoute(newRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const setCustomerSession = useCallback((token: string, userData: any) => {
    setAuthToken(token);
    setUser(userData);
    localStorage.setItem('shopnexa_customer_token', token);
    localStorage.setItem('shopnexa_customer_user', JSON.stringify(userData));
  }, []);

  const setAdminSession = useCallback((token: string) => {
    setAdminToken(token);
    localStorage.setItem('shopnexa_admin_token', token);
  }, []);

  const logoutCustomer = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    localStorage.removeItem('shopnexa_customer_token');
    localStorage.removeItem('shopnexa_customer_user');
    showToast('Logged out successfully', 'info');
  }, [showToast]);

  const logoutAdmin = useCallback(() => {
    setAdminToken(null);
    localStorage.removeItem('shopnexa_admin_token');
    showToast('Admin logged out', 'info');
  }, [showToast]);

  const addToCart = useCallback((product: Product, quantity = 1, selectedOptions?: any) => {
    setCart(prev => {
      const existingIndex = prev.findIndex(item => item.product.id === product.id);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex].quantity += quantity;
        return updated;
      }
      return [...prev, { product, quantity, selectedOptions }];
    });
    showToast('Product added to cart');
  }, [showToast]);

  const updateCartQuantity = useCallback((productId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart(prev => prev.filter(item => item.product.id !== productId));
    } else {
      setCart(prev => prev.map(item => item.product.id === productId ? { ...item, quantity } : item));
    }
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
    showToast('Removed from cart', 'info');
  }, [showToast]);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback((productId: string) => {
    setWishlistIds(prev => {
      const exists = prev.includes(productId);
      const updated = exists ? prev.filter(id => id !== productId) : [...prev, productId];
      localStorage.setItem('shopnexa_wishlist', JSON.stringify(updated));
      showToast(exists ? 'Removed from wishlist' : 'Added to wishlist');
      return updated;
    });
  }, [showToast]);

  const hasPurchasedProduct = useCallback((_productId: string) => {
    return false;
  }, []);

  const markBuyerVerified = useCallback((_orderId: string) => {}, []);

  const refreshStore = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/store/bootstrap');
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setSettings(data.settings);
        if (data.categories) setCategories(data.categories);
        if (data.products) setProducts(data.products);
        if (data.paymentSettings) setPaymentSettings(data.paymentSettings);
        if (data.shippingZones) setShippingZones(data.shippingZones);
        if (data.reviews) setReviews(data.reviews);
        if (data.exchangeRates) setExchangeRates(data.exchangeRates);
      }
    } catch (err) {
      console.error('Failed to refresh store:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const upsertProductInStore = useCallback((prod: Product) => {
    setProducts(prev => {
      const idx = prev.findIndex(p => p.id === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = prod;
        return copy;
      }
      return [prod, ...prev];
    });
  }, []);

  const mergeProductBnTranslations = useCallback((_translations: Record<string, any>) => {}, []);
  const mergeProductTranslations = useCallback((_lang: string, _translations: Record<string, any>) => {}, []);
  const refreshNotifications = useCallback(() => {}, []);

  useEffect(() => {
    refreshStore();
    const savedCustToken = localStorage.getItem('shopnexa_customer_token');
    const savedCustUser = localStorage.getItem('shopnexa_customer_user');
    if (savedCustToken && savedCustUser) {
      setAuthToken(savedCustToken);
      try {
        setUser(JSON.parse(savedCustUser));
      } catch {}
    }
    const savedAdminToken = localStorage.getItem('shopnexa_admin_token');
    if (savedAdminToken) {
      setAdminToken(savedAdminToken);
    }
    const savedWishlist = localStorage.getItem('shopnexa_wishlist');
    if (savedWishlist) {
      try {
        setWishlistIds(JSON.parse(savedWishlist));
      } catch {}
    }
  }, [refreshStore]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (language !== 'bn') {
        const currentProducts = productsRef.current;
        const needsBrowserIds = currentProducts.map(p => p.id);
        for (const pid of needsBrowserIds) {
          if (cancelled) break;
          const baseProd = productsRef.current.find((x) => x.id === pid) || currentProducts.find((x) => x.id === pid);
          if (!baseProd) continue;
          try {
            const browserTr = await translateProductInBrowser(baseProd, language);
            if (browserTr && browserTr.source_hash && browserTr.source_hash !== 'retry_pending') {
              mergeProductTranslations(language, { [pid]: browserTr });
            }
          } catch {
            // ignore single product browser translation failures
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [language, mergeProductTranslations]);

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
