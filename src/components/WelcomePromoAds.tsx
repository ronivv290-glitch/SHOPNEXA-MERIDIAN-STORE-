import React from 'react';
import type { LanguageCode } from '../i18n.ts';
import { useStore } from '../context/StoreContext.tsx';

interface WelcomePromoAdsProps {
  currentLang?: LanguageCode;
  onSelectLang?: (lang: LanguageCode) => void;
}

export const WelcomePromoAds: React.FC<WelcomePromoAdsProps> = ({ currentLang, onSelectLang }) => {
  const { language, setLanguage } = useStore();
  const activeLang = currentLang ?? language;

  const handleLangChange = (langStr: LanguageCode) => {
    if (onSelectLang) {
      onSelectLang(langStr);
    } else {
      setLanguage(langStr);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 my-4">
      <div className="p-4 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-xl shadow-lg">
        <h2 className="text-xl font-bold mb-2">SHOPNEXA MERIDIAN STORE Welcome</h2>
        <p className="text-sm opacity-90 mb-4">Discover amazing deals and exclusive offers tailored just for you.</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleLangChange('bn')}
            className={`px-3 py-1 rounded ${activeLang === 'bn' ? 'bg-white text-indigo-700 font-bold' : 'bg-indigo-700 text-white'}`}
          >
            বাংলা
          </button>
          <button
            type="button"
            onClick={() => handleLangChange('en')}
            className={`px-3 py-1 rounded ${activeLang === 'en' ? 'bg-white text-indigo-700 font-bold' : 'bg-indigo-700 text-white'}`}
          >
            English
          </button>
        </div>
      </div>
    </div>
  );
};
