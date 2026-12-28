import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  Upload,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  ExternalLink,
  Home,
  Copy,
  Check,
  Link2,
  Clock,
  Send,
  MessageSquare,
} from 'lucide-react';
import type {
  Category,
  Product,
  ProductColor,
  ProductSize,
  ProductValidityUnit,
  ProductVariation,
  ProductUploadVerification,
} from '../types.ts';
import { useStore } from '../context/StoreContext.tsx';
import {
  CURRENCIES,
  convertCurrency,
  getCurrencyLabel,
  normalizeNumericInput,
  tr,
  translateApiMessage,
  translateCategory,
  translateProductVerifyDetail,
  translateProductVerifyLabel,
  type LanguageCode,
} from '../i18n.ts';
import { needsProductLangFetch } from '../utils/productText.ts';
import { translateProductInBrowser, saveClientTranslationToServer } from '../utils/browserTranslate.ts';
import { optimizeProductImage } from '../utils/imageOptimizer.ts';
import { copyTextToClipboard, getProductDirectUrl } from '../utils/productUrl.ts';
import { calculateExactDiscount, formatDiscountPercent } from '../utils/pricing.ts';
import { BrandWordmark } from './BrandWordmark.tsx';
import { formatElapsedSec, useElapsedTimer } from '../hooks/useElapsedTimer.ts';

interface AdminProductEditorProps {
  initialProduct?: Product | null;
  cloneSource?: Product | null;
  defaultType?: 'own' | 'affiliate';
  categories: Category[];
  mode?: 'admin' | 'submission';
  submissionId?: number | null;
  authTokenOverride?: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface UploadErrorReport {
  field: string;
  fieldLabel: string;
  code?: string;
  error: string;
  fixHint: string;
}

const COUNTRY_QUICK_OPTIONS: Array<{ value: string; en: string; bn: string }> = [
  { value: 'Bangladesh', en: 'Bangladesh', bn: 'বাংলাদেশ' },
  { value: 'China', en: 'China', bn: 'চীন' },
  { value: 'India', en: 'India', bn: 'ভারত' },
  { value: 'Turkey', en: 'Turkey', bn: 'তুরস্ক' },
  { value: 'Vietnam', en: 'Vietnam', bn: 'ভিয়েতনাম' },
  { value: 'Europe', en: 'Europe (EU)', bn: 'ইউরোপ' },
  { value: 'United States', en: 'United States (US)', bn: 'যুক্তরাষ্ট্র' },
  { value: 'United Kingdom', en: 'United Kingdom (UK)', bn: 'যুক্তরাজ্য' },
  { value: 'Japan', en: 'Japan', bn: 'জাপান' },
  { value: 'South Korea', en: 'South Korea', bn: 'দক্ষিণ কোরিয়া' },
  { value: 'Thailand', en: 'Thailand', bn: 'থাইল্যান্ড' },
  { value: 'Malaysia', en: 'Malaysia', bn: 'মালয়েশিয়া' },
  { value: 'United Arab Emirates', en: 'UAE', bn: 'সংযুক্ত আরব আমিরাত' },
  { value: 'International', en: 'International', bn: 'আন্তর্জাতিক' },
];

const COLOR_PRESETS: Array<{ en: string; bn: string; hex: string }> = [
  { en: 'Black', bn: 'কালো', hex: '#09090B' },
  { en: 'White', bn: 'সাদা', hex: '#FFFFFF' },
  { en: 'Red', bn: 'লাল', hex: '#DC2626' },
  { en: 'Blue', bn: 'নীল', hex: '#2563EB' },
  { en: 'Green', bn: 'সবুজ', hex: '#16A34A' },
  { en: 'Gold', bn: 'সোনালি', hex: '#C9A227' },
  { en: 'Brown', bn: 'বাদামী', hex: '#78350F' },
  { en: 'Gray', bn: 'ধূসর', hex: '#6B7280' },
  { en: 'Maroon', bn: 'মেরুন', hex: '#881337' },
  { en: 'Navy Blue', bn: 'নেভি ব্লু', hex: '#1E3A8A' },
  { en: 'Yellow', bn: 'হলুদ', hex: '#EAB308' },
  { en: 'Pink', bn: 'গোলাপি', hex: '#EC4899' },
];

function getFieldLabel(field: string, lang: LanguageCode): string {
  const map: Record<string, { en: string; bn: string }> = {
    name: { en: 'Product Name', bn: 'পণ্যের নাম' },
    category_id: { en: 'Category', bn: 'ক্যাটাগরি' },
    selling_price: { en: 'Selling Price', bn: 'বিক্রয় মূল্য / দাম' },
    sale_price: { en: 'Offer / Sale Price', bn: 'সেল / অফার প্রাইজ' },
    original_price: { en: 'Original Price', bn: 'পূর্বের / আসল দাম' },
    currency: { en: 'Currency', bn: 'কারেন্সি (টাকা / ডলার)' },
    total_stock: { en: 'Total Stock', bn: 'স্টকের পরিমাণ' },
    images: { en: 'Product Images', bn: 'পণ্যের ছবি' },
    video_url: { en: 'Product Video', bn: 'পণ্যের ভিডিও' },
    affiliate_url: { en: 'Trusted Partner Link', bn: 'বিশ্বস্ত পার্টনার লিংক' },
    product_code: { en: 'Product Code', bn: 'প্রোডাক্ট কোড' },
    colors: { en: 'Colors', bn: 'রঙ' },
    sizes: { en: 'Sizes', bn: 'সাইজ' },
    country_of_origin: { en: 'Country of Origin', bn: 'উৎপাদনকারী দেশ' },
    validity_value: { en: 'Product Validity Timer', bn: 'পণ্যের মেয়াদ (মাস / বছর)' },
    server: { en: 'Server / Database Connection', bn: 'সার্ভার / ডাটাবেজ সংযোগ' },
    network: { en: 'Network Connection', bn: 'ইন্টারনেট / নেটওয়ার্ক সংযোগ' },
    auth: { en: 'Admin Login Session', bn: 'অ্যাডমিন লগইন সেশন' },
  };
  const entry = map[field];
  if (!entry) return field;
  return lang === 'bn' ? entry.bn : entry.en;
}

const SPEC_TEMPLATES: Record<'clothing' | 'electronics' | 'shoes', Array<{ en: string; bn: string }>> = {
  clothing: [
    { en: 'Fabric Type', bn: 'কাপড়ের ধরন' },
    { en: 'Material', bn: 'উপাদান' },
    { en: 'Fit Type', bn: 'ফিট' },
    { en: 'Sleeve', bn: 'হাতা' },
    { en: 'Gender', bn: 'জেন্ডার' },
    { en: 'Care Instructions', bn: 'যত্ন নির্দেশনা' },
  ],
  electronics: [
    { en: 'Brand', bn: 'ব্র্যান্ড' },
    { en: 'Model', bn: 'মডেল' },
    { en: 'Battery', bn: 'ব্যাটারি' },
    { en: 'Display', bn: 'ডিসপ্লে' },
    { en: 'Connectivity', bn: 'কানেক্টিভিটি' },
    { en: 'Warranty', bn: 'ওয়ারেন্টি' },
  ],
  shoes: [
    { en: 'Upper Material', bn: 'উপরের উপাদান' },
    { en: 'Sole Type', bn: 'সোলের ধরন' },
    { en: 'Inner Lining', bn: 'ভিতরের লাইনিং' },
    { en: 'Closure', bn: 'ক্লোজার' },
    { en: 'Heel Height', bn: 'হিলের উচ্চতা' },
    { en: 'Weight', bn: 'ওজন' },
  ],
};

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/webm']);

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseNum(val: string | number, fallback = 0): number {
  const norm = normalizeNumericInput(val);
  if (!norm) return fallback;
  const n = Number(norm);
  return Number.isFinite(n) ? n : Number.NaN;
}

function computePreviewExpiryDate(baseDate: Date, value: number, unit: 'months' | 'years'): Date {
  const target = new Date(baseDate.getTime());
  const originalDay = target.getUTCDate();
  if (unit === 'years') {
    target.setUTCFullYear(target.getUTCFullYear() + value);
  } else {
    target.setUTCMonth(target.getUTCMonth() + value);
  }
  if (target.getUTCDate() !== originalDay) {
    target.setUTCDate(0);
  }
  return target;
}

function formatValidityPeriodText(value: number, unit: 'months' | 'years', lang: LanguageCode): string {
  const formattedVal = value.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-US');
  if (unit === 'years') {
    return lang === 'bn'
      ? `${formattedVal} বছর`
      : `${formattedVal} ${value === 1 ? 'Year' : 'Years'}`;
  }
  return lang === 'bn'
    ? `${formattedVal} মাস`
    : `${formattedVal} ${value === 1 ? 'Month' : 'Months'}`;
}

export function AdminProductEditor({
  initialProduct,
  cloneSource = null,
  defaultType = 'own',
  categories,
  mode = 'admin',
  submissionId = null,
  authTokenOverride = null,
  onClose,
  onSaved,
}: AdminProductEditorProps) {
  const { language, adminToken, showToast, exchangeRates, navigate, upsertProductInStore } = useStore();
  const isSubmissionMode = mode === 'submission';
  const activeAuthToken = isSubmissionMode ? authTokenOverride : adminToken;
  const scrollContainerRef = useRef<HTMLFormElement | null>(null);
  const requestIdRef = useRef<string>(createRequestId());
  const seed = initialProduct || cloneSource;

  const [productType, setProductType] = useState<'own' | 'affiliate'>(
    seed?.product_type || defaultType
  );
  const [name, setName] = useState(
    initialProduct
      ? initialProduct.name
      : cloneSource
      ? `${cloneSource.name} (Copy)`
      : ''
  );
  const [totalStock, setTotalStock] = useState(
    seed && seed.total_stock > 0
      ? String(seed.total_stock)
      : defaultType === 'affiliate' || productType === 'affiliate'
      ? '100'
      : '20'
  );
  const [productCode, setProductCode] = useState(initialProduct?.product_code || '');
  const [sku, setSku] = useState(initialProduct?.sku || '');
  const [brand, setBrand] = useState(seed?.brand || '');
  const [manufacturer, setManufacturer] = useState(seed?.manufacturer || '');
  const [categoryId, setCategoryId] = useState<number>(seed?.category_id || categories[0]?.id || 1);
  const [subcategory, setSubcategory] = useState(seed?.subcategory || '');
  const [countryOfOrigin, setCountryOfOrigin] = useState(seed?.country_of_origin || '');
  const [status, setStatus] = useState<'active' | 'draft' | 'out_of_stock'>(seed?.status || 'active');
  const [shortDescription, setShortDescription] = useState(seed?.short_description || '');
  const [fullDescription, setFullDescription] = useState(seed?.full_description || '');
  const [highlightsText, setHighlightsText] = useState((seed?.highlights || []).join('\n'));
  const [images, setImages] = useState<string[]>(seed?.images || []);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [videoUrl, setVideoUrl] = useState(seed?.video_url || '');

  // Default ON for new products so newly uploaded products appear immediately everywhere
  const [isFeatured, setIsFeatured] = useState(seed ? seed.is_featured : true);
  const [isNewArrival, setIsNewArrival] = useState(seed ? seed.is_new_arrival : true);
  const [isTrending, setIsTrending] = useState(seed?.is_trending ?? false);
  const [isBestSeller, setIsBestSeller] = useState(seed?.is_best_seller ?? false);
  const [isSpecialOffer, setIsSpecialOffer] = useState(seed?.is_special_offer ?? false);
  const [isRecommended, setIsRecommended] = useState(seed ? seed.is_recommended : true);
  const [collectionTag, setCollectionTag] = useState(seed?.collection_tag || '');

  // Base currency defaults to BDT (৳) for new uploads so entering 1081 shows ৳1,081 with zero inflation
  const [productCurrency, setProductCurrency] = useState<string>(seed?.currency || 'BDT');
  const [originalPrice, setOriginalPrice] = useState(
    seed && seed.original_price > 0 ? String(seed.original_price) : ''
  );
  const [sellingPrice, setSellingPrice] = useState(
    seed && seed.selling_price > 0 ? String(seed.selling_price) : ''
  );
  const [salePrice, setSalePrice] = useState(
    seed && seed.sale_price > 0 ? String(seed.sale_price) : ''
  );
  const [discountPercentInput, setDiscountPercentInput] = useState(() => {
    if (!seed) return '';
    const d = calculateExactDiscount(seed.original_price, seed.selling_price, seed.sale_price);
    return d.hasDiscount ? formatDiscountPercent(d.discountPercent) : '';
  });
  const [wholesalePrice, setWholesalePrice] = useState(
    seed && seed.wholesale_price > 0 ? String(seed.wholesale_price) : ''
  );
  const [shippingCost, setShippingCost] = useState(
    seed && seed.shipping_cost > 0 ? String(seed.shipping_cost) : ''
  );
  const [taxInfo, setTaxInfo] = useState(seed?.tax_info || '');
  // Handled above with smart default 100 for partner / 20 for own
  const [lowStockThreshold, setLowStockThreshold] = useState(
    seed && seed.low_stock_threshold > 0 ? String(seed.low_stock_threshold) : ''
  );

  const [packageContents, setPackageContents] = useState(seed?.package_contents || '');
  const [numberOfPieces, setNumberOfPieces] = useState(
    seed && seed.number_of_pieces > 0 ? String(seed.number_of_pieces) : ''
  );
  const [packageQuantity, setPackageQuantity] = useState(
    seed && seed.package_quantity > 0 ? String(seed.package_quantity) : ''
  );
  const [packageLength, setPackageLength] = useState(seed?.package_length || '');
  const [packageWidth, setPackageWidth] = useState(seed?.package_width || '');
  const [packageHeight, setPackageHeight] = useState(seed?.package_height || '');
  const [packageWeight, setPackageWeight] = useState(seed?.package_weight || '');
  const [shippingWeight, setShippingWeight] = useState(seed?.shipping_weight || '');
  const [includedAccessories, setIncludedAccessories] = useState(seed?.included_accessories || '');

  const [affiliateUrl, setAffiliateUrl] = useState(seed?.affiliate_url || '');
  const [estimatedDelivery, setEstimatedDelivery] = useState(seed?.estimated_delivery || '');
  const [shippingInfo, setShippingInfo] = useState(seed?.shipping_info || '');
  const [returnPolicy, setReturnPolicy] = useState(seed?.return_policy || '');

  const [colors, setColors] = useState<ProductColor[]>(seed?.colors || []);
  const [sizes, setSizes] = useState<ProductSize[]>(seed?.sizes || []);
  const [variations, setVariations] = useState<ProductVariation[]>(seed?.variations || []);
  const [specsList, setSpecsList] = useState<Array<{ key: string; value: string }>>(
    Object.entries(seed?.specs || {}).map(([key, value]) => ({ key, value }))
  );

  // Custom size & numeric range builder states (blank by default — only user-entered numbers are used)
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [shoeRangeStart, setShoeRangeStart] = useState('');
  const [shoeRangeEnd, setShoeRangeEnd] = useState('');
  const [shoeRangeStock, setShoeRangeStock] = useState('');

  // Upload & Submission states
  const [mediaUploading, setMediaUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadLabel, setUploadLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [retryStatusText, setRetryStatusText] = useState('');
  const [errorReport, setErrorReport] = useState<UploadErrorReport | null>(null);
  const [verificationResult, setVerificationResult] = useState<ProductUploadVerification | null>(null);
  const [savedProductId, setSavedProductId] = useState<number | null>(initialProduct?.id ?? null);
  const [copiedProductLink, setCopiedProductLink] = useState(false);
  const [lastBatchProductLink, setLastBatchProductLink] = useState<{
    id: number;
    name: string;
    url: string;
  } | null>(null);

  const [validityUnit, setValidityUnit] = useState<ProductValidityUnit>(
    seed?.validity_unit === 'months' || seed?.validity_unit === 'years' ? seed.validity_unit : 'none'
  );
  const [validityValue, setValidityValue] = useState<string>(
    seed && (seed.validity_value || 0) > 0 ? String(seed.validity_value) : ''
  );
  const [resetValidity, setResetValidity] = useState(false);

  type AiDraftFields = {
    name?: string;
    brand?: string;
    category_id?: number;
    subcategory?: string;
    country_of_origin?: string;
    collection_tag?: string;
    short_description?: string;
    full_description?: string;
    highlights?: string[];
    specs?: Array<{ key: string; value: string }>;
  };
  const MAX_AI_PHOTOS = 10;
  type AiAttachedPhoto = {
    id: string;
    name: string;
    dataUrl: string;
  };
  type AiChatItem = {
    id: string;
    role: 'user' | 'assistant';
    text: string;
    imagePreviews?: string[];
    draft?: AiDraftFields | null;
    applied?: boolean;
    durationSec?: number;
  };

  const [aiChatOpen, setAiChatOpen] = useState(true);
  const [aiAutoApply, setAiAutoApply] = useState(true);
  const [aiMessages, setAiMessages] = useState<AiChatItem[]>([]);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiPhotos, setAiPhotos] = useState<AiAttachedPhoto[]>([]);
  const [aiPreparingPhotos, setAiPreparingPhotos] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');
  const aiPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const aiScrollRef = useRef<HTMLDivElement | null>(null);

  // Live elapsed timers for AI chat, media upload, and product save
  const aiChatTimer = useElapsedTimer(aiGenerating);
  const saveTimer = useElapsedTimer(saving);
  const mediaUploadTimer = useElapsedTimer(mediaUploading);

  useEffect(() => {
    if (aiScrollRef.current) {
      aiScrollRef.current.scrollTop = aiScrollRef.current.scrollHeight;
    }
  }, [aiMessages, aiGenerating]);

  useEffect(() => {
    if (categories.length === 0) return;
    if (!categories.some((c) => Number(c.id) === Number(categoryId))) {
      setCategoryId(Number(categories[0].id));
    }
  }, [categories, categoryId]);

  const applyAiDraftToForm = (d: AiDraftFields, showNotice = true) => {
    if (d.name) setName(d.name);
    if (d.brand) setBrand(d.brand);
    if (d.category_id && categories.some((c) => c.id === d.category_id)) setCategoryId(d.category_id);
    if (d.subcategory) setSubcategory(d.subcategory);
    if (d.country_of_origin) setCountryOfOrigin(d.country_of_origin);
    if (d.collection_tag) setCollectionTag(d.collection_tag);
    if (d.short_description) setShortDescription(d.short_description);
    if (d.full_description) setFullDescription(d.full_description);
    if (Array.isArray(d.highlights) && d.highlights.length > 0) {
      setHighlightsText(d.highlights.join('\n'));
    }
    if (Array.isArray(d.specs) && d.specs.length > 0) {
      setSpecsList(d.specs);
    }
    if (showNotice) {
      showToast(
        tr(
          language,
          'Applied AI draft to the form! Review price, photos & stock, then save.',
          'AI-এর তৈরি তথ্য ফর্মে বসে গেছে! এবার দাম, ছবি ও স্টক দেখে সেভ করুন।'
        ),
        'success'
      );
    }
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Could not read file'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });

  const handleSelectAiPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (aiPhotoInputRef.current) aiPhotoInputRef.current.value = '';
    if (selectedFiles.length === 0) return;

    const remainingSlots = MAX_AI_PHOTOS - aiPhotos.length;
    if (remainingSlots <= 0) {
      setAiError(
        tr(
          language,
          `You can attach up to ${MAX_AI_PHOTOS} photos at once.`,
          `একসাথে সর্বোচ্চ ${MAX_AI_PHOTOS}টি ছবি সিলেক্ট করা যাবে।`
        )
      );
      return;
    }

    const cappedFiles = selectedFiles.slice(0, remainingSlots);
    const warnings: string[] = [];
    if (selectedFiles.length > remainingSlots) {
      warnings.push(
        tr(
          language,
          `Only the first ${remainingSlots} photo(s) were added (max ${MAX_AI_PHOTOS} total).`,
          `সর্বোচ্চ ${MAX_AI_PHOTOS}টি ছবি দেওয়া যাবে, তাই প্রথম ${remainingSlots}টি ছবি যোগ করা হয়েছে।`
        )
      );
    }

    setAiPreparingPhotos(true);
    setAiError('');

    try {
      const added: AiAttachedPhoto[] = [];
      let skippedType = 0;
      let skippedSize = 0;

      for (const rawFile of cappedFiles) {
        if (!ALLOWED_IMAGE_MIME.has(rawFile.type)) {
          skippedType += 1;
          continue;
        }
        if (rawFile.size > 15 * 1024 * 1024) {
          skippedSize += 1;
          continue;
        }
        const preparedFile = await optimizeProductImage(rawFile);
        if (preparedFile.size > 6 * 1024 * 1024) {
          skippedSize += 1;
          continue;
        }
        const dataUrl = await readFileAsDataUrl(preparedFile);
        added.push({
          id: createRequestId(),
          name: rawFile.name,
          dataUrl,
        });
      }

      if (skippedType > 0) {
        warnings.push(
          tr(
            language,
            `${skippedType} file(s) skipped (only JPG, PNG, WEBP, or GIF allowed).`,
            `${skippedType}টি ফাইল বাদ দেওয়া হয়েছে (শুধু JPG, PNG, WEBP বা GIF ছবি দিন)।`
          )
        );
      }
      if (skippedSize > 0) {
        warnings.push(
          tr(
            language,
            `${skippedSize} photo(s) skipped (must be under 6 MB after optimization).`,
            `${skippedSize}টি ছবি অনেক বড় হওয়ায় বাদ দেওয়া হয়েছে (৬ মেগাবাইটের কম হতে হবে)।`
          )
        );
      }

      if (added.length > 0) {
        setAiPhotos((prev) => [...prev, ...added].slice(0, MAX_AI_PHOTOS));
      }
      if (warnings.length > 0) {
        setAiError(warnings.join(' '));
      }
    } catch {
      setAiError(
        tr(
          language,
          'Could not read one or more selected photos. Please try again.',
          'এক বা একাধিক ছবি পড়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
        )
      );
    } finally {
      setAiPreparingPhotos(false);
    }
  };

  const handleSendAiChat = async (overrideText?: string) => {
    if (aiGenerating || aiPreparingPhotos) return;
    const textToSend = (overrideText ?? aiPrompt).trim();
    const photosToSend = [...aiPhotos];
    const firstUploaded = images.find((u) => u.startsWith('/uploads/'));
    if (!textToSend && photosToSend.length === 0 && !firstUploaded) {
      setAiError(
        tr(
          language,
          'Write a message or attach at least one product photo first.',
          'আগে একটি মেসেজ লিখুন অথবা অন্তত ১টি পণ্যের ছবি দিন।'
        )
      );
      return;
    }

    const userMsg: AiChatItem = {
      id: createRequestId(),
      role: 'user',
      text:
        textToSend ||
        (photosToSend.length > 1
          ? tr(
              language,
              `[Sent ${photosToSend.length} product photos]`,
              `[${photosToSend.length}টি পণ্যের ছবি পাঠানো হয়েছে]`
            )
          : tr(language, '[Sent product photo]', '[পণ্যের ছবি পাঠানো হয়েছে]')),
      imagePreviews: photosToSend.length > 0 ? photosToSend.map((p) => p.dataUrl) : undefined,
    };
    const nextHistory = [...aiMessages, userMsg].slice(-12).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setAiMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setAiPrompt('');
    setAiPhotos([]);
    if (aiPhotoInputRef.current) aiPhotoInputRef.current.value = '';
    setAiGenerating(true);
    setAiError('');

    const startedAt = Date.now();
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (activeAuthToken) headers.Authorization = `Bearer ${activeAuthToken}`;
      const res = await fetch('/api/ai/product-chat', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          message: textToSend,
          history: nextHistory.slice(0, -1),
          product_type: productType,
          language,
          currentForm: {
            name,
            brand,
            category_id: categoryId,
            subcategory,
            country_of_origin: countryOfOrigin,
            collection_tag: collectionTag,
            short_description: shortDescription,
            full_description: fullDescription,
          },
          imageDataUrls: photosToSend.length > 0 ? photosToSend.map((p) => p.dataUrl) : undefined,
          imageDataUrl: photosToSend[0]?.dataUrl || undefined,
          existingImagePath: photosToSend.length === 0 && firstUploaded ? firstUploaded : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
        reply?: string;
        has_draft_update?: boolean;
        draft?: AiDraftFields | null;
      };
      const elapsedSec = (Date.now() - startedAt) / 1000;
      if (!res.ok || !data.ok) {
        const msg =
          data.code === 'GEMINI_NOT_CONFIGURED'
            ? tr(
                language,
                'GEMINI_API_KEY is not set on the server yet. Add it in Render Environment Variables or Settings > Secrets.',
                'সার্ভারে এখনো GEMINI_API_KEY বসানো হয়নি। Render Environment Variables বা Settings > Secrets-এ কী-টা বসান।'
              )
            : data.error || tr(language, 'Could not get a reply from AI assistant.', 'AI থেকে উত্তর পাওয়া যায়নি।');
        setAiError(msg);
        return;
      }

      const shouldAutoApply = Boolean(aiAutoApply && data.has_draft_update && data.draft);
      if (shouldAutoApply && data.draft) {
        applyAiDraftToForm(data.draft, true);
      }

      setAiMessages((prev) => [
        ...prev,
        {
          id: createRequestId(),
          role: 'assistant',
          text: data.reply || tr(language, 'Updated!', 'আপডেট করা হয়েছে!'),
          draft: data.has_draft_update && data.draft ? data.draft : null,
          applied: shouldAutoApply,
          durationSec: elapsedSec,
        },
      ]);
    } catch {
      setAiError(tr(language, 'Network error while contacting AI assistant.', 'AI সার্ভারে সংযোগ পাওয়া যায়নি।'));
    } finally {
      setAiGenerating(false);
    }
  };
  const [savedExpiresAt, setSavedExpiresAt] = useState<string | null>(initialProduct?.expires_at ?? null);

  const handleCopyDirectLink = async (urlToCopy: string) => {
    const ok = await copyTextToClipboard(urlToCopy);
    if (ok) {
      setCopiedProductLink(true);
      window.setTimeout(() => setCopiedProductLink(false), 2500);
      showToast(
        tr(language, 'Direct product ad link copied!', 'পণ্যের সরাসরি ও বিজ্ঞাপন লিংক কপি হয়েছে!'),
        'success'
      );
    } else {
      showToast(urlToCopy, 'info');
    }
  };

  const getDraftKey = (draftType: 'own' | 'affiliate') =>
    isSubmissionMode
      ? `shopnexa_pm_editor_draft_${draftType}_v1`
      : `shopnexa_product_editor_draft_${draftType}_v1`;
  const hasRestoredDraftRef = useRef(false);

  // Restore unsaved draft automatically for brand new uploads (strictly scoped by opened product type)
  useEffect(() => {
    if (seed) {
      setTotalStock(seed.total_stock > 0 ? String(seed.total_stock) : productType === 'affiliate' ? '100' : '20');
    } else {
      setTotalStock(productType === 'affiliate' ? '100' : '20');
    }
    if (initialProduct || cloneSource || hasRestoredDraftRef.current) return;
    hasRestoredDraftRef.current = true;
    try {
      const targetKey = getDraftKey(defaultType);
      let raw = localStorage.getItem(targetKey);
      if (!raw && !isSubmissionMode) {
        const legacyRaw = localStorage.getItem('shopnexa_product_editor_draft_v1');
        if (legacyRaw) {
          const legacyParsed = JSON.parse(legacyRaw);
          if (legacyParsed?.productType === defaultType) {
            raw = legacyRaw;
          }
        }
      }
      if (!raw) return;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return;
      if (d.productType && d.productType !== defaultType) return;
      if (typeof d.name === 'string' && d.name) setName(d.name);
      if (typeof d.productCode === 'string') setProductCode(d.productCode);
      if (typeof d.sku === 'string') setSku(d.sku);
      if (typeof d.brand === 'string') setBrand(d.brand);
      if (typeof d.manufacturer === 'string') setManufacturer(d.manufacturer);
      if (typeof d.categoryId === 'number' && d.categoryId > 0) setCategoryId(d.categoryId);
      if (typeof d.subcategory === 'string') setSubcategory(d.subcategory);
      if (typeof d.countryOfOrigin === 'string') setCountryOfOrigin(d.countryOfOrigin);
      if (typeof d.collectionTag === 'string') setCollectionTag(d.collectionTag);
      if (typeof d.shortDescription === 'string') setShortDescription(d.shortDescription);
      if (typeof d.fullDescription === 'string') setFullDescription(d.fullDescription);
      if (typeof d.highlightsText === 'string') setHighlightsText(d.highlightsText);
      if (Array.isArray(d.images) && d.images.length > 0) setImages(d.images);
      if (typeof d.videoUrl === 'string') setVideoUrl(d.videoUrl);
      if (typeof d.productCurrency === 'string') setProductCurrency(d.productCurrency);
      if (typeof d.originalPrice === 'string') setOriginalPrice(d.originalPrice);
      if (typeof d.sellingPrice === 'string') setSellingPrice(d.sellingPrice);
      if (typeof d.salePrice === 'string') setSalePrice(d.salePrice);
      if (typeof d.discountPercentInput === 'string') setDiscountPercentInput(d.discountPercentInput);
      if (typeof d.wholesalePrice === 'string') setWholesalePrice(d.wholesalePrice);
      if (typeof d.shippingCost === 'string') setShippingCost(d.shippingCost);
      if (typeof d.taxInfo === 'string') setTaxInfo(d.taxInfo);
      if (typeof d.affiliateUrl === 'string') setAffiliateUrl(d.affiliateUrl);
      if (typeof d.totalStock === 'string') setTotalStock(d.totalStock);
      if (typeof d.lowStockThreshold === 'string') setLowStockThreshold(d.lowStockThreshold);
      if (typeof d.packageContents === 'string') setPackageContents(d.packageContents);
      if (typeof d.numberOfPieces === 'string') setNumberOfPieces(d.numberOfPieces);
      if (typeof d.packageQuantity === 'string') setPackageQuantity(d.packageQuantity);
      if (typeof d.packageLength === 'string') setPackageLength(d.packageLength);
      if (typeof d.packageWidth === 'string') setPackageWidth(d.packageWidth);
      if (typeof d.packageHeight === 'string') setPackageHeight(d.packageHeight);
      if (typeof d.packageWeight === 'string') setPackageWeight(d.packageWeight);
      if (typeof d.shippingWeight === 'string') setShippingWeight(d.shippingWeight);
      if (typeof d.includedAccessories === 'string') setIncludedAccessories(d.includedAccessories);
      if (typeof d.estimatedDelivery === 'string') setEstimatedDelivery(d.estimatedDelivery);
      if (typeof d.shippingInfo === 'string') setShippingInfo(d.shippingInfo);
      if (typeof d.returnPolicy === 'string') setReturnPolicy(d.returnPolicy);
      if (Array.isArray(d.colors)) setColors(d.colors);
      if (Array.isArray(d.sizes)) setSizes(d.sizes);
      if (typeof d.customSizeInput === 'string') setCustomSizeInput(d.customSizeInput);
      if (typeof d.shoeRangeStart === 'string') setShoeRangeStart(d.shoeRangeStart);
      if (typeof d.shoeRangeEnd === 'string') setShoeRangeEnd(d.shoeRangeEnd);
      if (typeof d.shoeRangeStock === 'string') setShoeRangeStock(d.shoeRangeStock);
      if (Array.isArray(d.variations)) setVariations(d.variations);
      if (Array.isArray(d.specsList)) setSpecsList(d.specsList);
      if (d.validityUnit === 'none' || d.validityUnit === 'months' || d.validityUnit === 'years') {
        setValidityUnit(d.validityUnit);
      }
      if (typeof d.validityValue === 'string') setValidityValue(d.validityValue);
    } catch {
      // ignore corrupted draft
    }
  }, [initialProduct, cloneSource]);

  // Auto-save new upload draft locally so mobile network drops never lose typed work
  useEffect(() => {
    if (initialProduct || cloneSource || verificationResult) return;
    if (
      !name.trim() &&
      images.length === 0 &&
      !sellingPrice.trim() &&
      !originalPrice.trim() &&
      !salePrice.trim() &&
      !affiliateUrl.trim() &&
      sizes.length === 0 &&
      colors.length === 0 &&
      specsList.length === 0
    ) {
      return;
    }
    try {
      localStorage.setItem(
        getDraftKey(productType),
        JSON.stringify({
          productType,
          name,
          productCode,
          sku,
          brand,
          manufacturer,
          categoryId,
          subcategory,
          countryOfOrigin,
          collectionTag,
          shortDescription,
          fullDescription,
          highlightsText,
          images,
          videoUrl,
          productCurrency,
          originalPrice,
          sellingPrice,
          salePrice,
          discountPercentInput,
          wholesalePrice,
          shippingCost,
          taxInfo,
          affiliateUrl,
          totalStock,
          lowStockThreshold,
          packageContents,
          numberOfPieces,
          packageQuantity,
          packageLength,
          packageWidth,
          packageHeight,
          packageWeight,
          shippingWeight,
          includedAccessories,
          estimatedDelivery,
          shippingInfo,
          returnPolicy,
          colors,
          sizes,
          customSizeInput,
          shoeRangeStart,
          shoeRangeEnd,
          shoeRangeStock,
          variations,
          specsList,
          validityUnit,
          validityValue,
        })
      );
    } catch {
      // ignore storage quota
    }
  }, [
    initialProduct,
    cloneSource,
    verificationResult,
    productType,
    name,
    productCode,
    sku,
    brand,
    manufacturer,
    categoryId,
    subcategory,
    countryOfOrigin,
    collectionTag,
    shortDescription,
    fullDescription,
    highlightsText,
    images,
    videoUrl,
    productCurrency,
    originalPrice,
    sellingPrice,
    salePrice,
    discountPercentInput,
    wholesalePrice,
    shippingCost,
    taxInfo,
    affiliateUrl,
    totalStock,
    lowStockThreshold,
    packageContents,
    numberOfPieces,
    packageQuantity,
    packageLength,
    packageWidth,
    packageHeight,
    packageWeight,
    shippingWeight,
    includedAccessories,
    estimatedDelivery,
    shippingInfo,
    returnPolicy,
    colors,
    sizes,
    customSizeInput,
    shoeRangeStart,
    shoeRangeEnd,
    shoeRangeStock,
    variations,
    specsList,
    validityUnit,
    validityValue,
  ]);

  const clearSavedDraft = () => {
    try {
      localStorage.removeItem(getDraftKey(productType));
      if (!isSubmissionMode) {
        localStorage.removeItem('shopnexa_product_editor_draft_v1');
      }
    } catch {
      // ignore
    }
  };

  const variationStats = useMemo(() => {
    const hasExplicitColorStock = colors.some((c) => c.stock > 0);
    const hasExplicitSizeStock = sizes.some((s) => s.stock > 0);
    const hasExplicitVarStock = variations.some((v) => v.stock > 0);
    const availColors = colors.filter((c) => c.name.trim() && c.is_available && (!hasExplicitColorStock || c.stock > 0)).length;
    const availSizes = sizes.filter((s) => s.label.trim() && s.is_available && (!hasExplicitSizeStock || s.stock > 0)).length;
    const validVars =
      variations.length > 0
        ? variations.filter(
            (v) =>
              (v.variant_name.trim() || v.model_name.trim() || v.material.trim()) &&
              v.is_available &&
              (!hasExplicitVarStock || v.stock > 0)
          ).length
        : availColors > 0 && availSizes > 0
        ? availColors * availSizes
        : Math.max(availColors, availSizes, 1);
    return { availColors, availSizes, validVars };
  }, [colors, sizes, variations]);

  // Live currency conversion & exact discount calculation preview
  const pricePreview = useMemo(() => {
    const rawOriginal = parseNum(originalPrice, 0);
    const rawSelling = parseNum(sellingPrice, 0);
    const rawSale = parseNum(salePrice, 0);
    const discountCalc = calculateExactDiscount(
      Number.isFinite(rawOriginal) ? rawOriginal : 0,
      Number.isFinite(rawSelling) ? rawSelling : 0,
      Number.isFinite(rawSale) ? rawSale : 0
    );
    const active = discountCalc.activePrice;
    const inBdt = convertCurrency(active, productCurrency, 'BDT', exchangeRates);
    const inUsd = convertCurrency(active, productCurrency, 'USD', exchangeRates);
    return {
      active,
      discountCalc,
      bdtText: `৳${Math.round(inBdt).toLocaleString()}`,
      usdText: `$${inUsd.toFixed(2)}`,
    };
  }, [originalPrice, sellingPrice, salePrice, productCurrency, exchangeRates]);

  const syncDiscountFromPrices = (nextOriginalStr: string, nextSellingStr: string, nextSaleStr: string) => {
    const o = parseNum(nextOriginalStr, 0);
    const s = parseNum(nextSellingStr, 0);
    const sl = parseNum(nextSaleStr, 0);
    const calc = calculateExactDiscount(
      Number.isFinite(o) ? o : 0,
      Number.isFinite(s) ? s : 0,
      Number.isFinite(sl) ? sl : 0
    );
    setDiscountPercentInput(calc.hasDiscount ? formatDiscountPercent(calc.discountPercent) : '');
  };

  const handleDiscountPercentChange = (val: string) => {
    setDiscountPercentInput(val);
    if (!val.trim()) {
      setSalePrice('');
      return;
    }
    const pct = parseNum(val, Number.NaN);
    if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) {
      return;
    }
    const o = parseNum(originalPrice, 0);
    const s = parseNum(sellingPrice, 0);
    const base = Number.isFinite(o) && o > 0 ? o : Number.isFinite(s) && s > 0 ? s : 0;
    if (base > 0) {
      const computedSale = Number((base * (1 - pct / 100)).toFixed(2));
      setSalePrice(String(computedSale));
    }
  };

  const reportError = (field: string, error: string, fixHint: string, code?: string) => {
    const localizedError = translateApiMessage(error, language);
    const localizedHint = translateApiMessage(fixHint, language);
    setErrorReport({
      field,
      fieldLabel: getFieldLabel(field, language),
      code,
      error: localizedError,
      fixHint: localizedHint,
    });
    showToast(localizedError, 'error');
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Upload a single file with XHR progress, explicit validation & automatic retry on transient network drops
  const uploadSingleFileAttempt = (file: File, expectedKind: 'image' | 'video'): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!activeAuthToken) {
        reject({
          field: 'auth',
          fatal: true,
          error: isSubmissionMode
            ? tr(language, 'Upload session not found.', 'আপলোড সেশন পাওয়া যায়নি।')
            : tr(language, 'Admin session not found.', 'অ্যাডমিন সেশন পাওয়া যায়নি।'),
          fixHint: isSubmissionMode
            ? tr(language, 'Please unlock with the upload password again.', 'দয়া করে আবার আপলোড পাসওয়ার্ড দিয়ে লগইন করুন।')
            : tr(language, 'Please sign in as admin again.', 'পুনরায় অ্যাডমিন হিসেবে লগইন করুন।'),
        });
        return;
      }
      if (file.size === 0) {
        reject({
          field: expectedKind === 'video' ? 'video_url' : 'images',
          fatal: true,
          error: tr(language, `"${file.name}" is empty (0 bytes).`, `"${file.name}" ফাইলটি খালি (০ বাইট)।`),
          fixHint: tr(language, 'Choose a valid non-empty file.', 'সঠিক ও কার্যকরী একটি ফাইল নির্বাচন করুন।'),
        });
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        reject({
          field: expectedKind === 'video' ? 'video_url' : 'images',
          fatal: true,
          error: tr(
            language,
            `"${file.name}" exceeds 20 MB (${(file.size / 1024 / 1024).toFixed(1)} MB).`,
            `"${file.name}" ফাইলের সাইজ ২০ মেগাবাইটের বেশি (${(file.size / 1024 / 1024).toFixed(1)} মেগাবাইট)।`
          ),
          fixHint: tr(language, 'Select a file smaller than 20 MB.', '২০ মেগাবাইটের কম সাইজের ছবি বা ভিডিও নির্বাচন করুন।'),
        });
        return;
      }
      const allowedSet = expectedKind === 'video' ? ALLOWED_VIDEO_MIME : ALLOWED_IMAGE_MIME;
      if (file.type && !allowedSet.has(file.type.toLowerCase())) {
        reject({
          field: expectedKind === 'video' ? 'video_url' : 'images',
          fatal: true,
          error: tr(
            language,
            `"${file.name}" format (${file.type}) is not supported.`,
            `"${file.name}" ফাইলের ফরম্যাট (${file.type}) সমর্থিত নয়।`
          ),
          fixHint:
            expectedKind === 'video'
              ? tr(language, 'Only MP4 or WebM video files are supported.', 'শুধু এমপি৪ বা ওয়েবএম ভিডিও আপলোড করুন।')
              : tr(language, 'Only JPG, PNG, WEBP, or GIF images are supported.', 'শুধু জেপিজি, পিএনজি, ওয়েবপি বা জিআইএফ ছবি আপলোড করুন।'),
        });
        return;
      }

      const fd = new FormData();
      fd.append('file', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', isSubmissionMode ? '/api/pm/upload' : '/api/upload', true);
      xhr.timeout = 75000;
      xhr.setRequestHeader('Authorization', `Bearer ${activeAuthToken}`);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable) {
          setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && data?.ok && data?.url) {
            resolve(data.url as string);
          } else {
            const transient = xhr.status === 502 || xhr.status === 503 || xhr.status === 504 || xhr.status === 0;
            reject({
              field: data.field || (expectedKind === 'video' ? 'video_url' : 'images'),
              fatal: !transient,
              code: data.code,
              error: data.error || tr(language, `File upload failed (status ${xhr.status}).`, `ফাইল আপলোড ব্যর্থ হয়েছে (কোড: ${xhr.status})।`),
              fixHint:
                data.fix_hint ||
                tr(language, 'Check file size and format and try again.', 'ফাইলের সাইজ ও ফরম্যাট যাচাই করে আবার চেষ্টা করুন।'),
            });
          }
        } catch {
          const transient = xhr.status >= 500 || xhr.status === 0;
          reject({
            field: expectedKind === 'video' ? 'video_url' : 'images',
            fatal: !transient,
            error: tr(
              language,
              `Unexpected server response (status ${xhr.status}).`,
              `সার্ভার থেকে অপ্রত্যাশিত উত্তর পাওয়া গেছে (স্ট্যাটাস ${xhr.status})।`
            ),
            fixHint: tr(language, 'Try again or run Upload System Diagnostics.', 'কিছুক্ষণ পর আবার চেষ্টা করুন বা আপলোড ডায়াগনস্টিকস পরীক্ষা করুন।'),
          });
        }
      };

      xhr.onerror = () => {
        reject({
          field: 'network',
          fatal: false,
          error: tr(language, 'Network disconnected during upload.', 'নেটওয়ার্ক বিচ্ছিন্ন হওয়ায় ফাইল আপলোড সম্পন্ন হয়নি।'),
          fixHint: tr(language, 'Check your internet connection and retry.', 'আপনার ইন্টারনেট সংযোগ পরীক্ষা করে পুনরায় ছবি আপলোড করুন।'),
        });
      };

      xhr.ontimeout = () => {
        reject({
          field: 'network',
          fatal: false,
          error: tr(language, 'Upload timed out after 75 seconds.', 'ফাইল আপলোড করতে ৭৫ সেকেন্ডের বেশি সময় লেগেছে (সার্ভার টাইমআউট)।'),
          fixHint: tr(language, 'Use a smaller file or check connection speed.', 'ছোট সাইজের ছবি ব্যবহার করুন অথবা ইন্টারনেট গতি পরীক্ষা করুন।'),
        });
      };

      xhr.send(fd);
    });
  };

  const uploadSingleFile = async (file: File, expectedKind: 'image' | 'video'): Promise<string> => {
    let lastErr: any = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await uploadSingleFileAttempt(file, expectedKind);
      } catch (err: any) {
        lastErr = err;
        if (err?.fatal || attempt === 3) throw err;
        await fetch('/api/health', { cache: 'no-store' }).catch(() => null);
        await new Promise((r) => setTimeout(r, attempt * 900));
      }
    }
    throw lastErr;
  };

  const handleUploadMedia = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'image' | 'video' | { colorIdx: number }
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';

    setErrorReport(null);
    setMediaUploading(true);
    setUploadProgress(0);

    try {
      let uploadedCount = 0;
      for (let i = 0; i < files.length; i++) {
        const rawFile = files[i];
        setUploadLabel(
          tr(
            language,
            `Optimizing & uploading (${i + 1}/${files.length}): ${rawFile.name}`,
            `অপ্টিমাইজ ও আপলোড হচ্ছে (${i + 1}/${files.length}): ${rawFile.name}`
          )
        );
        setUploadProgress(5);
        const preparedFile = target === 'video' ? rawFile : await optimizeProductImage(rawFile);
        const url = await uploadSingleFile(preparedFile, target === 'video' ? 'video' : 'image');

        if (target === 'image') {
          setImages((prev) => (prev.includes(url) ? prev : [...prev, url]));
        } else if (target === 'video') {
          setVideoUrl(url);
        } else {
          setColors((prev) =>
            prev.map((c, idx) => (idx === target.colorIdx ? { ...c, images: [...c.images, url] } : c))
          );
        }
        uploadedCount += 1;
      }
      showToast(
        tr(
          language,
          `${uploadedCount} media file(s) uploaded and saved`,
          `${uploadedCount}টি মিডিয়া সফলভাবে আপলোড ও সংরক্ষিত হয়েছে`
        ),
        'success'
      );
      } catch (err: any) {
      reportError(
        err?.field || 'images',
        err?.error || tr(language, 'Media upload failed.', 'মিডিয়া আপলোড ব্যর্থ হয়েছে।'),
        err?.fixHint || tr(language, 'Select a valid JPG/PNG/WEBP image.', 'দয়া করে জেপিজি, পিএনজি বা ওয়েবপি ফরম্যাটের বৈধ ফাইল নির্বাচন করুন।'),
        err?.code
      );
    } finally {
      setMediaUploading(false);
      setUploadProgress(0);
      setUploadLabel('');
    }
  };

  const handleAddImageUrl = () => {
    const raw = newImageUrl.trim();
    if (!raw) {
      reportError(
        'images',
        tr(language, 'Image URL field is empty.', 'ছবির লিংক খালি রয়েছে।'),
        tr(language, 'Enter a valid https:// or /uploads/ image URL.', 'একটি সঠিক ছবির ওয়েব লিংক লিখুন।')
      );
      return;
    }
    const isValid = /^https?:\/\/.+/i.test(raw) || raw.startsWith('/uploads/') || raw.startsWith('/assets/');
    if (!isValid) {
      reportError(
        'images',
        tr(
          language,
          'Invalid image URL. Must start with http://, https:// or /uploads/.',
          'ছবির লিংকটি বৈধ নয়। সঠিক ওয়েব ঠিকানা বা আপলোড পাথ দিন।'
        ),
        tr(
          language,
          'Paste a valid image URL or use "Upload Images from Device".',
          'সঠিক ছবির লিংক পেস্ট করুন অথবা "ডিভাইস থেকে ছবি আপলোড" বোতামে চাপ দিন।'
        )
      );
      return;
    }
    setErrorReport(null);
    setImages((prev) => (prev.includes(raw) ? prev : [...prev, raw]));
    setNewImageUrl('');
  };

  const parseDirectSizeEntries = (rawInput: string, stockVal: number): ProductSize[] => {
    const tokens = rawInput
      .split(/[,\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    const results: ProductSize[] = [];
    for (const token of tokens) {
      const key = token.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        category_type: /^\d+(\.\d+)?$/.test(normalizeNumericInput(token)) ? 'shoes' : 'general',
        size_system: 'Custom',
        label: token,
        measurements: {},
        stock: stockVal,
        price_override: null,
        is_available: true,
      });
    }
    return results;
  };

  const handleAddDirectSizes = () => {
    const stock = Math.max(0, Math.round(parseNum(shoeRangeStock, 0) || 0));
    const additions = parseDirectSizeEntries(customSizeInput, stock);
    if (additions.length === 0) {
      reportError(
        'sizes',
        tr(language, 'Enter at least one size or number first.', 'আগে অন্তত একটি সাইজ বা সংখ্যা লিখুন।'),
        tr(language, 'Type numbers or size labels separated by commas.', 'আপনার পছন্দের সংখ্যা বা সাইজ লিখে "+ সাইজ যোগ করুন" চাপুন।')
      );
      return;
    }

    setSizes((prev) => {
      const existingLabels = new Set(prev.map((x) => x.label.trim().toLowerCase()));
      const uniqueNew = additions.filter((a) => !existingLabels.has(a.label.trim().toLowerCase()));
      return [...prev, ...uniqueNew];
    });
    setCustomSizeInput('');
    setErrorReport(null);
    showToast(
      tr(language, `Added ${additions.length} size(s)`, `${additions.length}টি সাইজ যোগ করা হয়েছে`),
      'success'
    );
  };

  const handleAddShoeRangeExpanded = () => {
    const start = Math.round(parseNum(shoeRangeStart, Number.NaN));
    const end = Math.round(parseNum(shoeRangeEnd, Number.NaN));
    const stock = Math.max(0, Math.round(parseNum(shoeRangeStock, 0) || 0));

    // If user typed non-numeric sizes (like "S" and "L", or only "L"), add them cleanly instead of rejecting!
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end <= 0) {
      const combinedTokens = [shoeRangeStart.trim(), shoeRangeEnd.trim()].filter(Boolean).join(', ');
      const additions = parseDirectSizeEntries(combinedTokens, stock);
      if (additions.length === 0) {
        reportError(
          'sizes',
          tr(language, 'Enter sizes or numbers first.', 'আগে সাইজ বা সংখ্যা লিখুন।'),
          tr(language, 'Type any size like L, XL, 40 or 42.', 'আপনি যেকোনো ইংরেজি, বাংলা বা সংখ্যার সাইজ লিখতে পারেন (যেমন: L, XL, 40)।')
        );
        return;
      }
      setSizes((prev) => {
        const existingLabels = new Set(prev.map((x) => x.label.trim().toLowerCase()));
        const uniqueNew = additions.filter((a) => !existingLabels.has(a.label.trim().toLowerCase()));
        return [...prev, ...uniqueNew];
      });
      setShoeRangeStart('');
      setShoeRangeEnd('');
      setErrorReport(null);
      showToast(
        tr(language, `Added ${additions.length} size(s)`, `${additions.length}টি সাইজ যোগ করা হয়েছে`),
        'success'
      );
      return;
    }

    if (start > end) {
      reportError(
        'sizes',
        tr(language, 'Start size cannot exceed end size.', 'শুরু সংখ্যা শেষ সংখ্যার চেয়ে বড় হতে পারবে না।'),
        tr(language, 'Enter a smaller start number and larger end number.', 'শুরুতে ছোট সংখ্যা এবং শেষে বড় সংখ্যা লিখুন।')
      );
      return;
    }
    if (end - start > 50) {
      reportError(
        'sizes',
        tr(language, 'Cannot generate more than 50 sizes at once.', 'একসাথে ৫০টির বেশি সাইজ তৈরি করা যাবে না।'),
        tr(language, 'Choose a smaller numeric range.', 'একটি সংক্ষিপ্ত রেঞ্জ দিন।')
      );
      return;
    }

    const additions: ProductSize[] = [];
    for (let s = start; s <= end; s++) {
      additions.push({
        category_type: 'shoes',
        size_system: 'Custom',
        label: String(s),
        measurements: { length: '' },
        stock,
        price_override: null,
        is_available: true,
      });
    }

    setSizes((prev) => {
      const existingLabels = new Set(prev.map((x) => x.label.trim().toLowerCase()));
      const uniqueNew = additions.filter((a) => !existingLabels.has(a.label.trim().toLowerCase()));
      return [...prev, ...uniqueNew];
    });
    setShoeRangeStart('');
    setShoeRangeEnd('');
    setErrorReport(null);
    showToast(
      tr(language, `Added sizes ${start} to ${end}`, `${start} থেকে ${end} পর্যন্ত সাইজ যোগ করা হয়েছে`),
      'success'
    );
  };

  const handleAddShoeRangeSingleLine = () => {
    const startRaw = shoeRangeStart.trim();
    const endRaw = shoeRangeEnd.trim();
    const stock = Math.max(0, Math.round(parseNum(shoeRangeStock, 0) || 0));

    if (!startRaw && !endRaw) {
      reportError(
        'sizes',
        tr(language, 'Enter a size or range first.', 'সাইজ বা রেঞ্জ লিখুন।'),
        tr(language, 'Type any size or start/end values.', 'আপনার পছন্দের যেকোনো সাইজ বা শুরু-শেষ মান লিখুন।')
      );
      return;
    }

    const label =
      startRaw && endRaw
        ? language === 'bn'
          ? `${startRaw} থেকে ${endRaw}`
          : `${startRaw} to ${endRaw}`
        : startRaw || endRaw;

    setSizes((prev) => {
      if (prev.some((x) => x.label.trim().toLowerCase() === label.toLowerCase())) return prev;
      return [
        ...prev,
        {
          category_type: /^\d+$/.test(normalizeNumericInput(startRaw)) ? 'shoes' : 'general',
          size_system: 'Custom',
          label,
          measurements: { length: '' },
          stock,
          price_override: null,
          is_available: true,
        },
      ];
    });
    setShoeRangeStart('');
    setShoeRangeEnd('');
    setErrorReport(null);
    showToast(tr(language, `Added "${label}"`, `"${label}" সাইজ যোগ করা হয়েছে`), 'success');
  };

  const handleQuickAddColor = (preset: { en: string; bn: string; hex: string }) => {
    const colorName = language === 'bn' ? preset.bn : preset.en;
    setColors((prev) => {
      if (
        prev.some(
          (c) =>
            c.name.trim().toLowerCase() === preset.en.toLowerCase() ||
            c.name.trim().toLowerCase() === preset.bn.toLowerCase()
        )
      ) {
        return prev;
      }
      return [
        ...prev,
        {
          name: colorName,
          hex_code: preset.hex,
          images: [],
          is_available: true,
          stock: 0,
          sku: '',
          price_override: null,
        },
      ];
    });
  };

  const applySpecTemplate = (template: 'clothing' | 'electronics' | 'shoes') => {
    const keys = SPEC_TEMPLATES[template].map((item) => (language === 'bn' ? item.bn : item.en));
    const existingKeys = new Set(specsList.map((s) => s.key));
    const additions = keys.filter((k) => !existingKeys.has(k)).map((key) => ({ key, value: '' }));
    setSpecsList((prev) => [...prev, ...additions]);
  };

  const resetForNextProduct = (preserveBatchBanner = false) => {
    requestIdRef.current = createRequestId();
    setName('');
    setProductCode('');
    setSku('');
    setBrand('');
    setManufacturer('');
    setSubcategory('');
    setCountryOfOrigin('');
    setCollectionTag('');
    setShortDescription('');
    setFullDescription('');
    setHighlightsText('');
    setImages([]);
    setNewImageUrl('');
    setBrokenImages({});
    setVideoUrl('');
    setOriginalPrice('');
    setSellingPrice('');
    setSalePrice('');
    setDiscountPercentInput('');
    setWholesalePrice('');
    setShippingCost('');
    setTaxInfo('');
    setTotalStock(productType === 'affiliate' ? '100' : '20');
    setLowStockThreshold('');
    setPackageContents('');
    setNumberOfPieces('');
    setPackageQuantity('');
    setPackageLength('');
    setPackageWidth('');
    setPackageHeight('');
    setPackageWeight('');
    setShippingWeight('');
    setIncludedAccessories('');
    setAffiliateUrl('');
    setEstimatedDelivery('');
    setShippingInfo('');
    setReturnPolicy('');
    setColors([]);
    setSizes([]);
    setCustomSizeInput('');
    setShoeRangeStart('');
    setShoeRangeEnd('');
    setShoeRangeStock('');
    setVariations([]);
    setSpecsList([]);
    setErrorReport(null);
    setVerificationResult(null);
    setSavedProductId(null);
    setCopiedProductLink(false);
    setValidityUnit('none');
    setValidityValue('');
    setResetValidity(false);
    setSavedExpiresAt(null);
    if (!preserveBatchBanner) {
      setLastBatchProductLink(null);
    }
    setStatus('active');
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const submitProduct = async (keepAdding = false) => {
    if (saving) return;
    setErrorReport(null);

    if (!activeAuthToken) {
      reportError(
        'auth',
        isSubmissionMode
          ? tr(language, 'Upload session missing or expired.', 'আপলোড সেশন পাওয়া যায়নি বা মেয়াদ শেষ হয়েছে।')
          : tr(language, 'Admin session missing or expired.', 'অ্যাডমিন সেশন পাওয়া যায়নি বা মেয়াদ শেষ হয়েছে।'),
        isSubmissionMode
          ? tr(language, 'Please enter the Product Upload password again.', 'দয়া করে আবার প্রোডাক্ট আপলোড পাসওয়ার্ড দিয়ে ঢুকুন।')
          : tr(language, 'Please sign in to the Admin Console again.', 'দয়া করে পুনরায় অ্যাডমিন প্যানেলে লগইন করুন।')
      );
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      reportError(
        'name',
        tr(language, 'Product name is required.', 'পণ্যের নাম লেখা হয়নি।'),
        tr(language, 'Enter the product title under Section 1 (Basic Information).', '"১. মৌলিক তথ্য" অংশে পণ্যের নাম লিখুন।')
      );
      return;
    }

    if (!categoryId || !categories.some((c) => c.id === categoryId)) {
      reportError(
        'category_id',
        tr(language, 'Please select a valid category.', 'সঠিক ক্যাটাগরি নির্বাচন করা হয়নি।'),
        tr(language, 'Choose a valid category from the dropdown.', 'তালিকা থেকে একটি বৈধ ক্যাটাগরি বেছে নিন।')
      );
      return;
    }

    const parsedSelling = sellingPrice.trim() ? parseNum(sellingPrice, Number.NaN) : 0;
    const parsedSale = salePrice.trim() ? parseNum(salePrice, Number.NaN) : 0;
    const parsedOriginal = originalPrice.trim() ? parseNum(originalPrice, Number.NaN) : 0;
    const parsedWholesale = wholesalePrice.trim() ? parseNum(wholesalePrice, 0) : 0;
    const parsedShipping = shippingCost.trim() ? parseNum(shippingCost, 0) : 0;
    const parsedStock = totalStock.trim() ? parseNum(totalStock, Number.NaN) : 0;

    if (
      (sellingPrice.trim() && Number.isNaN(parsedSelling)) ||
      (salePrice.trim() && Number.isNaN(parsedSale)) ||
      (originalPrice.trim() && Number.isNaN(parsedOriginal))
    ) {
      reportError(
        'selling_price',
        tr(language, 'Price fields must contain valid numbers.', 'দামের ঘরে সঠিক সংখ্যা দেওয়া হয়নি।'),
        tr(
          language,
          'Enter digits only (e.g. 1081 or 19.99) without currency symbols.',
          'দামের ঘরে শুধু সংখ্যা লিখুন (যেমন: ১০৮১), কোনো অক্ষর লিখবেন না।'
        )
      );
      return;
    }

    const effectiveOriginal = Number.isFinite(parsedOriginal) && parsedOriginal > 0 ? parsedOriginal : 0;
    const effectiveSale = Number.isFinite(parsedSale) && parsedSale > 0 ? parsedSale : 0;
    const effectiveSelling =
      Number.isFinite(parsedSelling) && parsedSelling > 0
        ? parsedSelling
        : effectiveSale > 0
        ? effectiveSale
        : effectiveOriginal > 0
        ? effectiveOriginal
        : 0;

    if (effectiveSelling < 0 || effectiveSale < 0 || effectiveOriginal < 0 || parsedWholesale < 0 || parsedShipping < 0) {
      reportError(
        'selling_price',
        tr(language, 'Product prices cannot be negative.', 'পণ্যের দাম ঋণাত্মক হতে পারবে না।'),
        tr(language, 'Enter 0 or a positive number.', '০ বা তার বেশি বৈধ মূল্য লিখুন।')
      );
      return;
    }

    if (productType === 'own' && status === 'active' && effectiveSelling <= 0 && effectiveSale <= 0 && effectiveOriginal <= 0) {
      reportError(
        'selling_price',
        tr(
          language,
          'Active own products require a price greater than 0.',
          'নিজস্ব পণ্য মূল পেজে প্রকাশ (সক্রিয়) করতে হলে একটি মূল্য (০-এর বেশি) লিখতে হবে।'
        ),
        tr(
          language,
          'Enter a selling, offer, or original price (e.g. 1081) or save as Draft.',
          'বিক্রয় মূল্য, অফার মূল্য বা আসল দাম লিখুন (যেমন: ১০৮১) অথবা স্ট্যাটাস "খসড়া" করুন।'
        )
      );
      return;
    }

    if (Number.isNaN(parsedStock) || parsedStock < 0) {
      reportError(
        'total_stock',
        tr(language, 'Invalid stock quantity.', 'মোট স্টকের পরিমাণ সঠিক নয়।'),
        tr(language, 'Enter a whole number 0 or higher.', 'স্টকের ঘরে ০ বা তার বেশি পূর্ণ সংখ্যা দিন।')
      );
      return;
    }

    if (productType === 'affiliate') {
      const cleanAff = affiliateUrl.trim();
      if (!cleanAff || !/^https?:\/\/.+/i.test(cleanAff)) {
        reportError(
          'affiliate_url',
          tr(language, 'Valid Trusted Partner URL is required.', 'বিশ্বস্ত পার্টনার পণ্যের জন্য সঠিক পার্টনার লিংক প্রয়োজন।'),
          tr(language, 'Enter a full URL starting with https://.', 'সঠিক সম্পূর্ণ ওয়েব লিংক দিন।')
        );
        return;
      }
    }

    // Silently ignore empty placeholder color rows instead of blocking upload
    const committedColors = colors.filter((c) => c.name.trim());

    // Auto-include any pending typed custom sizes or range entries (numeric OR text like "L", "XL", "S")
    const defaultSizeStock = Math.max(0, Math.round(parseNum(shoeRangeStock, 0) || 0));
    const committedSizes: ProductSize[] = sizes.filter((s) => s.label.trim());
    const seenSizeLabels = new Set(committedSizes.map((s) => s.label.trim().toLowerCase()).filter(Boolean));

    const appendPendingSizeTokens = (rawTokens: string) => {
      if (!rawTokens.trim()) return;
      for (const entry of parseDirectSizeEntries(rawTokens, defaultSizeStock)) {
        const key = entry.label.trim().toLowerCase();
        if (!seenSizeLabels.has(key)) {
          seenSizeLabels.add(key);
          committedSizes.push(entry);
        }
      }
    };

    appendPendingSizeTokens(customSizeInput);

    if (shoeRangeStart.trim() && shoeRangeEnd.trim()) {
      const rStart = Math.round(parseNum(shoeRangeStart, Number.NaN));
      const rEnd = Math.round(parseNum(shoeRangeEnd, Number.NaN));
      if (Number.isFinite(rStart) && Number.isFinite(rEnd) && rStart > 0 && rEnd >= rStart && rEnd - rStart <= 50) {
        for (let s = rStart; s <= rEnd; s++) {
          const lbl = String(s);
          const key = lbl.toLowerCase();
          if (!seenSizeLabels.has(key)) {
            seenSizeLabels.add(key);
            committedSizes.push({
              category_type: 'shoes',
              size_system: 'Custom',
              label: lbl,
              measurements: { length: '' },
              stock: defaultSizeStock,
              price_override: null,
              is_available: true,
            });
          }
        }
      } else {
        appendPendingSizeTokens(`${shoeRangeStart}, ${shoeRangeEnd}`);
      }
    } else {
      appendPendingSizeTokens(shoeRangeStart);
      appendPendingSizeTokens(shoeRangeEnd);
    }

    let resolvedValidityValue = 0;
    if (validityUnit !== 'none') {
      const parsedValidity = validityValue.trim() ? parseNum(validityValue, Number.NaN) : Number.NaN;
      if (!Number.isFinite(parsedValidity) || !Number.isInteger(parsedValidity) || parsedValidity < 1) {
        reportError(
          'validity_value',
          tr(language, 'Enter a valid validity duration (1 or higher).', 'মেয়াদের ঘরে ১ বা তার বেশি সঠিক পূর্ণ সংখ্যা লিখুন।'),
          tr(
            language,
            'Enter the number of months or years this product should stay active, or select No Expiry.',
            'পণ্যটি কত মাস বা বছর চালু থাকবে তা লিখুন অথবা "মেয়াদ নেই (স্থায়ী)" নির্বাচন করুন।'
          )
        );
        return;
      }
      const maxValidity = validityUnit === 'years' ? 100 : 1200;
      if (parsedValidity > maxValidity) {
        reportError(
          'validity_value',
          validityUnit === 'years'
            ? tr(language, 'Maximum validity is 100 years.', 'সর্বোচ্চ ১০০ বছর পর্যন্ত মেয়াদ দেওয়া যাবে।')
            : tr(language, 'Maximum validity is 1200 months.', 'সর্বোচ্চ ১২০০ মাস পর্যন্ত মেয়াদ দেওয়া যাবে।'),
          tr(language, 'Choose a smaller duration in months or years.', 'দয়া করে মাস বা বছরের ঘরে যুক্তিসঙ্গত সংখ্যা লিখুন।')
        );
        return;
      }
      resolvedValidityValue = Math.round(parsedValidity);
    }

    setSaving(true);
    setRetryStatusText('');

    try {
      const specsObj: Record<string, string> = {};
      let autoSpecIdx = 1;
      const templateKeySet = new Set(
        Object.values(SPEC_TEMPLATES)
          .flat()
          .flatMap((item) => [item.en, item.bn])
      );
      for (const item of specsList) {
        const k = item.key.trim();
        const v = item.value.trim();
        if (!k && !v) continue;
        if (k && v) {
          specsObj[k] = v;
        } else if (!k && v) {
          const autoKey = language === 'bn' ? `বিবরণ ${autoSpecIdx++}` : `Detail ${autoSpecIdx++}`;
          specsObj[autoKey] = v;
        } else if (k && !v && !templateKeySet.has(k)) {
          specsObj[k] = '✓';
        }
      }

      const committedVariations = variations
        .filter(
          (v) =>
            v.variant_name.trim() ||
            v.model_name.trim() ||
            v.model_number.trim() ||
            v.material.trim() ||
            v.style.trim() ||
            v.sku.trim() ||
            v.price > 0
        )
        .map((v) => ({
          ...v,
          variant_name: v.variant_name.trim() || v.model_name.trim() || v.model_number.trim() || v.material.trim() || 'Standard',
          price: Math.max(0, parseNum(v.price, 0) || 0),
          stock: Math.max(0, Math.round(parseNum(v.stock, 0) || 0)),
        }));

      const hasEffectiveOwnStock =
        Math.round(parsedStock) > 0 ||
        committedColors.some((c) => Math.max(0, Math.round(parseNum(c.stock, 0) || 0)) > 0) ||
        committedSizes.some((s) => Math.max(0, Math.round(parseNum(s.stock, 0) || 0)) > 0) ||
        committedVariations.some((v) => v.stock > 0);

      if (productType === 'own' && status === 'active' && !hasEffectiveOwnStock) {
        setSaving(false);
        reportError(
          'total_stock',
          tr(
            language,
            'Active own products need at least 1 unit in stock so customers can order.',
            'নিজস্ব পণ্য মূল পেজে চালু করতে অন্তত ১টি স্টক সংখ্যা লিখতে হবে (নইলে ক্রেতা অর্ডার করতে পারবেন না)।'
          ),
          tr(
            language,
            'Enter Total Stock Quantity (e.g. 20) or add stock to colors/sizes/variations, or set Status to Draft.',
            'মোট স্টক সংখ্যা ঘরে ১ বা তার বেশি লিখুন (যেমন: ২০), অথবা রঙ/সাইজ/ভ্যারিয়েশনে স্টক দিন, অথবা স্ট্যাটাস "খসড়া" করুন।'
          )
        );
        return;
      }

      const payload = {
        request_id: requestIdRef.current,
        product_type: productType,
        product_code: productCode.trim(),
        sku: sku.trim(),
        name: cleanName,
        brand: brand.trim(),
        manufacturer: manufacturer.trim(),
        category_id: categoryId,
        subcategory: subcategory.trim(),
        country_of_origin: countryOfOrigin.trim(),
        status,
        short_description: shortDescription.trim(),
        full_description: fullDescription.trim(),
        highlights: highlightsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
        images,
        video_url: videoUrl.trim(),
        is_featured: isFeatured,
        is_new_arrival: isNewArrival,
        is_trending: isTrending,
        is_best_seller: isBestSeller,
        is_special_offer: isSpecialOffer,
        is_recommended: isRecommended,
        collection_tag: collectionTag.trim(),
        currency: productCurrency,
        original_price: effectiveOriginal,
        selling_price: effectiveSelling,
        sale_price: effectiveSale,
        wholesale_price: Number.isFinite(parsedWholesale) ? parsedWholesale : 0,
        shipping_cost: Number.isFinite(parsedShipping) ? parsedShipping : 0,
        tax_info: taxInfo.trim(),
        total_stock: Math.round(parsedStock),
        low_stock_threshold: lowStockThreshold.trim() ? Math.max(0, Math.round(parseNum(lowStockThreshold, 0) || 0)) : 0,
        package_contents: packageContents.trim(),
        number_of_pieces: numberOfPieces.trim() ? Math.max(0, Math.round(parseNum(numberOfPieces, 0) || 0)) : 0,
        package_quantity: packageQuantity.trim() ? Math.max(0, Math.round(parseNum(packageQuantity, 0) || 0)) : 0,
        package_length: packageLength.trim(),
        package_width: packageWidth.trim(),
        package_height: packageHeight.trim(),
        package_weight: packageWeight.trim(),
        shipping_weight: shippingWeight.trim(),
        included_accessories: includedAccessories.trim(),
        affiliate_url: affiliateUrl.trim(),
        estimated_delivery: estimatedDelivery.trim(),
        shipping_info: shippingInfo.trim(),
        return_policy: returnPolicy.trim(),
        validity_unit: validityUnit,
        validity_value: resolvedValidityValue,
        reset_validity: resetValidity,
        tax_rate: initialProduct?.tax_rate ?? 0,
        size_chart: initialProduct?.size_chart || [],
        specs: specsObj,
        colors: committedColors.map((c) => ({
          ...c,
          name: c.name.trim(),
          stock: Math.max(0, Math.round(parseNum(c.stock, 0) || 0)),
          price_override:
            c.price_override !== null && c.price_override !== undefined && String(c.price_override) !== ''
              ? parseNum(c.price_override, 0)
              : null,
        })),
        sizes: committedSizes.map((s) => ({
          ...s,
          label: s.label.trim(),
          stock: Math.max(0, Math.round(parseNum(s.stock, 0) || 0)),
          price_override:
            s.price_override !== null && s.price_override !== undefined && String(s.price_override) !== ''
              ? parseNum(s.price_override, 0)
              : null,
        })),
        variations: committedVariations,
      };

      const url = isSubmissionMode
        ? submissionId
          ? `/api/pm/submissions/${submissionId}`
          : '/api/pm/submissions'
        : initialProduct
        ? `/api/admin/products/${initialProduct.id}`
        : '/api/admin/products';
      const method = isSubmissionMode ? (submissionId ? 'PUT' : 'POST') : initialProduct ? 'PUT' : 'POST';
      const serializedBody = JSON.stringify(payload);

      let res: Response | null = null;
      let lastFetchErr: any = null;
      const MAX_SAVE_ATTEMPTS = 3;

      for (let attempt = 1; attempt <= MAX_SAVE_ATTEMPTS; attempt++) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 60000);
        try {
          res = await fetch(url, {
            method,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeAuthToken}`,
            },
            body: serializedBody,
            signal: controller.signal,
            keepalive: false,
          });
          window.clearTimeout(timeoutId);

          // Automatically retry on temporary proxy/gateway/wakeup responses
          if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < MAX_SAVE_ATTEMPTS) {
            setRetryStatusText(
              tr(
                language,
                `Reconnecting to server (attempt ${attempt + 1}/${MAX_SAVE_ATTEMPTS})...`,
                `সার্ভারের সাথে পুনরায় সংযোগ করা হচ্ছে (চেষ্টা ${attempt + 1}/${MAX_SAVE_ATTEMPTS})...`
              )
            );
            await fetch('/api/health', { cache: 'no-store' }).catch(() => null);
            await new Promise((r) => setTimeout(r, attempt * 1000));
            continue;
          }
          break;
        } catch (err: any) {
          window.clearTimeout(timeoutId);
          lastFetchErr = err;
          if (attempt < MAX_SAVE_ATTEMPTS) {
            setRetryStatusText(
              tr(
                language,
                `Connection interrupted — auto-retrying (${attempt + 1}/${MAX_SAVE_ATTEMPTS})...`,
                `সংযোগ সাময়িক বিচ্ছিন্ন হয়েছে — স্বয়ংক্রিয়ভাবে আবার চেষ্টা হচ্ছে (${attempt + 1}/${MAX_SAVE_ATTEMPTS})...`
              )
            );
            await fetch('/api/health', { cache: 'no-store' }).catch(() => null);
            await new Promise((r) => setTimeout(r, attempt * 1000));
            continue;
          }
          throw err;
        }
      }

      if (!res) {
        throw lastFetchErr || new Error('Network error');
      }

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        reportError(
          'server',
          tr(
            language,
            `Server returned invalid JSON (status ${res.status}).`,
            `সার্ভার থেকে সঠিক তথ্য পাওয়া যায়নি (কোড: ${res.status})।`
          ),
          tr(language, 'Verify the server is running and click Retry.', 'সার্ভার চালু আছে কিনা দেখুন এবং "আবার চেষ্টা করুন" বোতামে চাপ দিন।')
        );
        return;
      }

      if (!res.ok) {
        reportError(
          data?.field || 'server',
          data?.error || tr(language, `Product save failed (status ${res.status}).`, `পণ্য সংরক্ষণ ব্যর্থ হয়েছে (কোড: ${res.status})।`),
          data?.fix_hint || tr(language, 'Review the highlighted details and retry.', 'সব তথ্য যাচাই করে আবার চেষ্টা করুন।'),
          data?.code
        );
        return;
      }

      // Product is now safely saved in database! Clear local draft & isolate dashboard UI refresh
      clearSavedDraft();
      setSizes(committedSizes);
      setCustomSizeInput('');
      setShoeRangeStart('');
      setShoeRangeEnd('');
      const resolvedProductId = Number(data.id ?? initialProduct?.id ?? 0);
      setSavedProductId(resolvedProductId > 0 ? resolvedProductId : null);
      setSavedExpiresAt(typeof data.expires_at === 'string' && data.expires_at ? data.expires_at : null);
      setResetValidity(false);

      if (!isSubmissionMode && resolvedProductId > 0 && typeof data.name === 'string') {
        const savedProd = data as Product;
        upsertProductInStore(savedProd);

        const fillMissingLang = async (langCode: 'bn' | 'es' | 'en' | 'ar') => {
          if (!needsProductLangFetch(savedProd, langCode)) return;
          const browserTr = await translateProductInBrowser(savedProd, langCode);
          if (!browserTr) return;
          const persisted = await saveClientTranslationToServer(savedProd.id, langCode, browserTr, adminToken);
          const finalTr = persisted || browserTr;
          savedProd.translations = { ...(savedProd.translations || {}), [langCode]: finalTr };
          if (langCode === 'bn') {
            savedProd.bn_translation = finalTr;
          }
          upsertProductInStore({ ...savedProd });
        };

        // Ensure Bengali & Spanish complete promptly (up to 6s) before modal finishes, then warm English & Arabic in background
        await Promise.race([
          (async () => {
            await fillMissingLang('bn');
            await fillMissingLang('es');
          })(),
          new Promise<void>((resolve) => setTimeout(resolve, 6000)),
        ]);
        void (async () => {
          await fillMissingLang('bn');
          await fillMissingLang('es');
          await fillMissingLang('en');
          await fillMissingLang('ar');
        })();
      }

      try {
        await onSaved();
      } catch {
        // Non-blocking: product already persisted in DB; do not alarm user with save failure
      }

      if (isSubmissionMode) {
        showToast(
          submissionId
            ? tr(
                language,
                'Pending product updated! Waiting for admin approval.',
                'পেন্ডিং পণ্যটি আপডেট হয়েছে! অ্যাডমিন একসেপ্ট করলে পাবলিশ হবে।'
              )
            : tr(
                language,
                'Product submitted! It is pending on the Admin Dashboard until accepted.',
                'পণ্যটি সফলভাবে জমা হয়েছে! অ্যাডমিন ড্যাশবোর্ডে ঝুলে আছে — একসেপ্ট করলেই পাবলিশ হবে।'
              ),
          'success'
        );
        if (keepAdding && !submissionId) {
          resetForNextProduct(true);
        } else {
          onClose();
        }
        return;
      }

      const willShowOnMainPage = status !== 'draft';
      showToast(
        willShowOnMainPage
          ? productType === 'affiliate'
            ? initialProduct
              ? tr(
                  language,
                  'Trusted Partner product updated & live on Website (Buy Now redirects to partner store)!',
                  'বিশ্বস্ত পার্টনার পণ্য আপডেট হয়ে ওয়েবসাইটে লাইভ আছে (এখনই কিনুন চাপলে সরাসরি পার্টনার স্টোরে যাবে)!'
                )
              : tr(
                  language,
                  'Trusted Partner product published & live on Website!',
                  'বিশ্বস্ত পার্টনার পণ্য সফলভাবে প্রকাশিত হয়ে ওয়েবসাইটে লাইভ হয়েছে!'
                )
            : initialProduct
            ? tr(language, 'Own product updated & live on Main Page!', 'নিজস্ব পণ্য আপডেট হয়ে মূল পেজে লাইভ আছে!')
            : tr(language, 'Own product published & live on Main Page!', 'নিজস্ব পণ্যটি সফলভাবে প্রকাশিত হয়ে মূল পেজে চলে এসেছে!')
          : tr(
              language,
              'Product saved as Draft (Admin Only). Change Publish Status to Active to show on Website.',
              'পণ্যটি খসড়া হিসেবে সেভ হয়েছে। ওয়েবসাইটে দেখাতে প্রকাশনার অবস্থা "সক্রিয়" করুন।'
            ),
        'success'
      );

      if (keepAdding && !initialProduct) {
        if (resolvedProductId > 0) {
          setLastBatchProductLink({
            id: resolvedProductId,
            name: cleanName,
            url: getProductDirectUrl(resolvedProductId),
          });
        }
        resetForNextProduct(true);
      } else if (data.verification) {
        setVerificationResult(data.verification as ProductUploadVerification);
      } else {
        onClose();
      }
    } catch (err: any) {
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOffline) {
        reportError(
          'network',
          tr(
            language,
            'Your device appears offline. Your typed product details are safely saved as a local draft.',
            'আপনার ডিভাইসে ইন্টারনেট সংযোগ বন্ধ রয়েছে। আপনার লেখা সব তথ্য নিরাপদে সংরক্ষিত আছে।'
          ),
          tr(
            language,
            'Turn on mobile data or Wi-Fi and click Retry Save.',
            'মোবাইল ডেটা বা ওয়াইফাই চালু করে "আবার চেষ্টা করুন" বোতামে চাপ দিন।'
          )
        );
      } else if (err?.name === 'AbortError') {
        reportError(
          'network',
          tr(language, 'Server took too long to respond after multiple retries.', 'একাধিকবার চেষ্টা করার পরও সার্ভার থেকে উত্তর আসতে সময় বেশি লেগেছে।'),
          tr(
            language,
            'Check your internet connection and click Retry. None of your form data was lost.',
            'ইন্টারনেট সংযোগ পরীক্ষা করে "আবার চেষ্টা করুন" চাপ দিন। আপনার লেখা সব তথ্য অক্ষত আছে।'
          )
        );
      } else {
        reportError(
          'network',
          tr(
            language,
            'Could not reach server after 3 automatic retries. Your entered details are safely preserved.',
            'স্বয়ংক্রিয়ভাবে ৩ বার চেষ্টা করার পরও সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি। আপনার লেখা সব তথ্য অক্ষত আছে।'
          ),
          tr(
            language,
            'Wait a few seconds for your connection to stabilize and click Retry Save.',
            'সংযোগ স্বাভাবিক হলে কয়েক সেকেন্ড পর "আবার চেষ্টা করুন" চাপ দিন।'
          )
        );
      }
    } finally {
      setRetryStatusText('');
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitProduct();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-[#F5F7FA] rounded-2xl overflow-hidden text-zinc-800 w-full max-w-5xl max-h-[95dvh] flex flex-col border border-zinc-200 shadow-2xl">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white text-zinc-900 flex items-center justify-between border-b border-zinc-200 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-2xl font-semibold text-zinc-900 truncate">
              {isSubmissionMode
                ? submissionId
                  ? `${tr(language, 'Edit Pending Product:', 'পেন্ডিং পণ্য সম্পাদনা:')} ${initialProduct?.name || ''}`
                  : tr(language, 'Upload Product for Approval', 'অনুমোদনের জন্য পণ্য আপলোড করুন')
                : initialProduct
                ? `${tr(language, 'Edit Product:', 'পণ্য সম্পাদনা:')} ${initialProduct.name}`
                : cloneSource
                ? `${tr(language, 'Duplicate Product:', 'পণ্য কপি করে আপলোড:')} ${cloneSource.name}`
                : tr(language, 'Upload New Product', 'নতুন পণ্য আপলোড করুন')}
            </h2>
            <p className="text-[11px] sm:text-xs text-[#11245C] font-mono tabular-nums mt-0.5 truncate">
              {tr(language, 'Auto Calculation · Colors:', 'স্বয়ংক্রিয় হিসাব · রঙ:')} {variationStats.availColors} ·{' '}
              {tr(language, 'Sizes:', 'সাইজ:')} {variationStats.availSizes} ·{' '}
              {tr(language, 'Variations:', 'মোট ভ্যারিয়েশন:')} {variationStats.validVars}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr(language, 'Close', 'বন্ধ করুন')}
            className="text-zinc-500 hover:text-zinc-900 p-1 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Post-Upload 10-Point Verification Report Screen */}
        {verificationResult ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6 text-xs">
            <div
              className={`border p-4 sm:p-5 flex items-start gap-3 ${
                verificationResult.passed
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base sm:text-lg font-semibold text-zinc-900">
                  {verificationResult.passed
                    ? tr(
                        language,
                        '10-Point Upload Verification Passed — Saved & Live!',
                        '১০-পয়েন্ট আপলোড যাচাই সম্পন্ন — সবকিছু সঠিকভাবে সেভ ও প্রকাশিত হয়েছে!'
                      )
                    : tr(
                        language,
                        'Product Saved with Verification Warnings',
                        'পণ্য সেভ হয়েছে, তবে কিছু তথ্য যাচাইয়ে সতর্কতা রয়েছে'
                      )}
                </h3>
                <p className="text-zinc-600 mt-1">
                  {tr(language, 'Product ID:', 'পণ্য আইডি:')} #{savedProductId} ·{' '}
                  {tr(language, 'Verified at:', 'যাচাইয়ের সময়:')}{' '}
                  {new Date(verificationResult.checked_at).toLocaleString(language === 'bn' ? 'bn-BD' : 'en-US')}
                </p>
                {savedExpiresAt ? (
                  <p className="text-[#11245C] font-medium mt-1.5 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {tr(
                        language,
                        `Auto-Delete Timer Active: Deletes automatically on ${new Date(savedExpiresAt).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}`,
                        `স্বয়ংক্রিয় মেয়াদ চালু: ${new Date(savedExpiresAt).toLocaleDateString('bn-BD', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })} তারিখে পণ্যটি স্বয়ংক্রিয়ভাবে ডিলিট হয়ে যাবে`
                      )}
                    </span>
                  </p>
                ) : (
                  <p className="text-emerald-700 font-medium mt-1.5 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {tr(
                        language,
                        'Validity: Permanent (No automatic expiry)',
                        'মেয়াদ: স্থায়ী (স্বয়ংক্রিয়ভাবে ডিলিট হবে না)'
                      )}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {savedProductId && (
              <div className="border border-[#11245C]/45 bg-white p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#11245C] font-semibold text-sm">
                    <Link2 className="w-4 h-4 shrink-0" />
                    <span>
                      {tr(
                        language,
                        'Auto-Generated Direct Product & Ad Link',
                        'স্বয়ংক্রিয় পণ্যের সরাসরি ও বিজ্ঞাপন লিংক'
                      )}
                    </span>
                  </div>
                  {status === 'draft' && (
                    <span className="text-[11px] font-medium text-amber-800">
                      {tr(
                        language,
                        'Draft mode: Set status to Active for public ad visitors',
                        'খসড়া অবস্থায় আছে: বিজ্ঞাপনে ব্যবহারের জন্য স্ট্যাটাস সক্রিয় করুন'
                      )}
                    </span>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getProductDirectUrl(savedProductId)}
                    onClick={(e) => e.currentTarget.select()}
                    className="flex-1 bg-[#F5F7FA] border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#11245C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyDirectLink(getProductDirectUrl(savedProductId))}
                    className={`px-4 py-2 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 ${
                      copiedProductLink
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#11245C] hover:bg-[#0B1A44] text-white'
                    }`}
                  >
                    {copiedProductLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>
                      {copiedProductLink
                        ? tr(language, 'Link Copied!', 'লিংক কপি হয়েছে!')
                        : tr(language, 'Copy Ad Link', 'বিজ্ঞাপন লিংক কপি করুন')}
                    </span>
                  </button>
                </div>
                <p className="text-[11px] text-zinc-600 leading-relaxed">
                  <BrandWordmark
                    surface="light"
                    text={tr(
                      language,
                      'Use this link in Facebook, Google, WhatsApp, or Telegram ads. Anyone clicking it opens straight to this product and can explore all SHOPNEXA MERIDIAN STORE products.',
                      'ফেসবুক, গুগল, হোয়াটসঅ্যাপ বা টেলিগ্রাম বিজ্ঞাপনে সরাসরি এই লিংকটি ব্যবহার করুন। লিংকে চাপলে ক্রেতা সরাসরি এই পণ্যের পেজে যাবে এবং সেখান থেকে SHOPNEXA MERIDIAN STORE-এর সব পণ্যও ঘুরে দেখতে পারবে।'
                    )}
                  />
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {verificationResult.checks.map((chk) => (
                <div
                  key={chk.key}
                  className={`border p-3 flex items-start gap-2.5 ${
                    chk.passed ? 'border-emerald-200 bg-white' : 'border-amber-300 bg-amber-50'
                  }`}
                >
                  {chk.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900">
                      {translateProductVerifyLabel(chk.key, chk.label, language)}
                    </p>
                    <p className="text-zinc-500 mt-0.5 break-words">
                      {translateProductVerifyDetail(chk.key, chk.detail, language)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t border-zinc-200">
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate({ page: 'home', section: 'all' });
                  }}
                  className="px-4 py-2.5 border border-[#11245C] text-[#11245C] hover:bg-[#11245C] hover:text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>{tr(language, 'View on Main Page', 'মূল পেজে দেখুন')}</span>
                </button>
                {savedProductId && status !== 'draft' && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate({ page: 'product', productId: savedProductId });
                    }}
                    className="px-4 py-2.5 border border-emerald-600 text-emerald-700 hover:bg-emerald-700 hover:text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{tr(language, 'Open Product Page', 'পণ্য পেজে দেখুন')}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                {!initialProduct && (
                  <button
                    type="button"
                    onClick={() => resetForNextProduct(false)}
                    className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr(language, 'Upload Another Product', 'আরেকটি পণ্য আপলোড করুন')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setVerificationResult(null)}
                  className="px-4 py-2.5 border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 font-semibold"
                >
                  {tr(language, 'Continue Editing', 'আরও এডিট করুন')}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold"
                >
                  {tr(language, 'Done & Close', 'ঠিক আছে ও বন্ধ করুন')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form
            ref={scrollContainerRef}
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-7 text-xs text-zinc-600"
          >
            {/* Smart Error Detection & Troubleshooting Banner */}
            {errorReport && (
              <div className="bg-red-50 border border-red-200 p-4 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold text-red-700 text-sm">
                        {tr(language, 'Upload Issue Detected — Field:', 'আপলোড সমস্যা শনাক্ত হয়েছে — ক্ষেত্র:')}{' '}
                        {errorReport.fieldLabel}
                      </p>
                      <p className="text-zinc-900 font-medium">{errorReport.error}</p>
                      <p className="text-amber-800">
                        <span className="font-semibold">{tr(language, 'Solution:', 'সমাধান:')} </span>
                        {errorReport.fixHint}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setErrorReport(null)}
                    className="text-zinc-500 hover:text-zinc-900 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void submitProduct()}
                    className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
                    <span>{tr(language, 'Retry Save', 'আবার চেষ্টা করুন')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Private Gemini AI Product Assistant Chatbox */}
            <div className="bg-white border border-[#11245C]/30 rounded-xl overflow-hidden shadow-sm">
              <div className="bg-gradient-to-r from-[#11245C] to-[#1E3A8A] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAiChatOpen((v) => !v)}
                  className="flex items-center gap-2 text-left"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold">
                    {tr(language, 'Private AI Product Chat (Gemini)', 'প্রাইভেট AI চ্যাট সহকারী (Gemini)')}
                  </span>
                </button>
                <div className="flex items-center gap-3 text-[11px]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={aiAutoApply}
                      onChange={(e) => setAiAutoApply(e.target.checked)}
                      className="rounded border-white/40 accent-emerald-400"
                    />
                    <span className="text-white/90">
                      {tr(language, 'Auto-fill form', 'অটো ফর্মে বসাও')}
                    </span>
                  </label>
                  {aiMessages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAiMessages([]);
                        setAiError('');
                      }}
                      className="text-white/80 hover:text-white underline"
                    >
                      {tr(language, 'Clear', 'মুছুন')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAiChatOpen((v) => !v)}
                    className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 font-semibold"
                  >
                    {aiChatOpen ? tr(language, 'Hide', 'লুকান') : tr(language, 'Open', 'খুলুন')}
                  </button>
                </div>
              </div>

              {aiChatOpen && (
                <div className="p-3.5 space-y-3 bg-[#F8FAFC]">
                  {/* Conversation History */}
                  <div
                    ref={aiScrollRef}
                    className="max-h-60 overflow-y-auto space-y-2.5 pr-1"
                  >
                    {aiMessages.length === 0 ? (
                      <div className="space-y-2 py-1">
                        <p className="text-[11px] text-zinc-600">
                          {tr(
                            language,
                            `Chat in Bengali or English, attach up to ${MAX_AI_PHOTOS} product photos at once, ask for advice, or tell AI how to rewrite your product listing.`,
                            `বাংলা বা ইংরেজিতে মেসেজ করুন, একসাথে সর্বোচ্চ ${MAX_AI_PHOTOS}টি পণ্যের ছবি দিন, পরামর্শ চান অথবা বলুন ফর্মে কী কী লিখতে হবে।`
                          )}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            tr(language, 'Write full details from my photo', 'ছবি দেখে পুরো বিবরণ তৈরি করো'),
                            tr(language, 'Make title catchy & SEO friendly', 'নামটা আরও আকর্ষণীয় ও SEO ফ্রেন্ডলি করো'),
                            tr(language, 'Suggest pricing & selling tips', 'বিক্রি বাড়ানোর পরামর্শ দাও'),
                          ].map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => setAiPrompt(chip)}
                              className="px-2.5 py-1 rounded-full border border-[#11245C]/25 bg-white hover:bg-[#EEF2FF] text-[10px] font-semibold text-[#11245C] transition-colors"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      aiMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap space-y-1.5 ${
                              msg.role === 'user'
                                ? 'bg-[#11245C] text-white rounded-br-sm'
                                : 'bg-white text-zinc-800 border border-zinc-200 rounded-bl-sm shadow-xs'
                            }`}
                          >
                            {msg.imagePreviews && msg.imagePreviews.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {msg.imagePreviews.map((src, idx) => (
                                  <img
                                    key={`${msg.id}-img-${idx}`}
                                    src={src}
                                    alt={`Attached ${idx + 1}`}
                                    className="w-16 h-16 rounded-lg object-cover border border-white/20"
                                  />
                                ))}
                              </div>
                            )}
                            <div>{msg.text}</div>
                            {msg.role === 'assistant' && typeof msg.durationSec === 'number' && (
                              <div className="inline-flex items-center gap-1 text-[10px] font-mono text-zinc-500">
                                <Clock className="w-3 h-3" />
                                <span>
                                  {tr(language, 'Time:', 'সময় লেগেছে:')} {formatElapsedSec(msg.durationSec)}
                                </span>
                              </div>
                            )}
                            {msg.role === 'assistant' && msg.draft && (
                              <div className="pt-1 border-t border-zinc-100 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    applyAiDraftToForm(msg.draft!, true);
                                    setAiMessages((prev) =>
                                      prev.map((item) =>
                                        item.id === msg.id ? { ...item, applied: true } : item
                                      )
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition-colors"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>
                                    {msg.applied
                                      ? tr(language, 'Applied (Apply again)', 'ফর্মে বসানো হয়েছে (আবার বসান)')
                                      : tr(language, 'Apply to Form', 'ফর্মে বসাও')}
                                  </span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                    {aiGenerating && (
                      <div className="flex justify-start">
                        <div className="bg-white border border-zinc-200 rounded-2xl rounded-bl-sm px-3 py-2 text-[11px] text-zinc-600 inline-flex items-center gap-2">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#11245C]" />
                          <span>{tr(language, 'Thinking...', 'উত্তর লিখছে...')}</span>
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#11245C] bg-[#EEF2FF] px-1.5 py-0.5 rounded-full">
                            <Clock className="w-3 h-3" />
                            {aiChatTimer.label}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Attached Photos Preview (up to 10) */}
                  {(aiPhotos.length > 0 || aiPreparingPhotos) && (
                    <div className="space-y-2 bg-white border border-zinc-200 rounded-lg px-2.5 py-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600">
                        <span className="font-semibold text-[#11245C]">
                          {aiPreparingPhotos
                            ? tr(language, 'Preparing photos...', 'ছবি প্রস্তুত হচ্ছে...')
                            : tr(
                                language,
                                `${aiPhotos.length}/${MAX_AI_PHOTOS} photos attached`,
                                `${aiPhotos.length}/${MAX_AI_PHOTOS}টি ছবি সিলেক্ট করা হয়েছে`
                              )}
                        </span>
                        {aiPhotos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setAiPhotos([]);
                              if (aiPhotoInputRef.current) aiPhotoInputRef.current.value = '';
                            }}
                            className="text-red-600 hover:underline font-medium"
                          >
                            {tr(language, 'Remove all', 'সব বাদ দিন')}
                          </button>
                        )}
                      </div>
                      {aiPhotos.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {aiPhotos.map((photo, idx) => (
                            <div
                              key={photo.id}
                              className="relative group w-14 h-14 rounded-lg overflow-hidden border border-zinc-200 bg-zinc-50 shrink-0"
                              title={photo.name}
                            >
                              <img
                                src={photo.dataUrl}
                                alt={`AI preview ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                aria-label={tr(language, 'Remove photo', 'ছবি বাদ দিন')}
                                onClick={() =>
                                  setAiPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                                }
                                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 hover:bg-red-600 text-white text-[10px] leading-none flex items-center justify-center"
                              >
                                ×
                              </button>
                              <span className="absolute bottom-0 left-0 right-0 bg-black/55 text-white text-[9px] text-center leading-tight">
                                {idx + 1}
                              </span>
                            </div>
                          ))}
                          {aiPhotos.length < MAX_AI_PHOTOS && (
                            <button
                              type="button"
                              onClick={() => aiPhotoInputRef.current?.click()}
                              disabled={aiPreparingPhotos}
                              className="w-14 h-14 rounded-lg border border-dashed border-[#11245C]/40 hover:border-[#11245C] hover:bg-[#EEF2FF] text-[#11245C] text-[10px] font-semibold flex flex-col items-center justify-center gap-0.5 shrink-0 disabled:opacity-50"
                            >
                              <span className="text-sm leading-none">+</span>
                              <span>{MAX_AI_PHOTOS - aiPhotos.length}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Message Input Bar */}
                  <div className="flex items-end gap-2">
                    <input
                      ref={aiPhotoInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={(e) => void handleSelectAiPhoto(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={aiPreparingPhotos || aiPhotos.length >= MAX_AI_PHOTOS}
                      onClick={() => aiPhotoInputRef.current?.click()}
                      title={tr(
                        language,
                        `Attach up to ${MAX_AI_PHOTOS} photos`,
                        `একসাথে সর্বোচ্চ ${MAX_AI_PHOTOS}টি ছবি যোগ করুন`
                      )}
                      className="relative p-2.5 rounded-xl border border-zinc-300 bg-white hover:border-[#11245C] disabled:opacity-50 text-[#11245C] shrink-0"
                    >
                      <ImageIcon className="w-4 h-4" />
                      {aiPhotos.length > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#11245C] text-white text-[10px] font-bold flex items-center justify-center">
                          {aiPhotos.length}
                        </span>
                      )}
                    </button>
                    <textarea
                      rows={1}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendAiChat();
                        }
                      }}
                      placeholder={tr(
                        language,
                        'Message your AI assistant... (Enter to send)',
                        'AI-কে মেসেজ লিখুন... (পাঠাতে Enter চাপুন)'
                      )}
                      className="flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none resize-none"
                    />
                    <button
                      type="button"
                      disabled={aiGenerating || aiPreparingPhotos}
                      onClick={() => void handleSendAiChat()}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-60 text-white text-xs font-semibold shrink-0 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{tr(language, 'Send', 'পাঠান')}</span>
                    </button>
                  </div>

                  {aiError && (
                    <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {aiError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Clear Storefront Visibility & Product System Indicator */}
            {status === 'draft' ? (
              <div className="bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    {tr(
                      language,
                      'Publish Status is Draft — this product will stay hidden from public visitors until published.',
                      'প্রকাশনার অবস্থা খসড়া করা আছে — প্রকাশ না করা পর্যন্ত ওয়েবসাইটে দেখাবে না।'
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatus('active')}
                  className="px-3 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold whitespace-nowrap transition-colors"
                >
                  {tr(language, 'Set Status to Active', 'স্ট্যাটাস সক্রিয় করুন')}
                </button>
              </div>
            ) : productType === 'affiliate' ? (
              <div className="bg-white border border-[#11245C]/25 px-4 py-2.5 flex items-center gap-2 text-xs text-zinc-700">
                <ExternalLink className="w-4 h-4 text-[#11245C] shrink-0" />
                <span>
                  <BrandWordmark
                    surface="light"
                    text={tr(
                      language,
                      'Trusted Partner Mode: Live on Website. Clicking Buy Now redirects customers directly to your partner link (never SHOPNEXA MERIDIAN STORE checkout).',
                      'বিশ্বস্ত পার্টনার মোড: ওয়েবসাইটে লাইভ দেখাবে এবং ক্রেতা এখনই কিনুন চাপলে সরাসরি আপনার পার্টনার লিংকে চলে যাবে।'
                    )}
                  />
                </span>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-300 px-4 py-2.5 flex items-center gap-2 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <BrandWordmark
                    surface="light"
                    text={tr(
                      language,
                      'Own SHOPNEXA MERIDIAN STORE Product: Live on Website. Customers purchase via direct checkout, and you can set optional validity (months/years or permanent).',
                      'নিজস্ব SHOPNEXA MERIDIAN STORE পণ্য: ওয়েবসাইটে লাইভ দেখাবে, ক্রেতা সরাসরি চেকআউটে অর্ডার করবেন এবং চাইলে নিচে মেয়াদ (মাস/বছর বা স্থায়ী) সেট করতে পারবেন।'
                    )}
                  />
                </span>
              </div>
            )}

            {/* Direct Shareable Product & Ad Link Bar (while editing or after Save & Upload Next) */}
            {(savedProductId || lastBatchProductLink) && (
              <div className="bg-white border border-[#11245C]/35 px-4 py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#11245C] flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 shrink-0" />
                    {lastBatchProductLink && !savedProductId
                      ? tr(
                          language,
                          `Previous Product Saved — "${lastBatchProductLink.name}" Direct Link:`,
                          `আগের পণ্যটি সেভ হয়েছে — "${lastBatchProductLink.name}"-এর সরাসরি লিংক:`
                        )
                      : tr(language, 'Direct Product & Ad Link:', 'পণ্যের সরাসরি ও বিজ্ঞাপন লিংক:')}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyDirectLink(
                          savedProductId ? getProductDirectUrl(savedProductId) : lastBatchProductLink!.url
                        )
                      }
                      className="px-3 py-1 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      {copiedProductLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>
                        {copiedProductLink
                          ? tr(language, 'Copied!', 'কপি হয়েছে!')
                          : tr(language, 'Copy Link', 'লিংক কপি')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = savedProductId || lastBatchProductLink!.id;
                        onClose();
                        navigate({ page: 'product', productId: targetId });
                      }}
                      className="px-3 py-1 border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-zinc-900 font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{tr(language, 'View Page', 'পেজ দেখুন')}</span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  readOnly
                  value={savedProductId ? getProductDirectUrl(savedProductId) : lastBatchProductLink!.url}
                  onClick={(e) => e.currentTarget.select()}
                  className="w-full bg-[#F5F7FA] border border-zinc-200 px-3 py-1.5 font-mono text-[11px] text-zinc-700 focus:border-[#11245C] focus:outline-none"
                />
              </div>
            )}

            {/* 1. Basic Information */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-[#11245C] border-b border-zinc-200 pb-2">
                {tr(language, '1. Basic Product Information', '১. পণ্যের মৌলিক তথ্য')}
              </h3>

              {/* Prominent Two-System Product Type Switcher */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white border border-zinc-200 p-3">
                <button
                  type="button"
                  onClick={() => setProductType('own')}
                  className={`p-3 border text-left transition-colors ${
                    productType === 'own'
                      ? 'border-emerald-500 bg-emerald-50 text-zinc-900'
                      : 'border-zinc-300 bg-[#F5F7FA] text-zinc-600 hover:border-[#11245C]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs sm:text-sm">
                      <BrandWordmark surface="light" text={tr(language, 'My Own SHOPNEXA MERIDIAN STORE Product', 'নিজস্ব SHOPNEXA MERIDIAN STORE পণ্য')} />
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase px-1.5 py-0.5 border ${
                        productType === 'own'
                          ? 'border-emerald-500 text-emerald-700'
                          : 'border-zinc-300 text-zinc-500'
                      }`}
                    >
                      {productType === 'own' ? tr(language, 'Selected', 'নির্বাচিত') : tr(language, 'OWN', 'নিজস্ব')}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    <BrandWordmark
                      surface="light"
                      text={tr(
                        language,
                        'Opens SHOPNEXA MERIDIAN STORE checkout, collects delivery address & saves orders in Admin.',
                        'ক্রেতা SHOPNEXA MERIDIAN STORE চেকআউটে ঠিকানা দিয়ে অর্ডার করবেন এবং ড্যাশবোর্ডে সেভ হবে।'
                      )}
                    />
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setProductType('affiliate')}
                  className={`p-3 border text-left transition-colors ${
                    productType === 'affiliate'
                      ? 'border-[#11245C] bg-[#11245C]/10 text-zinc-900'
                      : 'border-zinc-300 bg-[#F5F7FA] text-zinc-600 hover:border-[#11245C]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs sm:text-sm">
                      {tr(language, 'Trusted Partner Product', 'বিশ্বস্ত পার্টনার পণ্য')}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase px-1.5 py-0.5 border ${
                        productType === 'affiliate'
                          ? 'border-[#11245C] text-[#11245C]'
                          : 'border-zinc-300 text-zinc-500'
                      }`}
                    >
                      {productType === 'affiliate' ? tr(language, 'Selected', 'নির্বাচিত') : tr(language, 'TRUSTED', 'বিশ্বস্ত')}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    {tr(
                      language,
                      'Stores your Trusted Partner URL. Buy Now redirects directly to the partner store.',
                      'আপনার বিশ্বস্ত পার্টনার লিংক সেভ থাকবে। এখনই কিনুন চাপলে সরাসরি পার্টনার স্টোরে পাঠাবে।'
                    )}
                  </p>
                </button>
              </div>

              {/* Immediate Trusted Partner Link Input when Trusted Partner Product is selected */}
              {productType === 'affiliate' && (
                <div className="bg-white border border-[#11245C]/30 p-4 space-y-2">
                  <label className="block font-semibold text-[#11245C]">
                    {tr(language, 'Trusted Partner Link (Exact Tracking URL) *', 'বিশ্বস্ত পার্টনার লিংক (সম্পূর্ণ ট্র্যাকিং লিংক) *')}
                  </label>
                  <input
                    type="url"
                    value={affiliateUrl}
                    onChange={(e) => setAffiliateUrl(e.target.value)}
                    placeholder="https://s.click.aliexpress.com/e/..."
                    className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2.5 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                  <p className="text-[11px] text-zinc-500">
                    {tr(
                      language,
                      'Paste your full Trusted Partner link (https://...). Customers clicking Buy Now go directly to this URL.',
                      'আপনার পূর্ণ বিশ্বস্ত পার্টনার লিংক দিন। ক্রেতা এখনই কিনুন চাপলে সরাসরি এই লিংকে যাবে।'
                    )}
                  </p>
                </div>
              )}

              {/* Prominent Product Validity & Auto-Delete Timer (Same for Own Products & Trusted Partner Products) */}
              {(() => {
                const parsedValidityNum = validityValue.trim() ? Math.round(parseNum(validityValue, Number.NaN)) : 0;
                const hasValidDuration =
                  validityUnit !== 'none' && Number.isInteger(parsedValidityNum) && parsedValidityNum >= 1;
                const keepExistingExpiry =
                  Boolean(initialProduct?.expires_at) &&
                  !resetValidity &&
                  initialProduct?.validity_unit === validityUnit &&
                  Number(initialProduct?.validity_value || 0) === parsedValidityNum;
                const previewDate = hasValidDuration
                  ? keepExistingExpiry && initialProduct?.expires_at
                    ? new Date(initialProduct.expires_at)
                    : computePreviewExpiryDate(new Date(), parsedValidityNum, validityUnit)
                  : null;

                return (
                  <div
                    className={`bg-white border p-4 space-y-3 ${
                      productType === 'own' ? 'border-emerald-300' : 'border-[#11245C]/35'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Clock className="w-4 h-4 text-[#11245C] shrink-0" />
                        <span className="font-semibold text-zinc-900">
                          {tr(
                            language,
                            'Product Validity & Auto-Delete Timer (Optional)',
                            'পণ্যের মেয়াদ ও স্বয়ংক্রিয় ডিলিট সময় (ঐচ্ছিক)'
                          )}
                        </span>
                        <span
                          className={`text-[10px] font-mono uppercase px-2 py-0.5 border ${
                            productType === 'own'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                              : 'border-[#11245C]/45 bg-[#11245C]/10 text-[#11245C]'
                          }`}
                        >
                          {productType === 'own'
                            ? tr(language, 'Own Product', 'নিজস্ব পণ্য')
                            : tr(language, 'Trusted Partner', 'বিশ্বস্ত পার্টনার')}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-500">
                        {tr(
                          language,
                          'Choose how many months or years this product stays live before auto-deletion.',
                          'পণ্যটি কত মাস বা বছর চলবে তা নিজে সেট করুন — সময় শেষ হলে স্বয়ংক্রিয়ভাবে ডিলিট হয়ে যাবে।'
                        )}
                      </span>
                    </div>

                    {/* Quick Presets */}
                    <div className="flex flex-wrap gap-2">
                      {[
                        { unit: 'none' as const, val: '', en: 'No Expiry (Permanent)', bn: 'মেয়াদ নেই (স্থায়ী)' },
                        { unit: 'months' as const, val: '1', en: '1 Month', bn: '১ মাস' },
                        { unit: 'months' as const, val: '3', en: '3 Months', bn: '৩ মাস' },
                        { unit: 'months' as const, val: '6', en: '6 Months', bn: '৬ মাস' },
                        { unit: 'years' as const, val: '1', en: '1 Year', bn: '১ বছর' },
                        { unit: 'years' as const, val: '2', en: '2 Years', bn: '২ বছর' },
                      ].map((preset) => {
                        const isSelected =
                          preset.unit === 'none'
                            ? validityUnit === 'none'
                            : validityUnit === preset.unit &&
                              String(Math.round(parseNum(validityValue, 0))) === preset.val;
                        return (
                          <button
                            key={`${preset.unit}-${preset.val || 'none'}`}
                            type="button"
                            onClick={() => {
                              setValidityUnit(preset.unit);
                              setValidityValue(preset.val);
                              if (preset.unit === 'none') setResetValidity(false);
                            }}
                            className={`px-3 py-1.5 border text-[11px] font-medium transition-colors ${
                              isSelected
                                ? 'bg-[#11245C] text-white border-[#11245C] font-semibold'
                                : 'bg-[#F5F7FA] text-zinc-600 border-zinc-300 hover:border-[#11245C]'
                            }`}
                          >
                            {tr(language, preset.en, preset.bn)}
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom Duration Controls */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className="block font-medium text-zinc-600 mb-1">
                          {tr(language, 'Validity Unit', 'সময়ের একক')}
                        </label>
                        <select
                          value={validityUnit}
                          onChange={(e) => {
                            const nextUnit = e.target.value as ProductValidityUnit;
                            setValidityUnit(nextUnit);
                            if (nextUnit === 'none') {
                              setValidityValue('');
                              setResetValidity(false);
                            } else if (!validityValue.trim()) {
                              setValidityValue('1');
                            }
                          }}
                          className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                        >
                          <option value="none" className="bg-white text-zinc-900">
                            {tr(language, 'No Expiry (Keep Permanently)', 'মেয়াদ নেই (আজীবন স্থায়ী থাকবে)')}
                          </option>
                          <option value="months" className="bg-white text-zinc-900">
                            {tr(language, 'Months', 'মাস')}
                          </option>
                          <option value="years" className="bg-white text-zinc-900">
                            {tr(language, 'Years', 'বছর')}
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-medium text-zinc-600 mb-1">
                          {validityUnit === 'years'
                            ? tr(language, 'Number of Years *', 'কত বছর চলবে *')
                            : validityUnit === 'months'
                            ? tr(language, 'Number of Months *', 'কত মাস চলবে *')
                            : tr(language, 'Duration Number', 'সংখ্যা (মাস / বছর)')}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          disabled={validityUnit === 'none'}
                          value={validityValue}
                          onChange={(e) => setValidityValue(e.target.value)}
                          placeholder={
                            validityUnit === 'none'
                              ? tr(language, 'Select Months or Years', 'মাস বা বছর নির্বাচন করুন')
                              : validityUnit === 'years'
                              ? tr(language, 'e.g. 1 or 2', 'যেমন: ১ অথবা ২')
                              : tr(language, 'e.g. 3 or 6', 'যেমন: ৩ অথবা ৬')
                          }
                          className="w-full border border-zinc-300 bg-[#F5F7FA] disabled:opacity-50 text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                        />
                      </div>

                      <div className="bg-[#F5F7FA] border border-zinc-200 px-3 py-2 min-h-[38px] flex items-center">
                        {validityUnit === 'none' ? (
                          <span className="text-[11px] text-emerald-700 font-medium">
                            {tr(
                              language,
                              'Permanent: Stays live until you manually delete it.',
                              'স্থায়ী: আপনি নিজে ডিলিট না করা পর্যন্ত থাকবে।'
                            )}
                          </span>
                        ) : previewDate && hasValidDuration ? (
                          <span className="text-[11px] text-[#11245C] font-medium">
                            {tr(
                              language,
                              `Auto-deletes on ${previewDate.toLocaleDateString('en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })} (${formatValidityPeriodText(parsedValidityNum, validityUnit, 'en')})`,
                              `স্বয়ংক্রিয় ডিলিট: ${previewDate.toLocaleDateString('bn-BD', {
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric',
                              })} (${formatValidityPeriodText(parsedValidityNum, validityUnit, 'bn')})`
                            )}
                          </span>
                        ) : (
                          <span className="text-[11px] text-amber-800">
                            {tr(
                              language,
                              'Enter a whole number (1 or higher).',
                              '১ বা তার বেশি পূর্ণ সংখ্যা লিখুন।'
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {initialProduct?.expires_at &&
                      validityUnit !== 'none' &&
                      initialProduct.validity_unit === validityUnit &&
                      Number(initialProduct.validity_value || 0) === parsedValidityNum && (
                        <label className="inline-flex items-center gap-2 text-[11px] text-zinc-600 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={resetValidity}
                            onChange={(e) => setResetValidity(e.target.checked)}
                            className="accent-[#11245C]"
                          />
                          <span>
                            {tr(
                              language,
                              'Restart countdown timer from today',
                              'আজকের তারিখ থেকে নতুন করে মেয়াদ গণনা শুরু করুন'
                            )}
                          </span>
                        </label>
                      )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Selling Type *', 'বিক্রয়ের ধরন *')}
                  </label>
                  <select
                    value={productType}
                    onChange={(e) => setProductType(e.target.value as 'own' | 'affiliate')}
                    className="w-full border border-zinc-300 px-3 py-2 bg-white text-zinc-900 font-semibold focus:border-[#11245C] focus:outline-none"
                  >
                    <option value="own" className="bg-white text-zinc-900">
                      {tr(language, 'Own Product (SHOPNEXA MERIDIAN STORE Checkout)', 'নিজস্ব পণ্য (SHOPNEXA MERIDIAN STORE চেকআউট)')}
                    </option>
                    <option value="affiliate" className="bg-white text-zinc-900">
                      {tr(language, 'Trusted Partner Product (Partner Link)', 'বিশ্বস্ত পার্টনার পণ্য (পার্টনার লিংক)')}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Product Name *', 'পণ্যের নাম *')}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={tr(language, 'e.g. Premium Leather Running Shoes', 'যেমন: প্রিমিয়াম লেদার রানিং জুতা')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Category *', 'ক্যাটাগরি *')}
                  </label>
                  <select
                    value={String(categoryId)}
                    onChange={(e) => setCategoryId(Number(e.target.value))}
                    className="w-full border border-zinc-300 px-3 py-2 bg-white text-zinc-900 focus:border-[#11245C] focus:outline-none"
                  >
                    {categories.length === 0 ? (
                      <option value={String(categoryId || 1)} className="bg-white text-zinc-900">
                        {tr(language, 'Loading categories...', 'ক্যাটাগরি লোড হচ্ছে...')}
                      </option>
                    ) : (
                      categories.map((c) => (
                        <option key={c.id} value={String(c.id)} className="bg-white text-zinc-900">
                          {translateCategory(c.name, language)}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Brand Name', 'ব্র্যান্ডের নাম')}
                  </label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder={tr(language, 'e.g. Apex, Lotto, Meridian Store', 'যেমন: অ্যাপেক্স, লোটো, মেরিডিয়ান স্টোর')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Manufacturer', 'প্রস্তুতকারক')}
                  </label>
                  <input
                    type="text"
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    placeholder={tr(language, 'e.g. Dhaka Footwear Ltd', 'যেমন: ঢাকা ফুটওয়্যার লিমিটেড')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Subcategory', 'সাব-ক্যাটাগরি')}
                  </label>
                  <input
                    type="text"
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                    placeholder={tr(language, 'e.g. Sports Sneakers', 'যেমন: স্পোর্টস জুতা / স্নিকার্স')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Product Code / ID', 'প্রোডাক্ট কোড / আইডি')}
                  </label>
                  <input
                    type="text"
                    value={productCode}
                    onChange={(e) => setProductCode(e.target.value)}
                    placeholder={tr(language, 'Product code (optional)', 'প্রোডাক্ট কোড (ঐচ্ছিক)')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'SKU', 'পণ্য কোড (এসকেইউ)')}
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder={tr(language, 'SKU (optional)', 'পণ্য কোড (ঐচ্ছিক)')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Publish Status', 'প্রকাশনার অবস্থা')}
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'draft' | 'out_of_stock')}
                    className="w-full border border-zinc-300 px-3 py-2 bg-white text-zinc-900 font-semibold focus:border-[#11245C] focus:outline-none"
                  >
                    <option value="active" className="bg-white text-zinc-900">
                      {tr(language, 'Active — Live on Main Website', 'সক্রিয় — মূল ওয়েবসাইটে দেখাবে')}
                    </option>
                    <option value="draft" className="bg-white text-zinc-900">
                      {tr(language, 'Draft — Admin Only', 'খসড়া — শুধু অ্যাডমিনে থাকবে')}
                    </option>
                    <option value="out_of_stock" className="bg-white text-zinc-900">
                      {tr(language, 'Out of Stock', 'স্টক শেষ')}
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Select Country', 'দেশ নির্বাচন করুন')}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={
                        COUNTRY_QUICK_OPTIONS.some(
                          (c) => (language === 'bn' ? c.bn : c.en) === countryOfOrigin || c.value === countryOfOrigin
                        )
                          ? countryOfOrigin
                          : ''
                      }
                      onChange={(e) => {
                        if (e.target.value) setCountryOfOrigin(e.target.value);
                      }}
                      className="sm:w-56 border border-zinc-300 bg-white text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                    >
                      <option value="" className="bg-white text-zinc-900">{tr(language, '-- Select Country --', '-- দেশ সিলেক্ট করুন --')}</option>
                      {COUNTRY_QUICK_OPTIONS.map((cOpt) => {
                        const label = language === 'bn' ? cOpt.bn : cOpt.en;
                        return (
                          <option key={cOpt.value} value={label} className="bg-white text-zinc-900">
                            {label}
                          </option>
                        );
                      })}
                    </select>
                    <input
                      type="text"
                      value={countryOfOrigin}
                      onChange={(e) => setCountryOfOrigin(e.target.value)}
                      placeholder={tr(language, 'Or type any country name', 'অথবা যেকোনো দেশের নাম লিখুন')}
                      className="flex-1 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {COUNTRY_QUICK_OPTIONS.map((cOpt) => {
                      const label = language === 'bn' ? cOpt.bn : cOpt.en;
                      const selected = countryOfOrigin === label || countryOfOrigin === cOpt.value;
                      return (
                        <button
                          key={cOpt.value}
                          type="button"
                          onClick={() => setCountryOfOrigin(label)}
                          className={`px-2 py-1 border text-[11px] transition-colors ${
                            selected
                              ? 'bg-[#11245C] text-white border-[#11245C] font-semibold'
                              : 'bg-white text-zinc-600 border-zinc-300 hover:border-[#11245C]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Collection Tag (Optional)', 'কালেকশন ট্যাগ (ঐচ্ছিক)')}
                  </label>
                  <input
                    type="text"
                    value={collectionTag}
                    onChange={(e) => setCollectionTag(e.target.value)}
                    placeholder={tr(language, 'e.g. Eid Collection', 'যেমন: ঈদ কালেকশন')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              </div>

              <div className="bg-white border border-zinc-200 p-3 space-y-2">
                <p className="text-[11px] font-semibold text-[#11245C]">
                  {tr(
                    language,
                    'Storefront Placement Sections (Active products automatically appear under Latest Uploads on the Main Page):',
                    'ওয়েবসাইটের কোন কোন অংশে দেখাবে (সকল সক্রিয় পণ্য মূল পেজের "সর্বশেষ আপলোড" অংশে সাথে সাথে দেখাবে):'
                  )}
                </p>
                <div className="flex flex-wrap gap-4 text-zinc-600">
                  {[
                    { label: tr(language, 'Featured (Main Page)', 'ফিচার্ড (মূল পেজ)'), val: isFeatured, set: setIsFeatured },
                    { label: tr(language, 'New Arrival', 'নতুন আগমন'), val: isNewArrival, set: setIsNewArrival },
                    { label: tr(language, 'Trending', 'ট্রেন্ডিং'), val: isTrending, set: setIsTrending },
                    { label: tr(language, 'Best Seller', 'সেরা বিক্রিত'), val: isBestSeller, set: setIsBestSeller },
                    { label: tr(language, 'Special Offer', 'বিশেষ অফার'), val: isSpecialOffer, set: setIsSpecialOffer },
                    { label: tr(language, 'Recommended', 'প্রস্তাবিত'), val: isRecommended, set: setIsRecommended },
                  ].map((flag) => (
                    <label key={flag.label} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={flag.val}
                        onChange={(e) => flag.set(e.target.checked)}
                        className="accent-[#11245C]"
                      />
                      <span>{flag.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Short Description', 'সংক্ষিপ্ত বিবরণ')}
                  </label>
                  <textarea
                    rows={2}
                    value={shortDescription}
                    onChange={(e) => setShortDescription(e.target.value)}
                    placeholder={tr(language, '1–2 line summary of the product', 'পণ্য সম্পর্কে ১-২ লাইনের সংক্ষিপ্ত বর্ণনা')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Key Highlights (One per line)', 'প্রধান বৈশিষ্ট্য (প্রতি লাইনে একটি)')}
                  </label>
                  <textarea
                    rows={2}
                    value={highlightsText}
                    onChange={(e) => setHighlightsText(e.target.value)}
                    placeholder={tr(
                      language,
                      '100% genuine material\nBreathable sole',
                      'যেমন:\n১০০% অরিজিনাল চামড়া\nআরামদায়ক সোল'
                    )}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Full Description', 'বিস্তারিত বিবরণ')}
                  </label>
                  <textarea
                    rows={3}
                    value={fullDescription}
                    onChange={(e) => setFullDescription(e.target.value)}
                    placeholder={tr(language, 'Complete product details, quality, and usage instructions', 'পণ্যের গুণমান, ব্যবহার ও সম্পূর্ণ বিবরণ লিখুন')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              </div>
            </section>



            {/* 2. Media Gallery & Video */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
                <h3 className="text-sm font-semibold text-[#11245C]">
                  {tr(
                    language,
                    `2. Product Images & Video (${images.length} images · Max 20 MB · JPG/PNG/WEBP)`,
                    `২. পণ্যের ছবি ও ভিডিও (মোট ছবি: ${images.length}টি · সর্বোচ্চ ২০ মেগাবাইট · জেপিজি/পিএনজি/ওয়েবপি)`
                  )}
                </h3>
              </div>

              <div className="flex flex-wrap gap-2 items-center">
                <input
                  type="text"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  placeholder={tr(language, 'Paste image URL here', 'ছবির ওয়েব লিংক এখানে পেস্ট করুন')}
                  className="flex-1 min-w-[200px] border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddImageUrl}
                  className="px-3 py-2 bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-300 font-semibold transition-colors"
                >
                  {tr(language, 'Add URL', 'লিংক যোগ করুন')}
                </button>
                <label className="px-3.5 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold cursor-pointer flex items-center gap-1.5 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{tr(language, 'Upload Images from Device (Multiple)', 'ডিভাইস থেকে ছবি আপলোড (একাধিক)')}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => void handleUploadMedia(e, 'image')}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Upload progress bar */}
              {mediaUploading && (
                <div className="bg-white border border-[#11245C]/30 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#11245C] font-medium truncate">
                      {uploadLabel || tr(language, 'Uploading...', 'আপলোড হচ্ছে...')}
                    </span>
                    <span className="font-mono text-zinc-900">{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-zinc-100 overflow-hidden">
                    <div
                      className="h-full bg-[#11245C] transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Image Previews */}
              {images.length === 0 ? (
                <div className="border border-dashed border-zinc-300 bg-white p-4 text-center text-zinc-500 flex items-center justify-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#11245C]" />
                  <span>
                    {tr(
                      language,
                      'No images added yet. Upload images or paste a URL above.',
                      'এখনো কোনো ছবি যোগ করা হয়নি। উপরে থেকে ছবি আপলোড করুন বা ছবির লিংক যোগ করুন।'
                    )}
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {images.map((img, i) => (
                    <div key={`${img}-${i}`} className="relative w-28 border border-zinc-300 bg-white">
                      <div className="w-full h-22 bg-white flex items-center justify-center overflow-hidden">
                        {brokenImages[img] ? (
                          <span className="text-[10px] text-red-600 px-1 text-center font-semibold">
                            {tr(language, 'Image failed to load', 'ছবি লোড হয়নি')}
                          </span>
                        ) : (
                          <img
                            src={img}
                            alt={`${tr(language, 'Product image', 'পণ্য ছবি')} ${i + 1}`}
                            onError={() => setBrokenImages((prev) => ({ ...prev, [img]: true }))}
                            className="w-full h-20 object-cover"
                          />
                        )}
                      </div>
                      <div className="p-1 flex items-center justify-between text-[10px] bg-[#F5F7FA] border-t border-zinc-200">
                        {i === 0 ? (
                          <span className="text-[#11245C] font-semibold">
                            {tr(language, 'Primary', 'প্রধান ছবি')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setImages((prev) => {
                                const target = prev[i];
                                return [target, ...prev.filter((_, idx) => idx !== i)];
                              })
                            }
                            className="text-zinc-500 hover:text-[#0B1A44]"
                          >
                            {tr(language, 'Set Primary', 'প্রধান করুন')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                          aria-label={tr(language, 'Delete image', 'ছবি মুছুন')}
                          className="text-red-700 hover:text-red-800 p-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 items-center pt-1">
                <input
                  type="text"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder={tr(language, 'Product video URL (MP4 / WebM)', 'পণ্যের ভিডিও লিংক (এমপি৪ / ওয়েবএম)')}
                  className="flex-1 min-w-[200px] border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <label className="px-3 py-2 border border-zinc-300 bg-white text-zinc-700 hover:border-[#11245C] cursor-pointer flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{tr(language, 'Upload Video', 'ভিডিও আপলোড')}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    onChange={(e) => void handleUploadMedia(e, 'video')}
                    className="hidden"
                  />
                </label>
              </div>
            </section>

            {/* 3. Pricing, Currency & Inventory */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
                <h3 className="text-sm font-semibold text-[#11245C]">
                  {tr(
                    language,
                    '3. Pricing, Currency & Inventory (Exact Entry — No Unexpected Multiplier)',
                    '৩. দাম, কারেন্সি ও স্টক (সঠিক হিসাব — কোনো বাড়তি গুণ হবে না)'
                  )}
                </h3>
                <div className="flex flex-wrap items-center gap-2 bg-white border border-[#11245C]/20 px-3 py-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#11245C]" />
                  <span className="text-[11px] text-zinc-600">
                    {tr(language, 'Storefront Preview:', 'মূল পেজে দেখাবে:')}{' '}
                    <strong className="text-[#11245C]">{pricePreview.bdtText}</strong> ·{' '}
                    <span className="font-mono text-zinc-500">{pricePreview.usdText}</span>
                    {pricePreview.discountCalc.hasDiscount && (
                      <span className="ml-2 font-mono font-semibold text-emerald-700">
                        · {formatDiscountPercent(pricePreview.discountCalc.discountPercent)}% {tr(language, 'OFF', 'ছাড়')}
                      </span>
                    )}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Product Currency *', 'পণ্যের কারেন্সি *')}
                  </label>
                  <select
                    value={productCurrency}
                    onChange={(e) => setProductCurrency(e.target.value)}
                    className="w-full border border-[#11245C]/30 px-3 py-2 bg-white text-zinc-900 font-semibold focus:border-[#11245C] focus:outline-none"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code} className="bg-white text-zinc-900">
                        {getCurrencyLabel(c.code, language)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Original Price', 'পূর্বের / আসল দাম')} ({language === 'bn' ? getCurrencyLabel(productCurrency, 'bn') : productCurrency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={originalPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOriginalPrice(val);
                      syncDiscountFromPrices(val, sellingPrice, salePrice);
                    }}
                    placeholder={tr(language, 'e.g. 1250', 'যেমন: ১২৫০')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Selling Price *', 'বিক্রয় মূল্য *')} ({language === 'bn' ? getCurrencyLabel(productCurrency, 'bn') : productCurrency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={sellingPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSellingPrice(val);
                      syncDiscountFromPrices(originalPrice, val, salePrice);
                    }}
                    placeholder={tr(language, 'e.g. 1081', 'যেমন: ১০৮১')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Offer / Sale Price', 'অফার / সেল প্রাইজ')} ({language === 'bn' ? getCurrencyLabel(productCurrency, 'bn') : productCurrency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={salePrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSalePrice(val);
                      syncDiscountFromPrices(originalPrice, sellingPrice, val);
                    }}
                    placeholder={tr(language, 'Offer / sale price (optional)', 'অফার / সেল প্রাইজ (ঐচ্ছিক)')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#11245C] mb-1">
                    {tr(language, 'Discount (%)', 'ছাড় (% পারসেন্ট)')}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={discountPercentInput}
                    onChange={(e) => handleDiscountPercentChange(e.target.value)}
                    placeholder={tr(language, 'Auto or type % (e.g. 25)', 'অটো বা % লিখুন (যেমন: ২৫)')}
                    className="w-full border border-[#11245C]/35 bg-white text-[#11245C] placeholder:text-zinc-400 px-3 py-2 font-mono font-semibold focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Total Stock Quantity', 'মোট স্টক সংখ্যা')}
                    {productType === 'own' && status === 'active' ? ' *' : ''}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={totalStock}
                    onChange={(e) => setTotalStock(e.target.value)}
                    placeholder={
                      productType === 'own'
                        ? tr(language, 'e.g. 20 (1+ required if active)', 'যেমন: ২০ (পণ্য চালু রাখতে ১+ দিন)')
                        : tr(language, 'Optional', 'ঐচ্ছিক')
                    }
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Low Stock Alert Threshold', 'লো-স্টক সতর্কতা সীমা')}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Wholesale Price', 'পাইকারি মূল্য')} ({productCurrency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={wholesalePrice}
                    onChange={(e) => setWholesalePrice(e.target.value)}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Shipping Fee Override', 'ডেলিভারি / শিপিং খরচ')} ({productCurrency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={shippingCost}
                    onChange={(e) => setShippingCost(e.target.value)}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Tax / VAT Info (Optional)', 'ট্যাক্স / ভ্যাট তথ্য (ঐচ্ছিক)')}
                  </label>
                  <input
                    type="text"
                    value={taxInfo}
                    onChange={(e) => setTaxInfo(e.target.value)}
                    placeholder={tr(language, 'e.g. VAT included', 'যেমন: ভ্যাট অন্তর্ভুক্ত')}
                    className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* 4. Colors Management */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
                <h3 className="text-sm font-semibold text-[#11245C]">
                  {tr(language, `4. Product Colors (${colors.length})`, `৪. পণ্যের রঙ নির্বাচন (${colors.length}টি)`)}
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setColors((prev) => [
                      ...prev,
                      {
                        name: '',
                        hex_code: '#09090B',
                        images: [],
                        is_available: true,
                        stock: 0,
                        sku: '',
                        price_override: null,
                      },
                    ])
                  }
                  className="px-3 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{tr(language, 'Add Custom Color', 'কাস্টম রঙ যোগ করুন')}</span>
                </button>
              </div>

              {/* 1-Click Color Palette */}
              <div className="bg-white border border-zinc-200 p-3 space-y-2">
                <p className="text-[11px] text-zinc-600 font-medium">
                  {tr(language, 'Quick-add popular colors:', 'এক ক্লিকেই পছন্দের রঙ যোগ করুন:')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((preset) => {
                    const label = language === 'bn' ? preset.bn : preset.en;
                    const added = colors.some(
                      (c) =>
                        c.name.trim().toLowerCase() === preset.en.toLowerCase() ||
                        c.name.trim().toLowerCase() === preset.bn.toLowerCase()
                    );
                    return (
                      <button
                        key={preset.en}
                        type="button"
                        onClick={() => handleQuickAddColor(preset)}
                        className={`px-2.5 py-1 border text-[11px] flex items-center gap-1.5 transition-colors ${
                          added
                            ? 'border-[#11245C] bg-[#11245C]/10 text-[#11245C] font-semibold'
                            : 'border-zinc-300 bg-[#F5F7FA] text-zinc-600 hover:border-[#11245C]'
                        }`}
                      >
                        <span className="w-3 h-3 border border-zinc-400 inline-block" style={{ backgroundColor: preset.hex }} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {colors.map((c, idx) => (
                <div key={idx} className="border border-zinc-200 bg-white p-3 grid grid-cols-2 sm:grid-cols-6 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={tr(language, 'Color name', 'রঙের নাম')}
                    value={c.name}
                    onChange={(e) => setColors((p) => p.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="color"
                      value={c.hex_code}
                      onChange={(e) => setColors((p) => p.map((x, i) => (i === idx ? { ...x, hex_code: e.target.value } : x)))}
                      className="w-8 h-8 border border-zinc-300 bg-[#F5F7FA]"
                    />
                    <input
                      type="text"
                      value={c.hex_code}
                      onChange={(e) => setColors((p) => p.map((x, i) => (i === idx ? { ...x, hex_code: e.target.value } : x)))}
                      className="w-20 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder={tr(language, 'Stock', 'স্টক')}
                    value={c.stock}
                    onChange={(e) =>
                      setColors((p) =>
                        p.map((x, i) => (i === idx ? { ...x, stock: Math.max(0, Number(normalizeNumericInput(e.target.value) || 0)) } : x))
                      )
                    }
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder={tr(language, 'Color SKU', 'রঙের কোড')}
                    value={c.sku}
                    onChange={(e) => setColors((p) => p.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))}
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={`${tr(language, 'Override Price', 'আলাদা দাম')} (${language === 'bn' ? getCurrencyLabel(productCurrency, 'bn') : productCurrency})`}
                    value={c.price_override ?? ''}
                    onChange={(e) =>
                      setColors((p) =>
                        p.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                price_override:
                                  e.target.value === '' ? null : Number(normalizeNumericInput(e.target.value) || 0),
                              }
                            : x
                        )
                      )
                    }
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="px-2 py-1 bg-[#F5F7FA] border border-zinc-300 text-zinc-600 hover:border-[#11245C] cursor-pointer text-[11px]">
                      {tr(language, 'Img', 'ছবি')} ({c.images.length})
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => void handleUploadMedia(e, { colorIdx: idx })}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setColors((p) => p.filter((_, i) => i !== idx))}
                      aria-label={tr(language, 'Remove color', 'রঙ মুছুন')}
                      className="text-red-700 hover:text-red-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </section>

            {/* 5. Country First, Then Enter Any Shoe / Product Sizes */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
                <h3 className="text-sm font-semibold text-[#11245C]">
                  {tr(language, `5. Country & Custom Sizes (${sizes.length})`, `৫. দেশ ও পণ্যের সাইজ নির্বাচন (${sizes.length}টি)`)}
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setSizes((prev) => [
                      ...prev,
                      {
                        category_type: 'general',
                        size_system: 'Custom',
                        label: '',
                        measurements: {},
                        stock: 0,
                        price_override: null,
                        is_available: true,
                      },
                    ])
                  }
                  className="px-3 py-1 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold"
                >
                  {tr(language, '+ Add Blank Size Row', '+ খালি সাইজ ঘর যোগ করুন')}
                </button>
              </div>

              {/* Step 1: Select Country ONLY (No pre-saved sizes) */}
              <div className="bg-white border border-zinc-200 p-3.5 space-y-2.5">
                <label className="block font-semibold text-zinc-900">
                  {tr(language, 'Step 1: Select Country', 'ধাপ ১: দেশ সিলেক্ট করুন')}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COUNTRY_QUICK_OPTIONS.map((cOpt) => {
                    const label = language === 'bn' ? cOpt.bn : cOpt.en;
                    const selected = countryOfOrigin === label || countryOfOrigin === cOpt.value;
                    return (
                      <button
                        key={`sec5-${cOpt.value}`}
                        type="button"
                        onClick={() => setCountryOfOrigin(label)}
                        className={`px-2.5 py-1 border text-[11px] transition-colors ${
                          selected
                            ? 'bg-[#11245C] text-white border-[#11245C] font-semibold'
                            : 'bg-[#F5F7FA] text-zinc-600 border-zinc-300 hover:border-[#11245C]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={countryOfOrigin}
                  onChange={(e) => setCountryOfOrigin(e.target.value)}
                  placeholder={tr(language, 'Selected or custom country name...', 'সিলেক্ট করা বা নিজের পছন্দের দেশের নাম...')}
                  className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
              </div>

              {/* Step 2: Enter Whatever Numbers/Sizes You Want (Shoes or Any Product) */}
              <div className="bg-white border border-[#11245C]/20 p-3.5 space-y-3">
                <div>
                  <p className="font-semibold text-zinc-900">
                    {tr(
                      language,
                      'Step 2: Enter Your Sizes (Shoes or Any Product)',
                      'ধাপ ২: জুতা থেকে যেকোনো পণ্যের সাইজ নিজে লিখুন'
                    )}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {tr(
                      language,
                      'No preset sizes are forced. Only the exact numbers or sizes you type will be saved.',
                      'কোনো আগে থেকে সেভ করা সাইজ থাকবে না — আপনি যে সংখ্যা বা সাইজ লিখবেন ঠিক সেগুলোই সেভ হবে।'
                    )}
                  </p>
                </div>

                {/* Direct Comma-Separated / Single Entry */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={customSizeInput}
                    onChange={(e) => setCustomSizeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDirectSizes();
                      }
                    }}
                    placeholder={tr(
                      language,
                      'Type any sizes in English, Bangla, or numbers (e.g. S, M, L, XL, 40, 42)...',
                      'যেকোনো ইংরেজি, বাংলা বা সংখ্যার সাইজ লিখুন (যেমন: S, M, L, XL, 40, 42)...'
                    )}
                    className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddDirectSizes}
                    className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold whitespace-nowrap transition-colors"
                  >
                    {tr(language, '+ Add Typed Sizes', '+ লেখা সাইজ যোগ করুন')}
                  </button>
                </div>

                {/* Optional Numeric Start-to-End Range (Starts Blank) */}
                <div className="border-t border-zinc-200 pt-3 space-y-2.5">
                  <p className="text-[11px] font-medium text-[#11245C]">
                    {tr(
                      language,
                      'Or enter a numeric Start–End range (your exact numbers only):',
                      'অথবা শুরু থেকে শেষ সংখ্যা লিখে একসাথে অনেকগুলো সাইজ তৈরি করুন:'
                    )}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-500 mb-1">
                        {tr(language, 'Start Number', 'শুরু সংখ্যা')}
                      </label>
                      <input
                        type="text"
                        value={shoeRangeStart}
                        onChange={(e) => setShoeRangeStart(e.target.value)}
                        placeholder={tr(language, 'Start number', 'শুরু সংখ্যা লিখুন')}
                        className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2.5 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500 mb-1">
                        {tr(language, 'End Number', 'শেষ সংখ্যা')}
                      </label>
                      <input
                        type="text"
                        value={shoeRangeEnd}
                        onChange={(e) => setShoeRangeEnd(e.target.value)}
                        placeholder={tr(language, 'End number', 'শেষ সংখ্যা লিখুন')}
                        className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2.5 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500 mb-1">
                        {tr(language, 'Stock per Size', 'প্রতি সাইজে স্টক')}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={shoeRangeStock}
                        onChange={(e) => setShoeRangeStock(e.target.value)}
                        placeholder={tr(language, 'Optional', 'ঐচ্ছিক')}
                        className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2.5 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleAddShoeRangeExpanded}
                      className="px-3 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
                    >
                      {tr(language, '+ Add Each Number in Range', '+ রেঞ্জের প্রতিটি সংখ্যা আলাদা যোগ করুন')}
                    </button>
                    <button
                      type="button"
                      onClick={handleAddShoeRangeSingleLine}
                      className="px-3 py-1.5 border border-[#11245C] text-[#11245C] hover:bg-[#11245C] hover:text-white font-semibold transition-colors"
                    >
                      {tr(language, '+ Add Range as One Label', '+ এক লাইনে রেঞ্জ যোগ করুন')}
                    </button>
                  </div>
                </div>
              </div>

              {sizes.map((s, idx) => (
                <div key={idx} className="border border-zinc-200 bg-white p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={tr(language, 'Your size / number', 'আপনার সাইজ / সংখ্যা')}
                    value={s.label}
                    onChange={(e) => setSizes((p) => p.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder={tr(language, 'Stock', 'স্টক')}
                    value={s.stock}
                    onChange={(e) =>
                      setSizes((p) =>
                        p.map((x, i) => (i === idx ? { ...x, stock: Math.max(0, Number(normalizeNumericInput(e.target.value) || 0)) } : x))
                      )
                    }
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder={tr(language, 'Measurements (Optional)', 'মাপ (ঐচ্ছিক)')}
                    value={s.measurements?.chest || s.measurements?.length || ''}
                    onChange={(e) =>
                      setSizes((p) =>
                        p.map((x, i) =>
                          i === idx ? { ...x, measurements: { ...x.measurements, length: e.target.value } } : x
                        )
                      )
                    }
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={`${tr(language, 'Override Price', 'আলাদা দাম')} (${getCurrencyLabel(productCurrency, language)})`}
                    value={s.price_override ?? ''}
                    onChange={(e) =>
                      setSizes((p) =>
                        p.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                price_override:
                                  e.target.value === '' ? null : Number(normalizeNumericInput(e.target.value) || 0),
                              }
                            : x
                        )
                      )
                    }
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setSizes((p) => p.filter((_, i) => i !== idx))}
                    aria-label={tr(language, 'Remove size', 'সাইজ মুছুন')}
                    className="text-red-700 hover:text-red-800 justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </section>

            {/* 6. Models & Variations */}
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
                <h3 className="text-sm font-semibold text-[#11245C]">
                  {tr(language, `6. Models & Variations (${variations.length})`, `৬. মডেল ও ভ্যারিয়েশন (${variations.length}টি)`)}
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setVariations((prev) => [
                      ...prev,
                      {
                        color_id: null,
                        size_id: null,
                        model_number: '',
                        model_name: '',
                        style: '',
                        design: '',
                        pattern: '',
                        version: '',
                        material: '',
                        variant_name: '',
                        image_url: images[0] || '',
                        sku: '',
                        price: 0,
                        stock: 0,
                        is_available: true,
                      },
                    ])
                  }
                  className="px-3 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{tr(language, 'Add Variation', 'ভ্যারিয়েশন যোগ করুন')}</span>
                </button>
              </div>
              {variations.map((v, idx) => (
                <div key={idx} className="border border-zinc-200 bg-white p-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    placeholder={tr(language, 'Variation Name', 'ভ্যারিয়েশনের নাম')}
                    value={v.variant_name}
                    onChange={(e) => setVariations((p) => p.map((x, i) => (i === idx ? { ...x, variant_name: e.target.value } : x)))}
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder={tr(language, 'Model Number / Name', 'মডেল নম্বর / নাম')}
                    value={v.model_name}
                    onChange={(e) => setVariations((p) => p.map((x, i) => (i === idx ? { ...x, model_name: e.target.value } : x)))}
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder={tr(language, 'Style / Material', 'স্টাইল / উপাদান')}
                    value={v.material}
                    onChange={(e) => setVariations((p) => p.map((x, i) => (i === idx ? { ...x, material: e.target.value } : x)))}
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={`${tr(language, 'Price (optional)', 'দাম (ঐচ্ছিক)')} (${getCurrencyLabel(productCurrency, language)})`}
                    value={v.price > 0 ? v.price : ''}
                    onChange={(e) =>
                      setVariations((p) =>
                        p.map((x, i) => (i === idx ? { ...x, price: Number(normalizeNumericInput(e.target.value) || 0) } : x))
                      )
                    }
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                  />
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder={tr(language, 'Stock', 'স্টক')}
                      value={v.stock}
                      onChange={(e) =>
                        setVariations((p) =>
                          p.map((x, i) =>
                            i === idx ? { ...x, stock: Math.max(0, Number(normalizeNumericInput(e.target.value) || 0)) } : x
                          )
                        )
                      }
                      className="w-20 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setVariations((p) => p.filter((_, i) => i !== idx))}
                      aria-label={tr(language, 'Remove variation', 'ভ্যারিয়েশন মুছুন')}
                      className="text-red-700 hover:text-red-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </section>

            {/* 7. Specifications */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2">
                <h3 className="text-sm font-semibold text-[#11245C]">
                  {tr(language, '7. Product Specifications', '৭. পণ্যের স্পেসিফিকেশন / গুণাবলী')}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applySpecTemplate('clothing')}
                    className="px-2.5 py-1 border border-zinc-300 bg-white text-zinc-600 hover:border-[#11245C] hover:text-zinc-900"
                  >
                    {tr(language, '+ Clothing Specs', '+ পোশাকের তথ্য')}
                  </button>
                  <button
                    type="button"
                    onClick={() => applySpecTemplate('electronics')}
                    className="px-2.5 py-1 border border-zinc-300 bg-white text-zinc-600 hover:border-[#11245C] hover:text-zinc-900"
                  >
                    {tr(language, '+ Electronics Specs', '+ ইলেকট্রনিক্স তথ্য')}
                  </button>
                  <button
                    type="button"
                    onClick={() => applySpecTemplate('shoes')}
                    className="px-2.5 py-1 border border-zinc-300 bg-white text-zinc-600 hover:border-[#11245C] hover:text-zinc-900"
                  >
                    {tr(language, '+ Footwear Specs', '+ জুতার তথ্য')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpecsList((p) => [...p, { key: '', value: '' }])}
                    className="px-3 py-1 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold"
                  >
                    {tr(language, '+ Custom Spec', '+ কাস্টম তথ্য')}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {specsList.map((sp, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      placeholder={tr(language, 'Attribute Name', 'বৈশিষ্ট্যের নাম')}
                      value={sp.key}
                      onChange={(e) => setSpecsList((p) => p.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x)))}
                      className="w-1/2 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 font-medium focus:border-[#11245C] focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder={tr(language, 'Value / Detail', 'মান / বিবরণ')}
                      value={sp.value}
                      onChange={(e) => setSpecsList((p) => p.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))}
                      className="w-1/2 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setSpecsList((p) => p.filter((_, i) => i !== idx))}
                      aria-label={tr(language, 'Remove spec', 'তথ্য মুছুন')}
                      className="text-red-700 hover:text-red-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* 8. Packaging & Delivery */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-[#11245C] border-b border-zinc-200 pb-2">
                {tr(language, '8. Packaging, Dimensions & Delivery', '৮. প্যাকেজিং, মাপ ও ডেলিভারি তথ্য')}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  placeholder={tr(language, 'Package Contents', 'প্যাকেজে যা যা থাকছে')}
                  value={packageContents}
                  onChange={(e) => setPackageContents(e.target.value)}
                  className="col-span-2 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={tr(language, 'Number of Pieces', 'পিস সংখ্যা')}
                  value={numberOfPieces}
                  onChange={(e) => setNumberOfPieces(e.target.value)}
                  className="border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={tr(language, 'Package Quantity', 'প্যাকেজ পরিমাণ')}
                  value={packageQuantity}
                  onChange={(e) => setPackageQuantity(e.target.value)}
                  className="border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Length (e.g. 20cm)', 'দৈর্ঘ্য (যেমন: ২০ সেমি)')}
                  value={packageLength}
                  onChange={(e) => setPackageLength(e.target.value)}
                  className="border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Width', 'প্রস্থ')}
                  value={packageWidth}
                  onChange={(e) => setPackageWidth(e.target.value)}
                  className="border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Height', 'উচ্চতা')}
                  value={packageHeight}
                  onChange={(e) => setPackageHeight(e.target.value)}
                  className="border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Weight', 'ওজন')}
                  value={packageWeight}
                  onChange={(e) => {
                    setPackageWeight(e.target.value);
                    setShippingWeight(e.target.value);
                  }}
                  className="border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Included Accessories', 'সাথে থাকা আনুষঙ্গিক পণ্য')}
                  value={includedAccessories}
                  onChange={(e) => setIncludedAccessories(e.target.value)}
                  className="col-span-2 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Estimated Delivery (e.g. 2–5 Days)', 'সম্ভাব্য ডেলিভারি সময় (যেমন: ২-৫ দিন)')}
                  value={estimatedDelivery}
                  onChange={(e) => setEstimatedDelivery(e.target.value)}
                  className="col-span-2 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Shipping Info', 'শিপিং সংক্রান্ত তথ্য')}
                  value={shippingInfo}
                  onChange={(e) => setShippingInfo(e.target.value)}
                  className="col-span-2 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={tr(language, 'Return / Exchange Policy', 'রিটার্ন / পরিবর্তন নীতিমালা')}
                  value={returnPolicy}
                  onChange={(e) => setReturnPolicy(e.target.value)}
                  className="col-span-2 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
              </div>
            </section>

            {/* Sticky Bottom Bar */}
            <div className="sticky bottom-0 bg-[#F5F7FA] border-t border-zinc-200 pt-4 pb-1 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-zinc-500">
                {retryStatusText ? (
                  <span className="text-[#11245C] font-semibold">{retryStatusText}</span>
                ) : validityUnit !== 'none' && Math.round(parseNum(validityValue, 0)) >= 1 ? (
                  <span className="text-[#11245C] font-medium">
                    {tr(
                      language,
                      `Timed Product — Auto-deletes after ${formatValidityPeriodText(
                        Math.round(parseNum(validityValue, 0)),
                        validityUnit,
                        'en'
                      )}.`,
                      `সময় নির্ধারিত পণ্য — ${formatValidityPeriodText(
                        Math.round(parseNum(validityValue, 0)),
                        validityUnit,
                        'bn'
                      )} পার হলে স্বয়ংক্রিয়ভাবে ডিলিট হয়ে যাবে।`
                    )}
                  </span>
                ) : (
                  tr(
                    language,
                    'Permanent Upload — Products stay live forever with zero expiration until you manually delete them.',
                    'স্থায়ী আপলোড — কোনো সময়সীমা নেই; আপনি নিজে ডিলিট না করা পর্যন্ত পণ্য আজীবন ওয়েবসাইটে থাকবে।'
                  )
                )}
              </span>
              <div className="flex flex-wrap items-center gap-3 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    clearSavedDraft();
                    onClose();
                  }}
                  className="px-4 sm:px-5 py-2.5 border border-zinc-300 text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 font-semibold transition-colors"
                >
                  {tr(language, 'Cancel', 'বাতিল করুন')}
                </button>
                {!(isSubmissionMode ? submissionId : initialProduct) && (
                  <button
                    type="button"
                    disabled={saving || mediaUploading}
                    onClick={() => void submitProduct(true)}
                    className="px-4 sm:px-5 py-2.5 border border-[#11245C] text-[#11245C] hover:bg-[#11245C]/10 disabled:opacity-60 font-semibold transition-colors"
                  >
                    {saving
                      ? `${retryStatusText || tr(language, 'Saving...', 'সেভ হচ্ছে...')} (${saveTimer.label})`
                      : isSubmissionMode
                      ? tr(language, 'Submit & Upload Next', 'জমা দিয়ে আরেকটি দিন')
                      : tr(language, 'Save & Upload Next', 'সেভ করে আরেকটি দিন')}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || mediaUploading}
                  className="px-5 sm:px-6 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-60 text-white font-semibold transition-colors"
                >
                  {saving
                    ? `${retryStatusText || tr(language, 'Saving & Verifying...', 'সংরক্ষণ ও যাচাই হচ্ছে...')} (${saveTimer.label})`
                    : mediaUploading
                    ? `${tr(language, 'Waiting for media upload...', 'ছবি আপলোড হচ্ছে...')} (${mediaUploadTimer.label})`
                    : isSubmissionMode
                    ? submissionId
                      ? tr(language, 'Update Pending Product', 'পেন্ডিং পণ্য আপডেট করুন')
                      : tr(language, 'Submit for Admin Approval', 'অনুমোদনের জন্য জমা দিন')
                    : initialProduct
                    ? tr(language, 'Save Changes', 'পরিবর্তন সংরক্ষণ করুন')
                    : tr(language, 'Publish Product', 'পণ্য প্রকাশ করুন')}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

