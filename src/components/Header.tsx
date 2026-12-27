import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  ShoppingBag,
  ChevronDown,
  Menu,
  X,
  Globe,
  ShieldCheck,
  Truck,
  User,
  Heart,
  Upload,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import {
  CURRENCIES,
  getCurrencyLabel,
  t,
  tr,
  translateCategory,
  translateSiteDefault,
  type LanguageCode,
} from '../i18n.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';
import { ShopnexaLogo } from './ShopnexaLogo.tsx';

interface HeaderProps {
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
}

export function Header({ mobileOpen: controlledOpen, onMobileOpenChange }: HeaderProps = {}) {
  const {
    settings,
    categories,
    currency,
    setCurrency,
    language,
    setLanguage,
    navigate,
    route,
    cart,
    setCartOpen,
    wishlistIds,
    adminToken,
    isBuyerAppMode,
  } = useStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [openMenu, setOpenMenu] = useState<'home' | 'shop' | 'categories' | null>(null);
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);

  const mobileOpen = controlledOpen !== undefined ? controlledOpen : internalMobileOpen;
  const setMobileOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(mobileOpen) : next;
    if (onMobileOpenChange) {
      onMobileOpenChange(value);
    } else {
      setInternalMobileOpen(value);
    }
  };

  useEffect(() => {
    if (mobileSearchOpen) {
      setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
    }
  }, [mobileSearchOpen]);

  const totalCartQty = cart.reduce((sum, i) => sum + i.quantity, 0);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ page: 'shop', search: searchTerm.trim(), filter: 'all' });
    setMobileOpen(false);
    setMobileSearchOpen(false);
  };

  const homeItems = [
    { label: tr(language, 'Homepage', 'হোমপেজ'), action: () => navigate({ page: 'home' }) },
    { label: t(language, 'latestUploads'), action: () => navigate({ page: 'home', section: 'all' }) },
    { label: t(language, 'featuredProducts'), action: () => navigate({ page: 'home', section: 'featured' }) },
    { label: t(language, 'newArrivals'), action: () => navigate({ page: 'home', section: 'new-arrivals' }) },
    { label: t(language, 'trendingProducts'), action: () => navigate({ page: 'home', section: 'trending' }) },
    { label: t(language, 'bestSellers'), action: () => navigate({ page: 'home', section: 'best-sellers' }) },
    { label: t(language, 'specialOffers'), action: () => navigate({ page: 'home', section: 'special-offers' }) },
  ];

  const shopItems = [
    { label: t(language, 'allProducts'), action: () => navigate({ page: 'shop', filter: 'all' }) },
    { label: t(language, 'ownProducts'), action: () => navigate({ page: 'shop', filter: 'own' }) },
    { label: t(language, 'affiliateProducts'), action: () => navigate({ page: 'shop', filter: 'affiliate' }) },
    { label: t(language, 'discountProducts'), action: () => navigate({ page: 'shop', filter: 'discount' }) },
    { label: t(language, 'newCollections'), action: () => navigate({ page: 'shop', filter: 'new' }) },
    { label: t(language, 'featuredCollections'), action: () => navigate({ page: 'shop', filter: 'featured' }) },
  ];

  const sloganText = translateSiteDefault(
    settings?.logo_slogan,
    'SHOP • DISCOVER • ENJOY',
    'কিনুন • জানুন • উপভোগ করুন',
    language
  );

  return (
    <header className="sticky top-0 z-40 bg-white text-zinc-900 border-b border-zinc-200 shadow-[0_1px_6px_rgba(17,36,92,0.05)] w-full">
      {settings?.promo_banner_enabled && settings?.promo_banner_text?.trim() && (
        <div className="bg-[#11245C] text-white px-4 py-1.5 text-xs">
          <div className="max-w-7xl mx-auto w-full flex items-center justify-center gap-4 text-center">
            <span className="truncate font-medium tracking-wide text-white">
              {translateSiteDefault(settings.promo_banner_text, settings.promo_banner_text, settings.promo_banner_text, language)}
            </span>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-1.5 sm:gap-3 lg:gap-5">
        {/* Brand Zone — keeps the user's original shopping bag logo */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 lg:flex-initial">
          <button
            type="button"
            onClick={() => {
              setMobileSearchOpen(false);
              setMobileOpen((v) => !v);
            }}
            className="lg:hidden w-8 h-8 flex items-center justify-center rounded-lg text-zinc-900 hover:bg-zinc-100 transition-colors shrink-0"
            aria-label={tr(language, 'Toggle Menu', 'মেনু খুলুন')}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setMobileSearchOpen(false);
              navigate({ page: 'home' });
            }}
            className="flex items-center gap-1.5 sm:gap-2.5 text-left whitespace-nowrap min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#11245C] rounded-lg"
          >
            {settings?.logo_url ? (
              <>
                <img
                  src={settings.logo_url}
                  alt={settings.brand_name || 'SHOPNEXA MERIDIAN STORE Brand Logo'}
                  className="h-8 sm:h-10 w-auto object-contain shrink-0 rounded-lg"
                  referrerPolicy="no-referrer"
                />
                <div className="flex flex-col leading-none min-w-0">
                  <span className="font-brand text-[clamp(12px,3.6vw,20px)] sm:text-[22px] lg:text-[24px] font-black tracking-[0.01em] leading-[0.95] truncate">
                    <BrandWordmark text={settings?.brand_name || 'SHOPNEXA MERIDIAN STORE'} variant="header" surface="light" />
                  </span>
                  <span className="text-[8px] sm:text-[9.5px] font-bold tracking-[0.09em] sm:tracking-[0.16em] text-[#E11D48]/85 mt-0.5 truncate uppercase">
                    {sloganText}
                  </span>
                </div>
              </>
            ) : (
              <ShopnexaLogo size="header" />
            )}
          </button>
        </div>

        {/* Three Main Navigation Menus (Desktop) */}
        <nav className="hidden lg:flex items-center gap-6 text-xs font-bold tracking-[0.06em] uppercase">
          {/* MENU 1: HOME */}
          <div
            className="relative"
            onMouseEnter={() => setOpenMenu('home')}
            onMouseLeave={() => setOpenMenu(null)}
          >
            <button
              type="button"
              onClick={() => navigate({ page: 'home' })}
              className="flex items-center gap-1 py-5 text-zinc-700 hover:text-[#11245C] transition-colors whitespace-nowrap shrink-0"
            >
              <span>{t(language, 'menuHome')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'home' && (
              <div className="absolute left-0 top-full w-56 bg-white border border-zinc-200 rounded-xl shadow-xl py-2 z-50">
                {homeItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      item.action();
                      setOpenMenu(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-xs font-medium normal-case tracking-normal text-zinc-700 hover:bg-[#F5F7FA] hover:text-[#11245C] transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* MENU 2: SHOP */}
          <div
            className="relative"
            onMouseEnter={() => setOpenMenu('shop')}
            onMouseLeave={() => setOpenMenu(null)}
          >
            <button
              type="button"
              onClick={() => navigate({ page: 'shop', filter: 'all' })}
              className="flex items-center gap-1 py-5 text-zinc-700 hover:text-[#11245C] transition-colors whitespace-nowrap shrink-0"
            >
              <span>{t(language, 'menuShop')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'shop' && (
              <div className="absolute left-0 top-full w-56 bg-white border border-zinc-200 rounded-xl shadow-xl py-2 z-50">
                {shopItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      item.action();
                      setOpenMenu(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-xs font-medium normal-case tracking-normal text-zinc-700 hover:bg-[#F5F7FA] hover:text-[#11245C] transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* MENU 3: CATEGORIES */}
          <div
            className="relative"
            onMouseEnter={() => setOpenMenu('categories')}
            onMouseLeave={() => setOpenMenu(null)}
          >
            <button
              type="button"
              onClick={() => {
                navigate({ page: 'categories' });
                setOpenMenu(null);
              }}
              className="flex items-center gap-1 py-5 text-zinc-700 hover:text-[#11245C] transition-colors whitespace-nowrap shrink-0"
            >
              <span>{t(language, 'menuCategories')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'categories' && (
              <div className="absolute left-0 top-full w-[540px] bg-white border border-zinc-200 rounded-2xl shadow-xl p-4 z-50 space-y-3 normal-case">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                  <span className="text-xs font-bold text-[#11245C]">
                    {tr(language, `All ${categories.length} Categories`, `সকল ${categories.length}টি ক্যাটাগরি`)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigate({ page: 'categories' });
                      setOpenMenu(null);
                    }}
                    className="text-xs font-semibold text-zinc-700 hover:text-[#11245C] transition-colors"
                  >
                    {tr(language, 'Open Full Directory →', 'সবগুলো দেখুন →')}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        navigate({ page: 'shop', categoryId: cat.id, filter: 'all' });
                        setOpenMenu(null);
                      }}
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium tracking-normal text-zinc-700 hover:bg-[#F5F7FA] hover:text-[#11245C] transition-colors text-left"
                    >
                      <span className="truncate">{translateCategory(cat.name, language)}</span>
                      <span className="text-xs font-mono tabular-nums text-zinc-500">
                        {cat.product_count ?? 0}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Desktop Search Bar */}
        <form onSubmit={handleSearchSubmit} className="hidden md:flex flex-1 max-w-xs lg:max-w-sm relative">
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t(language, 'searchPlaceholder')}
            className="w-full bg-[#F5F7FA] border border-zinc-200 focus:border-[#11245C] focus:bg-white rounded-full pl-4 pr-10 py-2 text-xs text-zinc-900 placeholder:text-zinc-500 focus:outline-none transition-colors"
          />
          <button
            type="submit"
            aria-label={tr(language, 'Search products', 'পণ্য খুঁজুন')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-[#11245C]"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {/* Action Buttons — circular icon style matching reference */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick 1-tap EN <-> বাংলা circular toggle on mobile */}
          <button
            type="button"
            onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
            className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-zinc-200 bg-white hover:border-[#11245C] text-[10px] sm:text-xs font-bold text-[#11245C] flex items-center justify-center transition-colors shrink-0"
            title={language === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}
            aria-label={language === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}
          >
            {language === 'bn' ? 'EN' : 'বাং'}
          </button>

          {/* Desktop EN | BN segmented toggle */}
          <div className="hidden lg:flex items-center rounded-full border border-zinc-200 bg-[#F5F7FA] p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-1 rounded-full transition-colors ${
                language === 'en' ? 'bg-[#11245C] text-white' : 'text-zinc-600 hover:text-zinc-900'
              }`}
              title="Switch to English"
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLanguage('bn')}
              className={`px-2 py-1 rounded-full transition-colors ${
                language === 'bn' ? 'bg-[#11245C] text-white' : 'text-zinc-600 hover:text-zinc-900'
              }`}
              title="বাংলায় দেখুন"
            >
              বাংলা
            </button>
          </div>

          {/* Mobile Search Trigger */}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setMobileSearchOpen((v) => !v);
            }}
            aria-label={tr(language, 'Search products', 'পণ্য খুঁজুন')}
            className="md:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-zinc-200 bg-white hover:border-[#11245C] text-zinc-800 flex items-center justify-center transition-colors shrink-0"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Currency (Desktop) */}
          <div className="hidden xl:flex items-center rounded-full border border-zinc-200 bg-[#F5F7FA] px-2.5 py-1.5">
            <select
              aria-label={tr(language, 'Select Currency', 'কারেন্সি নির্বাচন করুন')}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="bg-transparent text-xs font-mono font-semibold text-zinc-800 focus:outline-none cursor-pointer"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code} className="bg-white text-zinc-900">
                  {language === 'bn' ? getCurrencyLabel(c.code, 'bn') : c.code}
                </option>
              ))}
            </select>
          </div>

          {/* Language Select (Desktop) */}
          <div className="hidden xl:flex items-center gap-1 rounded-full border border-zinc-200 bg-[#F5F7FA] px-2.5 py-1.5">
            <Globe className="w-3.5 h-3.5 text-[#11245C]" />
            <select
              aria-label={tr(language, 'Select Language', 'ভাষা নির্বাচন করুন')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-transparent text-xs font-medium text-zinc-800 focus:outline-none cursor-pointer"
            >
              <option value="en" className="bg-white text-zinc-900">English (EN)</option>
              <option value="bn" className="bg-white text-zinc-900">বাংলা (BN)</option>
              <option value="ar" className="bg-white text-zinc-900">العربية (AR)</option>
              <option value="es" className="bg-white text-zinc-900">Español (ES)</option>
            </select>
          </div>

          {/* Track Order (Desktop) */}
          <button
            type="button"
            onClick={() => navigate({ page: 'track' })}
            className="hidden md:flex w-9 h-9 rounded-full border border-zinc-200 bg-white hover:border-[#11245C] text-zinc-700 hover:text-[#11245C] items-center justify-center transition-colors shrink-0"
            aria-label={t(language, 'trackOrder')}
            title={t(language, 'trackOrder')}
          >
            <Truck className="w-4 h-4" />
          </button>

          {/* GitHub Push & Product Upload & Admin Shield (Desktop) */}
          {!isBuyerAppMode && (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch('/api/admin/github-push', {
                      method: 'POST',
                      headers: { Authorization: `Bearer ${adminToken || ''}` },
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok) {
                      alert(data.message || 'Successfully pushed to GitHub!');
                    } else {
                      alert(data.error || 'GitHub push failed.');
                    }
                  } catch (err: any) {
                    alert('GitHub push error: ' + (err?.message || 'Network error'));
                  }
                }}
                className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-600 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-bold transition-colors shrink-0 shadow-sm"
                title={tr(language, 'Push Code to GitHub', 'গিটহাবে কোড পুশ করুন')}
              >
                <span>🚀</span>
                <span>{tr(language, 'GitHub Push', 'গিটহাব পুশ')}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch('/api/admin/github-push', {
                      method: 'POST',
                      headers: { Authorization: `Bearer ${adminToken || ''}` },
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok) {
                      alert(data.message || 'Successfully pushed to GitHub!');
                    } else {
                      alert(data.error || 'GitHub push failed. Make sure ADMIN_TOKEN or GitHub token is configured.');
                    }
                  } catch (err: any) {
                    alert('GitHub push error: ' + (err?.message || 'Network error'));
                  }
                }}
                className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-600 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-bold transition-colors shrink-0 shadow-sm"
                title={tr(language, 'Push Code to GitHub', 'গিটহাবে কোড পুশ করুন')}
              >
                <span>🚀</span>
                <span>{tr(language, 'GitHub Push', 'গিটহাব পুশ')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'upload' })}
                className={`hidden md:flex w-9 h-9 rounded-full border items-center justify-center transition-colors shrink-0 ${
                  route.page === 'upload'
                    ? 'border-[#11245C] bg-[#11245C]/10 text-[#11245C]'
                    : 'border-zinc-200 bg-white hover:border-[#11245C] text-zinc-700 hover:text-[#11245C]'
                }`}
                aria-label={tr(language, 'Product Upload', 'প্রোডাক্ট আপলোড')}
                title={tr(language, 'Product Upload', 'প্রোডাক্ট আপলোড')}
              >
                <Upload className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'admin' })}
                className={`hidden md:flex w-9 h-9 rounded-full border items-center justify-center transition-colors shrink-0 ${
                  adminToken || route.page === 'admin'
                    ? 'border-[#11245C] bg-[#11245C]/10 text-[#11245C]'
                    : 'border-zinc-200 bg-white hover:border-[#11245C] text-zinc-700 hover:text-[#11245C]'
                }`}
                aria-label={adminToken ? tr(language, 'Admin Active', 'অ্যাডমিন সক্রিয়') : t(language, 'admin')}
                title={adminToken ? tr(language, 'Admin Active', 'অ্যাডমিন সক্রিয়') : t(language, 'admin')}
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Account Circle (Mobile & Desktop) */}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setMobileSearchOpen(false);
              navigate({ page: 'account' });
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-zinc-200 bg-white hover:border-[#11245C] text-zinc-800 hover:text-[#11245C] flex items-center justify-center transition-colors shrink-0"
            aria-label={tr(language, 'Account', 'অ্যাকাউন্ট')}
            title={tr(language, 'Account', 'অ্যাকাউন্ট')}
          >
            <User className="w-4 h-4" />
          </button>

          {/* Navy Circular Cart Button with Badge */}
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#11245C] hover:bg-[#0B1A44] text-white shadow-md shadow-[#11245C]/25 flex items-center justify-center transition-colors shrink-0"
            aria-label={t(language, 'cart')}
            title={t(language, 'cart')}
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#11245C] ring-2 ring-white text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center">
              {totalCartQty > 99 ? '99+' : totalCartQty}
            </span>
          </button>

          {/* Desktop PWA Install Button */}
          <div className="hidden lg:block">
            <PWAInstallButton
              variant="header"
              label={tr(language, 'Download App', 'অ্যাপ ডাউনলোড')}
              shortMobileLabel={tr(language, 'App', 'অ্যাপ')}
            />
          </div>
        </div>
      </div>

      {/* Expandable Mobile Search Bar */}
      {mobileSearchOpen && (
        <div className="md:hidden bg-white border-t border-zinc-200 px-3 py-2.5">
          <form onSubmit={handleSearchSubmit} className="relative flex items-center gap-2">
            <div className="relative flex-1">
              <input
                ref={mobileSearchInputRef}
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t(language, 'searchPlaceholder')}
                className="w-full bg-[#F5F7FA] border border-zinc-200 focus:border-[#11245C] focus:bg-white rounded-full pl-4 pr-10 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                aria-label={tr(language, 'Search products', 'পণ্য খুঁজুন')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#11245C]"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              aria-label={tr(language, 'Close search', 'সার্চ বন্ধ করুন')}
              className="p-2 text-zinc-500 hover:text-zinc-900"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Mobile Menu Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-white border-t border-zinc-200 px-4 py-4 pb-24 space-y-4 max-h-[calc(100vh-4rem)] overflow-y-auto shadow-xl">
          {!isBuyerAppMode && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  navigate({ page: 'admin' });
                  setMobileOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#11245C] text-xs font-semibold text-white hover:bg-[#0B1A44] shadow-sm transition-colors"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">{adminToken ? tr(language, 'Admin Panel', 'অ্যাডমিন প্যানেল') : t(language, 'admin')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate({ page: 'upload' });
                  setMobileOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#11245C] bg-[#F5F7FA] text-xs font-semibold text-[#11245C] hover:bg-[#11245C]/5 transition-colors"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span className="truncate">{tr(language, 'Product Upload', 'প্রোডাক্ট আপলোড')}</span>
              </button>
            </div>
          )}

          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t(language, 'searchPlaceholder')}
              className="w-full bg-[#F5F7FA] border border-zinc-200 focus:border-[#11245C] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
            />
            <button
              type="submit"
              aria-label={tr(language, 'Search products', 'পণ্য খুঁজুন')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500"
            >
              <Search className="w-4 h-4" />
            </button>
          </form>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="bg-[#F5F7FA] border border-zinc-200 rounded-xl px-3 py-2 text-xs font-medium text-zinc-900 focus:outline-none focus:border-[#11245C]"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>{getCurrencyLabel(c.code, language)}</option>
              ))}
            </select>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-[#F5F7FA] border border-zinc-200 rounded-xl px-3 py-2 text-xs font-medium text-zinc-900 focus:outline-none focus:border-[#11245C]"
            >
              <option value="en">{tr(language, 'English', 'ইংরেজি')}</option>
              <option value="bn">{tr(language, 'Bengali', 'বাংলা')}</option>
              <option value="ar">{tr(language, 'Arabic', 'আরবি')}</option>
              <option value="es">{tr(language, 'Spanish', 'স্প্যানিশ')}</option>
            </select>
          </div>

          <div className="space-y-4 border-t border-zinc-100 pt-3">
            <div>
              <p className="text-xs font-bold tracking-wider uppercase text-[#11245C] mb-1.5">{t(language, 'menuHome')}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {homeItems.map((i) => (
                  <button
                    key={i.label}
                    type="button"
                    onClick={() => {
                      i.action();
                      setMobileOpen(false);
                    }}
                    className="text-left text-xs font-medium text-zinc-700 py-2 px-2 rounded-lg hover:bg-[#F5F7FA] hover:text-[#11245C]"
                  >
                    {i.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold tracking-wider uppercase text-[#11245C] mb-1.5">{t(language, 'menuShop')}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {shopItems.map((i) => (
                  <button
                    key={i.label}
                    type="button"
                    onClick={() => {
                      i.action();
                      setMobileOpen(false);
                    }}
                    className="text-left text-xs font-medium text-zinc-700 py-2 px-2 rounded-lg hover:bg-[#F5F7FA] hover:text-[#11245C]"
                  >
                    {i.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <p className="text-xs font-bold tracking-wider uppercase text-[#11245C]">{t(language, 'menuCategories')}</p>
                <button
                  type="button"
                  onClick={() => {
                    navigate({ page: 'categories' });
                    setMobileOpen(false);
                  }}
                  className="text-xs font-semibold text-[#11245C] hover:underline"
                >
                  {tr(language, `View All ${categories.length} →`, `সকল ${categories.length}টি দেখুন →`)}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      navigate({ page: 'shop', categoryId: cat.id });
                      setMobileOpen(false);
                    }}
                    className="text-left text-xs font-medium text-zinc-700 py-2 px-2 rounded-lg hover:bg-[#F5F7FA] hover:text-[#11245C] truncate"
                  >
                    {translateCategory(cat.name, language)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => {
                  navigate({ page: 'track' });
                  setMobileOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 bg-[#F5F7FA] text-xs font-semibold text-[#11245C] hover:border-[#11245C]"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{t(language, 'trackOrder')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate({ page: 'account', tab: 'wishlist' });
                  setMobileOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 bg-[#F5F7FA] text-xs font-semibold text-zinc-800 hover:border-[#11245C]"
              >
                <Heart className="w-3.5 h-3.5" />
                <span>{tr(language, 'Wishlist', 'পছন্দ')} ({wishlistIds.length})</span>
              </button>
              <PWAInstallButton variant="header" label={tr(language, 'Download App', 'অ্যাপ ডাউনলোড')} />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
