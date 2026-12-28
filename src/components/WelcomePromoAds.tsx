import React, { useState, useEffect } from 'react';
import { ArrowRight, Globe, ShieldCheck, X } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr } from '../i18n.ts';
import promoBangladeshAd from '../assets/images/promo_bangladesh_ad_1798397142994.jpg';
import promoGlobalAd from '../assets/images/promo_global_ad_1798397162645.jpg';

const AD_POPUP_LAST_CLOSED_KEY = 'shopnexa_welcome_ads_last_closed_v3';
const AD_REPEAT_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

function getLastClosedTimestamp(): number {
  try {
    const raw = window.localStorage.getItem(AD_POPUP_LAST_CLOSED_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export const WelcomePromoAds: React.FC = () => {
  const { language, navigate, paymentSettings, route } = useStore();
  // step 0 = hidden, 1 = Ad 1 (Trusted Partner), 2 = Ad 2 (Bangladesh Own Store)
  const [adStep, setAdStep] = useState<0 | 1 | 2>(0);
  const [scheduleTick, setScheduleTick] = useState(0);

  useEffect(() => {
    if (route.page !== 'home') {
      setAdStep(0);
      return;
    }
    const lastClosed = getLastClosedTimestamp();
    const elapsed = lastClosed > 0 ? Date.now() - lastClosed : AD_REPEAT_INTERVAL_MS;
    const waitMs = elapsed >= AD_REPEAT_INTERVAL_MS ? 600 : AD_REPEAT_INTERVAL_MS - elapsed;

    const timer = window.setTimeout(() => {
      setAdStep(1);
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [route.page, scheduleTick]);

  const markDismissed = () => {
    try {
      window.localStorage.setItem(AD_POPUP_LAST_CLOSED_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    setScheduleTick((n) => n + 1);
  };

  const handleClose = () => {
    if (adStep === 1) {
      setAdStep(2);
    } else {
      setAdStep(0);
      markDismissed();
    }
  };

  const handleCta = (filter: 'own' | 'affiliate') => {
    setAdStep(0);
    markDismissed();
    navigate({ page: 'shop', filter });
  };

  if (adStep === 0 || route.page !== 'home') return null;

  const bkash = paymentSettings.find((g) => g.gateway === 'bkash');
  const nagad = paymentSettings.find((g) => g.gateway === 'nagad');
  const walletNumber = bkash?.merchant_number || nagad?.merchant_number || '01360054377';

  const isGlobal = adStep === 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr(language, 'Promotional Advertisement', 'প্রোমোশনাল বিজ্ঞাপন')}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="relative w-full max-w-lg sm:max-w-xl rounded-2xl overflow-hidden shadow-2xl border border-white/20 bg-[#001354] min-h-[340px] sm:min-h-[390px] flex flex-col justify-between">
        {/* Background Artwork */}
        <img
          src={isGlobal ? promoGlobalAd : promoBangladeshAd}
          alt={
            isGlobal
              ? tr(language, 'Worldwide Trusted Partner collection ad', 'সারা বিশ্বের Trusted Partner কালেকশন বিজ্ঞাপন')
              : tr(language, 'Bangladesh fast delivery luxury own products ad', 'বাংলাদেশ জুড়ে দ্রুত ডেলিভারি নিজস্ব পণ্যের বিজ্ঞাপন')
          }
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className={
            isGlobal
              ? 'absolute inset-0 bg-gradient-to-t from-[#001A73]/95 via-[#001A73]/65 to-[#001A73]/30'
              : 'absolute inset-0 bg-gradient-to-t from-[#001354]/95 via-[#001354]/65 to-[#001354]/35'
          }
        />

        {/* Top Bar: Ad Counter + Big Easy-to-Tap Cross (X) Button */}
        <div className="relative z-20 flex items-center justify-between p-4">
          <span className="px-3 py-1 rounded-full bg-black/55 backdrop-blur-sm border border-white/20 text-[11px] font-bold tracking-wider uppercase text-white">
            {isGlobal
              ? tr(language, 'Ad 1 of 2', 'বিজ্ঞাপন ১ / ২')
              : tr(language, 'Ad 2 of 2', 'বিজ্ঞাপন ২ / ২')}
          </span>
          <button
            type="button"
            onClick={handleClose}
            aria-label={tr(language, 'Close ad', 'বিজ্ঞাপন বন্ধ করুন')}
            className="w-10 h-10 rounded-full bg-black/65 hover:bg-[#E60000] text-white border border-white/30 flex items-center justify-center shadow-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Bottom Content & CTA */}
        <div className="relative z-10 p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.16em] uppercase text-white/95">
            {isGlobal ? (
              <>
                <Globe className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{tr(language, 'TRUSTED PARTNER • WORLDWIDE', 'বিশ্বস্ত পার্টনার • সারা বিশ্ব')}</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{tr(language, 'OWN STORE • BANGLADESH ONLY', 'নিজস্ব কালেকশন • শুধু বাংলাদেশ')}</span>
              </>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white leading-[1.1] text-balance">
              {isGlobal
                ? tr(language, 'Shop Global Trusted Partners', 'সারা বিশ্বে অর্ডার করুন Trusted Partner থেকে')
                : tr(language, 'Fast Delivery Across Bangladesh', 'সারা বাংলাদেশে দ্রুত ও নিরাপদ ডেলিভারি')}
            </h2>
            <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-md">
              {isGlobal
                ? tr(
                    language,
                    'Curated international essentials fulfilled securely through verified global partner merchants.',
                    'বিশ্বমানের বাছাইকৃত পণ্য—সারা বিশ্বের ক্রেতারা যাচাইকৃত পার্টনার মার্চেন্টের মাধ্যমে নিরাপদে কিনুন।'
                  )
                : tr(
                    language,
                    `bKash & Nagad Send Money (${walletNumber}) or Cash on Delivery. Zero PIN or OTP required.`,
                    `বিকাশ ও নগদ সেন্ড মানি (${walletNumber}) অথবা ক্যাশ অন ডেলিভারি। কখনোই পিন বা ওটিপি লাগে না।`
                  )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleCta(isGlobal ? 'affiliate' : 'own')}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white hover:bg-[#E60000] text-[#00249C] hover:text-white text-xs sm:text-sm font-bold transition-colors shadow-lg"
            >
              <span>
                {isGlobal
                  ? tr(language, 'Explore Partner Picks', 'পার্টনার কালেকশন দেখুন')
                  : tr(language, 'Shop Own Products', 'নিজস্ব পণ্য দেখুন')}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold border border-white/25 transition-colors"
            >
              {isGlobal
                ? tr(language, 'Next / Skip', 'পরবর্তী / বাদ দিন')
                : tr(language, 'Close', 'বন্ধ করুন')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
