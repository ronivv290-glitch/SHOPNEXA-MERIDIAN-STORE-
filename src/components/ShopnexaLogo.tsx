import React from 'react';

interface ShopnexaLogoProps {
  size?: 'header' | 'splash';
}

export function ShopnexaLogo({ size = 'header' }: ShopnexaLogoProps) {
  const isSplash = size === 'splash';

  return (
    <span
      className={`inline-flex items-center select-none shrink-0 ${
        isSplash ? 'gap-3 sm:gap-4' : 'gap-1.5 sm:gap-2'
      }`}
      aria-label="SHOPNEXA MERIDIAN STORE"
    >
      <img
        src="/shopnexa-bag-icon.png"
        alt="SHOPNEXA MERIDIAN STORE Shopping Bag Logo"
        className={
          isSplash
            ? 'h-16 w-16 sm:h-24 sm:w-24 object-contain shrink-0 mix-blend-multiply'
            : 'h-9 w-9 sm:h-12 sm:w-12 object-contain shrink-0 mix-blend-multiply'
        }
      />

      <span className="flex flex-col items-center justify-center leading-none shrink-0">
        <span
          className={`font-display font-extrabold tracking-[-0.025em] leading-[0.88] whitespace-nowrap ${
            isSplash ? 'text-[34px] sm:text-[52px]' : 'text-[16px] sm:text-[23px] lg:text-[25px]'
          }`}
        >
          <span className="text-[#002BB8]">SHOP</span>
          <span className="text-[#D80000]">NEXA</span>
        </span>

        <span
          className={`flex items-center justify-center w-full whitespace-nowrap ${
            isSplash ? 'gap-2 mt-1' : 'gap-1 sm:gap-1.5 mt-[1px]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`bg-[#00228F] rounded-full shrink-0 ${
              isSplash ? 'h-[3px] w-6 sm:w-8' : 'h-[2px] w-2 sm:w-3.5'
            }`}
          />
          <span
            className={`font-brand font-black uppercase text-[#00228F] leading-none tracking-[0.04em] sm:tracking-[0.05em] ${
              isSplash ? 'text-[22px] sm:text-[32px]' : 'text-[12px] sm:text-[16px] lg:text-[17.5px]'
            }`}
          >
            MERIDIAN STORE
          </span>
          <span
            aria-hidden="true"
            className={`bg-[#00228F] rounded-full shrink-0 ${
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
            fill="#00228F"
          />
          <path
            d="M36 13 C88 4, 158 4, 218 9 C158 7, 92 8, 36 13 Z"
            fill="#D80000"
          />
        </svg>
      </span>
    </span>
  );
}
