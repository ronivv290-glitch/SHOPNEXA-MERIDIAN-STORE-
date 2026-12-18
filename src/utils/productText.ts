import type { LanguageCode } from '../i18n.ts';
import type { Product } from '../types.ts';

export interface LocalizedProductContent {
  name: string;
  subcategory: string;
  collection_tag: string;
  short_description: string;
  full_description: string;
  highlights: string[];
  tax_info: string;
  package_contents: string;
  included_accessories: string;
  shipping_info: string;
  return_policy: string;
  specs: Record<string, string>;
  color_names: string[];
  variation_names: string[];
}

export function getLocalizedProductContent(product: Product, language: LanguageCode): LocalizedProductContent {
  const tr = product.translations?.[language] || (language === 'bn' ? product.bn_translation : null);
  if (!tr) {
    return {
      name: product.name,
      subcategory: product.subcategory || '',
      collection_tag: product.collection_tag || '',
      short_description: product.short_description || '',
      full_description: product.full_description || '',
      highlights: product.highlights || [],
      tax_info: product.tax_info || '',
      package_contents: product.package_contents || '',
      included_accessories: product.included_accessories || '',
      shipping_info: product.shipping_info || '',
      return_policy: product.return_policy || '',
      specs: product.specs || {},
      color_names: (product.colors || []).map((c) => c.name || ''),
      variation_names: (product.variations || []).map((v) => v.variant_name || v.model_name || ''),
    };
  }

  return {
    name: tr.name?.trim() ? tr.name : product.name,
    subcategory: tr.subcategory?.trim() ? tr.subcategory : product.subcategory || '',
    collection_tag: tr.collection_tag?.trim() ? tr.collection_tag : product.collection_tag || '',
    short_description: tr.short_description?.trim() ? tr.short_description : product.short_description || '',
    full_description: tr.full_description?.trim() ? tr.full_description : product.full_description || '',
    highlights: Array.isArray(tr.highlights) && tr.highlights.length > 0 ? tr.highlights : product.highlights || [],
    tax_info: tr.tax_info?.trim() ? tr.tax_info : product.tax_info || '',
    package_contents: tr.package_contents?.trim() ? tr.package_contents : product.package_contents || '',
    included_accessories: tr.included_accessories?.trim() ? tr.included_accessories : product.included_accessories || '',
    shipping_info: tr.shipping_info?.trim() ? tr.shipping_info : product.shipping_info || '',
    return_policy: tr.return_policy?.trim() ? tr.return_policy : product.return_policy || '',
    specs: tr.specs && Object.keys(tr.specs).length > 0 ? tr.specs : product.specs || {},
    color_names:
      Array.isArray(tr.color_names) && tr.color_names.length === (product.colors || []).length
        ? tr.color_names.map((n, idx) => (n?.trim() ? n : product.colors[idx]?.name || ''))
        : (product.colors || []).map((c) => c.name || ''),
    variation_names:
      Array.isArray(tr.variation_names) && tr.variation_names.length === (product.variations || []).length
        ? tr.variation_names.map((n, idx) =>
            n?.trim() ? n : product.variations[idx]?.variant_name || product.variations[idx]?.model_name || ''
          )
        : (product.variations || []).map((v) => v.variant_name || v.model_name || ''),
  };
}

export function needsProductLangFetch(product: Product, language: LanguageCode): boolean {
  const tr = product.translations?.[language] || (language === 'bn' ? product.bn_translation : null);
  if (!tr) return true;
  if (tr.manual) return false;
  if (tr.source_hash === 'retry_pending') return true;

  const matchesEnglishEcho = (src: string, trVal: string): boolean => {
    const cleanSrc = src.trim();
    const cleanDst = trVal.trim();
    if (!cleanSrc) return false;
    if (!cleanDst) return true;
    if (cleanDst.toLowerCase() !== cleanSrc.toLowerCase()) return false;
    if (language === 'bn' && /[A-Za-z]{3,}/.test(cleanSrc) && !/[\u0980-\u09FF]/.test(cleanSrc)) {
      return true;
    }
    if (language === 'ar' && /[A-Za-z\u0980-\u09FF]{3,}/.test(cleanSrc) && !/[\u0600-\u06FF]/.test(cleanSrc)) {
      return true;
    }
    if (language === 'en' && /[\u0980-\u09FF\u0600-\u06FF]/.test(cleanSrc)) {
      return true;
    }
    if (language === 'es') {
      const latinWords = cleanSrc.match(/[A-Za-z]{3,}/g) || [];
      if (latinWords.length >= 3) return true;
    }
    return false;
  };

  if (matchesEnglishEcho(product.name || '', tr.name || '')) return true;
  if (matchesEnglishEcho(product.short_description || '', tr.short_description || '')) return true;
  if (matchesEnglishEcho(product.full_description || '', tr.full_description || '')) return true;
  return false;
}
