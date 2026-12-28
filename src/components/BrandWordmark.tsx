import React from 'react';

interface BrandWordmarkProps {
  text: string;
  className?: string;
  surface?: 'dark' | 'light' | 'gold';
  variant?: 'inline' | 'header';
}

export function BrandWordmark({
  text,
  className = '',
  surface = 'dark',
  variant = 'inline',
}: BrandWordmarkProps) {
  if (!text) return null;

  const parts = text.split(/(Shopnexa\s+Meridian\s+Store|SHOPNEXA\s+ROBI\s+HUB|SHOPNEXA)/gi);
  const weightClass =
    variant === 'header'
      ? 'font-brand font-black uppercase tracking-[0.01em] leading-none'
      : 'font-extrabold uppercase tracking-[0.01em]';

  const isLight = surface === 'light';
  const nexaClass = isLight ? 'text-[#CA8A04]' : 'text-[#FFD230]';
  const restClass = isLight ? 'text-[#132441]' : 'text-white';

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (/^(?:Shopnexa\s+Meridian\s+Store|SHOPNEXA\s+ROBI\s+HUB)$/i.test(part)) {
          return (
            <span key={idx} className={weightClass}>
              <span className={restClass}>SHOP</span>
              <span className={nexaClass}>NEXA</span>
              <span className={restClass}> MERIDIAN STORE</span>
            </span>
          );
        }

        if (/^SHOPNEXA$/i.test(part)) {
          return (
            <span key={idx} className={weightClass}>
              <span className={restClass}>SHOP</span>
              <span className={nexaClass}>NEXA</span>
            </span>
          );
        }

        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}
