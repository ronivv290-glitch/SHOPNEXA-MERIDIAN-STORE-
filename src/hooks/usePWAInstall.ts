import { useCallback, useEffect, useState } from 'react';

export type InstallPlatform = 'android' | 'ios' | 'desktop';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredPWAPrompt?: BeforeInstallPromptEvent | null;
    __pwaInstalled?: boolean;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__deferredPWAPrompt || null : null
  );
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(
          window.__pwaInstalled ||
            window.matchMedia('(display-mode: standalone)').matches ||
            (window.navigator as unknown as { standalone?: boolean }).standalone === true
        )
      : false
  );
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>('desktop');

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        Boolean(window.__pwaInstalled) ||
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };
    checkStandalone();

    const userAgent = window.navigator.userAgent.toLowerCase();
    const iosDetected = /iphone|ipad|ipod/.test(userAgent);
    const androidDetected = /android/.test(userAgent);
    const inAppDetected = /fbav|fban|instagram|messenger|line\/|micromessenger|tiktok|wv\)/i.test(userAgent);
    setIsIOS(iosDetected);
    setIsAndroid(androidDetected);
    setIsInAppBrowser(inAppDetected);
    setPlatform(androidDetected ? 'android' : iosDetected ? 'ios' : 'desktop');

    if (window.__deferredPWAPrompt) {
      setDeferredPrompt(window.__deferredPWAPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__deferredPWAPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleGlobalReady = () => {
      if (window.__deferredPWAPrompt) {
        setDeferredPrompt(window.__deferredPWAPrompt);
      }
    };

    const handleAppInstalled = () => {
      window.__deferredPWAPrompt = null;
      window.__pwaInstalled = true;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('shopnexa:pwa-ready', handleGlobalReady);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('shopnexa:pwa-installed', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('shopnexa:pwa-ready', handleGlobalReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('shopnexa:pwa-installed', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    const promptToUse = deferredPrompt || (typeof window !== 'undefined' ? window.__deferredPWAPrompt : null);
    if (!promptToUse) return false;
    try {
      await promptToUse.prompt();
      const { outcome } = await promptToUse.userChoice;
      if (outcome === 'accepted') {
        window.__deferredPWAPrompt = null;
        window.__pwaInstalled = true;
        setIsInstalled(true);
        setDeferredPrompt(null);
        window.dispatchEvent(new CustomEvent('shopnexa:pwa-installed'));
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt || (typeof window !== 'undefined' && window.__deferredPWAPrompt)),
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    isMobile: isIOS || isAndroid,
    platform,
    install,
  };
}
