import React, { Suspense, useEffect, useState } from 'react';
import { StoreProvider, useStore } from './context/StoreContext.tsx';
import { t, tr, translateSiteDefault, translateApiMessage } from './i18n.ts';
import { Header } from './components/Header.tsx';
import { BottomNav } from './components/BottomNav.tsx';
import { HomeView } from './components/HomeView.tsx';
import { ProductDetailView } from './components/ProductDetailView.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { FloatingTelegramSupport } from './components/FloatingTelegramSupport.tsx';
import { WelcomePromoAds } from './components/WelcomePromoAds.tsx';
import { Footer } from './components/Footer.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { HomeScreenInstallModal } from './components/HomeScreenInstallModal.tsx';
import { BrandWordmark } from './components/BrandWordmark.tsx';
import { ShopnexaLogo } from './components/ShopnexaLogo.tsx';

const ShopCatalogView = React.lazy(() =>
  import('./components/ShopCatalogView.tsx').then((m) => ({ default: m.ShopCatalogView }))
);
const CategoriesView = React.lazy(() =>
  import('./components/CategoriesView.tsx').then((m) => ({ default: m.CategoriesView }))
);
const CheckoutView = React.lazy(() =>
  import('./components/CheckoutView.tsx').then((m) => ({ default: m.CheckoutView }))
);
const CustomerAccountView = React.lazy(() =>
  import('./components/CustomerAccountView.tsx').then((m) => ({ default: m.CustomerAccountView }))
);
const OrderTrackingView = React.lazy(() =>
  import('./components/OrderTrackingView.tsx').then((m) => ({ default: m.OrderTrackingView }))
);
const PolicyView = React.lazy(() =>
  import('./components/PolicyView.tsx').then((m) => ({ default: m.PolicyView }))
);
const AdminDashboard = React.lazy(() =>
  import('./components/AdminDashboard.tsx').then((m) => ({ default: m.AdminDashboard }))
);
const ProductUploadView = React.lazy(() =>
  import('./components/ProductUploadView.tsx').then((m) => ({ default: m.ProductUploadView }))
);

function StorefrontShell() {
  const { loading, route, settings, language, toast, isBuyerAppMode } = useStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [route]);

  useEffect(() => {
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (route.page === 'product') return;
    const baseTitle = translateSiteDefault(
      settings?.seo_title,
      'SHOPNEXA MERIDIAN STORE – THE FUTURE OF SHOPPING',
      'SHOPNEXA MERIDIAN STORE – কেনাকাটার ভবিষ্যৎ',
      language
    );
    const routeTitleMap: Partial<Record<typeof route.page, string>> = {
      shop: tr(language, 'Shop All Products | SHOPNEXA MERIDIAN STORE', 'সব পণ্য | SHOPNEXA MERIDIAN STORE'),
      categories: tr(language, 'Categories | SHOPNEXA MERIDIAN STORE', 'ক্যাটাগরি | SHOPNEXA MERIDIAN STORE'),
      track: tr(language, 'Track Your Order | SHOPNEXA MERIDIAN STORE', 'অর্ডার ট্র্যাক করুন | SHOPNEXA MERIDIAN STORE'),
      account: tr(language, 'My Account | SHOPNEXA MERIDIAN STORE', 'আমার অ্যাকাউন্ট | SHOPNEXA MERIDIAN STORE'),
      checkout: tr(language, 'Checkout | SHOPNEXA MERIDIAN STORE', 'চেকআউট | SHOPNEXA MERIDIAN STORE'),
      admin: tr(language, 'Admin Dashboard | SHOPNEXA MERIDIAN STORE', 'অ্যাডমিন ড্যাশবোর্ড | SHOPNEXA MERIDIAN STORE'),
      upload: tr(language, 'Product Upload | SHOPNEXA MERIDIAN STORE', 'প্রোডাক্ট আপলোড | SHOPNEXA MERIDIAN STORE'),
    };
    const title = routeTitleMap[route.page] || baseTitle;
    document.title = title;

    const desc = translateSiteDefault(
      settings?.seo_description,
      'Shop direct luxury goods and verified international trusted partner discoveries on SHOPNEXA MERIDIAN STORE.',
      'SHOPNEXA MERIDIAN STORE-এ সরাসরি প্রিমিয়াম পণ্য এবং ভেরিফায়েড আন্তর্জাতিক বিশ্বস্ত পার্টনার কালেকশন কেনাকাটা করুন।',
      language
    );
    const setMeta = (selector: string, value: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', value);
    };
    setMeta('meta[name="description"]', desc);
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', desc);
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', desc);

    if (settings?.seo_keywords) {
      let metaKeywords = document.querySelector('meta[name="keywords"]');
      if (!metaKeywords) {
        metaKeywords = document.createElement('meta');
        metaKeywords.setAttribute('name', 'keywords');
        document.head.appendChild(metaKeywords);
      }
      metaKeywords.setAttribute('content', settings.seo_keywords);
    }
  }, [settings, language, route]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#001D7A] via-[#0029AD] to-[#0033C4] text-white flex flex-col items-center justify-center gap-3 px-4">
        <ShopnexaLogo size="splash" surface="dark" />
        <p className="text-xs sm:text-sm font-medium tracking-[0.14em] text-[#E4EAF5]">{t(language, 'tagline')}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#001D7A] via-[#0029AD] to-[#0033C4] text-white overflow-x-clip w-full pb-16 lg:pb-0">
      <Header mobileOpen={mobileMenuOpen} onMobileOpenChange={setMobileMenuOpen} />

      <main className="flex-1 min-w-0">
        <Suspense
          fallback={
            <div className="min-h-[45vh] flex items-center justify-center text-sm font-medium tracking-[0.12em] text-[#E4EAF5]">
              {tr(language, 'Loading...', 'লোড হচ্ছে...')}
            </div>
          }
        >
          {route.page === 'home' && <HomeView initialSection={route.section} />}
          {route.page === 'categories' && <CategoriesView />}
          {route.page === 'shop' && (
            <ShopCatalogView
              initialFilter={route.filter}
              initialCategoryId={route.categoryId}
              initialSearch={route.search}
            />
          )}
          {route.page === 'product' && <ProductDetailView productId={route.productId} />}
          {route.page === 'checkout' && <CheckoutView />}
          {route.page === 'account' && (
            <CustomerAccountView
              initialTab={route.tab}
              initialMode={route.mode}
              authReason={route.reason}
            />
          )}
          {route.page === 'track' && <OrderTrackingView initialOrderNumber={route.orderNumber} />}
          {route.page === 'policy' && <PolicyView policyKey={route.policyKey} />}
          {route.page === 'admin' && (isBuyerAppMode ? <HomeView /> : <AdminDashboard />)}
          {route.page === 'upload' && (isBuyerAppMode ? <HomeView /> : <ProductUploadView />)}
        </Suspense>
      </main>

      <Footer />
      <BottomNav
        mobileMenuOpen={mobileMenuOpen}
        onToggleMenu={() => setMobileMenuOpen((v) => !v)}
        onCloseMenu={() => setMobileMenuOpen(false)}
      />
      <CartDrawer />
      <FloatingTelegramSupport />
      <WelcomePromoAds />
      <OfflineIndicator />
      <HomeScreenInstallModal />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-6 right-4 lg:right-5 z-50 px-4 py-3 rounded-xl text-xs font-semibold shadow-xl border ${
            toast.type === 'error'
              ? 'bg-red-50 text-red-800 border-red-300'
              : toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
              : 'bg-white text-zinc-900 border-zinc-200'
          }`}
        >
          {translateApiMessage(toast.message, language)}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <StorefrontShell />
    </StoreProvider>
  );
}