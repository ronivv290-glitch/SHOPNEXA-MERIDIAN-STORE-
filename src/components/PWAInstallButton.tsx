import React, { useState, useEffect } from 'react';
import { Download, X, Share, MoreVertical, Smartphone, Monitor, CheckCircle2, PlusSquare, Copy } from 'lucide-react';
import { usePWAInstall, type InstallPlatform } from '../hooks/usePWAInstall.ts';
import { useStore } from '../context/StoreContext.tsx';
import { tr } from '../i18n.ts';
import { BrandWordmark } from './BrandWordmark.tsx';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'footer' | 'hero-cta';
  label?: string;
  shortMobileLabel?: string;
  defaultTab?: InstallPlatform;
  alwaysVisible?: boolean;
  includeAdminInLink?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  label,
  shortMobileLabel,
  defaultTab,
  alwaysVisible = false,
  includeAdminInLink = false,
  className = '',
}) => {
  const { settings, showToast, language, isBuyerAppMode } = useStore();
  const resolvedLabel = label || tr(language, 'Download App', 'অ্যাপ ডাউনলোড');
  const { isInstallable, isInstalled, isInAppBrowser, platform, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<InstallPlatform>(defaultTab || platform);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const isInsideIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  const installOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const targetInstallUrl = includeAdminInLink
    ? `${installOrigin}/?page=admin&install=1`
    : `${installOrigin}/?install=1`;
  const androidChromeIntentUrl =
    typeof window !== 'undefined' && targetInstallUrl.startsWith('https://')
      ? `intent://${window.location.host}/${includeAdminInLink ? '?page=admin&install=1' : '?install=1'}#Intent;scheme=https;package=com.android.chrome;end`
      : '';

  useEffect(() => {
    setActiveTab(defaultTab || platform);
  }, [defaultTab, platform]);

  if (isInstalled && !alwaysVisible) {
    return null;
  }

  const apkUrl = settings?.android_apk_url?.trim() || '';

  const handleClick = async () => {
    const apkTarget = settings?.android_apk_url?.trim() || '';
    if (apkTarget) {
      const link = document.createElement('a');
      link.href = apkTarget;
      link.setAttribute('download', 'SHOPNEXA-MERIDIAN-STORE.apk');
      link.setAttribute('target', '_blank');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonClass =
    variant === 'header'
      ? 'flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full border border-white/30 bg-white/10 hover:bg-white text-white hover:text-[#132441] text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0'
      : variant === 'hero-cta'
      ? 'inline-flex items-center justify-center gap-2.5 min-h-[46px] px-7 py-3 rounded-xl bg-white hover:bg-[#EEF2FB] active:scale-[0.99] text-[#132441] text-xs sm:text-sm font-bold tracking-wide transition-all duration-200 whitespace-nowrap shrink-0 shadow-lg shadow-black/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60'
      : variant === 'banner'
      ? 'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl bg-white hover:bg-[#EEF2FB] text-[#132441] text-xs font-bold transition-colors whitespace-nowrap shrink-0'
      : 'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-white/25 bg-[#343D5A]/75 hover:bg-white text-white hover:text-[#132441] text-xs font-semibold transition-colors whitespace-nowrap shrink-0';

  const iconClass = variant === 'header' ? 'w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0' : 'w-3.5 h-3.5 shrink-0';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={`${buttonClass} ${className}`.trim()} aria-label={resolvedLabel}>
        {isInstalled ? <CheckCircle2 className={iconClass} /> : <Download className={iconClass} />}
        {isInstalled ? (
          <span>{tr(language, 'App Installed', 'অ্যাপ ইনস্টলড')}</span>
        ) : shortMobileLabel ? (
          <>
            <span className="sm:hidden">{shortMobileLabel}</span>
            <span className="hidden sm:inline">{resolvedLabel}</span>
          </>
        ) : (
          <span>{resolvedLabel}</span>
        )}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white text-zinc-800 border border-zinc-200 p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <span className="w-14 h-14 rounded-2xl bg-[#C4D0E5] border border-[#132441]/25 p-1.5 shadow-lg shrink-0 flex items-center justify-center">
                  <img
                    src="/shopnexa-bag-icon.png"
                    alt={tr(language, 'SHOPNEXA MERIDIAN STORE App Icon', 'SHOPNEXA MERIDIAN STORE অ্যাপ আইকন')}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain mix-blend-multiply brightness-[0.95] contrast-[1.06]"
                  />
                </span>
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-[#11245C]">
                    <BrandWordmark surface="light" text={tr(language, 'SHOPNEXA MERIDIAN STORE APP', 'SHOPNEXA MERIDIAN STORE অ্যাপ')} />
                  </p>
                  <h3 id="pwa-install-title" className="font-display text-2xl font-bold text-zinc-900 leading-tight">
                    {tr(language, 'Install Full Mobile & Desktop App', 'ফোনের স্ক্রিনে পরিপূর্ণ অ্যাপ যুক্ত করুন')}
                  </h3>
                  <p className="text-xs text-zinc-700 mt-0.5">
                    {includeAdminInLink || !isBuyerAppMode
                      ? tr(
                          language,
                          'Full-screen app with Storefront + Admin Dashboard access, offline support & instant launch.',
                          'স্টোরফ্রন্ট ও অ্যাডমিন ড্যাশবোর্ড সুবিধাসহ পূর্ণাঙ্গ অ্যাপ — এক ট্যাপেই ফোনের স্ক্রিন থেকে ওপেন।'
                        )
                      : tr(language, 'Fast mobile shopping, offline support & instant launch', 'দ্রুত মোবাইল শপিং, অফলাইন সাপোর্ট এবং ইনস্ট্যান্ট লঞ্চ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={tr(language, 'Close install instructions', 'নির্দেশনা বন্ধ করুন')}
                className="p-1.5 text-zinc-500 hover:text-zinc-900 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInstalled && (
              <div className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <BrandWordmark surface="light" text={tr(language, 'SHOPNEXA MERIDIAN STORE is already installed on this device with full Admin & Store access.', 'SHOPNEXA MERIDIAN STORE ইতিমধ্যেই এই ডিভাইসে স্টোর ও অ্যাডমিন অপশনসহ ইনস্টল করা আছে।')} />
                </span>
              </div>
            )}

            {isInAppBrowser && androidChromeIntentUrl && !isInstalled && (
              <div className="border border-[#11245C]/45 bg-white p-4 space-y-2.5 text-xs">
                <p className="font-semibold text-[#11245C]">
                  {tr(language, 'In-App Browser Detected — Open in Chrome', 'ইন-অ্যাপ ব্রাউজার থেকে গুগল ক্রোমে খুলুন')}
                </p>
                <a
                  href={androidChromeIntentUrl}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#192A49] hover:bg-[#132441] text-white text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{tr(language, 'Open in Chrome (Add to Phone Screen)', 'ক্রোমে খুলে হোম স্ক্রিনে আনুন')}</span>
                </a>
              </div>
            )}

            {isInsideIframe && !isInstallable && !isInstalled && (
              <div className="border border-[#11245C]/35 bg-white p-4 space-y-2.5 text-xs">
                <p className="font-semibold text-[#11245C]">
                  {tr(
                    language,
                    'Preview Window Detected — Open Direct Install Link',
                    'সরাসরি ফোনের স্ক্রিনে যুক্ত করতে ক্রোম/সাফারিতে খুলুন'
                  )}
                </p>
                <p className="text-zinc-600 leading-relaxed">
                  {tr(
                    language,
                    'Click below to open the direct install link in your phone browser so 1-tap "Add to Home Screen" pops up immediately (with Store + Admin option).',
                    'নিচের ডাউনলোড লিংকে ক্লিক করে সরাসরি আপনার ফোনের ক্রোম/সাফারিতে খুললেই এক ক্লিকে ফোনের স্ক্রিনে (হোম স্ক্রিনে) অ্যাপটি চলে আসবে।'
                  )}
                </p>
                <a
                  href={targetInstallUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#192A49] hover:bg-[#132441] text-white text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{tr(language, 'Open Direct Home-Screen Install Link', 'ডাউনলোড লিংক খুলুন (হোম স্ক্রিনে আনতে)')}</span>
                </a>
              </div>
            )}

            {/* Platform Selector Tabs */}
            <div className="grid grid-cols-3 gap-1 bg-white p-1 border border-zinc-200">
              {(
                [
                  { id: 'android', label: tr(language, 'Android', 'অ্যান্ড্রয়েড'), icon: Smartphone },
                  { id: 'ios', label: tr(language, 'iPhone / iPad', 'আইফোন / আইপ্যাড'), icon: Share },
                  { id: 'desktop', label: tr(language, 'Desktop', 'ডেস্কটপ'), icon: Monitor },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active ? 'bg-[#11245C] text-white' : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === 'android' && (
              <div className="space-y-4">
                {apkUrl && (
                  <div className="border border-[#11245C]/45 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-[#11245C]">
                        {tr(language, 'Direct Android Installer (.APK) Ready', 'সরাসরি অ্যান্ড্রয়েড অ্যাপ ফাইল (.APK) প্রস্তুত')}
                      </p>
                      <p className="text-zinc-700 leading-relaxed">
                        {tr(
                          language,
                          'Download the .APK file first, then tap it to install on your phone (includes full Store & Admin options).',
                          'প্রথমে .APK ফাইলটি ডাউনলোড করুন, তারপর ফাইলটিতে ট্যাপ করলেই আপনার ফোনে পরিপূর্ণ অ্যাপ হিসেবে ইনস্টল হবে (অ্যাডমিন অপশনসহ)।'
                        )}
                      </p>
                    </div>
                    <a
                      href={apkUrl}
                      download="SHOPNEXA-MERIDIAN-STORE.apk"
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#192A49] hover:bg-[#132441] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{tr(language, 'Download .APK', '.APK ডাউনলোড করুন')}</span>
                    </a>
                  </div>
                )}

                <ol className="space-y-2.5 text-xs text-zinc-600 leading-relaxed list-decimal pl-4">
                  <li>
                    {tr(language, 'Open this page in', 'এই পেজটি খুলুন')} <strong className="text-zinc-900">{tr(language, 'Google Chrome', 'গুগল ক্রোম')}</strong> {tr(language, 'or', 'অথবা')} <strong className="text-zinc-900">{tr(language, 'Microsoft Edge', 'মাইক্রোসফট এজ')}</strong>{language === 'bn' ? '-এ।' : '.'}
                  </li>
                  <li>
                    {tr(language, 'Tap the browser menu', 'উপরে ডানের ব্রাউজার মেনুতে ট্যাপ করুন')} (<MoreVertical className="w-3.5 h-3.5 inline text-[#11245C]" />).
                  </li>
                  <li>
                    {tr(language, 'Select Add to Home screen → Install app (WebAPK).', 'হোম স্ক্রিনে যোগ করুন বা ইনস্টল অ্যাপ চাপুন — এতে ফোনে আসল অ্যাপের মতোই ইনস্টল হবে।')}
                  </li>
                </ol>

                {!apkUrl && (
                  <p className="text-xs text-zinc-700 border-t border-zinc-200 pt-3 leading-relaxed">
                    <BrandWordmark
                      surface="light"
                      text={tr(
                        language,
                        'Chrome packages SHOPNEXA MERIDIAN STORE as a full WebAPK on your Android app drawer & home screen — with Admin Dashboard included in the menu and icon shortcuts.',
                        'ক্রোম আপনার ফোনের অ্যাপ তালিকা ও হোম স্ক্রিনে SHOPNEXA MERIDIAN STORE-কে পরিপূর্ণ অ্যাপ (WebAPK) হিসেবে সেভ করে — যার মেনু এবং শর্টকাটে অ্যাডমিন অপশনও থাকবে।'
                      )}
                    />
                  </p>
                )}
              </div>
            )}

            {activeTab === 'ios' && (
              <ol className="space-y-2.5 text-xs text-zinc-600 leading-relaxed list-decimal pl-4">
                <li>
                  <BrandWordmark surface="light" text={tr(language, 'Open SHOPNEXA MERIDIAN STORE in Safari on your iPhone or iPad.', 'আইফোন বা আইপ্যাডের সাফারি ব্রাউজারে SHOPNEXA MERIDIAN STORE খুলুন।')} />
                </li>
                <li>
                  {tr(language, 'Tap the Share button on the Safari toolbar:', 'সাফারি টুলবারের শেয়ার বাটনে ট্যাপ করুন:')}{' '}
                  <strong className="text-zinc-900 inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 text-[#11245C]" /> {tr(language, 'Share', 'শেয়ার')}</strong>
                </li>
                <li>
                  {tr(language, 'Scroll down and tap Add to Home Screen:', 'নিচে স্ক্রল করে হোম স্ক্রিনে যোগ করুন ট্যাপ করুন:')}{' '}
                  <strong className="text-zinc-900 inline-flex items-center gap-1"><PlusSquare className="w-3.5 h-3.5 text-[#11245C]" /> {tr(language, 'Add to Home Screen', 'হোম স্ক্রিনে যোগ করুন')}</strong>
                </li>
                <li>
                  {tr(language, 'Tap Add in the top-right corner to save the app icon.', 'উপরে ডানের যোগ করুন বাটনে ট্যাপ করলে অ্যাপ আইকন সেভ হবে।')}
                </li>
              </ol>
            )}

            {activeTab === 'desktop' && (
              <ol className="space-y-2.5 text-xs text-zinc-600 leading-relaxed list-decimal pl-4">
                <li>
                  {tr(language, 'Look for the Install icon on the right side of your Chrome or Edge address bar.', 'ক্রোম বা এজ অ্যাড্রেস বারের ডান পাশে ইনস্টল আইকন দেখুন।')}
                </li>
                <li>
                  <BrandWordmark surface="light" text={tr(language, 'Or open the browser menu → Cast, save, and share → Install SHOPNEXA MERIDIAN STORE.', 'অথবা ব্রাউজার মেনু → ইনস্টল SHOPNEXA MERIDIAN STORE-এ ক্লিক করুন।')} />
                </li>
                <li>
                  {tr(language, 'The app launches in its own dedicated window with quick desktop shortcut access and Admin Console.', 'অ্যাপটি আলাদা ডেস্কটপ উইন্ডোতে ওপেন হবে এবং অ্যাডমিন অপশনও থাকবে।')}
                </li>
              </ol>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-zinc-200">
              {!isInstallable && !isInstalled ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(targetInstallUrl);
                      setCopiedUrl(true);
                      showToast(
                        tr(language, 'App link copied! Open in Chrome to install the app.', 'অ্যাপের লিংক কপি হয়েছে! ইনস্টল করতে ক্রোমে খুলুন।'),
                        'success'
                      );
                      setTimeout(() => setCopiedUrl(false), 3000);
                    } catch {
                      showToast(
                        tr(language, 'Open this website directly in Google Chrome to install.', 'ইনস্টল করতে ওয়েবসাইটটি গুগল ক্রোমে খুলুন।'),
                        'info'
                      );
                    }
                  }}
                  className="px-4 py-2.5 border border-[#11245C]/45 text-[#11245C] hover:bg-[#11245C] hover:text-white text-xs font-semibold flex items-center gap-2 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedUrl ? tr(language, 'Link Copied!', 'লিংক কপি হয়েছে!') : tr(language, 'Copy Link (Open in Chrome)', 'লিংক কপি করুন (ক্রোমে খুলুন)')}</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await install();
                      if (ok) setShowGuide(false);
                    }}
                    className="px-5 py-2.5 bg-[#192A49] hover:bg-[#132441] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{tr(language, 'Install Now (One-Tap)', 'এখনই ইনস্টল করুন')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-4 py-2.5 border border-zinc-300 hover:border-zinc-400 text-xs font-semibold text-zinc-600 transition-colors"
                >
                  {tr(language, 'Close', 'বন্ধ করুন')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
