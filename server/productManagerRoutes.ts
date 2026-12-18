import type { Express, NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import {
  db,
  DB_PATH,
  UPLOADS_DIR,
  getProductById,
  saveProductBnTranslation,
  saveProductTranslation,
  recalculateProductMetrics,
  verifyProductUpload,
  checkpointDatabase,
  syncDatabaseToCloudNow,
  scheduleCloudSync,
  saveCloudMedia,
} from './db.ts';
import {
  hashPassword,
  verifyPassword,
  signToken,
  revokeToken,
  isValidSafeUrl,
  sanitizeString,
  requireAdmin,
  PM_SESSION_TTL_SECONDS,
  setPmSessionCookie,
  clearPmSessionCookie,
  isCookieMutationAuthorized,
  type AuthenticatedRequest,
} from './security.ts';
import {
  ensureProductTranslationForLang,
  needsLangTranslationRefresh,
  computeProductTranslationHash,
} from './translate.ts';
import type { ProductBnTranslation, SupportedTranslationLang } from '../src/types.ts';

export interface ProductManagerRoutesOptions {
  invalidateStoreCache: (opts?: { productId?: number; clearSitemap?: boolean }) => void;
}

const SUPPORTED_CURRENCIES = new Set(['BDT', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'CAD', 'AUD', 'INR']);

const ALLOWED_MEDIA_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

function parseSafeNumber(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const normalized = String(val)
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣৪৫৬৭٨٩'.indexOf(d)))
    .replace(/[৳$€£₹,\s]/g, '')
    .trim();
  if (!normalized) return fallback;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : Number.NaN;
}

function addCalendarDuration(baseDate: Date, value: number, unit: 'months' | 'years'): string {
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
  return target.toISOString();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function initProductUploadTables(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS product_managers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT 'Product Uploader',
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT DEFAULT NULL
    );

    CREATE TABLE IF NOT EXISTS product_upload_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submitted_by TEXT NOT NULL DEFAULT 'product_uploader',
      submission_source TEXT NOT NULL DEFAULT 'portal',
      target_product_id INTEGER DEFAULT NULL,
      submission_status TEXT NOT NULL DEFAULT 'pending',
      product_name TEXT NOT NULL,
      category_id INTEGER NOT NULL,
      selling_price REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'BDT',
      total_stock INTEGER NOT NULL DEFAULT 0,
      thumbnail_url TEXT DEFAULT '',
      payload_json TEXT NOT NULL,
      admin_note TEXT DEFAULT '',
      published_product_id INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT DEFAULT NULL
    );
  `);
}

function getEnvPasscode(): string {
  return (process.env.PRODUCT_UPLOAD_PASSCODE || '').trim();
}

function computePasswordVersion(secretOrHash: string): string {
  return crypto.createHash('sha256').update(secretOrHash).digest('hex').slice(0, 16);
}

function parsePositiveIntId(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function requireProductUploader(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'product_manager') {
    res.status(403).json({
      ok: false,
      error: 'Product Upload password authentication required.',
    });
    return;
  }
  if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
    res.status(403).json({ ok: false, error: 'Cross-origin mutation blocked' });
    return;
  }
  const envPasscode = getEnvPasscode();
  if (envPasscode) {
    if (req.auth.userId !== 0 || req.auth.pwv !== computePasswordVersion(envPasscode)) {
      res.status(401).json({ ok: false, error: 'Product Upload session expired. Please sign in again.' });
      return;
    }
    next();
    return;
  }
  if (req.auth.userId > 0) {
    const row = db
      .prepare(`SELECT id, status, password_hash FROM product_managers WHERE id = ?`)
      .get(req.auth.userId) as { id: number; status: string; password_hash: string } | undefined;
    if (!row || row.status !== 'active') {
      res.status(403).json({ ok: false, error: 'Product Upload access is inactive' });
      return;
    }
    if (!req.auth.pwv || req.auth.pwv !== computePasswordVersion(row.password_hash)) {
      res.status(401).json({ ok: false, error: 'Password was changed. Please sign in again.' });
      return;
    }
  } else {
    res.status(401).json({ ok: false, error: 'Product Upload session invalid. Please sign in again.' });
    return;
  }
  next();
}

function pmError(
  res: Response,
  status: number,
  field: string,
  code: string,
  error: string,
  fixHint: string
): void {
  res.status(status).json({
    ok: false,
    field,
    code,
    error,
    fix_hint: fixHint,
  });
}

function upsertPmProductChildren(productId: number, b: any): void {
  db.prepare(`DELETE FROM product_variations WHERE product_id = ?`).run(productId);
  db.prepare(`DELETE FROM product_colors WHERE product_id = ?`).run(productId);
  db.prepare(`DELETE FROM product_sizes WHERE product_id = ?`).run(productId);

  const colors = Array.isArray(b.colors) ? b.colors : [];
  const sizes = Array.isArray(b.sizes) ? b.sizes : [];
  const variations = Array.isArray(b.variations) ? b.variations : [];

  const insColor = db.prepare(
    `INSERT INTO product_colors (product_id, name, hex_code, images_json, is_available, stock, sku, price_override) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const colorIdByName = new Map<string, number>();
  for (const c of colors) {
    const cleanColorName = sanitizeString(c.name, 200);
    if (!cleanColorName) continue;
    const res = insColor.run(
      productId,
      cleanColorName,
      sanitizeString(c.hex_code || '#09090B', 20),
      JSON.stringify(Array.isArray(c.images) ? c.images : []),
      c.is_available === false ? 0 : 1,
      Math.max(0, Number(c.stock || 0)),
      sanitizeString(c.sku, 120),
      c.price_override !== null && c.price_override !== '' && c.price_override !== undefined
        ? Number(c.price_override)
        : null
    );
    colorIdByName.set(String(cleanColorName), Number(res.lastInsertRowid));
  }

  const insSize = db.prepare(
    `INSERT INTO product_sizes (product_id, category_type, size_system, label, measurements_json, stock, price_override, is_available) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const sizeIdByLabel = new Map<string, number>();
  for (const s of sizes) {
    const cleanSizeLabel = sanitizeString(s.label, 200);
    if (!cleanSizeLabel) continue;
    const res = insSize.run(
      productId,
      sanitizeString(s.category_type || 'general', 100),
      sanitizeString(s.size_system || 'Custom', 100),
      cleanSizeLabel,
      JSON.stringify(s.measurements || {}),
      Math.max(0, Number(s.stock || 0)),
      s.price_override !== null && s.price_override !== '' && s.price_override !== undefined
        ? Number(s.price_override)
        : null,
      s.is_available === false ? 0 : 1
    );
    sizeIdByLabel.set(String(cleanSizeLabel), Number(res.lastInsertRowid));
  }

  const insVar = db.prepare(
    `INSERT INTO product_variations (
      product_id, color_id, size_id, model_number, model_name, style, design, pattern, version, material, variant_name, image_url, sku, price, stock, is_available
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const v of variations) {
    const resolvedColorId = v.color_id || (v.color_name ? colorIdByName.get(v.color_name) ?? null : null);
    const resolvedSizeId = v.size_id || (v.size_label ? sizeIdByLabel.get(v.size_label) ?? null : null);
    insVar.run(
      productId,
      resolvedColorId,
      resolvedSizeId,
      sanitizeString(v.model_number, 120),
      sanitizeString(v.model_name, 200),
      sanitizeString(v.style, 200),
      sanitizeString(v.design, 200),
      sanitizeString(v.pattern, 200),
      sanitizeString(v.version, 200),
      sanitizeString(v.material, 200),
      sanitizeString(v.variant_name, 300),
      sanitizeString(v.image_url, 1000),
      sanitizeString(v.sku, 120),
      Number(v.price || 0),
      Math.max(0, Number(v.stock || 0)),
      v.is_available === false ? 0 : 1
    );
  }

  recalculateProductMetrics(productId);
}

function validatePmProductInput(
  b: any,
  isUpdate: boolean,
  existingProduct?: ReturnType<typeof getProductById>
):
  | {
      ok: true;
      data: {
        name: string;
        productType: 'own' | 'affiliate';
        categoryId: number;
        status: 'active' | 'draft' | 'out_of_stock';
        currency: string;
        originalPrice: number;
        sellingPrice: number;
        salePrice: number;
        wholesalePrice: number;
        shippingCost: number;
        totalStock: number;
        images: string[];
        videoUrl: string;
        affiliateUrl: string;
        validityValue: number;
        validityUnit: 'none' | 'months' | 'years';
        expiresAt: string | null;
        colors: any[];
        sizes: any[];
        variations: any[];
      };
    }
  | {
      ok: false;
      status: number;
      field: string;
      code: string;
      error: string;
      fixHint: string;
    } {
  const name = sanitizeString(b.name ?? existingProduct?.name, 500);
  if (!name) {
    return {
      ok: false,
      status: 400,
      field: 'name',
      code: 'NAME_REQUIRED',
      error: 'Product name is required.',
      fixHint: 'Provide a clear product name.',
    };
  }

  const rawType = sanitizeString(b.product_type ?? existingProduct?.product_type ?? 'own', 20).toLowerCase();
  const productType: 'own' | 'affiliate' = rawType === 'affiliate' ? 'affiliate' : 'own';
  const rawStatus = sanitizeString(b.status ?? existingProduct?.status ?? 'active', 20);
  const status: 'active' | 'draft' | 'out_of_stock' =
    rawStatus === 'draft' || rawStatus === 'out_of_stock' ? rawStatus : 'active';

  const categoryId = parseSafeNumber(b.category_id ?? existingProduct?.category_id, 0);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return {
      ok: false,
      status: 400,
      field: 'category_id',
      code: 'CATEGORY_INVALID',
      error: 'A valid category must be selected.',
      fixHint: 'Select an existing category.',
    };
  }

  const catRow = db.prepare(`SELECT id FROM categories WHERE id = ?`).get(categoryId);
  if (!catRow) {
    return {
      ok: false,
      status: 400,
      field: 'category_id',
      code: 'CATEGORY_NOT_FOUND',
      error: 'Selected category does not exist.',
      fixHint: 'Reload categories and choose a valid category.',
    };
  }

  const currency = sanitizeString(b.currency ?? existingProduct?.currency ?? 'BDT', 10).toUpperCase();
  if (!SUPPORTED_CURRENCIES.has(currency)) {
    return {
      ok: false,
      status: 400,
      field: 'currency',
      code: 'INVALID_CURRENCY',
      error: `Unsupported currency (${currency}).`,
      fixHint: 'Use BDT, USD, EUR, GBP, AED, SGD, CAD, AUD, or INR.',
    };
  }

  const rawSelling = parseSafeNumber(
    b.selling_price !== undefined && b.selling_price !== '' ? b.selling_price : existingProduct?.selling_price ?? 0,
    0
  );
  const rawOriginal = parseSafeNumber(
    b.original_price !== undefined
      ? b.original_price === ''
        ? 0
        : b.original_price
      : existingProduct?.original_price ?? 0,
    0
  );
  const rawSale = parseSafeNumber(
    b.sale_price !== undefined
      ? b.sale_price === ''
        ? 0
        : b.sale_price
      : existingProduct?.sale_price ?? 0,
    0
  );
  const rawWholesale = parseSafeNumber(
    b.wholesale_price !== undefined
      ? b.wholesale_price === ''
        ? 0
        : b.wholesale_price
      : existingProduct?.wholesale_price ?? 0,
    0
  );
  const rawShipping = parseSafeNumber(
    b.shipping_cost !== undefined
      ? b.shipping_cost === ''
        ? 0
        : b.shipping_cost
      : existingProduct?.shipping_cost ?? 0,
    0
  );

  if (
    Number.isNaN(rawSelling) ||
    Number.isNaN(rawOriginal) ||
    Number.isNaN(rawSale) ||
    Number.isNaN(rawWholesale) ||
    Number.isNaN(rawShipping)
  ) {
    return {
      ok: false,
      status: 400,
      field: 'selling_price',
      code: 'PRICE_NAN',
      error: 'Invalid numeric price value.',
      fixHint: 'Enter numbers only for prices.',
    };
  }

  if (rawSelling < 0 || rawOriginal < 0 || rawSale < 0 || rawWholesale < 0 || rawShipping < 0) {
    return {
      ok: false,
      status: 400,
      field: 'selling_price',
      code: 'PRICE_NEGATIVE',
      error: 'Prices cannot be negative.',
      fixHint: 'Enter 0 or a positive price.',
    };
  }

  if (productType === 'own' && rawSelling <= 0 && rawSale <= 0 && rawOriginal <= 0) {
    return {
      ok: false,
      status: 400,
      field: 'selling_price',
      code: 'ACTIVE_PRICE_REQUIRED',
      error: 'Selling price must be greater than 0.',
      fixHint: 'Enter a valid selling price before submitting.',
    };
  }

  const sellingPrice = rawSelling > 0 ? rawSelling : rawSale > 0 ? rawSale : rawOriginal;
  const salePrice = rawSale > 0 ? rawSale : 0;
  const originalPrice = rawOriginal > 0 ? rawOriginal : 0;

  let affiliateUrl = sanitizeString(b.affiliate_url ?? existingProduct?.affiliate_url ?? '', 4000);
  if (productType === 'affiliate') {
    if (!affiliateUrl || !isValidSafeUrl(affiliateUrl) || !/^https?:\/\//i.test(affiliateUrl)) {
      return {
        ok: false,
        status: 400,
        field: 'affiliate_url',
        code: 'INVALID_AFFILIATE_URL',
        error: 'Valid partner URL (https:// or http://) is required for partner/affiliate products.',
        fixHint: 'Provide a full https:// URL.',
      };
    }
  } else {
    affiliateUrl = '';
  }

  const imagesRaw = Array.isArray(b.images) ? b.images : existingProduct?.images ?? [];
  const images: string[] = [];
  for (const img of imagesRaw) {
    const clean = sanitizeString(img, 500);
    if (!clean) continue;
    if (!isValidSafeUrl(clean)) {
      return {
        ok: false,
        status: 400,
        field: 'images',
        code: 'INVALID_IMAGE_URL',
        error: `Invalid image URL: ${clean.slice(0, 60)}`,
        fixHint: 'Upload an image or use a valid https:// or /uploads/ URL.',
      };
    }
    images.push(clean);
  }

  const videoUrl = sanitizeString(b.video_url ?? existingProduct?.video_url ?? '', 500);
  if (videoUrl && !isValidSafeUrl(videoUrl)) {
    return {
      ok: false,
      status: 400,
      field: 'video_url',
      code: 'INVALID_VIDEO_URL',
      error: 'Invalid video URL.',
      fixHint: 'Upload MP4/WebM or provide a valid https:// URL.',
    };
  }

  const totalStock = parseSafeNumber(
    b.total_stock !== undefined
      ? b.total_stock === ''
        ? 0
        : b.total_stock
      : existingProduct?.total_stock ?? 0,
    0
  );
  if (Number.isNaN(totalStock) || totalStock < 0) {
    return {
      ok: false,
      status: 400,
      field: 'total_stock',
      code: 'INVALID_STOCK',
      error: 'Stock cannot be negative.',
      fixHint: 'Provide 0 or a positive integer stock quantity.',
    };
  }

  const rawColors = Array.isArray(b.colors) ? b.colors : existingProduct?.colors ?? [];
  const colors = rawColors
    .filter((c: any) => sanitizeString(c?.name, 200))
    .map((c: any) => ({
      ...c,
      name: sanitizeString(c.name, 200),
      hex_code: /^#[0-9a-fA-F]{3,8}$/.test(String(c.hex_code || '')) ? String(c.hex_code) : '#09090B',
      images: Array.isArray(c.images) ? c.images.filter((u: any) => isValidSafeUrl(String(u))) : [],
      stock: Math.max(0, Math.round(parseSafeNumber(c.stock, 0) || 0)),
      price_override:
        c.price_override !== null && c.price_override !== '' && c.price_override !== undefined
          ? parseSafeNumber(c.price_override, 0)
          : null,
      is_available: c.is_available !== false,
    }));

  const rawSizes = Array.isArray(b.sizes) ? b.sizes : existingProduct?.sizes ?? [];
  const sizes = rawSizes
    .filter((s: any) => sanitizeString(s?.label, 200))
    .map((s: any) => ({
      ...s,
      category_type: sanitizeString(s.category_type || 'general', 100),
      size_system: sanitizeString(s.size_system || 'Custom', 100),
      label: sanitizeString(s.label, 200),
      stock: Math.max(0, Math.round(parseSafeNumber(s.stock, 0) || 0)),
      price_override:
        s.price_override !== null && s.price_override !== '' && s.price_override !== undefined
          ? parseSafeNumber(s.price_override, 0)
          : null,
      is_available: s.is_available !== false,
    }));

  const rawVars = Array.isArray(b.variations) ? b.variations : existingProduct?.variations ?? [];
  const variations = rawVars
    .filter(
      (v: any) =>
        sanitizeString(v?.variant_name, 300) ||
        sanitizeString(v?.model_name, 200) ||
        sanitizeString(v?.model_number, 120) ||
        sanitizeString(v?.material, 200) ||
        sanitizeString(v?.style, 200) ||
        sanitizeString(v?.sku, 120) ||
        Number(parseSafeNumber(v?.price, 0) || 0) > 0
    )
    .map((v: any) => ({
      ...v,
      variant_name:
        sanitizeString(v.variant_name, 300) ||
        sanitizeString(v.model_name, 200) ||
        sanitizeString(v.model_number, 120) ||
        sanitizeString(v.material, 200) ||
        'Standard',
      price: Math.max(0, parseSafeNumber(v.price, 0) || 0),
      stock: Math.max(0, Math.round(parseSafeNumber(v.stock, 0) || 0)),
      is_available: v.is_available !== false,
    }));

  if (status === 'active' && productType === 'own') {
    const hasEffectiveStock =
      Math.round(totalStock) > 0 ||
      colors.some((c: any) => Number(c.stock || 0) > 0) ||
      sizes.some((s: any) => Number(s.stock || 0) > 0) ||
      variations.some((v: any) => Number(v.stock || 0) > 0);
    if (!hasEffectiveStock) {
      return {
        ok: false,
        status: 400,
        field: 'total_stock',
        code: 'ACTIVE_STOCK_REQUIRED',
        error: 'Store products require stock >= 1.',
        fixHint: 'Set total stock >= 1 (or color/size/variation stock).',
      };
    }
  }

  const hasValidityInput = b.validity_unit !== undefined || b.validity_value !== undefined;
  let validityUnit: 'none' | 'months' | 'years' = 'none';
  let validityValue = 0;
  let expiresAt: string | null = null;

  if (isUpdate && !hasValidityInput && existingProduct) {
    validityUnit =
      existingProduct.validity_unit === 'months' || existingProduct.validity_unit === 'years'
        ? existingProduct.validity_unit
        : 'none';
    validityValue = Number(existingProduct.validity_value) || 0;
    expiresAt = existingProduct.expires_at || null;
  } else {
    const rawUnit = sanitizeString(b.validity_unit ?? 'none', 20).toLowerCase();
    validityUnit = rawUnit === 'months' || rawUnit === 'years' ? rawUnit : 'none';
    const rawVal =
      b.validity_value !== undefined && b.validity_value !== ''
        ? parseSafeNumber(b.validity_value, Number.NaN)
        : 0;

    if (validityUnit !== 'none') {
      if (Number.isNaN(rawVal) || !Number.isInteger(rawVal) || rawVal < 0) {
        return {
          ok: false,
          status: 400,
          field: 'validity_value',
          code: 'INVALID_VALIDITY',
          error: 'Validity duration must be a whole number.',
          fixHint: 'Enter a valid whole number for months or years.',
        };
      }
      const maxVal = validityUnit === 'years' ? 100 : 1200;
      if (rawVal > maxVal) {
        return {
          ok: false,
          status: 400,
          field: 'validity_value',
          code: 'VALIDITY_TOO_LARGE',
          error: `Validity exceeds maximum allowed (${maxVal} ${validityUnit}).`,
          fixHint: 'Enter a smaller validity duration.',
        };
      }
      if (rawVal > 0) {
        validityValue = rawVal;
        const shouldKeepExistingExpiry =
          isUpdate &&
          existingProduct &&
          !b.reset_validity &&
          existingProduct.validity_unit === validityUnit &&
          Number(existingProduct.validity_value || 0) === validityValue &&
          Boolean(existingProduct.expires_at);
        expiresAt = shouldKeepExistingExpiry
          ? existingProduct!.expires_at || null
          : addCalendarDuration(new Date(), validityValue, validityUnit);
      } else {
        validityUnit = 'none';
      }
    }
  }

  return {
    ok: true,
    data: {
      name,
      productType,
      categoryId,
      status,
      currency,
      originalPrice,
      sellingPrice,
      salePrice,
      wholesalePrice: rawWholesale,
      shippingCost: rawShipping,
      totalStock: Math.round(totalStock),
      images,
      videoUrl,
      affiliateUrl,
      validityValue,
      validityUnit,
      expiresAt,
      colors,
      sizes,
      variations,
    },
  };
}

async function warmProductTranslations(
  pid: number,
  invalidateStoreCache: ProductManagerRoutesOptions['invalidateStoreCache']
): Promise<void> {
  const translateLang = async (lang: SupportedTranslationLang) => {
    const prod = getProductById(pid);
    if (!prod) return;
    if (!needsLangTranslationRefresh(prod, lang)) return;
    await ensureProductTranslationForLang(prod, lang, (id, targetLang, tr) => {
      saveProductTranslation(id, targetLang, tr);
      invalidateStoreCache({ productId: id });
      scheduleCloudSync(db, DB_PATH);
    });
  };
  try {
    await translateLang('bn');
    await translateLang('en');
    await Promise.race([
      translateLang('es'),
      new Promise<void>((resolve) => setTimeout(resolve, 6000)),
    ]);
  } catch {
    // non-fatal
  }
  setTimeout(() => {
    void (async () => {
      for (const lang of ['bn', 'es', 'en', 'ar'] as const) {
        try {
          await translateLang(lang);
        } catch {
          // ignore background errors
        }
      }
    })();
  }, 50).unref();
}

async function createProductFromApprovedSubmission(
  b: any,
  invalidateStoreCache: ProductManagerRoutesOptions['invalidateStoreCache']
): Promise<
  | { ok: true; status: number; payload: any }
  | { ok: false; status: number; field: string; code: string; error: string; fixHint: string }
> {
  const validated = validatePmProductInput(b, false);
  if (validated.ok === false) {
    return validated;
  }

  const v = validated.data;
  const activeEffectivePrice = v.salePrice > 0 ? v.salePrice : v.sellingPrice;
  const comparePrice =
    v.originalPrice > activeEffectivePrice && activeEffectivePrice > 0
      ? v.originalPrice
      : v.salePrice > 0 && v.sellingPrice > activeEffectivePrice && activeEffectivePrice > 0
      ? v.sellingPrice
      : 0;
  const effectiveStoredOriginal = v.originalPrice > 0 ? v.originalPrice : comparePrice;
  const discountAmount =
    comparePrice > activeEffectivePrice && activeEffectivePrice > 0
      ? Math.max(0, Number((comparePrice - activeEffectivePrice).toFixed(2)))
      : 0;
  const discountPercentage =
    discountAmount > 0 && comparePrice > 0 ? Number(((discountAmount / comparePrice) * 100).toFixed(2)) : 0;

  const productCode = sanitizeString(b.product_code, 120);
  const sku = sanitizeString(b.sku, 120);

  if (productCode) {
    const duplicateCode = db.prepare(`SELECT id FROM products WHERE product_code = ?`).get(productCode);
    if (duplicateCode) {
      return {
        ok: false,
        status: 409,
        field: 'product_code',
        code: 'DUPLICATE_PRODUCT_CODE',
        error: `Product code "${productCode}" already exists.`,
        fixHint: 'Leave product code blank or enter a unique code.',
      };
    }
  }

  const normalizedChildren = {
    ...b,
    colors: v.colors,
    sizes: v.sizes,
    variations: v.variations,
  };

  const pid = db.transaction(() => {
    const ins = db
      .prepare(
        `INSERT INTO products (
          product_code, sku, name, brand, manufacturer, product_type, category_id, subcategory,
          short_description, full_description, highlights_json, country_of_origin, images_json, video_url,
          status, is_featured, is_new_arrival, is_trending, is_best_seller, is_special_offer, is_recommended, collection_tag,
          original_price, selling_price, discount_amount, discount_percentage, sale_price, currency, wholesale_price, shipping_cost, tax_rate, tax_info,
          package_contents, number_of_pieces, package_quantity, package_length, package_width, package_height, package_weight, shipping_weight, included_accessories,
          specs_json, size_chart_json, total_stock, low_stock_threshold, affiliate_url, estimated_delivery, shipping_info, return_policy, validity_value, validity_unit, expires_at, request_id
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )`
      )
      .run(
        productCode,
        sku,
        v.name,
        sanitizeString(b.brand, 200),
        sanitizeString(b.manufacturer, 200),
        v.productType,
        v.categoryId,
        sanitizeString(b.subcategory, 200),
        sanitizeString(b.short_description, 2000),
        sanitizeString(b.full_description, 30000),
        JSON.stringify(Array.isArray(b.highlights) ? b.highlights.map((h: any) => sanitizeString(h, 500)).filter(Boolean) : []),
        sanitizeString(b.country_of_origin, 200),
        JSON.stringify(v.images),
        v.videoUrl,
        v.status,
        b.is_featured === undefined ? 1 : b.is_featured ? 1 : 0,
        b.is_new_arrival === undefined ? 1 : b.is_new_arrival ? 1 : 0,
        b.is_trending ? 1 : 0,
        b.is_best_seller ? 1 : 0,
        b.is_special_offer ? 1 : 0,
        b.is_recommended === undefined ? 1 : b.is_recommended ? 1 : 0,
        sanitizeString(b.collection_tag, 200),
        effectiveStoredOriginal,
        v.sellingPrice,
        discountAmount,
        discountPercentage,
        v.salePrice,
        v.currency,
        v.wholesalePrice,
        v.shippingCost,
        Math.max(0, parseSafeNumber(b.tax_rate, 0) || 0),
        sanitizeString(b.tax_info, 500),
        sanitizeString(b.package_contents, 3000),
        Math.max(0, Math.round(parseSafeNumber(b.number_of_pieces, 0) || 0)),
        Math.max(0, Math.round(parseSafeNumber(b.package_quantity, 0) || 0)),
        sanitizeString(b.package_length, 120),
        sanitizeString(b.package_width, 120),
        sanitizeString(b.package_height, 120),
        sanitizeString(b.package_weight, 120),
        sanitizeString(b.shipping_weight, 120),
        sanitizeString(b.included_accessories, 1000),
        JSON.stringify(b.specs && typeof b.specs === 'object' ? b.specs : {}),
        JSON.stringify(Array.isArray(b.size_chart) ? b.size_chart : []),
        v.totalStock,
        Math.max(0, Math.round(parseSafeNumber(b.low_stock_threshold, 0) || 0)),
        v.affiliateUrl,
        sanitizeString(b.estimated_delivery, 500),
        sanitizeString(b.shipping_info, 2000),
        sanitizeString(b.return_policy, 2000),
        v.validityValue,
        v.validityUnit,
        v.expiresAt,
        null
      );
    const newPid = Number(ins.lastInsertRowid);
    upsertPmProductChildren(newPid, normalizedChildren);
    return newPid;
  })();

  const created = getProductById(pid);
  if (!created) {
    return {
      ok: false,
      status: 500,
      field: 'server',
      code: 'READBACK_FAILED',
      error: 'Product saved but could not be verified.',
      fixHint: 'Refresh product list and check again.',
    };
  }

  const verification = verifyProductUpload(pid, UPLOADS_DIR, {
    expectedImages: v.images,
    expectedCountry: sanitizeString(b.country_of_origin, 80),
    expectedCurrency: v.currency,
    expectedColorCount: v.colors.length,
    expectedSizeCount: v.sizes.length,
    expectedVariationCount: v.variations.length,
    expectedStatus: v.status,
  });

  if (b.bn_translation && typeof b.bn_translation === 'object') {
    const manualTr: ProductBnTranslation = {
      name: sanitizeString(b.bn_translation.name, 500),
      subcategory: sanitizeString(b.bn_translation.subcategory, 200),
      collection_tag: sanitizeString(b.bn_translation.collection_tag, 200),
      short_description: sanitizeString(b.bn_translation.short_description, 2000),
      full_description: sanitizeString(b.bn_translation.full_description, 30000),
      highlights: Array.isArray(b.bn_translation.highlights)
        ? b.bn_translation.highlights.map((h: any) => sanitizeString(h, 500)).filter(Boolean)
        : undefined,
      manual: Boolean(
        b.bn_translation.name?.trim() ||
          b.bn_translation.short_description?.trim() ||
          b.bn_translation.full_description?.trim()
      ),
      source_hash: computeProductTranslationHash(created),
      updated_at: new Date().toISOString(),
    };
    if (manualTr.manual) {
      saveProductBnTranslation(created.id, manualTr);
      created.bn_translation = manualTr;
    }
  }

  await warmProductTranslations(created.id, invalidateStoreCache);
  const refreshedCreated = getProductById(created.id) || created;
  checkpointDatabase('PASSIVE');
  invalidateStoreCache({ productId: created.id, clearSitemap: true });
  const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);

  return {
    ok: true,
    status: 201,
    payload: {
      ...refreshedCreated,
      share_path: `/?product=${created.id}`,
      verification,
      cloud_synced: cloudSynced,
    },
  };
}

function formatSubmissionRow(row: any) {
  let payload: Record<string, any> = {};
  try {
    payload = JSON.parse(row.payload_json || '{}');
  } catch {
    payload = {};
  }
  const catRow = db.prepare(`SELECT name FROM categories WHERE id = ?`).get(row.category_id) as
    | { name: string }
    | undefined;
  return {
    id: row.id,
    submitted_by: row.submitted_by,
    submission_source: row.submission_source,
    target_product_id: row.target_product_id,
    submission_status: row.submission_status,
    product_name: row.product_name,
    category_id: row.category_id,
    category_name: catRow?.name || '',
    selling_price: row.selling_price,
    currency: row.currency,
    total_stock: row.total_stock,
    thumbnail_url: row.thumbnail_url,
    payload,
    admin_note: row.admin_note || '',
    published_product_id: row.published_product_id || null,
    created_at: row.created_at,
    reviewed_at: row.reviewed_at || null,
  };
}

export function registerProductManagerRoutes(app: Express, options: ProductManagerRoutesOptions): void {
  initProductUploadTables();

  const { invalidateStoreCache } = options;

  const pmAuthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const pmStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const safeExt = MIME_TO_EXT[file.mimetype] || '.bin';
      cb(null, `pm-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
    },
  });

  const pmMediaUpload = multer({
    storage: pmStorage,
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MEDIA_MIME.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Unsupported media format'));
      }
    },
  });

  // 1. Simple Password-Only Authentication
  app.get('/api/pm/auth/status', (_req, res) => {
    const envPasscode = getEnvPasscode();
    const countRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM product_managers WHERE status = 'active'`)
      .get() as { cnt: number };

    const hasAccount = Boolean(envPasscode) || countRow.cnt > 0;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      setupRequired: !hasAccount,
      envConfigured: Boolean(envPasscode),
    });
  });

  app.post('/api/pm/auth/setup', pmAuthLimiter, requireAdmin, async (req, res) => {
    try {
      if (getEnvPasscode()) {
        res.status(403).json({
          ok: false,
          error: 'Product Upload password is already configured via server environment.',
        });
        return;
      }

      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
      if (password.length < 6) {
        res.status(400).json({ ok: false, error: 'Password must be at least 6 characters.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const managerId = db.transaction(() => {
        const existing = db
          .prepare(`SELECT id FROM product_managers WHERE username = 'product_uploader' LIMIT 1`)
          .get() as { id: number } | undefined;
        if (existing) {
          db.prepare(
            `UPDATE product_managers SET password_hash = ?, status = 'active', updated_at = datetime('now') WHERE id = ?`
          ).run(passwordHash, existing.id);
          return existing.id;
        }
        const ins = db
          .prepare(
            `INSERT INTO product_managers (username, display_name, password_hash, status)
             VALUES ('product_uploader', 'Product Uploader', ?, 'active')`
          )
          .run(passwordHash);
        return Number(ins.lastInsertRowid);
      })();

      checkpointDatabase('PASSIVE');
      await syncDatabaseToCloudNow(db, DB_PATH);

      res.status(201).json({
        ok: true,
        configured: true,
        manager: {
          id: managerId,
          username: 'product_uploader',
          display_name: 'Product Uploader',
          role: 'product_manager',
        },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to set Product Upload password.' });
    }
  });

  app.post('/api/pm/auth/login', pmAuthLimiter, (req, res) => {
    try {
      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
      if (!password) {
        res.status(400).json({ ok: false, error: 'Password is required.' });
        return;
      }

      const envPasscode = getEnvPasscode();
      if (envPasscode) {
        if (!timingSafeStringEqual(password, envPasscode)) {
          res.status(401).json({ ok: false, error: 'Incorrect password.' });
          return;
        }
        const token = signToken(
          {
            userId: 0,
            email: 'product_uploader',
            role: 'product_manager',
            pwv: computePasswordVersion(envPasscode),
          },
          PM_SESSION_TTL_SECONDS
        );
        setPmSessionCookie(req, res, token);
        res.json({
          ok: true,
          token,
          manager: {
            id: 0,
            username: 'product_uploader',
            display_name: 'Product Uploader',
            role: 'product_manager',
          },
        });
        return;
      }

      const rows = db
        .prepare(`SELECT id, username, display_name, password_hash, status FROM product_managers WHERE status = 'active'`)
        .all() as Array<{
        id: number;
        username: string;
        display_name: string;
        password_hash: string;
        status: string;
      }>;

      const matched = rows.find((r) => verifyPassword(password, r.password_hash));
      if (!matched) {
        res.status(401).json({ ok: false, error: 'Incorrect password.' });
        return;
      }

      db.prepare(`UPDATE product_managers SET last_login_at = datetime('now') WHERE id = ?`).run(matched.id);

      const token = signToken(
        {
          userId: matched.id,
          email: matched.username,
          role: 'product_manager',
          pwv: computePasswordVersion(matched.password_hash),
        },
        PM_SESSION_TTL_SECONDS
      );

      setPmSessionCookie(req, res, token);
      res.json({
        ok: true,
        token,
        manager: {
          id: matched.id,
          username: matched.username,
          display_name: matched.display_name,
          role: 'product_manager',
        },
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Login failed. Please try again.' });
    }
  });

  app.get('/api/pm/auth/session', (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.auth || req.auth.role !== 'product_manager') {
      res.json({ authenticated: false, manager: null });
      return;
    }
    const envPasscode = getEnvPasscode();
    if (envPasscode) {
      if (req.auth.userId !== 0 || req.auth.pwv !== computePasswordVersion(envPasscode)) {
        res.json({ authenticated: false, manager: null });
        return;
      }
    } else if (req.auth.userId > 0) {
      const row = db
        .prepare(`SELECT id, status, password_hash FROM product_managers WHERE id = ?`)
        .get(req.auth.userId) as { id: number; status: string; password_hash: string } | undefined;
      if (!row || row.status !== 'active' || !req.auth.pwv || req.auth.pwv !== computePasswordVersion(row.password_hash)) {
        res.json({ authenticated: false, manager: null });
        return;
      }
    } else {
      res.json({ authenticated: false, manager: null });
      return;
    }
    res.json({
      authenticated: true,
      manager: {
        id: req.auth.userId,
        username: req.auth.email,
        display_name: 'Product Uploader',
        role: 'product_manager',
      },
    });
  });

  app.post('/api/pm/auth/logout', (req: AuthenticatedRequest, res) => {
    if (req.rawToken && req.auth?.role === 'product_manager') {
      revokeToken(req.rawToken, req.auth.exp);
    }
    clearPmSessionCookie(req, res);
    res.json({ ok: true });
  });

  // 2. Scoped Product Upload Endpoints (Submits to Admin Approval Queue Only)
  app.get('/api/pm/categories', requireProductUploader, (_req, res) => {
    const categories = db
      .prepare(`SELECT id, name, slug, image_url, description, sort_order FROM categories ORDER BY sort_order ASC, id ASC`)
      .all();
    res.setHeader('Cache-Control', 'no-store');
    res.json(categories);
  });

  app.get('/api/pm/submissions', requireProductUploader, (_req, res) => {
    const rows = db.prepare(`SELECT * FROM product_upload_submissions ORDER BY id DESC LIMIT 200`).all();
    res.setHeader('Cache-Control', 'no-store');
    res.json(rows.map(formatSubmissionRow));
  });

  app.post('/api/pm/submissions', requireProductUploader, async (req: AuthenticatedRequest, res) => {
    try {
      const b = req.body || {};
      const validated = validatePmProductInput(b, false);
      if (validated.ok === false) {
        pmError(res, validated.status, validated.field, validated.code, validated.error, validated.fixHint);
        return;
      }

      const v = validated.data;
      const fullPayload = {
        ...b,
        name: v.name,
        product_type: v.productType,
        category_id: v.categoryId,
        status: v.status,
        currency: v.currency,
        original_price: v.originalPrice,
        selling_price: v.sellingPrice,
        sale_price: v.salePrice,
        wholesale_price: v.wholesalePrice,
        shipping_cost: v.shippingCost,
        total_stock: v.totalStock,
        images: v.images,
        video_url: v.videoUrl,
        affiliate_url: v.affiliateUrl,
        validity_value: v.validityValue,
        validity_unit: v.validityUnit,
        expires_at: v.expiresAt,
        colors: v.colors,
        sizes: v.sizes,
        variations: v.variations,
      };

      const ins = db
        .prepare(
          `INSERT INTO product_upload_submissions (
            submitted_by, submission_source, target_product_id, submission_status,
            product_name, category_id, selling_price, currency, total_stock, thumbnail_url, payload_json
          ) VALUES (?, 'portal', NULL, 'pending', ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.auth?.email || 'product_uploader',
          v.name,
          v.categoryId,
          v.salePrice > 0 ? v.salePrice : v.sellingPrice,
          v.currency,
          v.totalStock,
          v.images[0] || '',
          JSON.stringify(fullPayload)
        );

      const subId = Number(ins.lastInsertRowid);
      const createdRow = db.prepare(`SELECT * FROM product_upload_submissions WHERE id = ?`).get(subId);
      checkpointDatabase('PASSIVE');
      await syncDatabaseToCloudNow(db, DB_PATH);

      res.status(201).json({ ok: true, submission: formatSubmissionRow(createdRow) });
    } catch {
      pmError(res, 400, 'server', 'SUBMISSION_FAILED', 'Failed to submit product for review.', 'Check fields and try again.');
    }
  });

  app.put('/api/pm/submissions/:id', requireProductUploader, async (req, res) => {
    try {
      const subId = parsePositiveIntId(req.params.id);
      if (!subId) {
        res.status(400).json({ ok: false, error: 'Invalid submission ID' });
        return;
      }
      const existing = db.prepare(`SELECT * FROM product_upload_submissions WHERE id = ?`).get(subId) as any;
      if (!existing) {
        res.status(404).json({ ok: false, error: 'Submission not found' });
        return;
      }
      if (existing.submission_status !== 'pending') {
        res.status(400).json({ ok: false, error: 'Only pending submissions can be edited.' });
        return;
      }

      const b = req.body || {};
      const validated = validatePmProductInput(b, false);
      if (validated.ok === false) {
        pmError(res, validated.status, validated.field, validated.code, validated.error, validated.fixHint);
        return;
      }
      const v = validated.data;
      const fullPayload = {
        ...b,
        name: v.name,
        product_type: v.productType,
        category_id: v.categoryId,
        status: v.status,
        currency: v.currency,
        original_price: v.originalPrice,
        selling_price: v.sellingPrice,
        sale_price: v.salePrice,
        wholesale_price: v.wholesalePrice,
        shipping_cost: v.shippingCost,
        total_stock: v.totalStock,
        images: v.images,
        video_url: v.videoUrl,
        affiliate_url: v.affiliateUrl,
        validity_value: v.validityValue,
        validity_unit: v.validityUnit,
        expires_at: v.expiresAt,
        colors: v.colors,
        sizes: v.sizes,
        variations: v.variations,
      };
      db.prepare(
        `UPDATE product_upload_submissions
         SET product_name = ?, category_id = ?, selling_price = ?, currency = ?, total_stock = ?, thumbnail_url = ?, payload_json = ?
         WHERE id = ?`
      ).run(
        v.name,
        v.categoryId,
        v.salePrice > 0 ? v.salePrice : v.sellingPrice,
        v.currency,
        v.totalStock,
        v.images[0] || '',
        JSON.stringify(fullPayload),
        subId
      );
      const updated = db.prepare(`SELECT * FROM product_upload_submissions WHERE id = ?`).get(subId);
      await syncDatabaseToCloudNow(db, DB_PATH);
      res.json({ ok: true, submission: formatSubmissionRow(updated) });
    } catch {
      pmError(res, 400, 'server', 'SUBMISSION_UPDATE_FAILED', 'Failed to update pending submission.', 'Try again.');
    }
  });

  app.post('/api/pm/upload', requireProductUploader, (req, res) => {
    try {
      fs.accessSync(UPLOADS_DIR, fs.constants.W_OK);
    } catch {
      pmError(
        res,
        500,
        'images',
        'STORAGE_NOT_WRITABLE',
        'Uploads folder is not writable.',
        'Check server uploads folder permissions.'
      );
      return;
    }

    pmMediaUpload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
          pmError(res, 413, 'images', 'FILE_TOO_LARGE', 'File size exceeds 20 MB.', 'Upload a file under 20 MB.');
          return;
        }
        const msg = uploadErr instanceof Error ? uploadErr.message : 'Upload failed';
        pmError(
          res,
          msg.toLowerCase().includes('unsupported') ? 415 : 400,
          'images',
          'UPLOAD_FAILED',
          msg,
          'Upload JPG, PNG, WEBP, GIF images or MP4/WebM videos.'
        );
        return;
      }

      if (!req.file) {
        pmError(res, 400, 'images', 'NO_FILE', 'No file received.', 'Select an image or video file.');
        return;
      }

      const savedPath = path.resolve(req.file.path);
      if (!savedPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) {
        pmError(res, 400, 'images', 'INVALID_PATH', 'Invalid upload path.', 'Try uploading again.');
        return;
      }

      if (!fs.existsSync(savedPath) || fs.statSync(savedPath).size <= 0) {
        pmError(res, 500, 'images', 'DISK_VERIFY_FAILED', 'File failed disk verification.', 'Try uploading again.');
        return;
      }

      const cloudSaved = await saveCloudMedia(req.file.filename, savedPath, req.file.mimetype);
      res.json({
        ok: true,
        url: `/uploads/${req.file.filename}`,
        filename: req.file.filename,
        size: req.file.size,
        mimetype: req.file.mimetype,
        cloud_saved: cloudSaved,
      });
    });
  });

  // 3. Admin Upload Password Management & Approval Endpoints
  app.get('/api/admin/pm-config', requireAdmin, (_req, res) => {
    const envConfigured = Boolean(getEnvPasscode());
    const row = db
      .prepare(`SELECT id, status, updated_at, last_login_at FROM product_managers WHERE username = 'product_uploader' LIMIT 1`)
      .get() as { id: number; status: string; updated_at: string; last_login_at: string | null } | undefined;
    const pendingRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM product_upload_submissions WHERE submission_status = 'pending'`)
      .get() as { cnt: number };
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: envConfigured || Boolean(row && row.status === 'active'),
      envConfigured,
      updatedAt: row?.updated_at || null,
      lastLoginAt: row?.last_login_at || null,
      pendingCount: pendingRow?.cnt || 0,
    });
  });

  app.post('/api/admin/pm-password', requireAdmin, async (req, res) => {
    try {
      if (getEnvPasscode()) {
        res.status(409).json({
          ok: false,
          error: 'Product Upload password is controlled by server environment configuration.',
        });
        return;
      }

      if (req.body?.disable === true) {
        db.prepare(`UPDATE product_managers SET status = 'disabled', updated_at = datetime('now')`).run();
        checkpointDatabase('PASSIVE');
        await syncDatabaseToCloudNow(db, DB_PATH);
        res.json({ ok: true, configured: false });
        return;
      }

      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
      if (password.length < 6) {
        res.status(400).json({ ok: false, error: 'Password must be at least 6 characters.' });
        return;
      }

      const passwordHash = hashPassword(password);
      db.transaction(() => {
        const existing = db
          .prepare(`SELECT id FROM product_managers WHERE username = 'product_uploader' LIMIT 1`)
          .get() as { id: number } | undefined;
        if (existing) {
          db.prepare(
            `UPDATE product_managers SET password_hash = ?, status = 'active', updated_at = datetime('now') WHERE id = ?`
          ).run(passwordHash, existing.id);
        } else {
          db.prepare(
            `INSERT INTO product_managers (username, display_name, password_hash, status)
             VALUES ('product_uploader', 'Product Uploader', ?, 'active')`
          ).run(passwordHash);
        }
      })();

      checkpointDatabase('PASSIVE');
      await syncDatabaseToCloudNow(db, DB_PATH);
      res.json({ ok: true, configured: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to update Product Upload password.' });
    }
  });

  app.get('/api/admin/pm-submissions', requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM product_upload_submissions
         ORDER BY CASE submission_status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, id DESC
         LIMIT 200`
      )
      .all();
    res.setHeader('Cache-Control', 'no-store');
    res.json(rows.map(formatSubmissionRow));
  });

  app.post('/api/admin/pm-submissions/:id/accept', requireAdmin, async (req, res) => {
    const subId = parsePositiveIntId(req.params.id);
    if (!subId) {
      res.status(400).json({ ok: false, error: 'Invalid submission ID' });
      return;
    }
    let claimedFromStatus: string | null = null;
    try {
      const row = db.prepare(`SELECT * FROM product_upload_submissions WHERE id = ?`).get(subId) as any;
      if (!row) {
        res.status(404).json({ ok: false, error: 'Submission not found' });
        return;
      }
      if (row.submission_status === 'accepted' && row.published_product_id) {
        const existingProd = getProductById(Number(row.published_product_id));
        res.json({ ok: true, submission: formatSubmissionRow(row), product: existingProd });
        return;
      }
      if (row.submission_status === 'processing') {
        res.status(409).json({ ok: false, error: 'This submission is already being published.' });
        return;
      }

      const prevStatus = String(row.submission_status || 'pending');
      const claim = db
        .prepare(`UPDATE product_upload_submissions SET submission_status = 'processing' WHERE id = ? AND submission_status = ?`)
        .run(subId, prevStatus);
      if (claim.changes === 0) {
        res.status(409).json({ ok: false, error: 'Submission status changed. Please refresh.' });
        return;
      }
      claimedFromStatus = prevStatus;

      let payload: Record<string, any> = {};
      try {
        payload = JSON.parse(row.payload_json || '{}');
      } catch {
        payload = {};
      }
      payload.status = payload.status === 'out_of_stock' ? 'out_of_stock' : 'active';

      const result = await createProductFromApprovedSubmission(payload, invalidateStoreCache);
      if (result.ok === false) {
        db.prepare(`UPDATE product_upload_submissions SET submission_status = ? WHERE id = ? AND submission_status = 'processing'`).run(
          claimedFromStatus,
          subId
        );
        claimedFromStatus = null;
        pmError(res, result.status, result.field, result.code, result.error, result.fixHint);
        return;
      }

      const publishedId = Number(result.payload?.id);
      const adminNote = sanitizeString(req.body?.admin_note, 500);
      db.prepare(
        `UPDATE product_upload_submissions
         SET submission_status = 'accepted',
             admin_note = ?,
             published_product_id = ?,
             reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(adminNote, publishedId, subId);
      claimedFromStatus = null;

      checkpointDatabase('PASSIVE');
      await syncDatabaseToCloudNow(db, DB_PATH);

      const updatedSub = db.prepare(`SELECT * FROM product_upload_submissions WHERE id = ?`).get(subId);
      res.json({
        ok: true,
        submission: formatSubmissionRow(updatedSub),
        product: result.payload,
      });
    } catch {
      if (claimedFromStatus) {
        db.prepare(`UPDATE product_upload_submissions SET submission_status = ? WHERE id = ? AND submission_status = 'processing'`).run(
          claimedFromStatus,
          subId
        );
      }
      res.status(500).json({ ok: false, error: 'Failed to accept and publish submission.' });
    }
  });

  app.post('/api/admin/pm-submissions/:id/reject', requireAdmin, async (req, res) => {
    try {
      const subId = parsePositiveIntId(req.params.id);
      if (!subId) {
        res.status(400).json({ ok: false, error: 'Invalid submission ID' });
        return;
      }
      const row = db.prepare(`SELECT * FROM product_upload_submissions WHERE id = ?`).get(subId) as any;
      if (!row) {
        res.status(404).json({ ok: false, error: 'Submission not found' });
        return;
      }

      const adminNote = sanitizeString(req.body?.admin_note, 500);
      db.prepare(
        `UPDATE product_upload_submissions
         SET submission_status = 'rejected',
             admin_note = ?,
             reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(adminNote, subId);

      checkpointDatabase('PASSIVE');
      await syncDatabaseToCloudNow(db, DB_PATH);

      const updatedSub = db.prepare(`SELECT * FROM product_upload_submissions WHERE id = ?`).get(subId);
      res.json({ ok: true, submission: formatSubmissionRow(updatedSub) });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to reject submission.' });
    }
  });

  app.delete('/api/admin/pm-submissions/:id', requireAdmin, async (req, res) => {
    try {
      const subId = parsePositiveIntId(req.params.id);
      if (!subId) {
        res.status(400).json({ ok: false, error: 'Invalid submission ID' });
        return;
      }
      const del = db.prepare(`DELETE FROM product_upload_submissions WHERE id = ?`).run(subId);
      if (del.changes === 0) {
        res.status(404).json({ ok: false, error: 'Submission not found' });
        return;
      }
      checkpointDatabase('PASSIVE');
      await syncDatabaseToCloudNow(db, DB_PATH);
      res.json({ ok: true, deleted: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to delete submission.' });
    }
  });
}
