import React, { useEffect, useState } from 'react';
import { Download, X, Share, PlusSquare, MoreVertical, Smartphone, CheckCircle2, ExternalLink } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useStore } from '../context/StoreContext.tsx';
import { tr } from '../i18n.ts';
import { BrandWordmark } from './BrandWordmark.tsx';

export const HomeScreenInstallModal: React.FC = () => {
  const { settings, language } = useStore();
  const { isInstallable, isInstalled, platform, isInAppBrowser, install } = usePWAInstall();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('install') === '1' || params.get('pwa-install') === '1') {
      setOpen(true);
      params.delete('install');
      params.delete('pwa-install');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      try {
        window.history.replaceState({}, '', nextUrl);
      } catch {
        // Ignore history restriction
      }
    }
  }, []);

  if (!open) return null;

  const brandName = settings?.brand_name || 'SHOPNEXA MERIDIAN STORE';
  const apkUrl = settings?.android_apk_url?.trim() || '';
  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';
  const androidChromeIntentUrl =
    typeof window !== 'undefined' && currentUrl.startsWith('https://')
      ? `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`
      : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="homescreen-install-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white text-zinc-800 border border-zinc-200 p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <span className="w-16 h-16 rounded-2xl bg-[#C4D0E5] border border-[#132441]/25 p-1.5 shadow-lg shrink-0 flex items-center justify-center">
              <img
                src="/shopnexa-bag-icon.png"
                alt={`${brandName} Icon`}
                className="w-full h-full object-contain mix-blend-multiply brightness-[0.95] contrast-[1.06]"
              />
            </span>
            <div>
              <p className="text-[11px] font-semibold tracking-[0.18em] text-[#11245C]">
                <BrandWordmark surface="light" text={brandName} />
              </p>
              <h2 id="homescreen-install-heading" className="font-display text-2xl font-bold text-zinc-900 leading-tight">
                {tr(
                  language,
                  'Add App to Phone Home Screen',
                  'ফোনের স্ক্রিনে অ্যাপ যুক্ত করুন',
                  'أضف التطبيق إلى الشاشة الرئيسية',
                  'Agregar App a la Pantalla'
                )}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={tr(language, 'Close', 'বন্ধ করুন')}
            className="p-1.5 text-zinc-500 hover:text-zinc-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isInstalled ? (
          <div className="border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-800 flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>
              {tr(
                language,
                'SHOPNEXA MERIDIAN STORE is already added to your device home screen!',
                'SHOPNEXA MERIDIAN STORE ইতিমধ্যেই আপনার ফোনের হোম স্ক্রিনে যুক্ত করা হয়েছে!'
              )}
            </span>
          </div>
        ) : (
          <div className="space-y-4">
            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) setOpen(false);
                }}
                className="w-full py-3.5 px-5 rounded-xl bg-[#192A49] hover:bg-[#132441] border border-[#FFD230]/35 text-white text-sm font-bold flex items-center justify-center gap-2.5 shadow-md transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>
                  {tr(
                    language,
                    'Install Now — Add to Home Screen',
                    'এখনই ফোনের স্ক্রিনে ইনস্টল করুন',
                    'تثبيت الآن على الشاشة الرئيسية',
                    'Instalar Ahora en Pantalla'
                  )}
                </span>
              </button>
            )}

            {apkUrl && (
              <a
                href={apkUrl}
                download="SHOPNEXA-MERIDIAN-STORE.apk"
                className="w-full py-3 px-4 rounded-xl border border-emerald-400 bg-emerald-50 hover:bg-emerald-700 text-emerald-800 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>
                  {tr(language, 'Download Direct Android .APK', 'সরাসরি অ্যান্ড্রয়েড .APK ডাউনলোড ও ইনস্টল')}
                </span>
              </a>
            )}

            {isInAppBrowser && androidChromeIntentUrl && (
              <a
                href={androidChromeIntentUrl}
                className="w-full py-3 px-4 rounded-xl border border-[#11245C] bg-white hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>
                  {tr(
                    language,
                    'Open in Google Chrome to Add to Home Screen',
                    'হোম স্ক্রিনে আনতে গুগল ক্রোমে ওপেন করুন'
                  )}
                </span>
              </a>
            )}

            {!isInstallable && platform === 'ios' && (
              <div className="border border-zinc-200 bg-white p-4 space-y-2 text-xs text-zinc-700 leading-relaxed">
                <p className="font-semibold text-[#11245C]">
                  {tr(language, 'iPhone / iPad Quick Add Steps:', 'আইফোন / আইপ্যাডে ফোনের স্ক্রিনে আনার নিয়ম:')}
                </p>
                <p>
                  1. {tr(language, 'Tap Share icon in Safari:', 'সাফারির নিচে শেয়ার আইকনে চাপুন:')}{' '}
                  <strong className="text-zinc-900 inline-flex items-center gap-1">
                    <Share className="w-3.5 h-3.5 text-[#11245C]" /> {tr(language, 'Share', 'শেয়ার')}
                  </strong>
                </p>
                <p>
                  2. {tr(language, 'Tap', 'এরপর চাপুন:')}{' '}
                  <strong className="text-zinc-900 inline-flex items-center gap-1">
                    <PlusSquare className="w-3.5 h-3.5 text-[#11245C]" />{' '}
                    {tr(language, 'Add to Home Screen', 'হোম স্ক্রিনে যোগ করুন')}
                  </strong>
                </p>
              </div>
            )}

            {!isInstallable && platform !== 'ios' && (
              <div className="border border-zinc-200 bg-white p-4 space-y-2 text-xs text-zinc-700 leading-relaxed">
                <p className="font-semibold text-[#11245C] flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4" />
                  <span>{tr(language, 'Chrome / Edge Home Screen Steps:', 'ফোনের স্ক্রিনে ইনস্টল করার ধাপ:')}</span>
                </p>
                <p>
                  1. {tr(language, 'Tap top-right menu', 'ব্রাউজারের উপরে ডানের মেনুতে ট্যাপ করুন')}{' '}
                  <MoreVertical className="w-3.5 h-3.5 inline text-[#11245C]" />
                </p>
                <p>
                  2.{' '}
                  {tr(
                    language,
                    'Tap "Add to Home screen" → "Install app". The app icon will appear right on your phone home screen.',
                    '"হোম স্ক্রিনে যোগ করুন" (Add to Home screen) → "ইনস্টল" চাপলেই ফোনের স্ক্রিনে অ্যাপ আইকন চলে আসবে।'
                  )}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-zinc-200">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-4 py-2 border border-zinc-300 hover:border-zinc-400 text-xs font-semibold text-zinc-600"
          >
            {tr(language, 'Continue to Store', 'স্টোরে যান')}
          </button>
        </div>
      </div>
    </div>
  );
};
