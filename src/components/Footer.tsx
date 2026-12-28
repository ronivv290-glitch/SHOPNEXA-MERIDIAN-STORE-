import React from 'react';
import { Send, Mail, MapPin } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateSiteDefault } from '../i18n.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';

export function Footer() {
  const { settings, navigate, canShowCustomerDownload, language, isBuyerAppMode } = useStore();

  const sloganText = translateSiteDefault(
    settings?.logo_slogan,
    'SHOP • DISCOVER • ENJOY',
    'কিনুন • জানুন • উপভোগ করুন',
    language
  );
  const addressText = translateSiteDefault(
    settings?.business_address,
    'Rangpur, Bangladesh · Global Fulfillment',
    'রংপুর, বাংলাদেশ · গ্লোবাল ডেলিভারি',
    language
  );

  return (
    <footer className="bg-[#001F85] text-[#E4EAF5] border-t border-white/15">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">
        {/* Customer Service */}
        <div className="space-y-3 text-sm">
          <h3 className={`font-bold text-white ${language === 'bn' ? 'tracking-normal' : 'tracking-wider uppercase'}`}>{tr(language, 'CUSTOMER SERVICE', 'কাস্টমার সার্ভিস')}</h3>
          <ul className="space-y-2.5 text-[#D5DFF0]">
            <li>
              <a
                href={settings?.telegram_support_url || 'https://t.me/ShoponexaMarketplaceSuport'}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white transition-colors"
              >
                {tr(language, 'Telegram Support', 'টেলিগ্রাম সাপোর্ট')} ({settings?.telegram_support_username || '@ShoponexaMarketplaceSuport'})
              </a>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'track' })} className="hover:text-white transition-colors">
                {tr(language, 'Order Tracking', 'অর্ডার ট্র্যাকিং')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'policy', policyKey: 'shipping_policy' })} className="hover:text-white transition-colors">
                {tr(language, 'Shipping Information', 'শিপিং ও ডেলিভারি তথ্য')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'policy', policyKey: 'return_policy' })} className="hover:text-white transition-colors">
                {tr(language, 'Return Policy', 'রিটার্ন নীতিমালা')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'policy', policyKey: 'refund_policy' })} className="hover:text-white transition-colors">
                {tr(language, 'Refund Policy', 'রিফান্ড নীতিমালা')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'policy', policyKey: 'faq' })} className="hover:text-white transition-colors">
                {tr(language, 'FAQ', 'সাধারণ প্রশ্নোত্তর')}
              </button>
            </li>
          </ul>
        </div>

        {/* Shopping & Company */}
        <div className="space-y-3 text-sm">
          <h3 className={`font-bold text-white ${language === 'bn' ? 'tracking-normal' : 'tracking-wider uppercase'}`}>
            {tr(language, 'SHOPPING & COMPANY', 'শপিং ও প্রতিষ্ঠান')}
          </h3>
          <ul className="space-y-2.5 text-[#D5DFF0]">
            <li>
              <button type="button" onClick={() => navigate({ page: 'shop', filter: 'all' })} className="hover:text-white transition-colors">
                {tr(language, 'All Products', 'সকল পণ্য')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'shop', filter: 'own' })} className="hover:text-white transition-colors">
                {tr(language, 'Direct Collection', 'সরাসরি নিজস্ব কালেকশন')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'shop', filter: 'affiliate' })} className="hover:text-white transition-colors">
                {tr(language, 'Partner Collection', 'পার্টনার কালেকশন')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'shop', filter: 'discount' })} className="hover:text-white transition-colors">
                {tr(language, 'Special Offers', 'বিশেষ ছাড় ও অফার')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'policy', policyKey: 'about_story' })} className="hover:text-white transition-colors">
                {tr(language, 'About Us', 'আমাদের সম্পর্কে')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'policy', policyKey: 'privacy_policy' })} className="hover:text-white transition-colors">
                {tr(language, 'Privacy Policy', 'প্রাইভেসি পলিসি')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate({ page: 'policy', policyKey: 'terms_conditions' })} className="hover:text-white transition-colors">
                {tr(language, 'Terms & Conditions', 'শর্তাবলী')}
              </button>
            </li>
            {/* Admin links removed from buyer footer view as requested */}
          </ul>
        </div>

        {/* Contact Information */}
        <div className="space-y-3 text-sm">
          <h3 className={`font-bold text-white ${language === 'bn' ? 'tracking-normal' : 'tracking-wider uppercase'}`}>{tr(language, 'CONTACT', 'যোগাযোগ')}</h3>
          <div className="space-y-2.5 text-[#D5DFF0]">
            <div className="flex items-start gap-2">
              <Mail className="w-4 h-4 text-[#FF2A2A] shrink-0 mt-0.5" />
              <a
                href={`mailto:${settings?.contact_email && settings.contact_email !== 'support@shopnexa.global' ? settings.contact_email : 'shopnexamarketplace@gmail.com'}`}
                className="hover:text-white transition-colors break-all"
              >
                {settings?.contact_email && settings.contact_email !== 'support@shopnexa.global'
                  ? settings.contact_email
                  : 'shopnexamarketplace@gmail.com'}
              </a>
            </div>
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#FF2A2A] shrink-0 mt-0.5" />
              <span>{addressText}</span>
            </div>
            <div className="flex items-start gap-2">
              <Send className="w-4 h-4 text-[#FF2A2A] shrink-0 mt-0.5" />
              <a
                href={settings?.telegram_support_url || 'https://t.me/ShoponexaMarketplaceSuport'}
                target="_blank"
                rel="noopener noreferrer"
                className="text-white font-medium hover:text-[#FF2A2A] hover:underline"
              >
                {settings?.telegram_support_username || '@ShoponexaMarketplaceSuport'}
              </a>
            </div>
            {canShowCustomerDownload && (
              <div className="pt-2">
                <PWAInstallButton variant="footer" label={tr(language, 'Download App', 'অ্যাপ ডাউনলোড')} />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-white/12 bg-[#001A70] py-5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-[#D5DFF0]">
          <p className="text-white font-semibold">
            © {new Date().getFullYear()} <BrandWordmark text={settings?.brand_name || 'SHOPNEXA MERIDIAN STORE'} surface="dark" />.{' '}
            {tr(language, 'All rights reserved.', 'সর্বস্বত্ব সংরক্ষিত।')}
          </p>
          <p className="text-center sm:text-right text-[#CBD5E8]">
            {sloganText} — {tr(language, 'Global Direct Marketplace · Rangpur, Bangladesh', 'গ্লোবাল ডাইরেক্ট মার্কেটপ্লেস · রংপুর, বাংলাদেশ')}
          </p>
        </div>
      </div>
    </footer>
  );
}
