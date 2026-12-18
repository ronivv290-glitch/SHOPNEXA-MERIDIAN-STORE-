export interface DiscountCalculation {
  activePrice: number;
  comparePrice: number;
  discountAmount: number;
  discountPercent: number;
  hasDiscount: boolean;
}

export function roundDiscountPercent(rawPercent: number): number {
  if (!Number.isFinite(rawPercent) || rawPercent <= 0) return 0;
  const clamped = Math.min(100, Math.max(0, rawPercent));
  const rounded = Math.round(clamped * 100) / 100;
  return rounded > 0 ? rounded : 0;
}

export function calculateExactDiscount(
  originalPrice: number,
  sellingPrice: number,
  salePrice: number,
  overrideActivePrice?: number
): DiscountCalculation {
  const safeOriginal = Number.isFinite(originalPrice) && originalPrice > 0 ? originalPrice : 0;
  const safeSelling = Number.isFinite(sellingPrice) && sellingPrice > 0 ? sellingPrice : 0;
  const safeSale = Number.isFinite(salePrice) && salePrice > 0 ? salePrice : 0;

  const baseActive = safeSale > 0 ? safeSale : safeSelling;
  const activePrice =
    overrideActivePrice !== undefined && Number.isFinite(overrideActivePrice) && overrideActivePrice > 0
      ? overrideActivePrice
      : baseActive;

  let comparePrice = 0;
  if (safeOriginal > activePrice && activePrice > 0) {
    comparePrice = safeOriginal;
  } else if (safeSale > 0 && safeSelling > activePrice && activePrice > 0) {
    comparePrice = safeSelling;
  }

  const discountAmount =
    comparePrice > activePrice && activePrice > 0
      ? Math.max(0, Number((comparePrice - activePrice).toFixed(2)))
      : 0;

  const discountPercent =
    discountAmount > 0 && comparePrice > 0
      ? roundDiscountPercent((discountAmount / comparePrice) * 100)
      : 0;

  return {
    activePrice,
    comparePrice,
    discountAmount,
    discountPercent,
    hasDiscount: discountAmount > 0 && discountPercent > 0,
  };
}

export function formatDiscountPercent(percent: number): string {
  if (!Number.isFinite(percent) || percent <= 0) return '0';
  const rounded = roundDiscountPercent(percent);
  return Number.isInteger(rounded) ? String(rounded) : String(Number(rounded.toFixed(2)));
}
