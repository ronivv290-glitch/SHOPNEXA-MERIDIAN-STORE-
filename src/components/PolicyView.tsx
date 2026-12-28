import React from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateSiteDefault } from '../i18n.ts';
import { BrandWordmark } from './BrandWordmark.tsx';

export function PolicyView({ policyKey }: { policyKey: string }) {
  const { settings, navigate, language } = useStore();

  const POLICY_MAP: Record<string, { title: string; body: string }> = {
    about_story: {
      title: tr(language, 'About SHOPNEXA MERIDIAN STORE', 'SHOPNEXA MERIDIAN STORE সম্পর্কে'),
      body: translateSiteDefault(
        settings?.about_story && !/aliexpress/i.test(settings.about_story) ? settings.about_story : '',
        'SHOPNEXA MERIDIAN STORE bridges curated direct-selling craftsmanship with global marketplace discovery. Direct items ship from verified inventory with localized checkout, while trusted partner items connect you directly to official merchant checkout.',
        'SHOPNEXA MERIDIAN STORE সরাসরি বিক্রয়ের মানসম্মত পণ্য এবং গ্লোবাল মার্কেটপ্লেসের বিশ্বস্ত পণ্যকে একত্রে যুক্ত করেছে। নিজস্ব পণ্য স্থানীয় চেকআউট ও দ্রুত ডেলিভারিতে পাঠানো হয়, আর পার্টনার পণ্য সরাসরি অফিসিয়াল মার্চেন্ট চেকআউটে নিয়ে যায়।',
        language
      ),
    },
    shipping_policy: {
      title: tr(language, 'Shipping Information', 'শিপিং ও ডেলিভারি তথ্য'),
      body: translateSiteDefault(
        settings?.shipping_policy,
        'Orders inside Dhaka arrive within 24–48 hours; nationwide Bangladesh deliveries arrive in 2–5 business days. International express delivery spans 5–12 business days depending on destination.',
        'ঢাকার ভেতরে ২৪–৪৮ ঘণ্টার মধ্যে এবং সারা বাংলাদেশে ২–৫ কর্মদিবসে ডেলিভারি পৌঁছে যায়। আন্তর্জাতিক এক্সপ্রেস ডেলিভারি গন্তব্যভেদে ৫–১২ কর্মদিবস সময় নেয়।',
        language
      ),
    },
    return_policy: {
      title: tr(language, 'Return Policy', 'রিটার্ন নীতিমালা'),
      body: translateSiteDefault(
        settings?.return_policy,
        'Unused direct SHOPNEXA MERIDIAN STORE items in original packaging are eligible for return or exchange within 7 days of delivery.',
        'SHOPNEXA MERIDIAN STORE-এর সরাসরি কেনা অব্যবহৃত পণ্য মূল প্যাকেজিংসহ ডেলিভারির ৭ দিনের মধ্যে রিটার্ন বা এক্সচেঞ্জের যোগ্য।',
        language
      ),
    },
    refund_policy: {
      title: tr(language, 'Refund Policy', 'রিফান্ড নীতিমালা'),
      body: translateSiteDefault(
        settings?.refund_policy,
        'Verified refunds for bKash, Nagad, and card orders are processed back to the original payment method within 3–7 business days after inspection.',
        'বিকাশ, নগদ ও কার্ড পেমেন্টের যাচাইকৃত রিফান্ড পণ্য পরিদর্শনের পর ৩–৭ কর্মদিবসের মধ্যে মূল পেমেন্ট মাধ্যমে ফেরত পাঠানো হয়।',
        language
      ),
    },
    privacy_policy: {
      title: tr(language, 'Privacy Policy', 'প্রাইভেসি পলিসি'),
      body: translateSiteDefault(
        settings?.privacy_policy,
        'Customer addresses, contact numbers, and order records are encrypted in transit and never sold to third parties. Payment PINs and OTPs are never collected by SHOPNEXA MERIDIAN STORE.',
        'ক্রেতার ঠিকানা, মোবাইল নম্বর ও অর্ডারের তথ্য এনক্রিপ্টেড থাকে এবং কখনোই তৃতীয় পক্ষের কাছে বিক্রি করা হয় না। SHOPNEXA MERIDIAN STORE কখনোই পেমেন্ট পিন বা ওটিপি সংগ্রহ করে না।',
        language
      ),
    },
    terms_conditions: {
      title: tr(language, 'Terms & Conditions', 'শর্তাবলী'),
      body: translateSiteDefault(
        settings?.terms_conditions,
        'Direct SHOPNEXA MERIDIAN STORE purchases are fulfilled under SHOPNEXA MERIDIAN STORE warranty. Partner items redirect to official merchant checkout and are governed by verified partner terms and buyer protection.',
        'SHOPNEXA MERIDIAN STORE-এর সরাসরি পণ্য SHOPNEXA MERIDIAN STORE ওয়ারেন্টির আওতায় ডেলিভারি হয়। পার্টনার পণ্যগুলো অফিসিয়াল মার্চেন্ট চেকআউটে পাঠায় এবং তাদের নিজস্ব নীতিমালা ও ক্রেতা সুরক্ষা দ্বারা পরিচালিত হয়।',
        language
      ),
    },
    affiliate_disclosure: {
      title: tr(language, 'Trusted Partner Disclosure', 'বিশ্বস্ত পার্টনার ডিসক্লোজার'),
      body: translateSiteDefault(
        settings?.affiliate_disclosure && !/aliexpress/i.test(settings.affiliate_disclosure)
          ? settings.affiliate_disclosure.replace(/\bAffiliate Partner\b/gi, 'Trusted Partner').replace(/\bAffiliate\b/gi, 'Trusted')
          : '',
        'Partner Checkout Notice: Items marked Trusted Partner redirect via verified partner links. SHOPNEXA MERIDIAN STORE may earn a commission at no additional cost to you, while the official partner merchant handles payment, fulfillment, and buyer protection.',
        'পার্টনার চেকআউট বিজ্ঞপ্তি: বিশ্বস্ত পার্টনার চিহ্নিত পণ্যগুলো যাচাইকৃত পার্টনার লিংকে নিয়ে যায়। আপনার অতিরিক্ত কোনো খরচ ছাড়াই SHOPNEXA MERIDIAN STORE কমিশন পেতে পারে, এবং পেমেন্ট, ডেলিভারি ও ক্রেতা সুরক্ষা অফিসিয়াল পার্টনার মার্চেন্ট পরিচালনা করে।',
        language
      ),
    },
    faq: {
      title: tr(language, 'Frequently Asked Questions', 'সাধারণ প্রশ্নোত্তর'),
      body:
        language === 'bn'
          ? 'প্রশ্ন: নিজস্ব পণ্য ও বিশ্বস্ত পার্টনার পণ্যের মধ্যে পার্থক্য কী?\n' +
            'উত্তর: নিজস্ব পণ্য সরাসরি SHOPNEXA MERIDIAN STORE থেকে বিকাশ, নগদ, ক্যাশ অন ডেলিভারি বা কার্ডে কেনা যায়। বিশ্বস্ত পার্টনার পণ্য অফিসিয়াল পার্টনার লিংকের মাধ্যমে নিরাপদে সম্পন্ন হয়।\n\n' +
            'প্রশ্ন: SHOPNEXA MERIDIAN STORE কি কখনো আমার বিকাশ বা নগদ পিন বা ওটিপি চায়?\n' +
            'উত্তর: কখনোই না। আমরা শুধুমাত্র পেমেন্ট ট্রানজেকশন আইডি যাচাই করি।\n\n' +
            'প্রশ্ন: অর্ডার করার পর ডেলিভারি ট্র্যাক করবো কীভাবে?\n' +
            'উত্তর: অর্ডার সম্পন্ন হলে আপনি একটি অর্ডার নম্বর পাবেন। "অর্ডার ট্র্যাক" পেজে গিয়ে অর্ডার নম্বর দিলে ডেলিভারির বর্তমান অবস্থা ও কুরিয়ার তথ্য দেখা যাবে।\n\n' +
            'প্রশ্ন: কাস্টমার সাপোর্টে যোগাযোগ করবো কীভাবে?\n' +
            `উত্তর: টেলিগ্রামে ${settings?.telegram_support_username || '@ShoponexaMarketplaceSuport'} অথবা ইমেইলে ${settings?.contact_email && settings.contact_email !== 'support@shopnexa.global' ? settings.contact_email : 'shopnexamarketplace@gmail.com'} ঠিকানায় যোগাযোগ করুন।`
          : 'Q: What is the difference between Own Products and Trusted Partner Products?\n' +
            'A: Own Products are fulfilled directly by SHOPNEXA MERIDIAN STORE with bKash, Nagad, Cash on Delivery, or International checkout. Partner Products redirect via our official partner link where the verified merchant handles payment and fulfillment.\n\n' +
            'Q: Does SHOPNEXA MERIDIAN STORE ever ask for my bKash or Nagad PIN or OTP?\n' +
            'A: Never. SHOPNEXA MERIDIAN STORE only verifies your Transaction ID (TrxID) or uses authorized gateway APIs.\n\n' +
            'Q: How can I contact customer support?\n' +
            `A: Reach us anytime via Telegram at ${settings?.telegram_support_username || '@ShoponexaMarketplaceSuport'} or email ${settings?.contact_email && settings.contact_email !== 'support@shopnexa.global' ? settings.contact_email : 'shopnexamarketplace@gmail.com'}.`,
    },
  };

  const entry = POLICY_MAP[policyKey] || POLICY_MAP.about_story;

  return (
    <div className="max-w-3xl mx-auto px-4 py-14 space-y-6 text-zinc-800">
      <button
        type="button"
        onClick={() => navigate({ page: 'home' })}
        className="text-xs font-semibold text-zinc-600 hover:text-[#001A73] transition-colors"
      >
        ← {tr(language, 'Back to Homepage', 'হোমপেজে ফিরে যান')}
      </button>
      <div className="border border-zinc-200 p-8 bg-white space-y-4 shadow-xl">
        <p className="text-xs font-semibold tracking-[0.18em] text-[#00249C]">
          <BrandWordmark surface="light" text={tr(language, 'SHOPNEXA MERIDIAN STORE POLICY', 'SHOPNEXA MERIDIAN STORE নীতিমালা')} />
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900">
          <BrandWordmark surface="light" text={entry.title} />
        </h1>
        <p className="text-sm sm:text-[15px] text-zinc-700 leading-relaxed whitespace-pre-line">
          <BrandWordmark surface="light" text={entry.body} />
        </p>
      </div>
    </div>
  );
}
