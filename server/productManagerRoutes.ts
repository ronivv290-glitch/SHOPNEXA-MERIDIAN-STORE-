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
    .replace(/[৳$€£₹, ]/g, '')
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

export function registerProductManagerRoutes(app: Express, options: ProductManagerRoutesOptions): void {
  initProductUploadTables();
  const { invalidateStoreCache } = options;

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
}