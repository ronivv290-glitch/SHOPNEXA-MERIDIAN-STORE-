import React, { useState } from 'react';
import { Download, Smartphone, ArrowRight, ShieldCheck, Zap, CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { tr, translateSiteDefault } from '../i18n.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';

export function AppDownloadSection() {
  const { settings, navigate, language } = useStore();
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [apkGuideOpen, setApkGuideOpen] = useState(false);

  const brandName = settings?.brand_name || 'SHOPNEXA MERIDIAN STORE';
  const apkUrl = settings?.android_apk_url?.trim() || '';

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

  const handleAndroidAction = async () => {
    if (isInstallable && !isInstalled) {
      const ok = await install();
      if (ok) return;
    }
    setApkGuideOpen(true);
  };

  return (
    <section
      id="app-download-section"
      aria-labelledby="app-download-heading"
      className="relative bg-white text-zinc-800 border-y border-zinc-200 overflow-hidden"
    >
      {/* Subtle Architectural Radial Contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(17,36,92,0.06),transparent_55%)]"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left Column: Copy, Highlights & Download Actions */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-[0.22em] text-[#11245C]">
              {tr(language, 'MOBILE & DESKTOP APPLICATION', 'মোবাইল ও ডেস্কটপ অ্যাপ্লিকেশন')}
            </p>
            <h2
              id="app-download-heading"
              className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.08] text-balance text-zinc-900 max-w-2xl"
            >
              <BrandWordmark text={tr(language, `Shop Faster With the ${brandName} App`, `${brandName} অ্যাপে আরও দ্রুত কেনাকাটা করুন`)} />
            </h2>
            <p className="text-sm sm:text-base text-zinc-700 leading-relaxed max-w-xl">
              <BrandWordmark
                text={tr(
                  language,
                  `Save ${brandName} directly to your mobile home screen or desktop for instant one-tap access, smooth product customization, live order tracking, and offline-ready speed.`,
                  `এক ট্যাপেই ওপেন করতে, দ্রুত অর্ডার দিতে এবং লাইভ ডেলিভারি ট্র্যাকিং দেখতে আপনার মোবাইলের হোম স্ক্রিন বা ডেস্কটপে ${brandName} অ্যাপ ইনস্টল করুন।`
                )}
              />
            </p>
          </div>

          {/* Clean Unboxed Feature Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-2 border-t border-zinc-200">
            <div className="pt-3 space-y-1">
              <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-[#11245C]">
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(language, '01. One-Tap Launch', '০১. এক-ট্যাপে চালু')}</span>
              </div>
              <p className="text-xs text-zinc-700 leading-relaxed">
                {tr(language, 'Opens full-screen right from your phone home screen.', 'সরাসরি ফোনের হোম স্ক্রিন থেকে ফুল-স্ক্রিনে ওপেন হয়।')}
              </p>
            </div>
            <div className="pt-3 space-y-1">
              <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-[#11245C]">
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(language, '02. Android APK & PWA', '০২. অ্যান্ড্রয়েড অ্যাপ ও ওয়েব অ্যাপ')}</span>
              </div>
              <p className="text-xs text-zinc-700 leading-relaxed">
                {tr(language, 'Supports Android WebAPK/APK, Safari iOS & desktop install.', 'অ্যান্ড্রয়েড অ্যাপ, আইফোন সাফারি ও ডেস্কটপ ব্রাউজারে সাপোর্ট করে।')}
              </p>
            </div>
            <div className="pt-3 space-y-1">
              <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-[#11245C]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(language, '03. Live Order Access', '০৩. লাইভ অর্ডার ট্র্যাকিং')}</span>
              </div>
              <p className="text-xs text-zinc-700 leading-relaxed">
                {tr(language, 'Instant wishlist sync, checkout & courier tracking.', 'উইশলিস্ট, দ্রুত চেকআউট ও কুরিয়ার ট্র্যাকিং সুবিধা।')}
              </p>
            </div>
          </div>

          {/* Primary Attractive CTA Buttons */}
          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <PWAInstallButton
              variant="hero-cta"
              label={
                platform === 'ios'
                  ? tr(language, 'Save to Home Screen', 'হোম স্ক্রিনে সেভ করুন')
                  : tr(language, 'Download App', 'অ্যাপ ডাউনলোড করুন')
              }
              alwaysVisible
            />

            {apkUrl ? (
              <a
                href={apkUrl}
                download="SHOPNEXA-MERIDIAN-STORE.apk"
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 rounded-xl border border-[#11245C]/45 hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs sm:text-sm font-semibold transition-all duration-200 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{tr(language, 'Download Android APK', 'অ্যান্ড্রয়েড অ্যাপ ডাউনলোড')}</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => void handleAndroidAction()}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 rounded-xl border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-[#11245C] text-xs sm:text-sm font-semibold transition-all duration-200 whitespace-nowrap shrink-0 bg-[#F5F7FA]"
              >
                <Smartphone className="w-4 h-4 shrink-0 text-[#11245C]" />
                <span>{tr(language, 'Save to Home Screen Guide', 'হোম স্ক্রিন ইনস্টল গাইড')}</span>
              </button>
            )}
          </div>

          {/* Subtle Quick Navigation & Platform Compatibility */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-zinc-200 text-xs text-zinc-700">
            <p className="font-medium text-zinc-700">
              {tr(language, 'Android Chrome (PWA / APK)', 'অ্যান্ড্রয়েড ক্রোম (অ্যাপ / ওয়েব অ্যাপ)')}{' '}
              <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>{' '}
              {tr(language, 'iPhone Safari', 'আইফোন সাফারি')}{' '}
              <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>{' '}
              {tr(language, 'Desktop', 'ডেস্কটপ')}
            </p>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => navigate({ page: 'shop', filter: 'discount' })}
                className="text-zinc-700 hover:text-[#0B1A44] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <span>{tr(language, 'View Special Offers', 'বিশেষ অফার দেখুন')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'track' })}
                className="text-zinc-700 hover:text-[#0B1A44] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <span>{tr(language, 'Track Existing Order', 'অর্ডার ট্র্যাক করুন')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Stylish Phone Showcase & App Icon Preview */}
        <div className="lg:col-span-5 flex justify-center lg:justify-end">
          <div className="w-full max-w-[330px] rounded-3xl bg-[#F5F7FA] border border-zinc-200 p-3 shadow-xl shadow-zinc-900/5">
            <div className="rounded-2xl bg-white border border-zinc-200 p-6 flex flex-col items-center text-center space-y-5">
              {/* Top Phone Bezel Accent */}
              <div className="w-16 h-1 bg-zinc-300 rounded-full" aria-hidden="true" />

              {/* Stylish App Icon Emblem */}
              <div className="relative pt-1">
                <img
                  src="/shopnexa-bag-icon.png"
                  alt={`${brandName} Mobile App Icon`}
                  referrerPolicy="no-referrer"
                  className="w-24 h-24 rounded-2xl bg-white border border-zinc-200 shadow-lg shadow-zinc-900/10 object-contain"
                />
              </div>

              <div className="space-y-1.5">
                <p className="text-2xl tracking-tight text-zinc-900">
                  <BrandWordmark text={brandName} variant="header" />
                </p>
                <p className="text-[11px] font-semibold tracking-[0.2em] text-[#11245C]">
                  <BrandWordmark text={sloganText} />
                </p>
                <p className="text-xs text-zinc-700 pt-1">
                  {taglineText}
                </p>
              </div>

              {/* Clean Preview Metrics */}
              <div className="w-full grid grid-cols-3 border-y border-zinc-200 py-3 text-xs text-zinc-700">
                <div className="px-1">
                  <p className="font-semibold text-zinc-900">{tr(language, 'Direct', 'সরাসরি')}</p>
                  <p className="text-zinc-600">{tr(language, 'Catalog', 'ক্যাটালগ')}</p>
                </div>
                <div className="px-1 border-x border-zinc-200">
                  <p className="font-semibold text-zinc-900">{tr(language, 'Instant', 'দ্রুত')}</p>
                  <p className="text-zinc-600">{tr(language, 'Checkout', 'চেকআউট')}</p>
                </div>
                <div className="px-1">
                  <p className="font-semibold text-zinc-900">{tr(language, 'Offline', 'অফলাইন')}</p>
                  <p className="text-zinc-600">{tr(language, 'Ready', 'প্রস্তুত')}</p>
                </div>
              </div>

              <div className="w-full">
                {apkUrl ? (
                  <a
                    href={apkUrl}
                    download="SHOPNEXA-MERIDIAN-STORE.apk"
                    className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{tr(language, 'Get App (APK / PWA)', 'অ্যাপ নিন (অ্যান্ড্রয়েড / ওয়েব অ্যাপ)')}</span>
                  </a>
                ) : (
                  <PWAInstallButton
                    variant="banner"
                    label={
                      isInstalled
                        ? tr(language, 'App Installed', 'অ্যাপ ইনস্টল সম্পন্ন')
                        : tr(language, 'Install on Home Screen', 'হোম স্ক্রিনে ইনস্টল করুন')
                    }
                    alwaysVisible
                    className="w-full"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Direct Android / Mobile Home Screen Quick Guide Modal when secondary button is clicked */}
      {apkGuideOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="android-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setApkGuideOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white text-zinc-800 border border-zinc-200 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <img
                src="/shopnexa-bag-icon.png"
                alt={tr(language, `${brandName} Icon`, `${brandName} আইকন`)}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl bg-white border border-[#11245C]/30 object-contain shrink-0"
              />
              <div>
                <p className="text-[11px] font-semibold tracking-[0.18em] text-[#11245C]">
                  {tr(language, 'HOME SCREEN & MOBILE INSTALL', 'মোবাইল ও হোম স্ক্রিন ইনস্টল')}
                </p>
                <h3 id="android-guide-title" className="font-display text-xl font-semibold text-zinc-900">
                  <BrandWordmark text={tr(language, `Install ${brandName}`, `${brandName} ইনস্টল করুন`)} />
                </h3>
              </div>
            </div>

            {isInstalled ? (
              <p className="text-xs text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {tr(language, 'The app is already saved and running on your device.', 'অ্যাপটি ইতিমধ্যেই আপনার ডিভাইসে ইনস্টল করা আছে।')}
                </span>
              </p>
            ) : (
              <div className="space-y-3 text-xs text-zinc-600 leading-relaxed">
                <p>
                  <strong className="text-zinc-900">{tr(language, 'Android (Chrome / Edge):', 'অ্যান্ড্রয়েড (ক্রোম / এজ):')}</strong>{' '}
                  {tr(language, 'Tap the browser menu', 'ব্রাউজার মেনুতে ট্যাপ করুন')} <strong className="text-[#11245C]">⋮</strong> →{' '}
                  <strong className="text-zinc-900">{tr(language, 'Add to Home screen', 'হোম স্ক্রিনে যোগ করুন')}</strong> →{' '}
                  <strong className="text-[#11245C]">{tr(language, 'Install', 'ইনস্টল')}</strong>
                </p>
                <p>
                  <strong className="text-zinc-900">{tr(language, 'iPhone / iPad (Safari):', 'আইফোন / আইপ্যাড (সাফারি):')}</strong>{' '}
                  <strong className="text-zinc-900">{tr(language, 'Share', 'শেয়ার')}</strong> →{' '}
                  <strong className="text-zinc-900">{tr(language, 'Add to Home Screen', 'হোম স্ক্রিনে যোগ করুন')}</strong> →{' '}
                  <strong className="text-[#11245C]">{tr(language, 'Add', 'যোগ করুন')}</strong>
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await install();
                    if (ok) setApkGuideOpen(false);
                  }}
                  className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold"
                >
                  {tr(language, 'Install Now', 'এখনই ফোনের স্ক্রিনে ইনস্টল করুন')}
                </button>
              )}
              {!isInstallable && !isInstalled && typeof window !== 'undefined' && (
                <a
                  href={`${window.location.origin}/?install=1`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold"
                >
                  {tr(language, 'Open Direct Install Link', 'ডাউনলোড লিংক খুলুন (হোম স্ক্রিন)')}
                </a>
              )}
              <button
                type="button"
                onClick={() => setApkGuideOpen(false)}
                className="px-4 py-2 border border-zinc-300 hover:border-[#11245C] text-xs font-semibold text-zinc-600 hover:text-zinc-900"
              >
                {tr(language, 'Close', 'বন্ধ করুন')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
