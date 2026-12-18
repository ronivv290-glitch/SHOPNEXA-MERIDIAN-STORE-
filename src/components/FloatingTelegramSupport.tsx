import React, { useState } from 'react';
import { Send, X, ExternalLink } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateSiteDefault } from '../i18n.ts';
import { BrandWordmark } from './BrandWordmark.tsx';

export function FloatingTelegramSupport() {
  const { settings, language } = useStore();
  const [open, setOpen] = useState(false);

  const supportUrl = settings?.telegram_support_url || 'https://t.me/ShoponexaMarketplaceSuport';
  const supportUser = settings?.telegram_support_username || '@ShoponexaMarketplaceSuport';
  const instructions = translateSiteDefault(
    settings?.telegram_support_instructions,
    'Message @ShoponexaMarketplaceSuport on Telegram with your Order ID or product question for priority assistance.',
    'অর্ডার আইডি বা পণ্য বিষয়ক যেকোনো প্রশ্নে দ্রুত সহায়তার জন্য টেলিগ্রামে @ShoponexaMarketplaceSuport-এ মেসেজ করুন।',
    language
  );

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-3.5 lg:right-5 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="w-72 sm:w-80 bg-white text-zinc-900 border border-zinc-200 rounded-2xl shadow-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#11245C]">
                <BrandWordmark text={tr(language, 'SHOPNEXA MERIDIAN STORE Customer Support', 'SHOPNEXA MERIDIAN STORE কাস্টমার সাপোর্ট')} />
              </p>
              <p className="text-xs font-mono text-zinc-600 mt-0.5">{supportUser}</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={tr(language, 'Close support card', 'সাপোর্ট কার্ড বন্ধ করুন')}
              className="text-zinc-500 hover:text-zinc-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-zinc-600 leading-relaxed">{instructions}</p>
          <a
            href={supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 px-4 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{tr(language, 'Open Telegram Support', 'টেলিগ্রাম সাপোর্ট খুলুন')}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={tr(language, 'Telegram Customer Support', 'টেলিগ্রাম কাস্টমার সাপোর্ট')}
          className="h-12 w-12 sm:w-auto sm:h-11 sm:px-4 rounded-full bg-[#11245C] hover:bg-[#0B1A44] text-white shadow-lg shadow-[#11245C]/30 flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
        >
          <Send className="w-5 h-5 sm:w-4 sm:h-4 text-white" />
          <span className="hidden sm:inline">{tr(language, 'Telegram Support', 'টেলিগ্রাম সাপোর্ট')}</span>
        </button>
      </div>
    </div>
  );
}
