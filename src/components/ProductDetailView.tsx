import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Heart,
  ZoomIn,
  ExternalLink,
  ShoppingBag,
  Star,
  Truck,
  RotateCcw,
  Package,
  ShieldCheck,
  Check,
  Upload,
  Link2,
  Store,
  Home,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import type { Product, ProductBnTranslation, Review } from '../types.ts';
import { SmartImage } from './SmartImage.tsx';
import { ProductCard } from './ProductCard.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';
import { t, tr, translateApiMessage, translateCategory, translateColorName, translateCountry, translateEstimatedDelivery } from '../i18n.ts';
import { copyTextToClipboard, getProductDirectUrl } from '../utils/productUrl.ts';
import { calculateExactDiscount, formatDiscountPercent } from '../utils/pricing.ts';
import { getLocalizedProductContent, needsProductLangFetch } from '../utils/productText.ts';

export function ProductDetailView({ productId }: { productId: number }) {
  const {
    products,
    formatPrice,
    navigate,
    addToCart,
    wishlistIds,
    toggleWishlist,
    user,
    authToken,
    language,
    currency,
    detectedCountry,
    settings,
    showToast,
    mergeProductTranslations,
  } = useStore();

  const [fallbackProduct, setFallbackProduct] = useState<Product | null>(null);
  const [loadingFallback, setLoadingFallback] = useState(false);
  const [translatingLang, setTranslatingLang] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const productFromStore = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  );
  const product = productFromStore || (fallbackProduct?.id === productId ? fallbackProduct : null);
  const localized = useMemo(
    () => (product ? getLocalizedProductContent(product, language) : null),
    [product, language]
  );

  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [selectedColorId, setSelectedColorId] = useState<number | null>(null);
  const [selectedSizeId, setSelectedSizeId] = useState<number | null>(null);
  const [selectedVariationId, setSelectedVariationId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);

  const [productReviews, setProductReviews] = useState<Review[]>([]);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [questionText, setQuestionText] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (productFromStore) {
      setFallbackProduct(null);
      setLoadingFallback(false);
      return;
    }
    let cancelled = false;
    setLoadingFallback(true);
    fetch(`/api/products/${productId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) {
          setFallbackProduct(data && typeof data.id === 'number' ? (data as Product) : null);
        }
      })
      .catch(() => {
        if (!cancelled) setFallbackProduct(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingFallback(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId, productFromStore]);

  useEffect(() => {
    if (!product || !localized) return;
    const pageTitle = `${localized.name} | SHOPNEXA MERIDIAN STORE`;
    document.title = pageTitle;
    const descText =
      (localized.short_description || localized.full_description || '').replace(/\s+/g, ' ').trim().slice(0, 160) ||
      'Shop curated products on SHOPNEXA MERIDIAN STORE.';
    const setMeta = (selector: string, value: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', value);
    };
    setMeta('meta[name="description"]', descText);
    setMeta('meta[property="og:title"]', pageTitle);
    setMeta('meta[property="og:description"]', descText);
    setMeta('meta[name="twitter:title"]', pageTitle);
    setMeta('meta[name="twitter:description"]', descText);
  }, [product, localized]);

  useEffect(() => {
    const needsFetch = Boolean(product && needsProductLangFetch(product, language));
    if (!product || !needsFetch) {
      setTranslatingLang(false);
      return;
    }
    let cancelled = false;
    setTranslatingLang(true);
    fetch(`/api/products/${product.id}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: language }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const trData = (data?.translation || data?.bn_translation) as ProductBnTranslation | undefined;
        if (trData) {
          setFallbackProduct((prev) =>
            prev && prev.id === product.id
              ? {
                  ...prev,
                  bn_translation: language === 'bn' ? trData : prev.bn_translation,
                  translations: { ...(prev.translations || {}), [language]: trData },
                }
              : prev
          );
          mergeProductTranslations(language, { [product.id]: trData });
        }
      })
      .catch(() => {
        // graceful fallback to source copy
      })
      .finally(() => {
        if (!cancelled) setTranslatingLang(false);
      });
    return () => {
      cancelled = true;
    };
  }, [language, product, mergeProductTranslations]);

  useEffect(() => {
    if (!product) return;
    const hasExplicitColor = product.colors.some((c) => c.stock > 0);
    const hasExplicitSize = product.sizes.some((s) => s.stock > 0);
    const hasExplicitVar = product.variations.some((v) => v.stock > 0);
    setSelectedImageIdx(0);
    setSelectedColorId(
      product.colors.find((c) => c.is_available && (!hasExplicitColor || c.stock > 0))?.id ?? product.colors[0]?.id ?? null
    );
    setSelectedSizeId(
      product.sizes.find((s) => s.is_available && (!hasExplicitSize || s.stock > 0))?.id ?? product.sizes[0]?.id ?? null
    );
    setSelectedVariationId(
      product.variations.find((v) => v.is_available && (!hasExplicitVar || v.stock > 0))?.id ?? product.variations[0]?.id ?? null
    );
    setQuantity(1);
    setReviewAuthor(user?.name || '');

    fetch(`/api/reviews/${product.id}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setProductReviews(data))
      .catch(() => setProductReviews([]));
  }, [product, user]);

  const selectedColor = useMemo(
    () => product?.colors.find((c) => c.id === selectedColorId) || null,
    [product, selectedColorId]
  );
  const selectedSize = useMemo(
    () => product?.sizes.find((s) => s.id === selectedSizeId) || null,
    [product, selectedSizeId]
  );
  const selectedVariation = useMemo(
    () => product?.variations.find((v) => v.id === selectedVariationId) || null,
    [product, selectedVariationId]
  );

  const galleryImages = useMemo(() => {
    if (!product) return [''];
    const colorImgs = selectedColor?.images?.length ? selectedColor.images : [];
    const varImg = selectedVariation?.image_url ? [selectedVariation.image_url] : [];
    const combined = Array.from(new Set([...varImg, ...colorImgs, ...product.images])).filter(Boolean);
    return combined.length > 0 ? combined : [''];
  }, [product, selectedColor, selectedVariation]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const others = products.filter((p) => p.id !== product.id);
    const sameCategory = others.filter((p) => p.category_id === product.category_id);
    const sameTypeOtherCat = others.filter(
      (p) => p.category_id !== product.category_id && p.product_type === product.product_type
    );
    const remaining = others.filter(
      (p) => p.category_id !== product.category_id && p.product_type !== product.product_type
    );
    return [...sameCategory, ...sameTypeOtherCat, ...remaining].slice(0, 8);
  }, [products, product]);

  if (!product) {
    if (loadingFallback) {
      return (
        <div className="max-w-7xl mx-auto px-4 py-20 text-center space-y-3 text-zinc-700">
          <p className="text-sm font-semibold text-[#11245C]">
            {tr(language, 'Loading product...', 'পণ্যটি লোড হচ্ছে...')}
          </p>
        </div>
      );
    }
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center space-y-4 text-zinc-800">
        <p className="text-lg font-semibold text-zinc-900">{tr(language, 'Product not found', 'পণ্যটি পাওয়া যায়নি')}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate({ page: 'shop', filter: 'all' })}
              className="px-5 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-bold transition-colors"
            >
              <BrandWordmark
                surface="gold"
                text={tr(language, 'Browse All SHOPNEXA MERIDIAN STORE Products', 'SHOPNEXA MERIDIAN STORE-এর সব পণ্য দেখুন')}
              />
            </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="px-5 py-2.5 border border-zinc-300 hover:border-[#11245C] text-zinc-700 text-xs font-semibold transition-colors"
          >
            {tr(language, 'Go to Homepage', 'হোমপেজে যান')}
          </button>
        </div>
      </div>
    );
  }

  const activeImage = galleryImages[selectedImageIdx] || galleryImages[0];

  const baseActivePrice = product.sale_price > 0 ? product.sale_price : product.selling_price;
  const activePrice =
    (selectedVariation && selectedVariation.price > 0 ? selectedVariation.price : 0) ||
    (selectedSize && selectedSize.price_override && selectedSize.price_override > 0 ? selectedSize.price_override : 0) ||
    (selectedColor && selectedColor.price_override && selectedColor.price_override > 0 ? selectedColor.price_override : 0) ||
    baseActivePrice;

  const discountInfo = calculateExactDiscount(
    product.original_price,
    product.selling_price,
    product.sale_price,
    activePrice
  );

  const activeSku = selectedVariation?.sku || selectedColor?.sku || product.sku;

  const hasExplicitColorStock = product.colors.some((c) => c.stock > 0);
  const hasExplicitSizeStock = product.sizes.some((s) => s.stock > 0);
  const hasExplicitVarStock = product.variations.some((v) => v.stock > 0);

  const explicitStockLimits = [
    selectedVariation && hasExplicitVarStock ? selectedVariation.stock : null,
    selectedColor && hasExplicitColorStock ? selectedColor.stock : null,
    selectedSize && hasExplicitSizeStock ? selectedSize.stock : null,
  ].filter((val): val is number => val !== null);

  const availableStock =
    explicitStockLimits.length > 0 ? Math.min(...explicitStockLimits) : product.total_stock;

  const isWishlisted = wishlistIds.includes(product.id);
  const directProductUrl = getProductDirectUrl(product.id);

  const handleCopyProductLink = async () => {
    const ok = await copyTextToClipboard(directProductUrl);
    if (ok) {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
      showToast(tr(language, 'Direct product link copied!', 'পণ্যটির সরাসরি লিংক কপি হয়েছে!'), 'success');
    } else {
      showToast(directProductUrl, 'info');
    }
  };

  const safeAffiliateUrl =
    product.product_type === 'affiliate' &&
    typeof product.affiliate_url === 'string' &&
    /^https?:\/\/.+/i.test(product.affiliate_url.trim())
      ? product.affiliate_url.trim()
      : '';

  const handleTrackAffiliateClick = () => {
    try {
      void fetch('/api/affiliate/track', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          product_id: product.id,
          selected_color: selectedColor?.name || '',
          selected_size: selectedSize?.label || '',
          selected_model: selectedVariation?.model_name || selectedVariation?.variant_name || '',
        }),
      });
    } catch {
      // ignore non-blocking tracking failure
    }
  };

  const handleReviewImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !authToken) {
      if (!authToken) {
        showToast(tr(language, 'Sign in to upload review photos.', 'রিভিউতে ছবি যোগ করতে অনুগ্রহ করে লগইন করুন।'), 'info');
      }
      return;
    }
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
      body: form,
    });
    if (res.ok) {
      const data = await res.json();
      setReviewImages((prev) => [...prev, data.url]);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent, isQuestion = false) => {
    e.preventDefault();
    if (!reviewAuthor.trim()) {
      showToast(tr(language, 'Please enter your name.', 'অনুগ্রহ করে আপনার নাম লিখুন।'), 'error');
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          product_id: product.id,
          author_name: reviewAuthor.trim(),
          rating: isQuestion ? 0 : reviewRating,
          title: isQuestion ? tr(language, 'Product Question', 'পণ্য বিষয়ক প্রশ্ন') : reviewTitle.trim(),
          comment: isQuestion ? '' : reviewComment.trim(),
          question: isQuestion ? questionText.trim() : '',
          images: reviewImages,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setProductReviews((prev) => [data, ...prev]);
        setReviewTitle('');
        setReviewComment('');
        setQuestionText('');
        setReviewImages([]);
        showToast(
          isQuestion ? tr(language, 'Question posted', 'আপনার প্রশ্ন জমা হয়েছে') : tr(language, 'Review published', 'রিভিউ প্রকাশিত হয়েছে'),
          'success'
        );
      } else {
        showToast(translateApiMessage(data.error, language) || tr(language, 'Could not submit', 'জমা দেওয়া যায়নি'), 'error');
      }
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 text-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => navigate({ page: 'shop', filter: 'all' })}
            className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#11245C]/45 bg-white hover:border-[#11245C] hover:bg-zinc-100 text-xs font-semibold text-[#11245C] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <Store className="w-3.5 h-3.5" />
            <span>
              <BrandWordmark surface="light" text={tr(language, 'View All SHOPNEXA MERIDIAN STORE Products', 'SHOPNEXA MERIDIAN STORE-এর সব পণ্য দেখুন')} />
            </span>
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-zinc-200 bg-[#F5F7FA] hover:border-[#11245C] text-xs font-semibold text-zinc-600 hover:text-zinc-900 transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>{tr(language, 'Homepage', 'হোমপেজ')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyProductLink()}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 border text-xs font-semibold transition-colors ${
            linkCopied
              ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
              : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#11245C] hover:text-[#0B1A44]'
          }`}
        >
          {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
          <span>
            {linkCopied
              ? tr(language, 'Product Link Copied!', 'পণ্য লিংক কপি হয়েছে!')
              : tr(language, 'Copy Direct Product Link', 'পণ্যের সরাসরি লিংক কপি')}
          </span>
        </button>
      </div>

      {/* Main Contiguous Purchase Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left: White Product Showcase Box + Thumbnails + Video */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative aspect-[4/3] bg-white border border-zinc-200 overflow-hidden group shadow-xl shadow-zinc-900/5">
            <SmartImage src={activeImage} alt={localized?.name || product.name} className="w-full h-full object-cover" />
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label={tr(language, 'Zoom image', 'ছবি বড় করে দেখুন')}
              className="absolute bottom-4 right-4 px-3 py-2 bg-white/95 border border-zinc-300 text-zinc-950 text-xs font-medium flex items-center gap-1.5 hover:bg-[#11245C] hover:text-white transition-colors"
            >
              <ZoomIn className="w-4 h-4" />
              <span>{tr(language, 'Zoom', 'বড় করুন')}</span>
            </button>
          </div>

          {galleryImages.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {galleryImages.map((img, i) => (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  onClick={() => setSelectedImageIdx(i)}
                  className={`w-20 h-16 border bg-white overflow-hidden ${
                    selectedImageIdx === i ? 'border-[#11245C] ring-2 ring-[#11245C]' : 'border-zinc-300 opacity-75 hover:opacity-100'
                  }`}
                >
                  <SmartImage src={img} alt={`${localized?.name || product.name} ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {product.video_url && (
            <div className="border border-zinc-200 bg-white p-2">
              <video controls className="w-full max-h-80" src={product.video_url}>
                {tr(language, 'Product demonstration video', 'পণ্যের ভিডিও প্রদর্শনী')}
              </video>
            </div>
          )}
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-2 border-b border-zinc-200 pb-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
              {product.brand && (
                <>
                  <span className="font-semibold uppercase tracking-wider text-[#11245C]">
                    <BrandWordmark surface="light" text={product.brand} />
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="text-zinc-700">{translateCategory(product.category_name, language)}</span>
              {localized?.subcategory && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-zinc-600">{localized.subcategory}</span>
                </>
              )}
              {localized?.collection_tag && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#11245C] font-medium">{localized.collection_tag}</span>
                </>
              )}
              {product.product_code && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-zinc-600">{product.product_code}</span>
                </>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900 leading-tight">
              {localized?.name || product.name}
            </h1>

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-2 text-xs">
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < Math.round(product.rating_avg) ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'
                      }`}
                    />
                  ))}
                </div>
                <span className="font-mono tabular-nums text-zinc-600">
                  {product.review_count > 0
                    ? `${product.rating_avg.toFixed(1)} (${product.review_count} ${tr(language, 'reviews', 'রিভিউ')})`
                    : tr(language, 'No reviews yet', 'এখনো রিভিউ নেই')}
                </span>
              </div>

              <span className="text-xs font-semibold text-[#11245C]">
                {product.product_type === 'affiliate'
                  ? tr(language, 'Verified Partner Product', 'যাচাইকৃত পার্টনার পণ্য')
                  : <BrandWordmark surface="light" text={tr(language, 'SHOPNEXA MERIDIAN STORE Direct Vault', 'SHOPNEXA MERIDIAN STORE নিজস্ব পণ্য')} />}
              </span>
            </div>

            <div className="pt-3 flex flex-wrap items-baseline gap-3">
              <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-zinc-900">
                {formatPrice(activePrice, product.currency || 'USD')}
              </span>
              {(product.currency || 'USD') === 'BDT' && currency !== 'BDT' && (language === 'bn' || detectedCountry === 'Bangladesh') && (
                <span className="text-sm font-mono tabular-nums text-zinc-600">
                  (৳{Math.round(activePrice).toLocaleString()})
                </span>
              )}
              {discountInfo.hasDiscount && (
                <>
                  <span className="text-base font-mono tabular-nums text-zinc-500 line-through">
                    {formatPrice(discountInfo.comparePrice, product.currency || 'USD')}
                  </span>
                  <span className="text-xs font-semibold text-[#11245C]">
                    {tr(language, 'Save', 'ছাড়')} {formatDiscountPercent(discountInfo.discountPercent)}% ({formatPrice(discountInfo.discountAmount, product.currency || 'USD')})
                  </span>
                </>
              )}
            </div>

            {(activeSku || localized?.tax_info || product.shipping_cost > 0 || product.wholesale_price > 0) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 pt-1">
                {activeSku && (
                  <span className="font-mono">
                    {tr(language, 'SKU:', 'পণ্য কোড:')} {activeSku}
                  </span>
                )}
                {localized?.tax_info && (
                  <span>
                    {tr(language, 'Tax/VAT:', 'ট্যাক্স/ভ্যাট:')} {localized.tax_info}
                  </span>
                )}
                {product.shipping_cost > 0 && (
                  <span className="font-mono">
                    {tr(language, 'Shipping:', 'ডেলিভারি ফি:')} {formatPrice(product.shipping_cost, product.currency || 'USD')}
                  </span>
                )}
                {product.wholesale_price > 0 && (
                  <span className="font-mono">
                    {tr(language, 'Wholesale:', 'পাইকারি মূল্য:')} {formatPrice(product.wholesale_price, product.currency || 'USD')}
                  </span>
                )}
              </div>
            )}
          </div>

          {localized?.short_description && (
            <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-line">{localized.short_description}</p>
          )}

          {/* Colors Selection */}
          {product.colors.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900">
                  {tr(language, 'Color:', 'রঙ:')}{' '}
                  <span className="font-normal text-zinc-600">
                    {selectedColor
                      ? (() => {
                          const idx = product.colors.findIndex((c) => c.id === selectedColor.id);
                          const customColor = idx >= 0 ? localized?.color_names[idx] : '';
                          return customColor || translateColorName(selectedColor.name, language);
                        })()
                      : tr(language, 'Select', 'নির্বাচন করুন')}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-zinc-500">
                  {tr(language, 'Available Colors:', 'উপলব্ধ রঙ:')} {product.total_colors}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((c, cIdx) => {
                  const colorDisabled = !c.is_available || (hasExplicitColorStock && c.stock <= 0);
                  const displayColorName = localized?.color_names[cIdx] || translateColorName(c.name, language);
                  return (
                    <button
                      key={c.id ?? c.name}
                      type="button"
                      disabled={colorDisabled}
                      onClick={() => {
                        setSelectedColorId(c.id ?? null);
                        setSelectedImageIdx(0);
                      }}
                      className={`px-3 py-1.5 border text-xs flex items-center gap-2 transition-colors ${
                        selectedColorId === c.id
                          ? 'border-[#11245C] bg-[#11245C] text-white font-semibold'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#11245C]'
                      } ${colorDisabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <span className="w-3.5 h-3.5 border border-zinc-400" style={{ backgroundColor: c.hex_code }} />
                      <span>{displayColorName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sizes Selection */}
          {product.sizes.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900">
                  {tr(language, 'Size:', 'সাইজ:')}{' '}
                  <span className="font-normal text-zinc-600">{selectedSize?.label || tr(language, 'Select', 'নির্বাচন করুন')}</span>
                </span>
                <span className="font-mono tabular-nums text-zinc-500">
                  {tr(language, 'Available Sizes:', 'উপলব্ধ সাইজ:')} {product.total_sizes || product.sizes.length}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((s) => {
                  const sizeDisabled = !s.is_available || (hasExplicitSizeStock && s.stock <= 0);
                  return (
                    <button
                      key={s.id ?? s.label}
                      type="button"
                      disabled={sizeDisabled}
                      onClick={() => setSelectedSizeId(s.id ?? null)}
                      className={`px-3 py-1.5 border text-xs font-medium transition-colors ${
                        selectedSizeId === s.id
                          ? 'border-[#11245C] bg-[#11245C] text-white font-semibold'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#11245C]'
                      } ${sizeDisabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
              {selectedSize?.measurements && Object.values(selectedSize.measurements).some((v) => String(v || '').trim()) && (
                <p className="text-xs text-zinc-600 font-mono">
                  {tr(language, 'Measurements:', 'মাপ / পরিমাপ:')}{' '}
                  {Object.entries(selectedSize.measurements)
                    .filter(([, val]) => String(val || '').trim())
                    .map(([k, val]) => (Object.keys(selectedSize.measurements).length > 1 ? `${k}: ${val}` : String(val)))
                    .join(' · ')}
                </p>
              )}
            </div>
          )}

          {/* Models / Variations Selection */}
          {product.variations.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900">{tr(language, 'Model / Variation', 'মডেল / ভ্যারিয়েশন')}</span>
                <span className="font-mono tabular-nums text-zinc-500">
                  {tr(language, 'Valid Variations:', 'উপলব্ধ ভ্যারিয়েশন:')} {product.total_variations || product.variations.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {product.variations.map((v, vIdx) => {
                  const varDisabled = !v.is_available || (hasExplicitVarStock && v.stock <= 0);
                  const displayVarPrice = v.price > 0 ? v.price : activePrice;
                  const displayVarName = localized?.variation_names[vIdx] || v.variant_name || v.model_name;
                  return (
                    <button
                      key={v.id ?? v.sku ?? v.variant_name}
                      type="button"
                      disabled={varDisabled}
                      onClick={() => setSelectedVariationId(v.id ?? null)}
                      className={`p-3 border text-left text-xs flex items-center justify-between transition-colors ${
                        selectedVariationId === v.id
                          ? 'border-[#11245C] bg-white text-zinc-900'
                          : 'border-zinc-200 bg-white text-zinc-700 hover:border-[#11245C]/60'
                      } ${varDisabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <div>
                        <p className="font-semibold text-zinc-900">{displayVarName}</p>
                        <p className="text-zinc-500 mt-0.5">
                          {[v.model_number, v.style, v.material].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="font-semibold text-[#11245C]">{formatPrice(displayVarPrice, product.currency || 'USD')}</p>
                        <p className="text-[11px] text-zinc-500">
                          {hasExplicitVarStock
                            ? `${v.stock} ${tr(language, 'in stock', 'টি স্টকে')}`
                            : v.is_available
                            ? tr(language, 'Available', 'উপলব্ধ')
                            : tr(language, 'Unavailable', 'অনুপলব্ধ')}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity & Stock */}
          <div className="flex items-center justify-between border-y border-zinc-200 py-3 text-xs">
            {product.product_type === 'own' ? (
              <div className="flex items-center gap-3">
                <span className="font-semibold text-zinc-900">{tr(language, 'Quantity', 'পরিমাণ')}</span>
                <div className="flex items-center border border-zinc-300 bg-white">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="px-3 py-1.5 text-zinc-900 hover:bg-zinc-100"
                  >
                    -
                  </button>
                  <span className="px-4 font-mono tabular-nums font-semibold text-zinc-900">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(Math.max(1, availableStock), q + 1))}
                    className="px-3 py-1.5 text-zinc-900 hover:bg-zinc-100"
                  >
                    +
                  </button>
                </div>
              </div>
            ) : (
              <span className="font-medium text-zinc-600">
                {tr(language, 'Official Partner Fulfillment', 'অফিসিয়াল পার্টনার ডেলিভারি')}
              </span>
            )}

            <span
              className={`font-mono tabular-nums font-medium ${
                product.product_type === 'affiliate'
                  ? product.status === 'out_of_stock'
                    ? 'text-red-700'
                    : 'text-emerald-700'
                  : availableStock > 0
                  ? 'text-emerald-700'
                  : 'text-red-700'
              }`}
            >
              {product.product_type === 'affiliate'
                ? availableStock > 0
                  ? tr(language, `${availableStock} available`, `${availableStock}টি স্টকে আছে`)
                  : product.status === 'out_of_stock'
                  ? tr(language, 'Out of stock', 'স্টক শেষ')
                  : tr(language, 'Available at Partner Store', 'পার্টনার স্টোরে উপলব্ধ')
                : availableStock > 0
                ? tr(language, `${availableStock} available`, `${availableStock}টি স্টকে আছে`)
                : tr(language, 'Out of stock', 'স্টক শেষ')}
            </span>
          </div>

          {/* Primary Purchase Actions (Strictly Separated: Own vs Affiliate) */}
          {product.product_type === 'own' ? (
            <div className="space-y-3">
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={availableStock <= 0}
                  onClick={() =>
                    addToCart(product, {
                      colorId: selectedColorId,
                      sizeId: selectedSizeId,
                      variationId: selectedVariationId,
                      quantity,
                    })
                  }
                  className="flex-1 py-3.5 px-5 rounded-xl bg-white hover:bg-[#11245C] border-2 border-[#11245C] disabled:bg-zinc-100 disabled:text-zinc-400 disabled:border-zinc-200 text-[#11245C] hover:text-white text-xs font-semibold tracking-wide flex items-center justify-center gap-2 transition-colors"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>{t(language, 'addToCart')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleWishlist(product.id)}
                  aria-label={t(language, 'wishlist')}
                  className="px-4 rounded-xl border border-zinc-300 bg-white hover:border-[#11245C] text-zinc-900 flex items-center justify-center transition-colors"
                >
                  <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#E11D48] text-[#E11D48]' : ''}`} />
                </button>
              </div>
              <button
                type="button"
                disabled={availableStock <= 0}
                onClick={() => {
                  const res = addToCart(product, {
                    colorId: selectedColorId,
                    sizeId: selectedSizeId,
                    variationId: selectedVariationId,
                    quantity,
                    openDrawer: false,
                  });
                  if (res.ok) {
                    navigate({ page: 'checkout' });
                  }
                }}
                className="w-full py-3.5 px-5 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] disabled:bg-zinc-100 disabled:text-zinc-400 text-white text-xs font-semibold tracking-wide transition-colors"
              >
                {t(language, 'buyNowDirect')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="bg-white border border-[#11245C]/20 p-4 text-xs text-zinc-600 space-y-1.5">
                <p className="font-semibold text-[#11245C]">
                  {tr(language, 'Trusted Partner • Worldwide Checkout & Protection', 'Trusted Partner • সারা বিশ্বে ডেলিভারি ও ক্রেতা সুরক্ষা')}
                </p>
                <p className="leading-relaxed">
                  {language === 'bn'
                    ? 'এটি একটি অফিসিয়াল Trusted Partner পণ্য (বিশ্বব্যাপী ডেলিভারির জন্য)। বাই নাও বাটনে ক্লিক করলে আমাদের ভেরিফায়েড পার্টনার লিংকের মাধ্যমে নিরাপদ পেমেন্ট ও ডেলিভারি সম্পন্ন হবে।'
                    : (settings?.affiliate_disclosure && !/aliexpress/i.test(settings.affiliate_disclosure)
                        ? settings.affiliate_disclosure.replace(/\bAffiliate Partner\b/gi, 'Trusted Partner').replace(/\bAffiliate\b/gi, 'Trusted')
                        : 'This is an official Trusted Partner product for worldwide buyers. Clicking BUY NOW redirects you through our verified partner link for secure checkout, global delivery, and buyer protection.')}
                </p>
              </div>
              <div className="flex gap-3">
                {safeAffiliateUrl ? (
                  <a
                    href={safeAffiliateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      handleTrackAffiliateClick();
                    }}
                    className="flex-1 py-3.5 px-5 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold tracking-wide flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>{t(language, 'buyOnAliExpress')}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      showToast(
                        tr(
                          language,
                          'Trusted Partner link is unavailable for this product.',
                          'এই বিশ্বস্ত পার্টনার পণ্যের লিংকটি বর্তমানে পাওয়া যাচ্ছে না।'
                        ),
                        'error'
                      )
                    }
                    className="flex-1 py-3.5 px-5 rounded-xl bg-zinc-100 text-zinc-500 text-xs font-semibold tracking-wide flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    <span>{t(language, 'buyOnAliExpress')}</span>
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void toggleWishlist(product.id)}
                  aria-label={t(language, 'wishlist')}
                  className="px-4 rounded-xl border border-zinc-300 bg-white hover:border-[#11245C] text-zinc-900 flex items-center justify-center transition-colors"
                >
                  <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#E11D48] text-[#E11D48]' : ''}`} />
                </button>
              </div>
            </div>
          )}

          {/* Shipping & Return Summary */}
          <div className="bg-white border border-zinc-200 p-4 space-y-2.5 text-xs text-zinc-600">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-[#11245C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-zinc-900">
                  {tr(language, 'Estimated Delivery:', 'আনুমানিক ডেলিভারি সময়:')}{' '}
                  {translateEstimatedDelivery(product.estimated_delivery, language) || tr(language, '2–7 Business Days', '২–৭ কর্মদিবস')}
                </p>
                <p>{localized?.shipping_info || product.shipping_info}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <RotateCcw className="w-4 h-4 text-[#11245C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-zinc-900">{tr(language, 'Return Policy', 'রিটার্ন নীতিমালা')}</p>
                <p>{localized?.return_policy || product.return_policy}</p>
              </div>
            </div>
            {(product.country_of_origin || product.manufacturer || product.brand) && (
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#11245C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-zinc-900">{tr(language, 'Origin & Authenticity', 'উৎপাদন দেশ ও আসল নিশ্চয়তা')}</p>
                  <p>
                    {product.country_of_origin && (
                      <>
                        {tr(language, 'Country of Origin:', 'উৎপাদন দেশ:')}{' '}
                        {translateCountry(product.country_of_origin, language)}
                      </>
                    )}
                    {product.country_of_origin && (product.manufacturer || product.brand) && ' · '}
                    {(product.manufacturer || product.brand) && (
                      <>
                        {tr(language, 'Manufacturer:', 'প্রস্তুতকারক:')} {product.manufacturer || product.brand}
                      </>
                    )}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Direct Store Discovery Card for Ad Landing Visitors */}
          <div className="bg-gradient-to-br from-white via-[#F5F7FA] to-white border border-[#11245C]/30 p-4 space-y-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#11245C] flex items-center gap-1.5">
                <Store className="w-4 h-4 shrink-0" />
                <BrandWordmark
                  surface="light"
                  text={tr(
                    language,
                    'Explore Full SHOPNEXA MERIDIAN STORE Store',
                    'SHOPNEXA MERIDIAN STORE-এর সম্পূর্ণ স্টোর দেখুন'
                  )}
                />
              </p>
              <p className="text-xs text-zinc-600 leading-relaxed">
                <BrandWordmark
                  surface="light"
                  text={tr(
                    language,
                    'Want to browse more products? Explore the entire SHOPNEXA MERIDIAN STORE collection anytime.',
                    'এই পণ্যটি ছাড়াও SHOPNEXA MERIDIAN STORE ওয়েবসাইটের আরও সব পণ্য ও কালেকশন একসাথে ঘুরে দেখুন।'
                  )}
                />
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate({ page: 'shop', filter: 'all' })}
                className="flex-1 min-w-[160px] py-2.5 px-4 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <BrandWordmark surface="dark" text={tr(language, 'Browse All Products', 'সব পণ্য দেখুন')} />
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'home' })}
                className="py-2.5 px-4 border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Home className="w-3.5 h-3.5" />
                <span>{tr(language, 'Visit Homepage', 'হোমপেজে যান')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Description, Highlights, Specs, Packaging & Size Chart */}
      <div className="mt-16 pt-12 border-t border-zinc-200 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-8">
          {(localized?.full_description || localized?.short_description) && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-semibold text-zinc-900">
                  {tr(language, 'Product Description', 'পণ্যের বিস্তারিত বিবরণ')}
                </h2>
                {translatingLang && (
                  <span className="text-xs text-[#11245C] font-medium">
                    {tr(language, 'Translating details...', 'বাংলায় অনুবাদ হচ্ছে...', 'جارٍ الترجمة...', 'Traduciendo...')}
                  </span>
                )}
              </div>
              <p className="text-sm text-zinc-600 leading-relaxed whitespace-pre-line">
                {localized.full_description || localized.short_description}
              </p>
            </div>
          )}

          {(localized?.highlights?.length || 0) > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900">{tr(language, 'Key Highlights', 'মূল বৈশিষ্ট্যসমূহ')}</h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {localized!.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-zinc-600">
                    <Check className="w-4 h-4 text-[#11245C] shrink-0" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {product.size_chart.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900">
                {tr(language, 'Size Chart & Measurements', 'সাইজ চার্ট ও পরিমাপ')}
              </h3>
              <div className="overflow-x-auto border border-zinc-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-white text-[#11245C]">
                    <tr>
                      {Object.keys(product.size_chart[0]).map((col) => (
                        <th key={col} className="px-4 py-2.5 font-semibold">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {product.size_chart.map((row, idx) => (
                      <tr key={idx} className="bg-[#F5F7FA]">
                        {Object.values(row).map((val, cIdx) => (
                          <td key={cIdx} className="px-4 py-2.5 font-mono tabular-nums text-zinc-600">
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Technical Specifications & Packaging */}
        <div className="lg:col-span-5 space-y-6">
          {(() => {
            const specRows: Array<[string, string]> = Object.entries(localized?.specs || product.specs || {}).map(([k, v]) => [k, String(v)]);
            const existingKeys = new Set(specRows.map(([k]) => k.trim().toLowerCase()));
            const addDetailRow = (enLabel: string, bnLabel: string, val: string) => {
              const cleanVal = val.trim();
              if (!cleanVal) return;
              if (existingKeys.has(enLabel.toLowerCase()) || existingKeys.has(bnLabel.toLowerCase())) return;
              specRows.push([tr(language, enLabel, bnLabel), cleanVal]);
            };

            addDetailRow('Brand', 'ব্র্যান্ড', product.brand);
            addDetailRow('Manufacturer', 'প্রস্তুতকারক', product.manufacturer);
            addDetailRow('Category', 'ক্যাটাগরি', translateCategory(product.category_name, language));
            addDetailRow('Subcategory', 'সাব-ক্যাটাগরি', localized?.subcategory || product.subcategory);
            addDetailRow('Collection', 'কালেকশন ট্যাগ', localized?.collection_tag || product.collection_tag);
            addDetailRow('Country of Origin', 'উৎপাদনকারী দেশ', product.country_of_origin ? translateCountry(product.country_of_origin, language) : '');
            addDetailRow('Product Code', 'প্রোডাক্ট কোড', product.product_code);
            addDetailRow('SKU', 'পণ্য কোড (এসকেইউ)', product.sku);
            if (product.colors.length > 0) {
              addDetailRow(
                'Colors',
                'রঙ',
                product.colors
                  .map((c, idx) => localized?.color_names[idx] || translateColorName(c.name, language))
                  .filter(Boolean)
                  .join(', ')
              );
            }
            if (product.sizes.length > 0) {
              const sizeText = product.sizes
                .map((s) => {
                  const meas = s.measurements
                    ? Object.values(s.measurements)
                        .map((m) => String(m || '').trim())
                        .filter(Boolean)
                        .join(', ')
                    : '';
                  return meas ? `${s.label} (${meas})` : s.label;
                })
                .filter(Boolean)
                .join(', ');
              addDetailRow('Sizes', 'সাইজ', sizeText);
            }
            if (product.variations.length > 0) {
              addDetailRow(
                'Models / Variations',
                'মডেল / ভ্যারিয়েশন',
                product.variations
                  .map((v, idx) => localized?.variation_names[idx] || v.variant_name || v.model_name)
                  .filter(Boolean)
                  .join(', ')
              );
            }
            addDetailRow('Tax / VAT Info', 'ট্যাক্স / ভ্যাট', localized?.tax_info || product.tax_info);
            if (product.shipping_cost > 0) {
              addDetailRow('Shipping Fee', 'শিপিং / ডেলিভারি খরচ', formatPrice(product.shipping_cost, product.currency || 'USD'));
            }
            if (product.wholesale_price > 0) {
              addDetailRow('Wholesale Price', 'পাইকারি মূল্য', formatPrice(product.wholesale_price, product.currency || 'USD'));
            }

            if (specRows.length === 0) return null;
            return (
              <div className="border border-zinc-200 bg-white">
                <div className="px-5 py-3 bg-white text-[#11245C] text-xs font-semibold tracking-wider border-b border-zinc-200">
                  {tr(language, 'SPECIFICATIONS', 'স্পেসিফিকেশন / প্রযুক্তিগত তথ্য')}
                </div>
                <dl className="divide-y divide-zinc-200 text-xs">
                  {specRows.map(([k, v]) => (
                    <div key={k} className="px-5 py-2.5 flex justify-between gap-4">
                      <dt className="text-zinc-500 font-medium">{k}</dt>
                      <dd className="text-zinc-900 font-medium text-right break-words">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })()}

          {((localized?.package_contents || product.package_contents) ||
            product.number_of_pieces > 0 ||
            product.package_quantity > 0 ||
            product.package_length ||
            product.package_width ||
            product.package_height ||
            product.package_weight ||
            product.shipping_weight ||
            (localized?.included_accessories || product.included_accessories)) && (
            <div className="border border-zinc-200 bg-white">
              <div className="px-5 py-3 bg-white text-[#11245C] text-xs font-semibold tracking-wider flex items-center gap-2 border-b border-zinc-200">
                <Package className="w-4 h-4 text-[#11245C]" />
                <span>{tr(language, 'PACKAGING & DIMENSIONS', 'প্যাকেজিং ও মাপজোক')}</span>
              </div>
              <dl className="divide-y divide-zinc-200 text-xs">
                {(localized?.package_contents || product.package_contents) && (
                  <div className="px-5 py-2.5 flex justify-between gap-4">
                    <dt className="text-zinc-500">{tr(language, 'Package Contents', 'প্যাকেজের ভেতর যা থাকছে')}</dt>
                    <dd className="text-zinc-900 text-right">{localized?.package_contents || product.package_contents}</dd>
                  </div>
                )}
                {product.number_of_pieces > 0 && (
                  <div className="px-5 py-2.5 flex justify-between gap-4">
                    <dt className="text-zinc-500">{tr(language, 'Number of Pieces', 'মোট পিস সংখ্যা')}</dt>
                    <dd className="font-mono tabular-nums text-zinc-900">{product.number_of_pieces}</dd>
                  </div>
                )}
                {product.package_quantity > 0 && (
                  <div className="px-5 py-2.5 flex justify-between gap-4">
                    <dt className="text-zinc-500">{tr(language, 'Package Quantity', 'প্যাকেজ পরিমাণ')}</dt>
                    <dd className="font-mono tabular-nums text-zinc-900">{product.package_quantity}</dd>
                  </div>
                )}
                {[product.package_length, product.package_width, product.package_height].some(Boolean) && (
                  <div className="px-5 py-2.5 flex justify-between gap-4">
                    <dt className="text-zinc-500">{tr(language, 'Dimensions (L × W × H)', 'মাপ (দৈর্ঘ্য × প্রস্থ × উচ্চতা)')}</dt>
                    <dd className="font-mono text-zinc-900">
                      {[product.package_length, product.package_width, product.package_height].filter(Boolean).join(' × ')}
                    </dd>
                  </div>
                )}
                {(product.package_weight || product.shipping_weight) && (
                  <div className="px-5 py-2.5 flex justify-between gap-4">
                    <dt className="text-zinc-500">{tr(language, 'Package / Shipping Weight', 'প্যাকেজ / শিপিং ওজন')}</dt>
                    <dd className="font-mono text-zinc-900">
                      {[product.package_weight, product.shipping_weight].filter(Boolean).join(' / ')}
                    </dd>
                  </div>
                )}
                {(localized?.included_accessories || product.included_accessories) && (
                  <div className="px-5 py-2.5 flex justify-between gap-4">
                    <dt className="text-zinc-500">{tr(language, 'Included Accessories', 'সংযুক্ত এক্সেসরিজ')}</dt>
                    <dd className="text-zinc-900 text-right">{localized?.included_accessories || product.included_accessories}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}
        </div>
      </div>

      {/* Customer Reviews & Product Questions */}
      <div className="mt-16 pt-12 border-t border-zinc-200 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-6">
          <div className="border border-zinc-200 bg-white p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-zinc-900">
              {tr(language, 'Write a Review', 'রিভিউ লিখুন')}
            </h3>
            <form onSubmit={(e) => void handleSubmitReview(e, false)} className="space-y-3 text-xs">
              <input
                type="text"
                required
                value={reviewAuthor}
                onChange={(e) => setReviewAuthor(e.target.value)}
                placeholder={tr(language, 'Your Name', 'আপনার নাম')}
                className="w-full bg-[#F5F7FA] border border-zinc-300 px-3 py-2 text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <span className="font-medium text-zinc-700">{tr(language, 'Rating:', 'রেটিং:')}</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setReviewRating(n)}
                    className="p-1"
                  >
                    <Star
                      className={`w-4 h-4 ${n <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-zinc-500'}`}
                    />
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={reviewTitle}
                onChange={(e) => setReviewTitle(e.target.value)}
                placeholder={tr(language, 'Review headline', 'রিভিউ শিরোনাম')}
                className="w-full bg-[#F5F7FA] border border-zinc-300 px-3 py-2 text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
              />
              <textarea
                required
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder={tr(language, 'Share your authentic experience with this product...', 'পণ্যটি সম্পর্কে আপনার বাস্তব অভিজ্ঞতা লিখুন...')}
                className="w-full bg-[#F5F7FA] border border-zinc-300 px-3 py-2 text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
              />
              <label className="flex items-center gap-2 text-zinc-600 cursor-pointer hover:text-[#0B1A44]">
                <Upload className="w-4 h-4" />
                <span>{tr(language, 'Attach Photo (signed-in customers)', 'ছবি যুক্ত করুন (লগইন করা ক্রেতাদের জন্য)')}</span>
                <input type="file" accept="image/*" onChange={(e) => void handleReviewImageUpload(e)} className="hidden" />
              </label>
              {reviewImages.length > 0 && (
                <div className="flex gap-2">
                  {reviewImages.map((u, idx) => (
                    <img key={idx} src={u} alt={tr(language, 'Review upload', 'রিভিউ ছবি')} className="w-12 h-12 object-cover border border-zinc-300 bg-white" />
                  ))}
                </div>
              )}
              <button
                type="submit"
                disabled={submittingReview}
                className="w-full py-2.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
              >
                {tr(language, 'Submit Review', 'রিভিউ জমা দিন')}
              </button>
            </form>
          </div>

          <div className="border border-zinc-200 bg-white p-6 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900">{tr(language, 'Ask a Product Question', 'পণ্য সম্পর্কে প্রশ্ন করুন')}</h3>
            <form onSubmit={(e) => void handleSubmitReview(e, true)} className="space-y-3 text-xs">
              <input
                type="text"
                required
                value={reviewAuthor}
                onChange={(e) => setReviewAuthor(e.target.value)}
                placeholder={tr(language, 'Your Name', 'আপনার নাম')}
                className="w-full bg-[#F5F7FA] border border-zinc-300 px-3 py-2 text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
              />
              <textarea
                required
                rows={2}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder={tr(language, 'Ask about sizing, compatibility, or delivery...', 'সাইজ, মান বা ডেলিভারি সম্পর্কে প্রশ্ন করুন...')}
                className="w-full bg-[#F5F7FA] border border-zinc-300 px-3 py-2 text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="px-4 py-2 border border-[#11245C] text-[#11245C] font-semibold hover:bg-[#11245C] hover:text-white transition-colors"
              >
                {tr(language, 'Post Question', 'প্রশ্ন জমা দিন')}
              </button>
            </form>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <h3 className="font-display text-2xl font-bold text-zinc-900">
            {tr(language, `Customer Reviews & Questions (${productReviews.length})`, `ক্রেতাদের রিভিউ ও প্রশ্নোত্তর (${productReviews.length})`)}
          </h3>
          {productReviews.length === 0 ? (
            <div className="border border-zinc-200 bg-white p-8 text-xs text-zinc-600">
              {tr(
                language,
                'No reviews or questions yet for this product. Be the first to share your thoughts.',
                'এই পণ্যে এখনো কোনো রিভিউ বা প্রশ্ন নেই। প্রথম মতামত দিন!'
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {productReviews.map((rev) => (
                <div key={rev.id} className="border border-zinc-200 p-5 space-y-2 bg-white text-zinc-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-900">{rev.author_name}</span>
                    <span className="text-zinc-600 font-mono">{rev.created_at.slice(0, 10)}</span>
                  </div>
                  {rev.rating > 0 && (
                    <div className="flex items-center gap-2">
                      <div className="flex gap-0.5">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3.5 h-3.5 ${
                              i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'
                            }`}
                          />
                        ))}
                      </div>
                      {rev.is_verified_purchase && (
                        <span className="text-[11px] font-medium text-[#11245C]">
                          {tr(language, 'Verified Purchase', 'যাচাইকৃত ক্রেতা')}
                        </span>
                      )}
                    </div>
                  )}
                  {rev.title && <p className="text-sm font-semibold text-zinc-900">{rev.title}</p>}
                  {rev.comment && <p className="text-xs text-zinc-600 leading-relaxed">{rev.comment}</p>}
                  {rev.question && (
                    <p className="text-xs text-zinc-700 font-medium">
                      {tr(language, 'Question:', 'প্রশ্ন:')} {rev.question}
                    </p>
                  )}
                  {rev.answer && (
                    <div className="bg-[#F5F7FA] border border-zinc-200 p-3 text-xs text-zinc-600">
                      <span className="font-semibold text-[#11245C]">
                        <BrandWordmark surface="light" text={tr(language, 'SHOPNEXA MERIDIAN STORE Response:', 'SHOPNEXA MERIDIAN STORE উত্তর:')} />{' '}
                      </span>
                      {rev.answer}
                    </div>
                  )}
                  {rev.images.length > 0 && (
                    <div className="flex gap-2 pt-2">
                      {rev.images.map((u, idx) => (
                        <img key={idx} src={u} alt={tr(language, 'Customer review', 'ক্রেতার রিভিউ')} className="w-16 h-16 object-cover border border-zinc-300 bg-white" />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* More Products from SHOPNEXA MERIDIAN STORE */}
      <div className="mt-16 pt-12 border-t border-zinc-200 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-bold text-zinc-900">
              <BrandWordmark
                surface="light"
                text={tr(
                  language,
                  'More Products from SHOPNEXA MERIDIAN STORE',
                  'SHOPNEXA MERIDIAN STORE-এর আরও পণ্যসমূহ'
                )}
              />
            </h2>
            <p className="text-xs sm:text-sm text-zinc-700 mt-1">
              <BrandWordmark
                surface="light"
                text={tr(
                  language,
                  'Discover curated products across every category in our store.',
                  'আমাদের সম্পূর্ণ স্টোরের অন্যান্য সব ক্যাটাগরির পণ্য দেখুন।'
                )}
              />
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate({ page: 'shop', filter: 'all' })}
              className="px-4 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <BrandWordmark
                surface="gold"
                text={tr(language, 'View All SHOPNEXA MERIDIAN STORE Products', 'SHOPNEXA MERIDIAN STORE-এর সব পণ্য দেখুন')}
              />
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => navigate({ page: 'home' })}
              className="px-4 py-2.5 border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Home className="w-3.5 h-3.5" />
              <span>{tr(language, 'Homepage', 'হোমপেজ')}</span>
            </button>
          </div>
        </div>

        {relatedProducts.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </div>

      {/* Image Zoom Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div className="max-w-4xl max-h-[90vh] overflow-hidden border border-[#11245C]/30 bg-white p-2">
            <SmartImage src={activeImage} alt={localized?.name || product.name} className="max-h-[85vh] w-auto object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
