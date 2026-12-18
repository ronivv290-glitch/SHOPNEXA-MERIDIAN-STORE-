import React from 'react';
import { Heart } from 'lucide-react';
import type { Product } from '../types.ts';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateCategory } from '../i18n.ts';
import { SmartImage } from './SmartImage.tsx';
import { calculateExactDiscount, formatDiscountPercent } from '../utils/pricing.ts';
import { getLocalizedProductContent } from '../utils/productText.ts';

interface ProductCardProps {
  product: Product;
}

export const ProductCard = React.memo(function ProductCard({ product }: ProductCardProps) {
  const {
    formatPrice,
    navigate,
    wishlistIds,
    toggleWishlist,
    language,
    currency,
    detectedCountry,
  } = useStore();
  const localized = getLocalizedProductContent(product, language);
  const isWishlisted = wishlistIds.includes(product.id);
  const discountInfo = calculateExactDiscount(product.original_price, product.selling_price, product.sale_price);
  const currentPrice = discountInfo.activePrice;
  const comparePrice = discountInfo.comparePrice;
  const hasDiscount = discountInfo.hasDiscount;
  const discountPercentLabel = formatDiscountPercent(discountInfo.discountPercent);

  const kickerLabel =
    localized.collection_tag?.trim() ||
    (product.category_name ? translateCategory(product.category_name, language) : '') ||
    product.brand?.trim() ||
    'SHOPNEXA MERIDIAN STORE';

  return (
    <article className="group bg-white text-zinc-900 rounded-2xl border border-zinc-200 hover:border-[#11245C]/35 shadow-[0_1px_3px_rgba(17,36,92,0.04)] hover:shadow-md transition-all duration-200 flex flex-col min-w-0">
      {/* Padded Rounded Product Image */}
      <div className="p-2.5 sm:p-3 pb-0">
        <div className="relative aspect-square bg-[#F5F7FA] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => navigate({ page: 'product', productId: product.id })}
            className="w-full h-full block text-left"
          >
            <SmartImage
              src={product.images[0]}
              alt={localized.name}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
          </button>

          {/* Top-left Discount & New Badges matching reference card */}
          {(hasDiscount || product.is_new_arrival) && (
            <div className="absolute top-2 left-2 flex flex-col items-start gap-1 pointer-events-none">
              {hasDiscount && (
                <span className="inline-flex items-center justify-center rounded-full bg-[#11245C] text-white text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 leading-tight tabular-nums shadow-sm">
                  -{discountPercentLabel}%
                </span>
              )}
              {product.is_new_arrival && (
                <span className="inline-flex items-center justify-center rounded-full bg-[#22C55E] text-white text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 leading-tight uppercase shadow-sm">
                  {tr(language, 'NEW', 'নতুন')}
                </span>
              )}
            </div>
          )}

          {/* Top-right Circular Wishlist Heart */}
          <button
            type="button"
            onClick={() => void toggleWishlist(product.id)}
            aria-label={
              isWishlisted
                ? tr(language, 'Remove from wishlist', 'পছন্দের তালিকা থেকে সরান')
                : tr(language, 'Save to wishlist', 'পছন্দের তালিকায় রাখুন')
            }
            className={`absolute top-2 right-2 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center bg-white shadow-md border border-zinc-100 transition-colors ${
              isWishlisted ? 'text-[#E11D48]' : 'text-zinc-700 hover:text-[#11245C]'
            }`}
          >
            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#E11D48]' : ''}`} strokeWidth={1.9} />
          </button>

          {product.status === 'out_of_stock' && (
            <div className="absolute bottom-0 inset-x-0 bg-zinc-900/80 text-white text-[11px] font-semibold py-1.5 px-2 text-center">
              {tr(language, 'Out of Stock', 'স্টক শেষ')}
            </div>
          )}
        </div>
      </div>

      {/* Content & Pricing */}
      <div className="p-2.5 sm:p-4 pt-3 flex-1 flex flex-col justify-between gap-3 min-w-0">
        <div className="space-y-1.5 min-w-0">
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.06em] uppercase text-zinc-500 truncate">
            {kickerLabel}
          </p>

          <h3 className="text-[13px] sm:text-[15px] font-semibold text-zinc-900 leading-snug line-clamp-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate({ page: 'product', productId: product.id })}
              className="text-left hover:text-[#11245C] transition-colors w-full break-words"
            >
              {localized.name}
            </button>
          </h3>

          <div className="pt-1 space-y-0.5">
            {hasDiscount && (
              <p className="text-xs sm:text-sm text-zinc-400 line-through tabular-nums leading-tight">
                {formatPrice(comparePrice, product.currency || 'USD')}
              </p>
            )}
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-[15px] sm:text-lg font-extrabold text-zinc-950 tabular-nums leading-tight">
                {formatPrice(currentPrice, product.currency || 'USD')}
              </span>
              {(product.currency || 'USD') === 'BDT' && currency !== 'BDT' && (language === 'bn' || detectedCountry === 'Bangladesh') && (
                <span className="text-[10px] sm:text-xs font-mono tabular-nums text-zinc-500">
                  (৳{Math.round(currentPrice).toLocaleString()})
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Full-width Navy Action CTA — always opens Product Details first */}
        <button
          type="button"
          onClick={() => navigate({ page: 'product', productId: product.id })}
          className="w-full py-2.5 sm:py-3 px-3 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] active:scale-[0.99] text-white text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap text-center"
        >
          {tr(language, 'SELECT OPTIONS', 'অপশন দেখুন')}
        </button>
      </div>
    </article>
  );
});
