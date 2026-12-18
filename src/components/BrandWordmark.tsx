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
  surface = 'light',
  variant = 'inline',
}: BrandWordmarkProps) {
  if (!text) return null;

  const parts = text.split(/(Shopnexa\s+Meridian\s+Store|SHOPNEXA\s+ROBI\s+HUB|SHOPNEXA)/gi);
  const weightClass =
    variant === 'header'
      ? 'font-brand font-black uppercase tracking-[0.01em] leading-none'
      : 'font-extrabold uppercase tracking-[0.01em]';

  const redClass = surface === 'dark' ? 'text-[#FB3768]' : 'text-[#D80000]';
  const blueClass = surface === 'dark' ? 'text-[#60A5FA]' : 'text-[#002BB8]';

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (/^(?:Shopnexa\s+Meridian\s+Store|SHOPNEXA\s+ROBI\s+HUB)$/i.test(part)) {
          return (
            <span key={idx} className={weightClass}>
              <span className={blueClass}>SHOP</span>
              <span className={redClass}>NEXA</span>
              <span className={blueClass}> MERIDIAN STORE</span>
            </span>
          );
        }

        if (/^SHOPNEXA$/i.test(part)) {
          return (
            <span key={idx} className={weightClass}>
              <span className={blueClass}>SHOP</span>
              <span className={redClass}>NEXA</span>
            </span>
          );
        }

        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}
