import React from 'react';
import { LanguageCode } from '../types';

interface WelcomePromoAdsProps {
  currentLang: LanguageCode;
  onSelectLang?: (lang: LanguageCode) => void;
}

export const WelcomePromoAds: React.FC<WelcomePromoAdsProps> = ({ currentLang, onSelectLang }) => {
  const handleLangChange = (langStr: string) => {
    if (onSelectLang) {
      onSelectLang(langStr as LanguageCode);
    }
  };

  return (
    <div className="p-4 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-xl shadow-lg mb-6">
      <h2 className="text-xl font-bold mb-2">SHOPNEXA MERIDIAN STORE Welcome</h2>
      <p className="text-sm opacity-90 mb-4">Discover amazing deals and exclusive offers tailored just for you.</p>
      <div className="flex gap-2">
        <button onClick={() => handleLangChange('bn')} className={`px-3 py-1 rounded ${currentLang === 'bn' ? 'bg-white text-indigo-700 font-bold' : 'bg-indigo-700 text-white'}`}>বাংলা</button>
        <button onClick={() => handleLangChange('en')} className={`px-3 py-1 rounded ${currentLang === 'en' ? 'bg-white text-indigo-700 font-bold' : 'bg-indigo-700 text-white'}`}>English</button>
      </div>
    </div>
  );
};
