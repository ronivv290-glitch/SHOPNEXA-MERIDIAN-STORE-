import React from 'react';

interface ShopnexaLogoProps {
  size?: 'header' | 'splash';
  surface?: 'dark' | 'light';
}

export function ShopnexaLogo({ size = 'header', surface = 'dark' }: ShopnexaLogoProps) {
  const isSplash = size === 'splash';
  const isDark = surface === 'dark';

  return (
    <span
      className={`inline-flex items-center select-none shrink-0 ${
        isSplash ? 'gap-3 sm:gap-4' : 'gap-1.5 sm:gap-2.5'
      }`}
      aria-label="SHOPNEXA MERIDIAN STORE"
    >
      <span
        className={`inline-flex items-center justify-center shrink-0 ${
          isDark
            ? 'bg-[#C4D0E5] border border-white/30 rounded-2xl p-2 shadow-xl shadow-black/40'
            : ''
        }`}
      >
        <img
          src="/shopnexa-bag-icon.png"
          alt="SHOPNEXA MERIDIAN STORE Shopping Bag Logo"
          className={
            isSplash
              ? `h-16 w-16 sm:h-24 sm:w-24 object-contain shrink-0 ${
                  isDark ? 'mix-blend-multiply brightness-[0.95] contrast-[1.06]' : ''
                }`
              : `h-7 w-7 sm:h-9 sm:w-9 object-contain shrink-0 ${
                  isDark ? 'mix-blend-multiply brightness-[0.95] contrast-[1.06]' : ''
                }`
          }
        />
      </span>

      <span className="flex flex-col items-center justify-center leading-none shrink-0">
        <span
          className={`font-display font-extrabold tracking-[-0.025em] leading-[0.88] whitespace-nowrap ${
            isSplash ? 'text-[34px] sm:text-[52px]' : 'text-[16px] sm:text-[23px] lg:text-[25px]'
          }`}
        >
          <span className={isDark ? 'text-white' : 'text-[#132441]'}>SHOP</span>
          <span className={isDark ? 'text-[#FFD230]' : 'text-[#CA8A04]'}>NEXA</span>
        </span>

        <span
          className={`flex items-center justify-center w-full whitespace-nowrap ${
            isSplash ? 'gap-2 mt-1' : 'gap-1 sm:gap-1.5 mt-[2px]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`${isDark ? 'bg-white/90' : 'bg-[#132441]'} rounded-full shrink-0 ${
              isSplash ? 'h-[3px] w-6 sm:w-8' : 'h-[2px] w-2 sm:w-3.5'
            }`}
          />
          <span
            className={`font-brand font-black uppercase ${isDark ? 'text-white' : 'text-[#132441]'} leading-none tracking-[0.04em] sm:tracking-[0.05em] ${
              isSplash ? 'text-[22px] sm:text-[32px]' : 'text-[12px] sm:text-[16px] lg:text-[17.5px]'
            }`}
          >
            MERIDIAN STORE
          </span>
          <span
            aria-hidden="true"
            className={`${isDark ? 'bg-white/90' : 'bg-[#132441]'} rounded-full shrink-0 ${
              isSplash ? 'h-[3px] w-6 sm:w-8' : 'h-[2px] w-2 sm:w-3.5'
            }`}
          />
        </span>

        <svg
          viewBox="0 0 220 14"
          className={`w-full overflow-visible ${isSplash ? 'h-[10px] sm:h-[13px] mt-1.5' : 'h-[5px] sm:h-[6px] mt-[2px]'}`}
          aria-hidden="true"
        >
          <path
            d="M2 12 C62 1, 152 0, 210 6 C150 3, 66 5, 2 12 Z"
            fill={isDark ? '#FFFFFF' : '#132441'}
          />
          <path
            d="M36 13 C88 4, 158 4, 218 9 C158 7, 92 8, 36 13 Z"
            fill={isDark ? '#FFD230' : '#CA8A04'}
          />
        </svg>
      </span>
    </span>
  );
}
