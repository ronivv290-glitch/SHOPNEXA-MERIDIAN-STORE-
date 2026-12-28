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
    <div className="bg-gradient-to-b from-[#132441] via-[#1B2D4F] to-[#24375A] text-white overflow-x-clip w-full pb-8 sm:pb-12">
      {/* 1. HERO SECTION — Soft Trusted Partner Slate-Navy Gradient, No Background Image */}
      <section className="bg-gradient-to-b from-[#132441] via-[#192A49] to-[#203255] text-white border-b border-white/15">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-y-5 lg:gap-y-7 lg:gap-x-10 items-center">
          <div className="lg:col-span-12 space-y-2 min-w-0">
            <p className={`text-sm sm:text-base font-semibold text-white/95 leading-normal flex items-center gap-2 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.10em] uppercase'}`}>
              <Globe className="w-4 h-4 text-[#FFD230] shrink-0" />
              <span>{taglineText}</span>
            </p>
            <p className="font-brand text-[clamp(22px,5.5vw,38px)] sm:text-[32px] lg:text-[40px] font-black tracking-[0.015em] text-white leading-[1.18] break-words">
              <BrandWordmark text={settings?.brand_name || 'SHOPNEXA MERIDIAN STORE'} surface="dark" />
            </p>
            <p
              className={`${
                language === 'bn'
                  ? 'font-sans font-semibold tracking-normal leading-[1.5]'
                  : 'font-brand font-bold tracking-[0.06em] leading-[1.3]'
              } text-[clamp(15px,3.8vw,21px)] sm:text-[19px] lg:text-[22px] text-[#E4EAF5]`}
            >
              <BrandWordmark text={sloganText} surface="dark" />
            </p>
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5 min-w-0">
            <div className="space-y-3.5">
              <h1 className={`font-display font-bold text-white text-balance ${language === 'bn' ? 'text-3xl sm:text-4xl lg:text-5xl leading-[1.28]' : 'text-4xl sm:text-5xl lg:text-6xl leading-[1.1]'}`}>
                {heroTitleText}
              </h1>
              <p className="text-[15px] sm:text-base text-[#E4EAF5] leading-[1.68] max-w-xl font-normal">
                <BrandWordmark text={heroSubtitleText} surface="dark" />
              </p>
            </div>

            {/* Hero Product Search */}
            <form onSubmit={handleHeroSearch} className="flex w-full max-w-lg rounded-xl overflow-hidden bg-[#203255] border border-white/25 focus-within:border-white/50 focus-within:ring-2 focus-within:ring-white/15 transition-all shadow-lg shadow-black/20">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(language, 'searchPlaceholder')}
                className="flex-1 min-w-0 bg-transparent px-4 py-3 text-sm sm:text-[15px] text-white placeholder:text-[#CFD9EC] focus:outline-none"
              />
              <button
                type="submit"
                className="px-5 py-3 bg-white hover:bg-[#EEF2FB] text-[#132441] text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span>{tr(language, 'Search', 'খুঁজুন')}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate({ page: 'shop', filter: 'all' })}
                className="px-6 py-3 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#132441] text-sm font-bold tracking-normal flex items-center gap-2 transition-colors shadow-lg shadow-black/20"
              >
                <span>{heroCtaText}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'shop', filter: 'own' })}
                className="px-6 py-3 rounded-xl border border-white/25 bg-[#343D5A]/75 hover:bg-[#3F4B6E] text-white text-sm font-semibold tracking-normal transition-colors"
              >
                {t(language, 'ownProducts')}
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'track' })}
                className="px-5 py-3 rounded-xl border border-white/25 bg-[#343D5A]/60 hover:bg-[#3F4B6E] text-[#E4EAF5] hover:text-white text-sm font-semibold tracking-normal transition-colors flex items-center gap-2"
              >
                <Truck className="w-4 h-4 shrink-0 text-[#FFD230]" />
                <span>{t(language, 'trackOrder')}</span>
              </button>
              {canShowCustomerDownload && (
                <PWAInstallButton variant="footer" label={tr(language, 'Download App', 'অ্যাপ ডাউনলোড')} />
              )}
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[290px] sm:min-h-[390px] rounded-2xl overflow-hidden border border-white/20 bg-[#152440] shadow-2xl shadow-black/30">
            <HeroStoryVideo
              language={language}
              brandName={settings?.brand_name || 'SHOPNEXA MERIDIAN STORE'}
            />
          </div>
        </div>
      </section>

      {/* 2. DEPARTMENTS ENTRY BAR — Clean 1-click portal into all categories */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 border-b border-white/15">
        <div className="bg-[#203255] border border-white/18 rounded-2xl px-5 py-5 sm:px-6 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-black/20">
          <div className="space-y-1.5">
            <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.14em] uppercase'}`}>
              {tr(language, 'CURATED DEPARTMENTS', 'বিভাগ ও ক্যাটাগরি')}
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-[1.35]">
              {tr(language, `Browse All ${categories.length} Categories`, `সকল ${categories.length}টি ক্যাটাগরি দেখুন`)}
            </h2>
            <p className="text-sm text-[#E4EAF5] leading-[1.6]">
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
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#132441] text-sm font-bold whitespace-nowrap shrink-0 transition-colors shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>{tr(language, `View All ${categories.length} Categories`, `${categories.length}টি ক্যাটাগরি দেখুন`)}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </section>

      {/* 3. CURATED SHOWCASE — Defaults to Latest Uploads */}
      <section id="showcase-section" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-11 border-b border-white/15">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 sm:mb-8">
          <div className="space-y-1">
            <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.14em] uppercase'}`}>
              {tr(language, 'LIVE STOREFRONT SHOWCASE', 'লাইভ স্টোর শোকেস')}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-[1.3]">
              {tr(language, 'Curated Marketplace Highlights', 'সর্বশেষ আপলোড ও জনপ্রিয় কালেকশন')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-[#203255] border border-white/18 rounded-xl p-1">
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
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.id ? 'bg-white text-[#132441]' : 'text-[#E4EAF5] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {products.length === 0 ? (
          <div className="border border-white/18 bg-[#203255] rounded-2xl p-8 sm:p-10 text-center space-y-2">
            <p className="text-sm sm:text-base font-semibold text-white">
              {tr(language, 'No products uploaded yet', 'এখনো কোনো পণ্য আপলোড করা হয়নি')}
            </p>
            <p className="text-sm text-[#E4EAF5] max-w-xl mx-auto leading-relaxed">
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
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-11 border-b border-white/15">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
            <div className="space-y-1">
              <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.14em] uppercase'}`}>
                {tr(language, 'DIRECT FULFILLMENT', 'সরাসরি নিজস্ব ডেলিভারি')}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-[1.3]">
                {t(language, 'ownProducts')}
              </h2>
              <p className="text-sm sm:text-[15px] text-[#E4EAF5] mt-1 leading-[1.65]">
                <BrandWordmark
                  surface="dark"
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
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-white/25 bg-[#343D5A]/75 text-white text-xs sm:text-sm font-bold hover:bg-white hover:text-[#132441] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <span>{tr(language, 'See all', 'সব দেখুন')}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {ownProducts.length === 0 ? (
            <div className="border border-white/18 bg-[#203255] rounded-2xl p-6 text-center text-sm text-[#E4EAF5]">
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
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-11 border-b border-white/15">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
            <div className="space-y-1">
              <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.14em] uppercase'}`}>
                {tr(language, 'GLOBAL PARTNER FINDS', 'গ্লোবাল পার্টনার কালেকশন')}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-[1.3]">
                {t(language, 'affiliateProducts')}
              </h2>
              <p className="text-sm sm:text-[15px] text-[#E4EAF5] mt-1 leading-[1.65]">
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
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-white/25 bg-[#343D5A]/75 text-white text-xs sm:text-sm font-bold hover:bg-white hover:text-[#132441] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <span>{tr(language, 'See all', 'সব দেখুন')}</span>
              <ChevronRight className="w-4 h-4" />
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
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-11 border-b border-white/15">
        {recommendedProducts.length > 0 && (
          <>
            <div className="mb-7 space-y-1">
              <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.14em] uppercase'}`}>
                {tr(language, 'HANDPICKED', 'আপনার জন্য বিশেষ বাছাই')}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-[1.3]">
                {t(language, 'recommendedProducts')}
              </h2>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 mb-12">
              {recommendedProducts.map((prod) => (
                <ProductCard key={prod.id} product={prod} />
              ))}
            </div>
          </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-10 border-t border-white/15">
          <div className="space-y-2">
            <Globe className="w-5 h-5 text-[#FFD230]" />
            <h3 className="text-[15px] font-bold text-white leading-snug">
              {tr(language, 'Bangladesh (Own) & Worldwide (Trusted Partner)', 'বাংলাদেশ (নিজস্ব) ও বিশ্ব (Trusted Partner)')}
            </h3>
            <p className="text-sm text-[#E4EAF5] leading-[1.65]">
              {tr(
                language,
                'Own products deliver nationwide across Bangladesh. Worldwide orders are fulfilled through verified Trusted Partner products.',
                'আমাদের নিজস্ব পণ্য সারা বাংলাদেশে ডেলিভারি হয়। সারা বিশ্বের অর্ডারের জন্য ভেরিফায়েড Trusted Partner পণ্য রয়েছে।'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <ShieldCheck className="w-5 h-5 text-[#FFD230]" />
            <h3 className="text-[15px] font-bold text-white leading-snug">
              {tr(language, 'Verified Payment Options', 'নিরাপদ ও যাচাইকৃত পেমেন্ট')}
            </h3>
            <p className="text-sm text-[#E4EAF5] leading-[1.65]">
              {tr(
                language,
                'Authorized bKash, Nagad, and Cash on Delivery for Bangladesh orders. Zero PIN or OTP collection.',
                'বিকাশ, নগদ এবং ক্যাশ অন ডেলিভারির সুবিধা। কখনোই পিন বা ওটিপি চাওয়া হয় না।'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <Truck className="w-5 h-5 text-[#FFD230]" />
            <h3 className="text-[15px] font-bold text-white leading-snug">
              {tr(language, 'Real-Time Stock & Tracking', 'রিয়েল-টাইম স্টক ও অর্ডার ট্র্যাকিং')}
            </h3>
            <p className="text-sm text-[#E4EAF5] leading-[1.65]">
              {tr(
                language,
                'Exact color, size, and model stock validation with instant order tracking and printable invoices.',
                'সঠিক রঙ ও সাইজের স্টক যাচাই, তাৎক্ষণিক অর্ডার ট্র্যাকিং এবং প্রিন্টযোগ্য ইনভয়েস।'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <Headphones className="w-5 h-5 text-[#FFD230]" />
            <h3 className="text-[15px] font-bold text-white leading-snug">
              {tr(language, 'Direct Telegram Support', 'সরাসরি টেলিগ্রাম সাপোর্ট')}
            </h3>
            <p className="text-sm text-[#E4EAF5] leading-[1.65]">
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
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 border-b border-white/15">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="space-y-1">
            <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.14em] uppercase'}`}>
              {tr(language, 'AUTHENTIC FEEDBACK', 'ক্রেতাদের প্রকৃত মতামত')}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-[1.3]">
              {t(language, 'customerReviews')}
            </h2>
          </div>
        </div>

        {reviews.filter((r) => r.rating > 0).length === 0 ? (
          <div className="border border-white/18 bg-[#203255] rounded-2xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-sm sm:text-base font-semibold text-white">
                {tr(language, 'No customer reviews submitted yet', 'এখনো কোনো ক্রেতার রিভিউ জমা পড়েনি')}
              </p>
              <p className="text-xs sm:text-[13px] text-[#E4EAF5] leading-relaxed">
                <BrandWordmark
                  surface="dark"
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
              className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#132441] text-xs font-bold whitespace-nowrap transition-colors"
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
                <div key={rev.id} className="border border-white/18 rounded-2xl p-5 space-y-3 bg-[#203255] text-[#E4EAF5]">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${
                            i < rev.rating ? 'fill-[#FFD230] text-[#FFD230]' : 'text-white/25'
                          }`}
                        />
                      ))}
                    </div>
                    {rev.is_verified_purchase && (
                      <span className="text-[11px] font-medium text-[#CFD9EC]">
                        {tr(language, 'Verified Purchase', 'যাচাইকৃত ক্রেতা')}
                      </span>
                    )}
                  </div>
                  {rev.title && <h3 className="text-sm font-semibold text-white">{rev.title}</h3>}
                  <p className="text-xs sm:text-[13px] text-[#E4EAF5] leading-relaxed">{rev.comment}</p>
                  <div className="pt-2 border-t border-white/12 text-xs text-[#CFD9EC] flex justify-between">
                    <span className="font-semibold text-white">{rev.author_name}</span>
                    {rev.product_name && <span className="truncate max-w-[140px]">{rev.product_name}</span>}
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* 9. SOCIAL MEDIA & NEWSLETTER */}
      <section className="bg-[#192A49] border-b border-white/15">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          {/* Official Social Media Buttons */}
          <div className="space-y-4">
            <p className={`text-xs sm:text-sm font-semibold text-white/95 ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.14em] uppercase'}`}>
              <BrandWordmark text={tr(language, 'CONNECT WITH SHOPNEXA MERIDIAN STORE', 'SHOPNEXA MERIDIAN STORE-এর সাথে যুক্ত থাকুন')} surface="dark" />
            </p>
            <h2 className="font-display text-3xl font-bold text-white leading-[1.25]">
              {tr(language, 'Follow Our Official Global Channels', 'আমাদের অফিসিয়াল চ্যানেলগুলো ফলো করুন')}
            </h2>
            <p className="text-sm text-[#E4EAF5] leading-relaxed">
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
                className="px-4 py-2.5 rounded-xl bg-[#343D5A]/75 border border-white/25 hover:bg-white hover:text-[#132441] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Facebook className="w-4 h-4" />
                <span>{tr(language, 'Facebook Page', 'ফেসবুক পেজ')}</span>
              </a>
              <a
                href={settings?.youtube_url || 'https://www.youtube.com/@shopnexamarketplase'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-[#343D5A]/75 border border-white/25 hover:bg-white hover:text-[#132441] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Youtube className="w-4 h-4" />
                <span>{tr(language, 'YouTube Channel', 'ইউটিউব চ্যানেল')}</span>
              </a>
              <a
                href={settings?.instagram_url || 'https://www.instagram.com/shopnexa978?knvt=NTd5OHhtMDN6bGc3'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-[#343D5A]/75 border border-white/25 hover:bg-white hover:text-[#132441] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Instagram className="w-4 h-4" />
                <span>{tr(language, 'Instagram', 'ইনস্টাগ্রাম')}</span>
              </a>
              <a
                href={settings?.telegram_channel_url || 'https://t.me/shopnexamarketplace'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#132441] text-xs font-bold flex items-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{tr(language, 'Join Telegram Channel', 'টেলিগ্রাম চ্যানেলে যুক্ত হন')}</span>
              </a>
              <a
                href={settings?.telegram_support_url || 'https://t.me/ShoponexaMarketplaceSuport'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl border border-white/25 bg-[#343D5A]/75 hover:bg-[#3F4B6E] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Headphones className="w-4 h-4 text-[#FFD230]" />
                <span>{tr(language, 'Telegram Support', 'টেলিগ্রাম সাপোর্ট')}</span>
              </a>
            </div>
          </div>

          {/* Newsletter Subscription */}
          <div className="bg-[#203255] border border-white/18 rounded-2xl p-6 sm:p-8 space-y-4 shadow-xl shadow-black/20">
            <h3 className="font-sans text-xl sm:text-2xl font-bold text-white">
              <BrandWordmark text={t(language, 'newsletterTitle')} surface="dark" />
            </h3>
            <p className="text-xs sm:text-[13px] text-[#E4EAF5] leading-relaxed">{t(language, 'newsletterSubtitle')}</p>
            <form onSubmit={handleNewsletter} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder={tr(language, 'Enter your email address', 'আপনার ইমেইল ঠিকানা লিখুন')}
                className="flex-1 rounded-xl bg-[#162544] border border-white/25 px-4 py-2.5 text-sm text-white placeholder:text-[#B0BED6] focus:border-white/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingNews}
                className="px-6 py-2.5 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#132441] text-xs font-bold whitespace-nowrap transition-colors"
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
