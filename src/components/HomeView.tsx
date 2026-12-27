import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  ArrowRight,
  Globe,
  ShieldCheck,
  Truck,
  Headphones,
  Star,
  Send,
  Youtube,
  Instagram,
  Facebook,
  LayoutGrid,
  ChevronRight,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { t, tr, translateApiMessage, translateSiteDefault } from '../i18n.ts';
import { ProductCard } from './ProductCard.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { AppDownloadSection } from './AppDownloadSection.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';
import { HeroStoryVideo } from './HeroStoryVideo.tsx';
import { calculateExactDiscount } from '../utils/pricing.ts';

export function HomeView({ initialSection }: { initialSection?: string }) {
  const { settings, categories, products, reviews, navigate, language, showToast, canShowCustomerDownload, refreshStore } = useStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'featured' | 'new-arrivals' | 'trending' | 'best-sellers' | 'special-offers'>('all');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [submittingNews, setSubmittingNews] = useState(false);

  useEffect(() => {
    if (!settings && products.length === 0) {
      void refreshStore();
    }
  }, [settings, products.length, refreshStore]);

  useEffect(() => {
    if (
      initialSection === 'all' ||
      initialSection === 'featured' ||
      initialSection === 'new-arrivals' ||
      initialSection === 'trending' ||
      initialSection === 'best-sellers' ||
      initialSection === 'special-offers'
    ) {
      setActiveTab(initialSection);
      const el = document.getElementById('showcase-section');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  }, [initialSection]);

  const ownProducts = useMemo(() => products.filter((p) => p.product_type === 'own').slice(0, 12), [products]);
  const affiliateProducts = useMemo(() => products.filter((p) => p.product_type === 'affiliate').slice(0, 12), [products]);
  const recommendedProducts = useMemo(() => products.filter((p) => p.is_recommended).slice(0, 6), [products]);

  const tabProducts = useMemo(
    () =>
      products.filter((p) => {
        if (activeTab === 'all') return true;
        if (activeTab === 'featured') return p.is_featured;
        if (activeTab === 'new-arrivals') return p.is_new_arrival;
        if (activeTab === 'trending') return p.is_trending;
        if (activeTab === 'best-sellers') return p.is_best_seller;
        if (activeTab === 'special-offers') {
          const disc = calculateExactDiscount(p.original_price, p.selling_price, p.sale_price);
          return p.is_special_offer || disc.hasDiscount;
        }
        return true;
      }),
    [products, activeTab]
  );

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ page: 'shop', search: searchQuery.trim(), filter: 'all' });
  };

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setSubmittingNews(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail.trim(), language }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(
          tr(language, data.message || 'Subscribed successfully', 'সফলভাবে সাবস্ক্রাইব সম্পন্ন হয়েছে'),
          'success'
        );
        setNewsletterEmail('');
      } else {
        showToast(translateApiMessage(data.error, language) || tr(language, 'Subscription failed', 'সাবস্ক্রিপশন ব্যর্থ হয়েছে'), 'error');
      }
    } finally {
      setSubmittingNews(false);
    }
  };

  const taglineText = translateSiteDefault(
    settings?.tagline,
    'THE FUTURE OF SHOPPING 🛍️',
    'কেনাকাটার ভবিষ্যৎ 🛍️',
    language
  );
  const sloganText = translateSiteDefault(
    settings?.logo_slogan,
    'SHOP • DISCOVER • ENJOY',
    'কিনুন • জানুন • উপভোগ করুন',
    language
  );
  const heroTitleText = translateSiteDefault(
    settings?.hero_title,
    'Curated Luxury, Direct & Global Discovery',
    'বাছাইকৃত প্রিমিয়াম, সরাসরি ও গ্লোবাল শপিং কালেকশন',
    language
  );
  const heroSubtitleText = translateSiteDefault(
    settings?.hero_subtitle,
    'A global shopping destination uniting direct-from-vault SHOPNEXA MERIDIAN STORE editions with verified international partner collections.',
    t(language, 'globalMessage'),
    language
  );
  const heroCtaText = translateSiteDefault(
    settings?.hero_cta_text,
    'Explore Collection',
    'কালেকশন দেখুন',
    language
  );

  return (
    <div className="bg-[#F5F7FA] text-zinc-800 overflow-x-clip w-full pb-10 sm:pb-16">
      {/* 1. HERO SECTION — Modern Clean Grid with Enhanced Mobile Aesthetics */}
      <section className="bg-gradient-to-b from-white via-[#F8FAFC] to-[#F5F7FA] text-zinc-900 border-b border-zinc-200/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-y-6 lg:gap-y-8 lg:gap-x-12 items-center">
          <div className="lg:col-span-12 space-y-2 sm:space-y-3 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-[#11245C]/10 border border-[#11245C]/20 text-[#11245C] text-xs sm:text-sm font-bold leading-normal shadow-xs">
              <span aria-hidden="true" className="text-xs sm:text-sm">✨</span>
              <span className={language === 'bn' ? 'font-sans tracking-normal' : 'tracking-wider uppercase'}>
                {taglineText}
              </span>
            </div>
            <p className="font-brand text-[clamp(22px,6vw,42px)] sm:text-[36px] lg:text-[46px] font-black tracking-[0.02em] text-[#11245C] leading-[1.2] pb-0.5 break-words">
              <BrandWordmark text={settings?.brand_name || 'SHOPNEXA MERIDIAN STORE'} />
            </p>
            <p
              className={`${
                language === 'bn'
                  ? 'font-sans font-extrabold tracking-normal leading-[1.65]'
                  : 'font-brand font-black tracking-[0.08em] leading-[1.35]'
              } text-[clamp(18px,5vw,28px)] sm:text-[24px] lg:text-[30px] text-[#E11D48] pb-1.5`}
            >
              <BrandWordmark text={sloganText} />
            </p>
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5 min-w-0">
            <div className="space-y-3">
              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.08] text-balance text-zinc-900">
                {heroTitleText}
              </h1>
              <p className="text-sm sm:text-base text-zinc-600 leading-relaxed max-w-xl">
                <BrandWordmark text={heroSubtitleText} />
              </p>
            </div>

            {/* Hero Product Search */}
            <form onSubmit={handleHeroSearch} className="flex w-full max-w-lg rounded-xl overflow-hidden bg-[#F5F7FA] border border-zinc-300 focus-within:border-[#11245C] focus-within:bg-white transition-colors">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(language, 'searchPlaceholder')}
                className="flex-1 min-w-0 bg-transparent px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
              />
              <button
                type="submit"
                className="px-5 py-3 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Search className="w-4 h-4" />
                <span>{tr(language, 'Search', 'খুঁজুন')}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate({ page: 'shop', filter: 'all' })}
                className="px-6 py-3 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold tracking-wide flex items-center gap-2 transition-colors shadow-sm"
              >
                <span>{heroCtaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'shop', filter: 'own' })}
                className="px-6 py-3 rounded-xl border border-zinc-300 bg-white hover:border-[#11245C] text-zinc-900 text-xs font-semibold tracking-wide transition-colors"
              >
                {t(language, 'ownProducts')}
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'track' })}
                className="px-5 py-3 rounded-xl border border-[#11245C]/40 hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs font-semibold tracking-wide transition-colors flex items-center gap-2"
              >
                <Truck className="w-4 h-4" />
                <span>{t(language, 'trackOrder')}</span>
              </button>
              {canShowCustomerDownload && (
                <PWAInstallButton variant="footer" label={tr(language, 'Download App', 'অ্যাপ ডাউনলোড')} />
              )}
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[290px] sm:min-h-[390px] rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-900 shadow-sm">
            <HeroStoryVideo
              language={language}
              brandName={settings?.brand_name || 'SHOPNEXA MERIDIAN STORE'}
            />
          </div>
        </div>
      </section>

      {/* 2. DEPARTMENTS ENTRY BAR — Clean 1-click portal into all categories without cluttering the homepage */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-7 border-b border-zinc-200">
        <div className="bg-white border border-zinc-200 rounded-2xl px-5 py-5 sm:px-7 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#11245C]">
              {tr(language, 'CURATED DEPARTMENTS', 'বিভাগ ও ক্যাটাগরি')}
            </p>
            <h2 className="font-sans text-xl sm:text-2xl font-bold text-zinc-900 text-balance">
              {tr(language, `Browse All ${categories.length} Categories`, `সকল ${categories.length}টি ক্যাটাগরি দেখুন`)}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
              {tr(
                language,
                `Open the department directory inside to explore all ${categories.length} categories and pick your products.`,
                `ভেতরে গিয়ে সকল ${categories.length}টি ক্যাটাগরি থেকে আপনার পছন্দের বিভাগ ও পণ্য বেছে নিন।`
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'categories' })}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#11245C]"
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>{tr(language, `View All ${categories.length} Categories`, `${categories.length}টি ক্যাটাগরি দেখুন`)}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </section>

      {/* 3. CURATED SHOWCASE — Defaults to Latest Uploads so any newly uploaded product appears #1 right away */}
      <section id="showcase-section" className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-10 sm:py-16 border-b border-zinc-200">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <p className="text-[11px] sm:text-xs font-bold tracking-[0.18em] text-[#11245C] uppercase">
              {tr(language, 'LIVE STOREFRONT SHOWCASE', 'লাইভ স্টোর শোকেস')}
            </p>
            <h2 className="font-sans text-xl sm:text-3xl font-bold text-zinc-900 mt-1 flex items-center gap-2">
              <span aria-hidden="true" className="w-1.5 h-6 sm:h-7 bg-[#11245C] rounded-full shrink-0" />
              <span>{tr(language, 'Curated Marketplace Highlights', 'সর্বশেষ আপলোড ও জনপ্রিয় কালেকশন')}</span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-white border border-zinc-200 rounded-xl p-1">
            {(
              [
                { id: 'all', label: t(language, 'latestUploads') },
                { id: 'featured', label: t(language, 'featuredProducts') },
                { id: 'new-arrivals', label: t(language, 'newArrivals') },
                { id: 'trending', label: t(language, 'trendingProducts') },
                { id: 'best-sellers', label: t(language, 'bestSellers') },
                { id: 'special-offers', label: t(language, 'specialOffers') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.id ? 'bg-[#11245C] text-white' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {products.length === 0 ? (
          <div className="border border-zinc-200 bg-white rounded-2xl p-8 sm:p-10 text-center space-y-2">
            <p className="text-sm sm:text-base font-semibold text-zinc-900">
              {tr(language, 'No products uploaded yet', 'এখনো কোনো পণ্য আপলোড করা হয়নি')}
            </p>
            <p className="text-sm text-zinc-600 max-w-xl mx-auto leading-relaxed">
              {tr(
                language,
                'This store is ready for your own inventory. Upload a product from the Administrator Dashboard and it will appear here immediately.',
                'আপনার নতুন স্টোর প্রস্তুত! অ্যাডমিন ড্যাশবোর্ড থেকে আপনার নিজের পণ্য আপলোড করার সাথে সাথেই এখানে মূল পেজে দেখা যাবে।'
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {(tabProducts.length > 0 ? tabProducts : products).slice(0, 12).map((prod) => (
              <ProductCard key={prod.id} product={prod} />
            ))}
          </div>
        )}
      </section>

      {/* 4. OWN PRODUCTS SECTION */}
      {(ownProducts.length > 0 || products.length === 0) && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-b border-zinc-200">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
            <div>
              <p className="text-xs font-semibold tracking-[0.16em] text-[#11245C]">
                {tr(language, 'DIRECT FULFILLMENT', 'সরাসরি নিজস্ব ডেলিভারি')}
              </p>
              <h2 className="font-sans text-2xl sm:text-3xl font-bold text-zinc-900 mt-1 flex items-center gap-2.5">
                <span aria-hidden="true" className="w-1 h-7 bg-[#11245C] rounded-full shrink-0" />
                <span>{t(language, 'ownProducts')}</span>
              </h2>
              <p className="text-sm text-zinc-600 mt-1.5 leading-relaxed">
                <BrandWordmark
                  text={tr(
                    language,
                    'Checkout directly on SHOPNEXA MERIDIAN STORE with bKash, Nagad, or Cash on Delivery in Bangladesh, or worldwide express shipping.',
                    'বাংলাদেশে বিকাশ, নগদ বা ক্যাশ অন ডেলিভারি অথবা বিশ্বব্যাপী এক্সপ্রেস শিপিংয়ের মাধ্যমে সরাসরি SHOPNEXA MERIDIAN STORE থেকে অর্ডার করুন।'
                  )}
                />
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'shop', filter: 'own' })}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-full border border-zinc-900 bg-white text-zinc-900 text-xs font-semibold hover:bg-[#11245C] hover:border-[#11245C] hover:text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <span>{tr(language, 'See all', 'সব দেখুন')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {ownProducts.length === 0 ? (
            <div className="border border-zinc-200 bg-white rounded-2xl p-6 text-center text-xs sm:text-sm text-zinc-600">
              {tr(
                language,
                'Your uploaded direct-checkout products will appear here automatically.',
                'অ্যাডমিন থেকে আপলোড করা আপনার নিজস্ব পণ্যগুলো স্বয়ংক্রিয়ভাবে এখানে প্রদর্শিত হবে।'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
              {ownProducts.map((prod) => (
                <ProductCard key={prod.id} product={prod} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4B. PARTNER COLLECTION */}
      {affiliateProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-b border-zinc-200">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
            <div>
              <p className="text-xs font-semibold tracking-[0.16em] text-[#11245C]">
                {tr(language, 'GLOBAL PARTNER FINDS', 'গ্লোবাল পার্টনার কালেকশন')}
              </p>
              <h2 className="font-sans text-2xl sm:text-3xl font-bold text-zinc-900 mt-1 flex items-center gap-2.5">
                <span aria-hidden="true" className="w-1 h-7 bg-[#11245C] rounded-full shrink-0" />
                <span>{t(language, 'affiliateProducts')}</span>
              </h2>
              <p className="text-sm text-zinc-600 mt-1.5 leading-relaxed">
                {tr(
                  language,
                  'Curated global partner products — click Buy Now to complete your purchase securely.',
                  'বাছাইকৃত গ্লোবাল পার্টনার পণ্য — বাই নাও-এ ক্লিক করলে নিরাপদে কেনাকাটা সম্পন্ন করতে পারবেন।'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'shop', filter: 'affiliate' })}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-full border border-zinc-900 bg-white text-zinc-900 text-xs font-semibold hover:bg-[#11245C] hover:border-[#11245C] hover:text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <span>{tr(language, 'See all', 'সব দেখুন')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {affiliateProducts.map((prod) => (
              <ProductCard key={prod.id} product={prod} />
            ))}
          </div>
        </section>
      )}

      {/* 5. PROMOTIONAL & APP DOWNLOAD SECTION */}
      <AppDownloadSection />

      {/* 6. RECOMMENDED PRODUCTS & SHOPPING BENEFITS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-b border-zinc-200">
        {recommendedProducts.length > 0 && (
          <>
            <div className="mb-7">
              <p className="text-xs font-semibold tracking-[0.16em] text-[#11245C]">
                {tr(language, 'HANDPICKED', 'আপনার জন্য বিশেষ বাছাই')}
              </p>
              <h2 className="font-sans text-2xl sm:text-3xl font-bold text-zinc-900 mt-1 flex items-center gap-2.5">
                <span aria-hidden="true" className="w-1 h-7 bg-[#11245C] rounded-full shrink-0" />
                <span>{t(language, 'recommendedProducts')}</span>
              </h2>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 mb-12">
              {recommendedProducts.map((prod) => (
                <ProductCard key={prod.id} product={prod} />
              ))}
            </div>
          </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-10 border-t border-zinc-200">
          <div className="space-y-2">
            <Globe className="w-5 h-5 text-[#11245C]" />
            <h3 className="text-sm sm:text-[15px] font-semibold text-zinc-900">
              {tr(language, 'Bangladesh (Own) & Worldwide (Trusted Partner)', 'বাংলাদেশ (নিজস্ব) ও বিশ্ব (Trusted Partner)')}
            </h3>
            <p className="text-xs sm:text-[13px] text-zinc-700 leading-relaxed">
              {tr(
                language,
                'Own products deliver nationwide across Bangladesh. Worldwide orders are fulfilled through verified Trusted Partner products.',
                'আমাদের নিজস্ব পণ্য সারা বাংলাদেশে ডেলিভারি হয়। সারা বিশ্বের অর্ডারের জন্য ভেরিফায়েড Trusted Partner পণ্য রয়েছে।'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <ShieldCheck className="w-5 h-5 text-[#11245C]" />
            <h3 className="text-sm sm:text-[15px] font-semibold text-zinc-900">
              {tr(language, 'Verified Payment Options', 'নিরাপদ ও যাচাইকৃত পেমেন্ট')}
            </h3>
            <p className="text-xs sm:text-[13px] text-zinc-700 leading-relaxed">
              {tr(
                language,
                'Authorized bKash, Nagad, and Cash on Delivery for Bangladesh orders. Zero PIN or OTP collection.',
                'বিকাশ, নগদ এবং ক্যাশ অন ডেলিভারির সুবিধা। কখনোই পিন বা ওটিপি চাওয়া হয় না।'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <Truck className="w-5 h-5 text-[#11245C]" />
            <h3 className="text-sm sm:text-[15px] font-semibold text-zinc-900">
              {tr(language, 'Real-Time Stock & Tracking', 'রিয়েল-টাইম স্টক ও অর্ডার ট্র্যাকিং')}
            </h3>
            <p className="text-xs sm:text-[13px] text-zinc-700 leading-relaxed">
              {tr(
                language,
                'Exact color, size, and model stock validation with instant order tracking and printable invoices.',
                'সঠিক রঙ ও সাইজের স্টক যাচাই, তাৎক্ষণিক অর্ডার ট্র্যাকিং এবং প্রিন্টযোগ্য ইনভয়েস।'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <Headphones className="w-5 h-5 text-[#11245C]" />
            <h3 className="text-sm sm:text-[15px] font-semibold text-zinc-900">
              {tr(language, 'Direct Telegram Support', 'সরাসরি টেলিগ্রাম সাপোর্ট')}
            </h3>
            <p className="text-xs sm:text-[13px] text-zinc-700 leading-relaxed">
              {tr(
                language,
                `Connect directly with ${settings?.telegram_support_username || '@ShoponexaMarketplaceSuport'} anytime.`,
                `যেকোনো সময় সরাসরি ${settings?.telegram_support_username || '@ShoponexaMarketplaceSuport'}-এ যোগাযোগ করুন।`
              )}
            </p>
          </div>
        </div>
      </section>

      {/* 8. REAL CUSTOMER REVIEWS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-b border-zinc-200">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-[#11245C]">
              {tr(language, 'AUTHENTIC FEEDBACK', 'ক্রেতাদের প্রকৃত মতামত')}
            </p>
            <h2 className="font-sans text-2xl sm:text-3xl font-bold text-zinc-900 mt-1 flex items-center gap-2.5">
              <span aria-hidden="true" className="w-1 h-7 bg-[#11245C] rounded-full shrink-0" />
              <span>{t(language, 'customerReviews')}</span>
            </h2>
          </div>
        </div>

        {reviews.filter((r) => r.rating > 0).length === 0 ? (
          <div className="border border-zinc-200 bg-white rounded-2xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-sm sm:text-base font-semibold text-zinc-900">
                {tr(language, 'No customer reviews submitted yet', 'এখনো কোনো ক্রেতার রিভিউ জমা পড়েনি')}
              </p>
              <p className="text-xs sm:text-[13px] text-zinc-600 leading-relaxed">
                <BrandWordmark
                  text={tr(
                    language,
                    'SHOPNEXA MERIDIAN STORE displays only authentic reviews submitted by customers. Open any product page to leave the first rating or ask a question.',
                    'SHOPNEXA MERIDIAN STORE শুধুমাত্র ক্রেতাদের দেওয়া আসল রিভিউ প্রকাশ করে। প্রথম রিভিউ দিতে বা প্রশ্ন করতে যেকোনো পণ্যের পেজ খুলুন।'
                  )}
                />
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'shop', filter: 'all' })}
              className="px-5 py-2.5 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold whitespace-nowrap transition-colors"
            >
              {tr(language, 'Explore Products', 'পণ্যগুলো দেখুন')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {reviews
              .filter((r) => r.rating > 0)
              .slice(0, 6)
              .map((rev) => (
                <div key={rev.id} className="border border-zinc-200 rounded-2xl p-5 space-y-3 bg-white text-zinc-800">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${
                            i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'
                          }`}
                        />
                      ))}
                    </div>
                    {rev.is_verified_purchase && (
                      <span className="text-[11px] font-medium text-[#11245C]">
                        {tr(language, 'Verified Purchase', 'যাচাইকৃত ক্রেতা')}
                      </span>
                    )}
                  </div>
                  {rev.title && <h3 className="text-sm font-semibold text-zinc-900">{rev.title}</h3>}
                  <p className="text-xs sm:text-[13px] text-zinc-700 leading-relaxed">{rev.comment}</p>
                  <div className="pt-2 border-t border-zinc-200 text-xs text-zinc-600 flex justify-between">
                    <span className="font-semibold text-zinc-900">{rev.author_name}</span>
                    {rev.product_name && <span className="truncate max-w-[140px]">{rev.product_name}</span>}
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* 9. SOCIAL MEDIA & NEWSLETTER */}
      <section className="bg-white border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          {/* Official Social Media Buttons */}
          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-[0.18em] text-[#11245C]">
              <BrandWordmark text={tr(language, 'CONNECT WITH SHOPNEXA MERIDIAN STORE', 'SHOPNEXA MERIDIAN STORE-এর সাথে যুক্ত থাকুন')} />
            </p>
            <h2 className="font-display text-3xl font-bold text-zinc-900">
              {tr(language, 'Follow Our Official Global Channels', 'আমাদের অফিসিয়াল চ্যানেলগুলো ফলো করুন')}
            </h2>
            <p className="text-sm text-zinc-700 leading-relaxed">
              {tr(
                language,
                'Stay updated on new vault drops, product reviews, and direct customer support.',
                'নতুন কালেকশন, পণ্যের রিভিউ এবং সরাসরি কাস্টমার সাপোর্টের আপডেট পেতে যুক্ত হন।'
              )}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={settings?.facebook_url || 'https://www.facebook.com/share/1WFDAntMgp/'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-white border border-zinc-300 hover:border-[#11245C] hover:bg-[#11245C] text-zinc-900 hover:text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Facebook className="w-4 h-4" />
                <span>{tr(language, 'Facebook Page', 'ফেসবুক পেজ')}</span>
              </a>
              <a
                href={settings?.youtube_url || 'https://www.youtube.com/@shopnexamarketplase'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-white border border-zinc-300 hover:border-[#11245C] hover:bg-[#11245C] text-zinc-900 hover:text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Youtube className="w-4 h-4" />
                <span>{tr(language, 'YouTube Channel', 'ইউটিউব চ্যানেল')}</span>
              </a>
              <a
                href={settings?.instagram_url || 'https://www.instagram.com/shopnexa978?knvt=NTd5OHhtMDN6bGc3'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-white border border-zinc-300 hover:border-[#11245C] hover:bg-[#11245C] text-zinc-900 hover:text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Instagram className="w-4 h-4" />
                <span>{tr(language, 'Instagram', 'ইনস্টাগ্রাম')}</span>
              </a>
              <a
                href={settings?.telegram_channel_url || 'https://t.me/shopnexamarketplace'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{tr(language, 'Join Telegram Channel', 'টেলিগ্রাম চ্যানেলে যুক্ত হন')}</span>
              </a>
              <a
                href={settings?.telegram_support_url || 'https://t.me/ShoponexaMarketplaceSuport'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl border border-[#11245C]/45 bg-[#F5F7FA] hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Headphones className="w-4 h-4" />
                <span>{tr(language, 'Telegram Support', 'টেলিগ্রাম সাপোর্ট')}</span>
              </a>
            </div>
          </div>

          {/* Newsletter Subscription */}
          <div className="bg-[#F5F7FA] border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-4">
            <h3 className="font-sans text-xl sm:text-2xl font-bold text-zinc-900">
              <BrandWordmark text={t(language, 'newsletterTitle')} />
            </h3>
            <p className="text-xs sm:text-[13px] text-zinc-600 leading-relaxed">{t(language, 'newsletterSubtitle')}</p>
            <form onSubmit={handleNewsletter} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder={tr(language, 'Enter your email address', 'আপনার ইমেইল ঠিকানা লিখুন')}
                className="flex-1 rounded-xl bg-white border border-zinc-300 px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingNews}
                className="px-6 py-2.5 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {submittingNews ? tr(language, 'Subscribing...', 'সাবস্ক্রাইব হচ্ছে...') : t(language, 'subscribe')}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
