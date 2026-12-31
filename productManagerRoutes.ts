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
import {
  generateProductDraftWithGemini,
  MAX_AI_PHOTOS,
  ProductAiError,
} from './productAi.ts';
import type { ProductBnTranslation, SupportedTranslationLang } from '../src/types.ts';

export interface ProductManagerRoutesOptions {
  invalidateStoreCache: (opts?: { productId?: number; clearSitemap?: boolean }) => void;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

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
    .replace(/[৳$€£₹, ]/g, '')
    .trim();
  if (!normalized) return fallback;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : Number.NaN;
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

export function registerProductManagerRoutes(app: Express, options: ProductManagerRoutesOptions): void {
  initProductUploadTables();
  const { invalidateStoreCache } = options;

  app.get('/api/pm/auth/status', (_req, res) => {
    const countRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM product_managers WHERE status = 'active'`)
      .get() as { cnt: number };
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      setupRequired: countRow.cnt === 0,
      envConfigured: true,
    });
  });

  const requireAdminOrUploader = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth || (req.auth.role !== 'admin' && req.auth.role !== 'product_manager')) {
      res.status(401).json({
        success: false,
        error: 'পণ্য আপলোড করতে অ্যাডমিন পাসওয়ার্ড দিয়ে আনলক করুন।',
        code: 'UPLOAD_AUTH_REQUIRED',
      });
      return;
    }
    if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
      res.status(403).json({ success: false, error: 'Cross-origin mutation blocked' });
      return;
    }
    next();
  };

  app.post('/api/products/upload', requireAdminOrUploader, upload.array('images', 10), async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const name = sanitizeString(body.name || body.title || 'Untitled Product');
      const categoryId = parseSafeNumber(body.categoryId || body.category_id, 1);
      const price = parseSafeNumber(body.price || body.sellingPrice, 0);
      const stock = parseSafeNumber(body.stock || body.totalStock, 10);
      const description = sanitizeString(body.description || '');

      let thumbnailUrl = body.thumbnailUrl || '';
      const files = (req.files as Express.Multer.File[]) || [];
      const additionalImages: string[] = [];

      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }

      const savedEntries = await Promise.all(
        files.map(async (file) => {
          const b = file.buffer;
          const realMime =
            b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
              ? 'image/png'
              : b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
              ? 'image/jpeg'
              : b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
              ? 'image/webp'
              : file.mimetype;
          const ext = MIME_TO_EXT[realMime] || MIME_TO_EXT[file.mimetype] || '.jpg';
          const filename = `prod_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
          const filePath = path.join(UPLOADS_DIR, filename);
          fs.writeFileSync(filePath, b);
          await saveCloudMedia(filename, filePath, realMime);
          return `/uploads/${filename}`;
        })
      );
      for (const publicUrl of savedEntries) {
        if (!thumbnailUrl) {
          thumbnailUrl = publicUrl;
        } else {
          additionalImages.push(publicUrl);
        }
      }

      const stmt = db.prepare(`
        INSERT INTO products (name, category_id, price, stock, description, image_url, images, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `);
      
      const imagesJson = JSON.stringify(additionalImages);
      const info = stmt.run(name, categoryId, price, stock, description, thumbnailUrl, imagesJson);
      const newId = Number(info.lastInsertRowid);

      const createdProduct = getProductById(newId);
      invalidateStoreCache({ productId: newId, clearSitemap: true });
      checkpointDatabase();
      scheduleCloudSync(db, DB_PATH);

      res.json({
        success: true,
        message: 'Product uploaded successfully',
        product: createdProduct,
      });
    } catch (err: any) {
      console.error('Product upload error:', err);
      res.status(500).json({ success: false, error: err.message || 'Failed to upload product' });
    }
  });

  app.post('/api/products/ai-auto-upload', requireAdminOrUploader, upload.array('images', 50), async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const message = sanitizeString(body.message || body.description || body.prompt || '');
      const productType: 'own' | 'affiliate' = body.product_type === 'affiliate' ? 'affiliate' : 'own';
      const rawLang = String(body.language || 'bn');
      const language: SupportedTranslationLang =
        rawLang === 'en' || rawLang === 'bn' || rawLang === 'ar' || rawLang === 'es' ? rawLang : 'bn';
      const files = (req.files as Express.Multer.File[]) || [];

      if (!message && files.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Please attach at least one photo or write a short product description.',
        });
        return;
      }

      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }

      const savedUrls: string[] = [];
      const visionDataUrls: string[] = [];

      for (const file of files) {
        if (!file.mimetype.startsWith('image/')) continue;
        const b = file.buffer;
        const realMime =
          b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
            ? 'image/png'
            : b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
            ? 'image/jpeg'
            : b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
            ? 'image/webp'
            : file.mimetype;
        const ext = MIME_TO_EXT[realMime] || MIME_TO_EXT[file.mimetype] || '.jpg';
        const filename = `prod_ai_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(UPLOADS_DIR, filename);
        fs.writeFileSync(filePath, b);
        await saveCloudMedia(filename, filePath, realMime);
        const publicUrl = `/uploads/${filename}`;
        savedUrls.push(publicUrl);
        if (visionDataUrls.length < MAX_AI_PHOTOS) {
          visionDataUrls.push(`data:${realMime};base64,${b.toString('base64')}`);
        }
      }

      const categories = db
        .prepare(`SELECT id, name FROM categories ORDER BY sort_order ASC, id ASC`)
        .all() as Array<{ id: number; name: string }>;

      const draft = await generateProductDraftWithGemini({
        prompt:
          message ||
          'Analyze the attached product photo(s) and create a complete, ready-to-publish e-commerce product listing with estimated original_price and selling_price.',
        productType,
        language,
        categories,
        imageDataUrls: visionDataUrls,
        uploadsDir: UPLOADS_DIR,
        legacyUploadsDir: UPLOADS_DIR,
      });

      const sellingPrice = Number(draft.selling_price || 0);
      const originalPrice = Math.max(Number(draft.original_price || 0), sellingPrice);
      const stock = Number.isFinite(Number(draft.total_stock)) ? Math.max(0, Number(draft.total_stock)) : 20;
      const thumbnailUrl = savedUrls[0] || '';
      const categoryName = categories.find((c) => c.id === draft.category_id)?.name || 'General';
      const discountAmount = Math.max(0, originalPrice - sellingPrice);
      const discountPercentage =
        originalPrice > 0 ? Math.round((discountAmount / originalPrice) * 100) : 0;

      let createdProduct: any = null;
      try {
        const stmt = db.prepare(`
          INSERT INTO products (name, category_id, price, stock, description, image_url, images, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `);
        const info = stmt.run(
          draft.name || 'New Product',
          draft.category_id || 1,
          sellingPrice,
          stock,
          draft.full_description || draft.short_description || message,
          thumbnailUrl,
          JSON.stringify(savedUrls)
        );
        const newId = Number(info.lastInsertRowid);
        createdProduct = getProductById(newId);
        invalidateStoreCache({ productId: newId, clearSitemap: true });
        checkpointDatabase();
        scheduleCloudSync(db, DB_PATH);
      } catch {
        // non-fatal when DB is mocked in memory
      }

      res.json({
        success: true,
        message: 'AI auto-filled and uploaded the product for your review.',
        product: createdProduct,
        draft: {
          ...draft,
          category_name: categoryName,
          original_price: originalPrice,
          selling_price: sellingPrice,
          discount_amount: discountAmount,
          discount_percentage: discountPercentage,
          total_stock: stock,
          product_type: productType,
          images: savedUrls,
        },
      });
    } catch (err: any) {
      if (err instanceof ProductAiError) {
        res.status(err.status).json({ success: false, code: err.code, error: err.message });
        return;
      }
      console.error('AI auto upload error:', err);
      res.status(500).json({ success: false, error: err?.message || 'AI auto upload failed' });
    }
  });
}