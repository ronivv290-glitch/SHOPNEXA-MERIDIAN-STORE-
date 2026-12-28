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
    <article className="group bg-[#002BA8] text-white rounded-2xl border border-white/18 hover:border-white/40 shadow-[0_6px_22px_rgba(9,16,32,0.24)] hover:shadow-[0_10px_28px_rgba(9,16,32,0.34)] transition-all duration-200 flex flex-col min-w-0">
      {/* Padded Rounded Product Image */}
      <div className="p-2.5 sm:p-3 pb-0">
        <div className="relative aspect-square bg-[#001F85] rounded-xl overflow-hidden border border-white/12">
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

          {/* Top-left Discount & New Badges */}
          {(hasDiscount || product.is_new_arrival) && (
            <div className="absolute top-2 left-2 flex flex-col items-start gap-1 pointer-events-none">
              {hasDiscount && (
                <span className="inline-flex items-center justify-center rounded-full bg-[#E60000] text-white text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 leading-tight tabular-nums shadow-sm">
                  -{discountPercentLabel}%
                </span>
              )}
              {product.is_new_arrival && (
                <span className="inline-flex items-center justify-center rounded-full bg-emerald-500 text-white text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 leading-tight uppercase shadow-sm">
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
            className={`absolute top-2 right-2 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center bg-[#001F85]/85 backdrop-blur-sm shadow-md border border-white/25 transition-colors ${
              isWishlisted ? 'text-[#FF3B3B]' : 'text-white hover:text-[#FF2A2A]'
            }`}
          >
            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#FF3B3B]' : ''}`} strokeWidth={1.9} />
          </button>

          {product.status === 'out_of_stock' && (
            <div className="absolute bottom-0 inset-x-0 bg-[#001F85]/90 text-white text-[11px] font-semibold py-1.5 px-2 text-center">
              {tr(language, 'Out of Stock', 'স্টক শেষ')}
            </div>
          )}
        </div>
      </div>

      {/* Content & Pricing */}
      <div className="p-3 sm:p-4 pt-3 flex-1 flex flex-col justify-between gap-3 min-w-0">
        <div className="space-y-1.5 min-w-0">
          <p className={`text-[11px] sm:text-xs font-medium text-[#CFD9EC] truncate ${language === 'bn' ? 'tracking-normal' : 'tracking-[0.06em] uppercase'}`}>
            {kickerLabel}
          </p>

          <h3 className="text-[14px] sm:text-[15.5px] font-bold text-white leading-[1.45] line-clamp-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate({ page: 'product', productId: product.id })}
              className="text-left hover:text-[#E4EAF5] transition-colors w-full break-words"
            >
              {localized.name}
            </button>
          </h3>

          <div className="pt-1 space-y-0.5">
            {hasDiscount && (
              <p className="text-xs sm:text-sm text-[#B0BED6] line-through tabular-nums leading-tight">
                {formatPrice(comparePrice, product.currency || 'USD')}
              </p>
            )}
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-[16px] sm:text-lg font-extrabold text-white tabular-nums leading-tight">
                {formatPrice(currentPrice, product.currency || 'USD')}
              </span>
              {(product.currency || 'USD') === 'BDT' && currency !== 'BDT' && (language === 'bn' || detectedCountry === 'Bangladesh') && (
                <span className="text-[11px] sm:text-xs font-mono tabular-nums text-[#E4EAF5]">
                  (৳{Math.round(currentPrice).toLocaleString()})
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Full-width White Primary CTA matching Trusted Partner ad button */}
        <button
          type="button"
          onClick={() => navigate({ page: 'product', productId: product.id })}
          className={`w-full py-2.5 sm:py-3 px-3 rounded-xl bg-white hover:bg-[#EEF2FB] active:scale-[0.99] text-[#001D7A] text-xs sm:text-[13px] font-bold transition-all whitespace-nowrap text-center shadow-sm ${language === 'bn' ? 'tracking-normal' : 'uppercase tracking-wider'}`}
        >
          {tr(language, 'SELECT OPTIONS', 'অপশন দেখুন')}
        </button>
      </div>
    </article>
  );
});
