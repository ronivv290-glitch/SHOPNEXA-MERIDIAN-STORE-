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

  app.post('/api/products/upload', upload.array('images', 10), async (req: Request, res: Response) => {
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

      for (const file of files) {
        const ext = MIME_TO_EXT[file.mimetype] || '.jpg';
        const filename = `prod_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(UPLOADS_DIR, filename);
        fs.writeFileSync(filePath, file.buffer);
        const publicUrl = `/uploads/${filename}`;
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
}