import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import zlib from 'zlib';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { ZipArchive, type ArchiverError } from 'archiver';
import AdmZip from 'adm-zip';
import {
  db,
  DB_PATH,
  DATA_DIR,
  UPLOADS_DIR,
  LEGACY_UPLOADS_DIR,
  initDatabase,
  checkpointDatabase,
  getPersistenceInfo,
  getAllProducts,
  getProductById,
  saveProductBnTranslation,
  saveProductTranslation,
  getSiteSettings,
  saveSiteSettings,
  recalculateProductMetrics,
  recalculateProductRating,
  hydrateOrder,
  restoreDatabaseFromFile,
  verifyProductUpload,
  syncDatabaseToCloudNow,
  scheduleCloudSync,
  saveCloudMedia,
  fetchCloudMedia,
  deleteCloudMedia,
  closeCloudSync,
  getCloudStatus,
} from './server/db.ts';
import {
  attachOptionalAuth,
  requireAuth,
  requireAdmin,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  revokeToken,
  hashChallengeOtp,
  verifyChallengeOtp,
  ADMIN_SESSION_TTL_SECONDS,
  setAdminSessionCookie,
  clearAdminSessionCookie,
  isValidSafeUrl,
  sanitizeString,
  isCookieMutationAuthorized,
  type AuthenticatedRequest,
} from './server/security.ts';
import {
  getEmailConfigStatus,
  sendAdminVerificationEmail,
  encryptSmtpSecret,
  decryptSmtpSecret,
} from './server/mailer.ts';
import { resolveLocaleFromCountryCode, parseAcceptLanguageHeader } from './src/localeDetection.ts';
import * as telegramMod from './server/telegram.ts';
const tgMod = telegramMod as Record<string, any>;
const isTelegramConfigured = (): boolean => Boolean(telegramMod.isTelegramConfigured());
const sendTelegramAlert = telegramMod.sendTelegramAlert;
const ensureTelegramColumns = (): void => { if (typeof tgMod.ensureTelegramColumns === 'function') tgMod.ensureTelegramColumns(); };
const getTelegramConfigSummary = () => typeof tgMod.getTelegramConfigSummary === 'function' ? tgMod.getTelegramConfigSummary() : { configured: isTelegramConfigured(), source: isTelegramConfigured() ? 'env' : 'none', maskedToken: '', chatId: '', hasDbToken: false, hasDbConfig: false, hasEnvConfig: isTelegramConfigured() };
const normalizeTelegramBotToken = (raw: string): string => typeof tgMod.normalizeTelegramBotToken === 'function' ? tgMod.normalizeTelegramBotToken(raw) : (raw || '').trim();
const isValidTelegramBotToken = (tok: string): boolean => typeof tgMod.isValidTelegramBotToken === 'function' ? Boolean(tgMod.isValidTelegramBotToken(tok)) : /^\d{6,15}:[A-Za-z0-9_-]{25,80}$/.test(tok);
const normalizeTelegramChatId = (raw: string): string => typeof tgMod.normalizeTelegramChatId === 'function' ? tgMod.normalizeTelegramChatId(raw) : (raw || '').trim();
const isValidTelegramChatId = (cid: string): boolean => typeof tgMod.isValidTelegramChatId === 'function' ? Boolean(tgMod.isValidTelegramChatId(cid)) : /^(?:-?\d{4,20}|@[A-Za-z0-9_]{5,32})$/.test(cid);
const extractChatIdFromTelegramUrl = (raw: string): string => typeof tgMod.extractChatIdFromTelegramUrl === 'function' ? tgMod.extractChatIdFromTelegramUrl(raw) : '';
const saveDbTelegramCredentials = (tok: string, cid: string): void => { if (typeof tgMod.saveDbTelegramCredentials !== 'function') throw new Error('Telegram module needs update (upload telegram.ts).'); tgMod.saveDbTelegramCredentials(tok, cid); };
const clearDbTelegramCredentials = (): void => { if (typeof tgMod.clearDbTelegramCredentials === 'function') tgMod.clearDbTelegramCredentials(); };
const getSavedDbTelegramToken = (): string => typeof tgMod.getSavedDbTelegramToken === 'function' ? tgMod.getSavedDbTelegramToken() : '';
const detectTelegramChatId = async (tok?: string) => typeof tgMod.detectTelegramChatId === 'function' ? tgMod.detectTelegramChatId(tok) : { ok: false, error: 'টেলিগ্রাম মডিউল আপডেট করা প্রয়োজন (telegram.ts আপলোড করুন)।' };
const sendTelegramTestAlert = async () => typeof tgMod.sendTelegramTestAlert === 'function' ? tgMod.sendTelegramTestAlert() : { sent: await sendTelegramAlert('support', 'Test notification from SHOPNEXA MERIDIAN STORE Admin Dashboard.') };
import { isGatewayEnvConfigured, verifyGatewayTransaction, analyzeTrxIdWithAi } from './server/payments.ts';
import {
  ensureProductTranslationForLang,
  ensureSingleProductBnTranslation,
  needsLangTranslationRefresh,
  needsBnTranslationRefresh,
  computeProductTranslationHash,
} from './server/translate.ts';
import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductBnTranslation,
  SupportedTranslationLang,
} from './src/types.ts';
import { registerProductManagerRoutes } from './server/productManagerRoutes.ts';
import { registerAiEditorRoute } from './server/aiEditorRoute.ts';
import { registerCustomerSupportRoute } from './server/customerSupportAi.ts';
import {
  generateProductDraftWithGemini,
  chatWithProductAiAssistant,
  ProductAiError,
  type ProductAiChatMessage,
} from './server/productAi.ts';

const MAX_AI_PHOTOS = 10;

initDatabase();
try {
  const adminCols = db.prepare(`PRAGMA table_info(admin_config)`).all() as Array<{ name: string }>;
  if (!adminCols.some((c) => c.name === 'otp_paused_v1_migrated')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN otp_paused_v1_migrated INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminCols.some((c) => c.name === 'gmail_v4_ronju_migrated')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN gmail_v4_ronju_migrated INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminCols.some((c) => c.name === 'gmail_v5_robiul_migrated')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN gmail_v5_robiul_migrated INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminCols.some((c) => c.name === 'gmail_v6_ronivv290_migrated')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN gmail_v6_ronivv290_migrated INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminCols.some((c) => c.name === 'otp_3step_v2_migrated')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN otp_3step_v2_migrated INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminCols.some((c) => c.name === 'otp_3step_v3_migrated')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN otp_3step_v3_migrated INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminCols.some((c) => c.name === 'otp_recipient_email')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN otp_recipient_email TEXT NOT NULL DEFAULT ''`);
  }
  if (!adminCols.some((c) => c.name === 'admin_login_email_masked')) {
    db.exec(`ALTER TABLE admin_config ADD COLUMN admin_login_email_masked TEXT NOT NULL DEFAULT ''`);
  }
  const bootOtpPause = db
    .prepare(
      `UPDATE admin_config
       SET login_verification_mode = 'password_gmail',
           otp_paused_v1_migrated = 1,
           otp_3step_v2_migrated = 1,
           otp_3step_v3_migrated = 1,
           updated_at = datetime('now')
       WHERE id = 1 AND (COALESCE(otp_paused_v1_migrated, 0) = 0 OR COALESCE(otp_3step_v2_migrated, 0) = 0 OR COALESCE(otp_3step_v3_migrated, 0) = 0)`
    )
    .run();
  if (bootOtpPause.changes > 0) {
    db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = 'ronjusarkar1b2b3b@gmail.com'`).run();
  }

  let gmailMigratedChanges = 0;
  const adminRow = db
    .prepare(
      `SELECT admin_email_hash, brevo_api_key_enc, smtp_pass_enc, COALESCE(gmail_v4_ronju_migrated, 0) AS migrated
       FROM admin_config WHERE id = 1`
    )
    .get() as
    | {
        admin_email_hash: string;
        brevo_api_key_enc?: string;
        smtp_pass_enc?: string;
        migrated: number;
      }
    | undefined;
  if (adminRow && adminRow.migrated === 0) {
    const newEmailHash =
      '0cb7d212b995ab3f7356d9c118c61444:940a0bce82a60cfcf05a4eb75082431fba1df600c6a3159d3dabb9fa1c9b915eea60be11cb0a78614acaca26f33aeb81a4c08b3691d6538a827f5f7019813999';
    let nextBrevoKeyEnc = adminRow.brevo_api_key_enc || '';
    let nextSmtpPassEnc = adminRow.smtp_pass_enc || '';
    if (adminRow.admin_email_hash && adminRow.admin_email_hash !== newEmailHash) {
      if (nextBrevoKeyEnc) {
        const plainBrevo = decryptSmtpSecret(nextBrevoKeyEnc, adminRow.admin_email_hash);
        if (plainBrevo) nextBrevoKeyEnc = encryptSmtpSecret(plainBrevo, newEmailHash);
      }
      if (nextSmtpPassEnc) {
        const plainSmtp = decryptSmtpSecret(nextSmtpPassEnc, adminRow.admin_email_hash);
        if (plainSmtp) nextSmtpPassEnc = encryptSmtpSecret(plainSmtp, newEmailHash);
      }
    }
    const upd = db
      .prepare(
        `UPDATE admin_config
         SET admin_email_hash = ?,
             brevo_api_key_enc = ?,
             smtp_pass_enc = ?,
             login_verification_mode = 'password_gmail',
             gmail_v2_migrated = 1,
             gmail_v4_ronju_migrated = 1,
             updated_at = datetime('now')
         WHERE id = 1`
      )
      .run(newEmailHash, nextBrevoKeyEnc, nextSmtpPassEnc);
    db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = 'ronjusarkar1b2b3b@gmail.com'`).run();
    gmailMigratedChanges = upd.changes;
  }

  const adminRowV5 = db
    .prepare(
      `SELECT admin_email_hash, brevo_api_key_enc, smtp_pass_enc, COALESCE(gmail_v5_robiul_migrated, 0) AS migratedV5
       FROM admin_config WHERE id = 1`
    )
    .get() as
    | {
        admin_email_hash: string;
        brevo_api_key_enc?: string;
        smtp_pass_enc?: string;
        migratedV5: number;
      }
    | undefined;
  if (adminRowV5 && adminRowV5.migratedV5 === 0) {
    const newEmailHashV5 =
      '5e9f659d3880d88f10a7c89e3e272048:9ed6a290bfd748de373d4e14ca43e44557a018e7df869cb6f8faa4da0c1455bd18ad2001b3b455b36757e89436ece4e963f76f6385938788c2f5ea43aae7b078';
    let nextBrevoKeyEnc = adminRowV5.brevo_api_key_enc || '';
    let nextSmtpPassEnc = adminRowV5.smtp_pass_enc || '';
    if (adminRowV5.admin_email_hash && adminRowV5.admin_email_hash !== newEmailHashV5) {
      if (nextBrevoKeyEnc) {
        const plainBrevo = decryptSmtpSecret(nextBrevoKeyEnc, adminRowV5.admin_email_hash);
        if (plainBrevo) nextBrevoKeyEnc = encryptSmtpSecret(plainBrevo, newEmailHashV5);
      }
      if (nextSmtpPassEnc) {
        const plainSmtp = decryptSmtpSecret(nextSmtpPassEnc, adminRowV5.admin_email_hash);
        if (plainSmtp) nextSmtpPassEnc = encryptSmtpSecret(plainSmtp, newEmailHashV5);
      }
    }
    const updV5 = db
      .prepare(
        `UPDATE admin_config
         SET admin_email_hash = ?,
             brevo_api_key_enc = ?,
             smtp_pass_enc = ?,
             gmail_v2_migrated = 1,
             gmail_v5_robiul_migrated = 1,
             updated_at = datetime('now')
         WHERE id = 1`
      )
      .run(newEmailHashV5, nextBrevoKeyEnc, nextSmtpPassEnc);
    db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = 'robiulvv494@gmail.com'`).run();
    gmailMigratedChanges += updV5.changes;
  }

  const adminRowV6 = db
    .prepare(
      `SELECT admin_email_hash, brevo_api_key_enc, smtp_pass_enc, COALESCE(gmail_v6_ronivv290_migrated, 0) AS migratedV6
       FROM admin_config WHERE id = 1`
    )
    .get() as
    | {
        admin_email_hash: string;
        brevo_api_key_enc?: string;
        smtp_pass_enc?: string;
        migratedV6: number;
      }
    | undefined;
  if (adminRowV6 && adminRowV6.migratedV6 === 0) {
    const newEmailHashV6 =
      'c7099e28a2af094ea61d5702a1d68d38:82825d1cfc35f866fec007c5800030046f7fe0a8eef208514ea10c6a93f551d0fffea8ef875c1bceb3c09b364d6bc91db66f3659a6ce4644e00a75f8da096432';
    let nextBrevoKeyEnc = adminRowV6.brevo_api_key_enc || '';
    let nextSmtpPassEnc = adminRowV6.smtp_pass_enc || '';
    if (adminRowV6.admin_email_hash && adminRowV6.admin_email_hash !== newEmailHashV6) {
      if (nextBrevoKeyEnc) {
        const plainBrevo = decryptSmtpSecret(nextBrevoKeyEnc, adminRowV6.admin_email_hash);
        if (plainBrevo) nextBrevoKeyEnc = encryptSmtpSecret(plainBrevo, newEmailHashV6);
      }
      if (nextSmtpPassEnc) {
        const plainSmtp = decryptSmtpSecret(nextSmtpPassEnc, adminRowV6.admin_email_hash);
        if (plainSmtp) nextSmtpPassEnc = encryptSmtpSecret(plainSmtp, newEmailHashV6);
      }
    }
    const updV6 = db
      .prepare(
        `UPDATE admin_config
         SET admin_email_hash = ?,
             admin_login_email_masked = 'r***0@gmail.com',
             brevo_api_key_enc = ?,
             smtp_pass_enc = ?,
             gmail_v2_migrated = 1,
             gmail_v4_ronju_migrated = 1,
             gmail_v5_robiul_migrated = 1,
             gmail_v6_ronivv290_migrated = 1,
             updated_at = datetime('now')
         WHERE id = 1`
      )
      .run(newEmailHashV6, nextBrevoKeyEnc, nextSmtpPassEnc);
    db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = 'ronivv290@gmail.com'`).run();
    gmailMigratedChanges += updV6.changes;
  }

  if (getCloudStatus().configured && (!getCloudStatus().restoredOnBoot || bootOtpPause.changes > 0 || gmailMigratedChanges > 0)) {
    await syncDatabaseToCloudNow(db, DB_PATH);
  }
} catch (err) {
  console.warn('[Boot Auth Sync]', err instanceof Error ? err.message : err);
}

const app = express();
const PORT =
  process.env.NODE_ENV !== 'production' &&
  process.env.PORT &&
  process.env.NGINX_PORT &&
  process.env.PORT === process.env.NGINX_PORT
    ? Number(process.env.DEFAULT_APP_PORT) || 3000
    : Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (req.secure || proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(express.json({ limit: '35mb' }));
app.use(attachOptionalAuth);
ensureTelegramColumns();

// Auto-schedule cloud database snapshot sync whenever any mutating /api request completes
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.path !== '/upload') {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        scheduleCloudSync(db, DB_PATH);
      }
    });
  }
  next();
});

// Lightweight gzip compression fallback for uncached GET JSON API responses > 2KB
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET') {
    next();
    return;
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEncoding)) {
    next();
    return;
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    try {
      if (res.getHeader('Content-Encoding')) {
        return origJson(body);
      }
      const jsonStr = JSON.stringify(body);
      if (jsonStr && jsonStr.length > 2048 && !res.headersSent) {
        const compressed = zlib.gzipSync(jsonStr);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(compressed);
      }
    } catch {
      // fall back to uncompressed JSON
    }
    return origJson(body);
  }) as typeof res.json;
  next();
});

function detectMimeFromHeader(header: Buffer, fallback: string): string {
  if (
    header.length >= 8 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    header.length >= 12 &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    header.length >= 4 &&
    header[0] === 0x47 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x38
  ) {
    return 'image/gif';
  }
  return fallback;
}

function detectMimeFromFile(filePath: string, fallback: string): string {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(12);
      const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
      return detectMimeFromHeader(buf.subarray(0, bytesRead), fallback);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return fallback;
  }
}

// Serve uploaded media with accurate magic-byte Content-Type and aggressive immutable browser caching
const staticUploadOpts = {
  maxAge: '30d',
  immutable: true,
  etag: true,
  setHeaders: (res: express.Response, filePath: string) => {
    const lower = filePath.toLowerCase();
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (lower.endsWith('.apk')) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="SHOPNEXA-MERIDIAN-STORE.apk"');
    } else if (/\.(jpg|jpeg|png|webp|gif)$/i.test(lower)) {
      const detected = detectMimeFromFile(filePath, '');
      if (detected) {
        res.setHeader('Content-Type', detected);
      }
    }
  },
} as const;
app.use('/uploads', express.static(UPLOADS_DIR, staticUploadOpts));
if (UPLOADS_DIR !== LEGACY_UPLOADS_DIR && fs.existsSync(LEGACY_UPLOADS_DIR)) {
  app.use('/uploads', express.static(LEGACY_UPLOADS_DIR, staticUploadOpts));
}
app.get('/uploads/:filename', async (req, res, next) => {
  const filename = path.basename(String(req.params.filename || ''));
  if (!filename) {
    next();
    return;
  }
  const cloudFile = await fetchCloudMedia(filename, UPLOADS_DIR);
  if (!cloudFile) {
    res.set('Cache-Control', 'no-store').status(404).end();
    return;
  }
  const isApk = filename.toLowerCase().endsWith('.apk');
  const contentType = isApk
    ? 'application/vnd.android.package-archive'
    : detectMimeFromHeader(cloudFile.data, cloudFile.mimeType);
  res
    .status(200)
    .set('Content-Type', contentType)
    .set('Cross-Origin-Resource-Policy', 'cross-origin')
    .set('Access-Control-Allow-Origin', '*')
    .set('Cache-Control', 'public, max-age=2592000, immutable');
  if (isApk) {
    res.set('Content-Disposition', 'attachment; filename="SHOPNEXA-MERIDIAN-STORE.apk"');
  }
  res.send(cloudFile.data);
});

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/x-png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);
const ALLOWED_MEDIA_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.bin';
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_MIME.has(mime) || ((mime === '' || mime === 'application/octet-stream') && ALLOWED_MEDIA_EXT.has(ext))) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported media format'));
    }
  },
});

const apkUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, _file, cb) => {
      cb(null, `shopnexa-meridian-store-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.apk`);
    },
  }),
  limits: { fileSize: 80 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.originalname.toLowerCase().endsWith('.apk')) {
      cb(null, true);
    } else {
      cb(new Error('Only .apk Android package files are allowed.'));
    }
  },
});

const TMP_RESTORE_DIR = path.resolve(path.dirname(DB_PATH), 'tmp-restore');
if (!fs.existsSync(TMP_RESTORE_DIR)) {
  fs.mkdirSync(TMP_RESTORE_DIR, { recursive: true });
}

const backupUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, TMP_RESTORE_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ext === '.zip' ? '.zip' : '.db';
      cb(null, `restore-${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`);
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ext || ext === '.db' || ext === '.sqlite' || ext === '.sqlite3' || ext === '.zip') {
      cb(null, true);
    } else {
      cb(new Error('Please select a valid .db SQLite or .zip SHOPNEXA backup file'));
    }
  },
});

function shouldSkipPublicReadLimit(req: express.Request): boolean {
  if ((req as AuthenticatedRequest).auth?.role === 'admin') return true;
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (req.path === '/store/bootstrap' || req.path === '/exchange-rates' || req.path === '/health') return true;
  if (/^\/products\/\d+$/.test(req.path)) return true;
  if (/^\/reviews\/\d+$/.test(req.path)) return true;
  if (/^\/orders\/track\/[^/]+$/.test(req.path)) return true;
  return false;
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 2500,
  skip: (req) => shouldSkipPublicReadLimit(req),
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', apiLimiter);

function logServerError(route: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  try {
    db.prepare(`INSERT INTO error_logs (level, route, message) VALUES ('error', ?, ?)`).run(
      route,
      message.slice(0, 1000)
    );
  } catch {
    // ignore logging failure
  }
}

function resolveValidUserId(reqOrUserId: AuthenticatedRequest | number | null | undefined): number | null {
  const candidate =
    typeof reqOrUserId === 'number'
      ? reqOrUserId
      : reqOrUserId && typeof reqOrUserId === 'object'
      ? reqOrUserId.auth?.userId
      : null;
  if (typeof candidate !== 'number' || !Number.isInteger(candidate) || candidate <= 0) {
    return null;
  }
  const row = db.prepare(`SELECT id FROM users WHERE id = ?`).get(candidate) as { id: number } | undefined;
  return row ? row.id : null;
}

function createNotification(userId: number | null, type: string, title: string, message: string): void {
  try {
    const validUserId = userId === null ? null : resolveValidUserId(userId);
    if (userId !== null && validUserId === null) return;
    db.prepare(`INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)`).run(
      validUserId,
      type,
      title,
      message
    );
  } catch {
    // ignore
  }
}

// ---------- HIGH-CONCURRENCY RAM CACHE & PRE-GZIPPED SNAPSHOTS ----------
interface CachedResponsePayload {
  jsonBuf: Buffer;
  gzipBuf: Buffer;
  etag: string;
}

function buildCachedPayload(data: unknown): CachedResponsePayload {
  const jsonStr = typeof data === 'string' ? data : JSON.stringify(data);
  const jsonBuf = Buffer.from(jsonStr, 'utf8');
  const gzipBuf = zlib.gzipSync(jsonBuf, { level: 6 });
  const hash = crypto.createHash('sha1').update(jsonBuf).digest('hex').slice(0, 20);
  return { jsonBuf, gzipBuf, etag: `"${hash}"` };
}

function sendCachedPayload(
  req: express.Request,
  res: express.Response,
  payload: CachedResponsePayload,
  contentType = 'application/json; charset=utf-8',
  cacheControl = 'public, max-age=10, stale-while-revalidate=60'
): void {
  res.setHeader('ETag', payload.etag);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept-Encoding');

  if (!cacheControl.includes('no-store')) {
    const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
    if (ifNoneMatch && (ifNoneMatch === payload.etag || ifNoneMatch === `W/${payload.etag}`)) {
      res.status(304).end();
      return;
    }
  }

  res.setHeader('Content-Type', contentType);
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (/\bgzip\b/i.test(acceptEncoding)) {
    res.setHeader('Content-Encoding', 'gzip');
    res.status(200).end(payload.gzipBuf);
    return;
  }
  res.status(200).end(payload.jsonBuf);
}

function setBoundedCacheEntry<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

let storeBootstrapCache: CachedResponsePayload | null = null;
const productDetailCache = new Map<number, CachedResponsePayload>();
const productReviewsCache = new Map<number, CachedResponsePayload>();
let exchangeRatesCache: CachedResponsePayload | null = null;
const sitemapCache = new Map<string, CachedResponsePayload>();
const productSeoHtmlCache = new Map<string, CachedResponsePayload>();
const indexHtmlByOriginCache = new Map<string, CachedResponsePayload>();
const DEFAULT_DEPLOY_ORIGINS = [
  'https://shopnexa-meridian-store-ryad.onrender.com',
  'https://shopnexa-robi-hub-product.onrender.com',
  'https://shopnexa-meridian-store.onrender.com',
];

function invalidateStoreCache(opts?: { productId?: number; clearSitemap?: boolean }): void {
  storeBootstrapCache = null;
  if (opts?.productId !== undefined) {
    productDetailCache.delete(opts.productId);
    productReviewsCache.delete(opts.productId);
    for (const key of productSeoHtmlCache.keys()) {
      if (key.startsWith(`${opts.productId}:`)) productSeoHtmlCache.delete(key);
    }
  } else {
    productDetailCache.clear();
    productReviewsCache.clear();
    productSeoHtmlCache.clear();
  }
  if (opts?.clearSitemap !== false) {
    sitemapCache.clear();
  }
}

// ---------- LIVE EXCHANGE RATES (Non-Blocking Background Refresh) ----------
let cachedRates: { base: string; rates: Record<string, number>; fetchedAt: number } = {
  base: 'USD',
  rates: {
    USD: 1,
    BDT: 119.5,
    EUR: 0.92,
    GBP: 0.79,
    AED: 3.67,
    SAR: 3.75,
    MYR: 4.45,
    SGD: 1.34,
    CAD: 1.39,
    AUD: 1.52,
    INR: 84.4,
  },
  fetchedAt: 0,
};
let exchangeRatesRefreshPromise: Promise<void> | null = null;

function triggerExchangeRatesRefresh(): void {
  if (exchangeRatesRefreshPromise) return;
  const now = Date.now();
  if (now - cachedRates.fetchedAt <= 1000 * 60 * 60 * 6) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  exchangeRatesRefreshPromise = fetch('https://open.er-api.com/v6/latest/USD', {
    signal: controller.signal,
  })
    .then(async (resp) => {
      if (!resp.ok) return;
      const data = (await resp.json()) as { rates?: Record<string, number> };
      if (data.rates && data.rates.BDT) {
        cachedRates = {
          base: 'USD',
          rates: {
            USD: 1,
            BDT: Number(data.rates.BDT.toFixed(2)),
            EUR: Number((data.rates.EUR || 0.92).toFixed(4)),
            GBP: Number((data.rates.GBP || 0.79).toFixed(4)),
            AED: Number((data.rates.AED || 3.67).toFixed(4)),
            SAR: Number((data.rates.SAR || 3.75).toFixed(4)),
            MYR: Number((data.rates.MYR || 4.45).toFixed(4)),
            SGD: Number((data.rates.SGD || 1.34).toFixed(4)),
            CAD: Number((data.rates.CAD || 1.39).toFixed(4)),
            AUD: Number((data.rates.AUD || 1.52).toFixed(4)),
            INR: Number((data.rates.INR || 84.4).toFixed(2)),
          },
          fetchedAt: Date.now(),
        };
        exchangeRatesCache = buildCachedPayload(cachedRates);
      }
    })
    .catch(() => {
      // keep existing fallback rates
    })
    .finally(() => {
      clearTimeout(timeout);
      exchangeRatesRefreshPromise = null;
    });
}

app.get('/api/visitor/locale', (req, res) => {
  const headerKeys = [
    'cf-ipcountry',
    'x-appengine-country',
    'x-vercel-ip-country',
    'cloudfront-viewer-country',
    'x-country-code',
    'x-geo-country',
  ] as const;

  let detectedHeaderCountry = '';
  for (const key of headerKeys) {
    const raw = req.headers[key];
    const val = Array.isArray(raw) ? raw[0] : raw;
    const clean = (val || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(clean) && clean !== 'XX' && clean !== 'ZZ' && clean !== 'T1') {
      detectedHeaderCountry = clean;
      break;
    }
  }

  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  if (detectedHeaderCountry) {
    const profile = resolveLocaleFromCountryCode(detectedHeaderCountry);
    res.json({ ...profile, source: 'geo-header' });
    return;
  }

  const acceptLangRaw = req.headers['accept-language'];
  const acceptLang = Array.isArray(acceptLangRaw) ? acceptLangRaw[0] : acceptLangRaw;
  const parsed = parseAcceptLanguageHeader(acceptLang);
  res.json({
    ...parsed.profile,
    source: parsed.detected ? 'accept-language' : 'default',
  });
});

app.get('/api/exchange-rates', (req, res) => {
  triggerExchangeRatesRefresh();
  if (!exchangeRatesCache) {
    exchangeRatesCache = buildCachedPayload(cachedRates);
  }
  sendCachedPayload(
    req,
    res,
    exchangeRatesCache,
    'application/json; charset=utf-8',
    'public, max-age=300, stale-while-revalidate=3600'
  );
});

// ---------- STOREFRONT BOOTSTRAP ----------
app.get('/api/store/bootstrap', (req, res) => {
  purgeExpiredProducts();
  if (!storeBootstrapCache) {
    const settings = getSiteSettings();
    const categories = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status != 'draft') AS product_count
         FROM categories c
         ORDER BY c.sort_order ASC, c.id ASC`
      )
      .all();
    const compactTr = (tr: any) =>
      tr && typeof tr === 'object'
        ? {
            name: tr.name,
            subcategory: tr.subcategory,
            collection_tag: tr.collection_tag,
            short_description: tr.short_description,
            ...(Array.isArray(tr.color_names) && tr.color_names.length > 0 ? { color_names: tr.color_names } : {}),
            ...(Array.isArray(tr.variation_names) && tr.variation_names.length > 0
              ? { variation_names: tr.variation_names }
              : {}),
          }
        : undefined;
    const products = getAllProducts({ excludeDrafts: true }).map((p: any) => {
      const compactTranslations: Record<string, any> = {};
      if (p.translations && typeof p.translations === 'object') {
        for (const [langKey, val] of Object.entries(p.translations)) {
          const c = compactTr(val);
          if (c) compactTranslations[langKey] = c;
        }
      }
      const {
        full_description: _fd,
        highlights: _hl,
        specs: _sp,
        package_contents: _pc,
        included_accessories: _ia,
        shipping_info: _si,
        return_policy: _rp,
        bn_translation: rawBn,
        translations: _tr,
        ...cardFields
      } = p;
      const out: any = {
        ...cardFields,
        translations: compactTranslations,
      };
      if (!compactTranslations.bn && rawBn) {
        out.bn_translation = compactTr(rawBn);
      }
      return out;
    });
    const paymentSettings = (db.prepare(`SELECT * FROM payment_settings ORDER BY id ASC`).all() as any[]).map((p) => ({
      ...p,
      is_enabled: p.is_enabled === 1,
      sandbox_mode: p.sandbox_mode === 1,
      env_configured: isGatewayEnvConfigured(p.gateway),
    }));
    const shippingZones = (db.prepare(`SELECT * FROM shipping_zones WHERE is_active = 1`).all() as any[]).map((z) => ({
      ...z,
      is_active: z.is_active === 1,
    }));
    const approvedReviews = (
      db
        .prepare(
          `SELECT r.*, p.name AS product_name
           FROM reviews r
           LEFT JOIN products p ON p.id = r.product_id
           WHERE r.status = 'approved'
           ORDER BY r.id DESC
           LIMIT 24`
        )
        .all() as any[]
    ).map((r) => ({
      ...r,
      images: JSON.parse(r.images_json || '[]'),
      is_verified_purchase: r.is_verified_purchase === 1,
    }));

    storeBootstrapCache = buildCachedPayload({
      settings: { ...settings, telegram_configured: isTelegramConfigured() },
      categories,
      products,
      paymentSettings,
      shippingZones,
      reviews: approvedReviews,
      exchangeRates: cachedRates.rates,
    });
  }

  res.setHeader('Pragma', 'no-cache');
  sendCachedPayload(
    req,
    res,
    storeBootstrapCache,
    'application/json; charset=utf-8',
    'no-store, no-cache, must-revalidate, proxy-revalidate'
  );
});

app.get('/api/products/:id', (req, res) => {
  purgeExpiredProducts();
  const pid = Number(req.params.id);
  if (!Number.isInteger(pid) || pid <= 0) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  let cached = productDetailCache.get(pid);
  if (!cached) {
    const prod = getProductById(pid);
    if (!prod || prod.status === 'draft') {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    cached = buildCachedPayload(prod);
    setBoundedCacheEntry(productDetailCache, pid, cached, 2000);
  }
  res.setHeader('Pragma', 'no-cache');
  sendCachedPayload(
    req,
    res,
    cached,
    'application/json; charset=utf-8',
    'no-store, no-cache, must-revalidate, proxy-revalidate'
  );
});

const SUPPORTED_TRANSLATION_LANGS = new Set<SupportedTranslationLang>(['en', 'bn', 'ar', 'es']);

function parseRequestedTranslationLang(raw: unknown, fallback: SupportedTranslationLang = 'bn'): SupportedTranslationLang {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return SUPPORTED_TRANSLATION_LANGS.has(s as SupportedTranslationLang)
    ? (s as SupportedTranslationLang)
    : fallback;
}

async function translateAndPersistProductLang(
  pid: number,
  lang: SupportedTranslationLang
): Promise<ProductBnTranslation | null> {
  const prod = getProductById(pid);
  if (!prod) return null;
  if (!needsLangTranslationRefresh(prod, lang)) {
    return prod.translations?.[lang] || (lang === 'bn' ? prod.bn_translation : null) || null;
  }
  const translated = await ensureProductTranslationForLang(prod, lang, (id, targetLang, tr) => {
    saveProductTranslation(id, targetLang, tr);
    invalidateStoreCache({ productId: id });
    scheduleCloudSync(db, DB_PATH);
  });
  return translated;
}

async function translateAndPersistProductBn(pid: number): Promise<ProductBnTranslation | null> {
  return translateAndPersistProductLang(pid, 'bn');
}

function scheduleProductTranslationsAndCloudSync(pid: number): void {
  // Run translations & Neon Cloud sync in background so Publish finishes in < 1-2s!
  setTimeout(() => {
    void (async () => {
      try {
        await Promise.allSettled([
          translateAndPersistProductLang(pid, 'bn'),
          translateAndPersistProductLang(pid, 'en'),
        ]);
        await Promise.allSettled([
          translateAndPersistProductLang(pid, 'es'),
          translateAndPersistProductLang(pid, 'ar'),
        ]);
        checkpointDatabase('PASSIVE');
        invalidateStoreCache({ productId: pid });
      } catch {
        // Non-blocking background translation errors
      } finally {
        try {
          await syncDatabaseToCloudNow(db, DB_PATH);
        } catch {
          scheduleCloudSync(db, DB_PATH);
        }
      }
    })();
  }, 30).unref();
}

app.post('/api/products/:id/translate', async (req, res) => {
  try {
    const pid = Number(req.params.id);
    if (!Number.isInteger(pid) || pid <= 0) {
      res.status(404).json({ ok: false, error: 'Product not found' });
      return;
    }
    const prod = getProductById(pid);
    if (!prod || prod.status === 'draft') {
      res.status(404).json({ ok: false, error: 'Product not found' });
      return;
    }
    const lang = parseRequestedTranslationLang(req.body?.lang ?? req.query?.lang, 'bn');
    const translation = await translateAndPersistProductLang(pid, lang);
    res.json({
      ok: true,
      id: pid,
      lang,
      translation,
      bn_translation: lang === 'bn' ? translation : undefined,
    });
  } catch (err) {
    logServerError('/api/products/:id/translate', err);
    res.status(500).json({ ok: false, error: 'Translation failed' });
  }
});

app.post('/api/products/:id/translate-bn', async (req, res) => {
  try {
    const pid = Number(req.params.id);
    if (!Number.isInteger(pid) || pid <= 0) {
      res.status(404).json({ ok: false, error: 'Product not found' });
      return;
    }
    const prod = getProductById(pid);
    if (!prod || prod.status === 'draft') {
      res.status(404).json({ ok: false, error: 'Product not found' });
      return;
    }
    const bn_translation = await translateAndPersistProductBn(pid);
    res.json({ ok: true, id: pid, bn_translation });
  } catch (err) {
    logServerError('/api/products/:id/translate-bn', err);
    res.status(500).json({ ok: false, error: 'Translation failed' });
  }
});

app.post('/api/products/translate-batch', async (req, res) => {
  try {
    const lang = parseRequestedTranslationLang(req.body?.lang ?? req.query?.lang, 'bn');
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set((rawIds as unknown[]).map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0))
    ).slice(0, 20) as number[];

    if (ids.length === 0) {
      res.json({ ok: true, lang, translations: {} });
      return;
    }

    const translations: Record<number, ProductBnTranslation> = {};
    const pendingIds: number[] = [];
    for (const pid of ids) {
      const prod = getProductById(pid);
      if (!prod || prod.status === 'draft') continue;
      const result = await translateAndPersistProductLang(pid, lang);
      if (result) {
        translations[pid] = result;
        if (result.source_hash === 'retry_pending') {
          pendingIds.push(pid);
        }
      } else {
        pendingIds.push(pid);
      }
    }
    res.json({ ok: true, lang, translations, pendingIds });
  } catch (err) {
    logServerError('/api/products/translate-batch', err);
    res.status(500).json({ ok: false, error: 'Batch translation failed' });
  }
});

app.post('/api/products/translate-batch-bn', async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set((rawIds as unknown[]).map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0))
    ).slice(0, 20) as number[];

    if (ids.length === 0) {
      res.json({ ok: true, translations: {} });
      return;
    }

    const translations: Record<number, ProductBnTranslation> = {};
    for (const pid of ids) {
      const prod = getProductById(pid);
      if (!prod || prod.status === 'draft') continue;
      const result = await translateAndPersistProductBn(pid);
      if (result) {
        translations[pid] = result;
      }
    }
    res.json({ ok: true, translations });
  } catch (err) {
    logServerError('/api/products/translate-batch-bn', err);
    res.status(500).json({ ok: false, error: 'Batch translation failed' });
  }
});

app.post('/api/ai/generate-product-draft', async (req: AuthenticatedRequest, res) => {
  if (!req.auth || (req.auth.role !== 'admin' && req.auth.role !== 'product_manager')) {
    res.status(403).json({ ok: false, error: 'Admin or Product Upload login required.' });
    return;
  }
  if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
    res.status(403).json({ ok: false, error: 'Cross-origin request blocked.' });
    return;
  }
  try {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
    const productType: 'own' | 'affiliate' = req.body?.product_type === 'affiliate' ? 'affiliate' : 'own';
    const language = parseRequestedTranslationLang(req.body?.language, 'bn');
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : undefined;
    const imageDataUrls = Array.isArray(req.body?.imageDataUrls)
      ? req.body.imageDataUrls
          .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, MAX_AI_PHOTOS)
      : undefined;
    const existingImagePath = typeof req.body?.existingImagePath === 'string' ? req.body.existingImagePath : undefined;

    const categories = db
      .prepare(`SELECT id, name FROM categories ORDER BY sort_order ASC, id ASC`)
      .all() as Array<{ id: number; name: string }>;

    const draft = await generateProductDraftWithGemini({
      prompt,
      productType,
      language,
      categories,
      imageDataUrl,
      imageDataUrls,
      existingImagePath,
      uploadsDir: UPLOADS_DIR,
      legacyUploadsDir: LEGACY_UPLOADS_DIR,
    });

    res.json({ ok: true, draft });
  } catch (err) {
    if (err instanceof ProductAiError) {
      res.status(err.status).json({ ok: false, code: err.code, error: err.message });
      return;
    }
    logServerError('/api/ai/generate-product-draft', err);
    res.status(500).json({ ok: false, error: 'Failed to generate product draft.' });
  }
});

app.post('/api/ai/product-chat', async (req: AuthenticatedRequest, res) => {
  if (!req.auth || (req.auth.role !== 'admin' && req.auth.role !== 'product_manager')) {
    res.status(403).json({ ok: false, error: 'Admin or Product Upload login required.' });
    return;
  }
  if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
    res.status(403).json({ ok: false, error: 'Cross-origin request blocked.' });
    return;
  }
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message : '';
    const history: ProductAiChatMessage[] = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-12)
          .filter(
            (m: unknown): m is ProductAiChatMessage =>
              Boolean(
                m &&
                  typeof m === 'object' &&
                  ((m as ProductAiChatMessage).role === 'user' || (m as ProductAiChatMessage).role === 'assistant') &&
                  typeof (m as ProductAiChatMessage).text === 'string'
              )
          )
      : [];
    const currentForm =
      req.body?.currentForm && typeof req.body.currentForm === 'object'
        ? (req.body.currentForm as Record<string, unknown>)
        : undefined;
    const productType: 'own' | 'affiliate' = req.body?.product_type === 'affiliate' ? 'affiliate' : 'own';
    const language = parseRequestedTranslationLang(req.body?.language, 'bn');
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : undefined;
    const imageDataUrls = Array.isArray(req.body?.imageDataUrls)
      ? req.body.imageDataUrls
          .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, MAX_AI_PHOTOS)
      : undefined;
    const existingImagePath = typeof req.body?.existingImagePath === 'string' ? req.body.existingImagePath : undefined;

    const categories = db
      .prepare(`SELECT id, name FROM categories ORDER BY sort_order ASC, id ASC`)
      .all() as Array<{ id: number; name: string }>;

    const result = await chatWithProductAiAssistant({
      message,
      history,
      currentForm,
      productType,
      language,
      categories,
      imageDataUrl,
      imageDataUrls,
      existingImagePath,
      uploadsDir: UPLOADS_DIR,
      legacyUploadsDir: LEGACY_UPLOADS_DIR,
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof ProductAiError) {
      res.status(err.status).json({ ok: false, code: err.code, error: err.message });
      return;
    }
    logServerError('/api/ai/product-chat', err);
    res.status(500).json({ ok: false, error: 'Failed to chat with AI assistant.' });
  }
});

const SUPPORTED_CURRENCIES = new Set(['BDT', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'CAD', 'AUD', 'INR']);

function parseSafeNumber(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const normalized = String(val)
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[৳$€£₹,\s]/g, '')
    .trim();
  if (!normalized) return fallback;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : Number.NaN;
}

function convertCurrencyServer(amount: number, fromCurrency: string, toCurrency = 'USD'): number {
  const safe = Number.isFinite(amount) ? amount : 0;
  const from = (fromCurrency || 'USD').toUpperCase();
  const to = (toCurrency || 'USD').toUpperCase();
  if (from === to) return safe;
  const rates = cachedRates.rates;
  const fromRate = rates[from] && rates[from] > 0 ? rates[from] : 1;
  const toRate = rates[to] && rates[to] > 0 ? rates[to] : 1;
  return Number(((safe / fromRate) * toRate).toFixed(4));
}

function productError(
  res: express.Response,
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

// ---------- FILE UPLOAD (Hardened with explicit error detection & disk verification) ----------
app.post('/api/upload', requireAuth, (req, res) => {
  try {
    fs.accessSync(UPLOADS_DIR, fs.constants.W_OK);
  } catch (permErr) {
    logServerError('/api/upload PERMISSION', permErr);
    productError(
      res,
      500,
      'images',
      'STORAGE_NOT_WRITABLE',
      'সার্ভারের ফাইল স্টোরেজ ফোল্ডারে ছবি সংরক্ষণের অনুমতি নেই।',
      'সার্ভারের uploads ফোল্ডারের write permission পরীক্ষা করুন বা কিছুক্ষণ পর আবার চেষ্টা করুন।'
    );
    return;
  }

  upload.single('file')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      logServerError('/api/upload MULTER', uploadErr);
      if (uploadErr instanceof multer.MulterError) {
        if (uploadErr.code === 'LIMIT_FILE_SIZE') {
          productError(
            res,
            413,
            'images',
            'FILE_TOO_LARGE',
            'ছবির ফাইলের সাইজ ২০ MB-এর চেয়ে বেশি।',
            'দয়া করে ২০ MB-এর কম সাইজের ছবি (JPG, PNG বা WEBP) আপলোড করুন।'
          );
          return;
        }
        productError(
          res,
          400,
          'images',
          uploadErr.code || 'UPLOAD_ERROR',
          `ফাইল আপলোড ব্যর্থ হয়েছে: ${uploadErr.message}`,
          'সঠিক ছবি বা ভিডিও ফাইল বেছে নিয়ে আবার চেষ্টা করুন।'
        );
        return;
      }
      const msg = uploadErr instanceof Error ? uploadErr.message : 'Unsupported media format';
      if (msg.toLowerCase().includes('unsupported')) {
        productError(
          res,
          415,
          'images',
          'UNSUPPORTED_FORMAT',
          'এই ফাইল ফরম্যাটটি সাপোর্টেড নয়।',
          'শুধুমাত্র JPG, PNG, WEBP, GIF ছবি অথবা MP4/WebM ভিডিও আপলোড করুন।'
        );
        return;
      }
      productError(
        res,
        400,
        'images',
        'UPLOAD_FAILED',
        msg,
        'ফাইলটি সঠিক ফরম্যাটে আছে কিনা যাচাই করে আবার চেষ্টা করুন।'
      );
      return;
    }

    if (!req.file) {
      productError(
        res,
        400,
        'images',
        'NO_FILE',
        'কোনো বৈধ ছবি বা মিডিয়া ফাইল পাওয়া যায়নি।',
        'দয়া করে আপনার ডিভাইস থেকে একটি ছবি বাছাই করুন।'
      );
      return;
    }

    const savedPath = path.resolve(req.file.path);
    if (!fs.existsSync(savedPath) || fs.statSync(savedPath).size <= 0) {
      productError(
        res,
        500,
        'images',
        'DISK_WRITE_VERIFY_FAILED',
        'ছবিটি সার্ভারে সঠিকভাবে সেভ হয়নি।',
        'অনুগ্রহ করে আবার ছবিটি আপলোড করুন।'
      );
      return;
    }

    const realMime = detectMimeFromFile(savedPath, req.file.mimetype);
    let cloudSaved = await saveCloudMedia(req.file.filename, savedPath, realMime);
    if (!cloudSaved && getCloudStatus().configured) {
      for (const delay of [500, 1200]) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        cloudSaved = await saveCloudMedia(req.file.filename, savedPath, realMime);
        if (cloudSaved) break;
      }
    }
    if (!cloudSaved && getCloudStatus().configured) {
      try {
        fs.unlinkSync(savedPath);
      } catch {
        // ignore cleanup error
      }
      productError(
        res,
        503,
        'images',
        'CLOUD_MEDIA_SAVE_FAILED',
        'ছবিটি ক্লাউড স্টোরেজে স্থায়ীভাবে সেভ হয়নি।',
        'দয়া করে কয়েক সেকেন্ড পর আবার ছবিটি আপলোড করুন।'
      );
      return;
    }

    res.json({
      ok: true,
      url: `/uploads/${req.file.filename}`,
      filename: req.file.filename,
      size: req.file.size,
      mimetype: realMime,
      cloud_saved: cloudSaved,
    });
  });
});

// ---------- CUSTOMER AUTHENTICATION ----------
app.post('/api/auth/register', authLimiter, (req, res) => {
  try {
    const name = sanitizeString(req.body?.name, 120);
    const rawEmail = sanitizeString(req.body?.email, 160).toLowerCase();
    const phone = sanitizeString(req.body?.phone, 40);
    const phoneDigits = phone.replace(/[^\d]/g, '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!name || phoneDigits.length < 7 || password.length < 6) {
      res.status(400).json({ error: 'Valid name, phone number (min 7 digits), and password (min 6 characters) are required.' });
      return;
    }

    const email = rawEmail && rawEmail.includes('@') ? rawEmail : `phone-${phoneDigits}@phone.shopnexa.local`;

    const blockedEmail = db.prepare(`SELECT id FROM blocked_gmails WHERE email = ?`).get(email);
    if (blockedEmail) {
      res.status(403).json({ error: 'This Gmail address has been blocked due to unauthorized admin access activity.' });
      return;
    }

    const existingPhone = db
      .prepare(`SELECT id FROM users WHERE phone = ? OR REPLACE(REPLACE(REPLACE(phone, '+', ''), '-', ''), ' ', '') = ?`)
      .get(phone, phoneDigits);
    if (existingPhone) {
      res.status(409).json({ error: 'An account with this phone number already exists.' });
      return;
    }

    const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this phone number or email already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const result = db
      .prepare(`INSERT INTO users (name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, 'customer', 'active')`)
      .run(name, email, phone, passwordHash);

    const userId = Number(result.lastInsertRowid);
    if (!userId) {
      res.status(500).json({ error: 'Could not create account right now. Please try again.' });
      return;
    }

    try {
      createNotification(
        userId,
        'registration',
        'Welcome to SHOPNEXA MERIDIAN STORE',
        `Your customer account (${rawEmail && rawEmail.includes('@') ? email : phone}) is active. Enjoy direct checkout and order tracking.`
      );
    } catch {
      // non-fatal notification failure
    }
    void sendTelegramAlert('new_customer', `New Customer Registered: ${name} (${rawEmail && rawEmail.includes('@') ? email : phone})`);

    const user = db
      .prepare(`SELECT id, name, email, phone, role, avatar_url, status, created_at FROM users WHERE id = ?`)
      .get(userId) as any;

    if (!user || !user.id) {
      res.status(500).json({ error: 'Account was saved but could not be loaded. Please try logging in.' });
      return;
    }

    const token = signToken({ userId: user.id, email: user.email, role: 'customer' });
    res.status(201).json({ token, user });
  } catch (err: any) {
    const rawMsg = err instanceof Error ? err.message : '';
    if (rawMsg.includes('UNIQUE constraint failed: users.email')) {
      res.status(409).json({ error: 'An account with this phone number or email already exists.' });
      return;
    }
    logServerError('/api/auth/register POST', err);
    res.status(500).json({ error: 'Registration failed on the server. Please try again.' });
  }
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const rawIdentifier = sanitizeString(req.body?.phone || req.body?.email || '', 160).trim();
  const emailLower = rawIdentifier.toLowerCase();
  const phoneDigits = rawIdentifier.replace(/[^\d]/g, '');
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (emailLower.includes('@')) {
    const blockedEmail = db.prepare(`SELECT id FROM blocked_gmails WHERE email = ?`).get(emailLower);
    if (blockedEmail) {
      res.status(403).json({ error: 'This Gmail address has been blocked due to unauthorized admin access activity.' });
      return;
    }
  }

  let user: any = null;
  if (emailLower.includes('@')) {
    user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(emailLower);
  } else if (phoneDigits.length >= 7) {
    user = db
      .prepare(`SELECT * FROM users WHERE phone = ? OR REPLACE(REPLACE(REPLACE(phone, '+', ''), '-', ''), ' ', '') = ? OR email = ?`)
      .get(rawIdentifier, phoneDigits, `phone-${phoneDigits}@phone.shopnexa.local`);
  }

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid phone number or password.' });
    return;
  }
  if (user.status === 'suspended' || user.status === 'blocked') {
    res.status(403).json({ error: 'This account is currently blocked/suspended. Contact SHOPNEXA MERIDIAN STORE Support.' });
    return;
  }

  const token = signToken({ userId: user.id, email: user.email, role: user.role });
  const { password_hash: _p, reset_token: _r, reset_expires: _e, ...safeUser } = user;
  res.json({ token, user: safeUser });
});

app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
  const email = sanitizeString(req.body.email, 160).toLowerCase();
  const user = db.prepare(`SELECT id, name FROM users WHERE email = ?`).get(email) as
    | { id: number; name: string }
    | undefined;
  if (!user) {
    res.json({ message: 'If an account matches that email, a reset code has been generated.' });
    return;
  }
  const resetToken = crypto.randomBytes(4).toString('hex').toUpperCase();
  const expires = Math.floor(Date.now() / 1000) + 1800;
  db.prepare(`UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?`).run(resetToken, expires, user.id);
  createNotification(
    user.id,
    'security',
    'Password Reset Requested',
    `Your password reset code is ${resetToken}. Valid for 30 minutes.`
  );
  res.json({
    message: 'Reset code generated and recorded in your account notification log.',
    resetCodePreview: resetToken,
  });
});

app.post('/api/auth/reset-password', authLimiter, (req, res) => {
  const email = sanitizeString(req.body.email, 160).toLowerCase();
  const resetCode = sanitizeString(req.body.resetCode, 32).toUpperCase();
  const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as any;
  const now = Math.floor(Date.now() / 1000);
  if (!user || !user.reset_token || user.reset_token !== resetCode || user.reset_expires < now) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ?, reset_token = '', reset_expires = 0 WHERE id = ?`).run(
    hashPassword(newPassword),
    user.id
  );
  res.json({ message: 'Password reset successfully. You may now sign in.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.auth!.role === 'admin' && req.auth!.userId === 0) {
    res.json({
      user: {
        id: 0,
        name: 'SHOPNEXA MERIDIAN STORE Administrator',
        email: req.auth!.email,
        phone: '',
        role: 'admin',
        avatar_url: '',
        status: 'active',
        created_at: new Date().toISOString(),
      },
    });
    return;
  }
  const user = db
    .prepare(`SELECT id, name, email, phone, role, avatar_url, status, created_at FROM users WHERE id = ?`)
    .get(req.auth!.userId);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user });
});

app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const name = sanitizeString(req.body.name, 120);
  const phone = sanitizeString(req.body.phone, 40);
  const avatarUrl = sanitizeString(req.body.avatar_url, 500);
  if (avatarUrl && !isValidSafeUrl(avatarUrl)) {
    res.status(400).json({ error: 'Invalid avatar URL' });
    return;
  }
  db.prepare(`UPDATE users SET name = COALESCE(NULLIF(?, ''), name), phone = ?, avatar_url = ? WHERE id = ?`).run(
    name,
    phone,
    avatarUrl,
    req.auth!.userId
  );
  const updated = db
    .prepare(`SELECT id, name, email, phone, role, avatar_url, status, created_at FROM users WHERE id = ?`)
    .get(req.auth!.userId);
  res.json({ user: updated });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }
  const user = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(req.auth!.userId) as any;
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(newPassword), req.auth!.userId);
  res.json({ message: 'Password updated successfully.' });
});

// ---------- ADMIN AUTHENTICATION (4-Step: Username -> Password -> Registered Gmail -> Secret Number / Recovery) ----------
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function normalizeRecoveryCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateAndStoreRecoveryCodes(count = 8): string[] {
  db.prepare(`DELETE FROM admin_recovery_codes`).run();
  const insertStmt = db.prepare(`INSERT INTO admin_recovery_codes (code_hash) VALUES (?)`);
  const plainCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    let raw = '';
    const bytes = crypto.randomBytes(12);
    for (let j = 0; j < 12; j++) {
      raw += RECOVERY_ALPHABET[bytes[j] % RECOVERY_ALPHABET.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    plainCodes.push(formatted);
    insertStmt.run(hashPassword(normalizeRecoveryCode(formatted)));
  }
  return plainCodes;
}

type LoginVerificationMode = 'password_only' | 'password_gmail' | 'brevo_otp' | 'secret_code';

function normalizeLoginVerificationMode(raw?: string | null): LoginVerificationMode {
  if (raw === 'password_only') return 'password_only';
  if (raw === 'password_gmail') return 'password_gmail';
  if (raw === 'secret_code') return 'secret_code';
  if (raw === 'brevo_otp') return 'brevo_otp';
  return 'password_gmail';
}

function maskEmailHint(email: string): string {
  const trimmed = String(email || '').trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return trimmed ? '***' : '';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  return `${local[0]}***${local[local.length - 1]}${domain}`;
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function getAdminVerificationState() {
  const recoveryRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM admin_recovery_codes WHERE used_at IS NULL`)
    .get() as { cnt: number } | undefined;
  const cfgRow = db
    .prepare(
      `SELECT admin_username, login_verification_mode, admin_secret_number_hash, COALESCE(otp_recipient_email, '') AS otp_recipient_email, COALESCE(admin_login_email_masked, '') AS admin_login_email_masked
       FROM admin_config WHERE id = 1`
    )
    .get() as
    | {
        admin_username?: string;
        login_verification_mode?: string;
        admin_secret_number_hash?: string;
        otp_recipient_email?: string;
        admin_login_email_masked?: string;
      }
    | undefined;
  const emailConfig = getEmailConfigStatus();
  const envMode = process.env.ADMIN_LOGIN_MODE?.trim();
  const loginMode = normalizeLoginVerificationMode(cfgRow?.login_verification_mode || envMode);
  const hasSecretCode = Boolean(cfgRow?.admin_secret_number_hash?.trim());
  const effectiveMode: LoginVerificationMode =
    loginMode === 'secret_code' && !hasSecretCode ? 'password_gmail' : loginMode;
  return {
    adminUsername: cfgRow?.admin_username || 'Robiul',
    emailConfig,
    loginMode: effectiveMode,
    authSteps: effectiveMode === 'password_only' ? 2 : effectiveMode === 'password_gmail' ? 3 : 4,
    hasSecretCode,
    unusedRecoveryCodesCount: Number(recoveryRow?.cnt || 0),
    hasEnvRecoveryKey: Boolean(process.env.ADMIN_RECOVERY_KEY?.trim()),
    hasEnvAdminPasscode: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    otpRecipientEmail: cfgRow?.otp_recipient_email?.trim() || '',
    adminLoginEmailMasked: cfgRow?.admin_login_email_masked?.trim() || '',
  };
}

function buildAdminSecuritySummaryPayload() {
  const sec = getAdminVerificationState();
  return {
    adminUsername: sec.adminUsername,
    emailConfig: sec.emailConfig,
    loginMode: sec.loginMode,
    authSteps: sec.authSteps,
    hasSecretCode: sec.hasSecretCode,
    unusedRecoveryCodesCount: sec.unusedRecoveryCodesCount,
    hasEnvRecoveryKey: sec.hasEnvRecoveryKey,
    hasEnvAdminPasscode: sec.hasEnvAdminPasscode,
    otpRecipientEmail: sec.otpRecipientEmail,
    adminLoginEmailMasked: sec.adminLoginEmailMasked,
    telegramConfig: getTelegramConfigSummary(),
  };
}

function verifyAdminPasswordValue(passcode: string, storedHash: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return verifyPassword(passcode, storedHash);
}

app.get('/api/admin/auth/status', (_req, res) => {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const row = db.prepare(`SELECT setup_completed FROM admin_config WHERE id = 1`).get() as
    | { setup_completed: number }
    | undefined;
  const sec = getAdminVerificationState();
  res.json({
    envConfigured: Boolean(envPass),
    needsInitialSetup: !envPass && (!row || row.setup_completed !== 1),
    authSteps: sec.authSteps,
    loginMode: sec.loginMode,
    hasSecretCode: sec.hasSecretCode,
    emailConfigured: sec.emailConfig.configured,
    emailProvider: sec.emailConfig.provider,
    hasRecoveryCodes: sec.unusedRecoveryCodesCount > 0 || sec.hasEnvRecoveryKey,
  });
});

app.post('/api/admin/auth/setup', authLimiter, (req, res) => {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    res.status(403).json({ error: 'Admin passcode is managed via server environment secret.' });
    return;
  }
  const row = db.prepare(`SELECT setup_completed FROM admin_config WHERE id = 1`).get() as
    | { setup_completed: number }
    | undefined;
  if (row && row.setup_completed === 1) {
    res.status(409).json({ error: 'Unauthorized registration blocked: Administrator account already exists.' });
    return;
  }
  const username = sanitizeString(req.body.username || 'Robiul', 60);
  const passcode = typeof req.body.passcode === 'string' ? req.body.passcode : '';
  const gmail = sanitizeString(req.body.gmail, 160).toLowerCase();
  if (username.length < 2 || passcode.length < 6 || !gmail || !gmail.includes('@')) {
    res.status(400).json({ error: 'Admin username (min 2 chars), password (min 6 chars), and valid Gmail are required.' });
    return;
  }
  db.prepare(
    `UPDATE admin_config SET admin_username = ?, admin_password_hash = ?, admin_email_hash = ?, admin_login_email_masked = ?, setup_completed = 1, gmail_v2_migrated = 1, gmail_v4_ronju_migrated = 1, gmail_v5_robiul_migrated = 1, gmail_v6_ronivv290_migrated = 1, otp_paused_v1_migrated = 1, otp_3step_v2_migrated = 1, otp_3step_v3_migrated = 1, updated_at = datetime('now') WHERE id = 1`
  ).run(username, hashPassword(passcode), hashPassword(gmail), maskEmailHint(gmail));
  const recoveryCodes = generateAndStoreRecoveryCodes(8);
  const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
  setAdminSessionCookie(req, res, token);
  res.json({ token, role: 'admin', username, recoveryCodes, expiresInSeconds: ADMIN_SESSION_TTL_SECONDS });
});

const burnedChallengeTokens = new Map<string, number>();
const stepAttemptFailures = new Map<string, number>();

function burnChallengeToken(token: string, expSeconds: number): void {
  const nowMs = Date.now();
  for (const [k, expMs] of burnedChallengeTokens.entries()) {
    if (expMs <= nowMs) burnedChallengeTokens.delete(k);
  }
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  burnedChallengeTokens.set(digest, Math.max(nowMs + 300_000, expSeconds * 1000));
}

function isChallengeTokenBurned(token: string): boolean {
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  return burnedChallengeTokens.has(digest);
}

function recordStepFailureAndCheckBurn(jti: string | undefined, token: string, expSeconds: number): boolean {
  if (!jti) {
    burnChallengeToken(token, expSeconds);
    return true;
  }
  const nextCount = (stepAttemptFailures.get(jti) || 0) + 1;
  stepAttemptFailures.set(jti, nextCount);
  if (nextCount >= 5) {
    stepAttemptFailures.delete(jti);
    burnChallengeToken(token, expSeconds);
    return true;
  }
  return false;
}

// Step 1: Validate Registered Admin Username
app.post('/api/admin/auth/step1-username', authLimiter, (req, res) => {
  const usernameInput = sanitizeString(req.body.username || '', 60);
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const row = db
    .prepare(`SELECT admin_username, setup_completed FROM admin_config WHERE id = 1`)
    .get() as { admin_username: string; setup_completed: number } | undefined;

  if (!envPass && (!row || row.setup_completed !== 1)) {
    res.status(400).json({ error: 'Initial administrator setup is required first.' });
    return;
  }

  const expectedUsername = (row?.admin_username || 'Robiul').trim().toLowerCase();
  if (!usernameInput || usernameInput.toLowerCase() !== expectedUsername) {
    res.status(401).json({ error: 'Incorrect administrator username. Only authorized administrators may sign in.' });
    return;
  }

  const stepToken = signToken(
    {
      userId: 0,
      email: 'admin-step2',
      role: 'admin_step_2',
      jti: crypto.randomBytes(12).toString('hex'),
    },
    1800
  );
  res.json({ stepToken, nextStep: 2, stepExpiresAt: Date.now() + 1800 * 1000 });
});

// Step 2: Validate Admin Password
app.post('/api/admin/auth/step2-password', authLimiter, (req, res) => {
  const stepToken = typeof req.body.stepToken === 'string' ? req.body.stepToken.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const payload = verifyToken(stepToken);
  if (!payload || payload.role !== 'admin_step_2' || isChallengeTokenBurned(stepToken)) {
    res.status(401).json({ restart: true, error: 'Authentication session expired. Please start again.' });
    return;
  }

  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const row = db
    .prepare(`SELECT admin_username, admin_password_hash, setup_completed FROM admin_config WHERE id = 1`)
    .get() as { admin_username: string; admin_password_hash: string; setup_completed: number } | undefined;

  if (!password || (!envPass && !row) || !verifyAdminPasswordValue(password, row?.admin_password_hash || '')) {
    const locked = recordStepFailureAndCheckBurn(payload.jti, stepToken, payload.exp);
    res.status(401).json({
      restart: locked,
      error: locked
        ? 'Too many incorrect password attempts. Please start again.'
        : 'Incorrect administrator password.',
    });
    return;
  }

  burnChallengeToken(stepToken, payload.exp);
  if (payload.jti) stepAttemptFailures.delete(payload.jti);

  const sec = getAdminVerificationState();
  if (sec.loginMode === 'password_only') {
    const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
    setAdminSessionCookie(req, res, token);
    res.json({
      completed: true,
      token,
      role: 'admin',
      username: row?.admin_username || 'Robiul',
      expiresInSeconds: ADMIN_SESSION_TTL_SECONDS,
    });
    return;
  }

  const nextToken = signToken(
    {
      userId: 0,
      email: 'admin-step3',
      role: 'admin_step_3',
      jti: crypto.randomBytes(12).toString('hex'),
    },
    1800
  );
  res.json({ stepToken: nextToken, nextStep: 3, stepExpiresAt: Date.now() + 1800 * 1000 });
});

// Step 3: Match Registered Gmail Address & Send 6-Digit Gmail Verification Code for Step 4
app.post('/api/admin/auth/step3-gmail', authLimiter, async (req, res) => {
  const stepToken = typeof req.body.stepToken === 'string' ? req.body.stepToken.trim() : '';
  const gmailInput = sanitizeString(req.body.gmail, 160).toLowerCase();

  const payload = verifyToken(stepToken);
  if (!payload || payload.role !== 'admin_step_3' || isChallengeTokenBurned(stepToken)) {
    res.status(401).json({ blocked: true, restart: true, error: 'Verification session expired. Please start again.' });
    return;
  }

  burnChallengeToken(stepToken, payload.exp);

  const row = db
    .prepare(`SELECT admin_username, admin_email_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_username: string; admin_email_hash: string } | undefined;

  const rawStep3Input = typeof req.body.gmail === 'string' ? req.body.gmail.trim() : '';
  const envRecoveryKey = (process.env.ADMIN_RECOVERY_KEY || '').trim();
  let matchedEnvRecoveryInStep3 = false;
  if (envRecoveryKey && rawStep3Input) {
    const a = Buffer.from(rawStep3Input);
    const b = Buffer.from(envRecoveryKey);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      matchedEnvRecoveryInStep3 = true;
    }
  }

  if (!matchedEnvRecoveryInStep3) {
    const alreadyBlocked = gmailInput
      ? db.prepare(`SELECT id FROM blocked_gmails WHERE email = ?`).get(gmailInput)
      : undefined;
    if (alreadyBlocked) {
      res.status(403).json({
        blocked: true,
        restart: true,
        error: 'Access Blocked: This Gmail address has been permanently blocked for unauthorized admin access.',
      });
      return;
    }

    if (!row || !gmailInput || !verifyPassword(gmailInput, row.admin_email_hash)) {
      const clientIp =
        req.ip || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || '';
      if (gmailInput && gmailInput.includes('@')) {
        db.prepare(
          `INSERT OR IGNORE INTO blocked_gmails (email, ip_address, attempted_username, reason) VALUES (?, ?, ?, ?)`
        ).run(
          gmailInput,
          clientIp,
          row?.admin_username || 'Robiul',
          'Entered wrong Gmail during admin Step 3 verification'
        );
        db.prepare(`UPDATE users SET status = 'blocked' WHERE email = ? AND role != 'admin'`).run(gmailInput);
      }
      logServerError('/api/admin/auth/step3-gmail', `Blocked unauthorized Gmail attempt: ${gmailInput || '(empty)'}`);
      void sendTelegramAlert(
        'support',
        `Security Alert: Unauthorized admin Gmail attempt blocked (${gmailInput || 'unknown'}, IP: ${clientIp || 'unknown'}).`
      );
      res.status(403).json({
        blocked: true,
        restart: true,
        error: 'Incorrect Gmail address! This Gmail does not match the registered admin account and has been blocked.',
      });
      return;
    }
  }

  if (matchedEnvRecoveryInStep3) {
    const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
    setAdminSessionCookie(req, res, token);
    res.json({
      completed: true,
      token,
      role: 'admin',
      username: row?.admin_username || 'Robiul',
      expiresInSeconds: ADMIN_SESSION_TTL_SECONDS,
    });
    return;
  }

  const sec = getAdminVerificationState();
  if (sec.loginMode === 'password_gmail') {
    const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
    setAdminSessionCookie(req, res, token);
    res.json({
      completed: true,
      token,
      role: 'admin',
      username: row?.admin_username || 'Robiul',
      expiresInSeconds: ADMIN_SESSION_TTL_SECONDS,
    });
    return;
  }

  if (sec.loginMode === 'secret_code') {
    const step4Token = signToken(
      {
        userId: 0,
        email: 'admin-step4',
        role: 'admin_step_4_secret',
        jti: crypto.randomBytes(12).toString('hex'),
      },
      1800
    );
    res.json({
      stepToken: step4Token,
      nextStep: 4,
      stepExpiresAt: Date.now() + 1800 * 1000,
      verificationType: 'secret_code',
      emailConfigured: sec.emailConfig.configured,
      emailSent: false,
      emailProvider: sec.emailConfig.provider,
      hasRecoveryCodes: sec.unusedRecoveryCodesCount > 0 || sec.hasEnvRecoveryKey,
      unusedRecoveryCodesCount: sec.unusedRecoveryCodesCount,
      hasEnvRecoveryKey: sec.hasEnvRecoveryKey,
    });
    return;
  }

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const jti = crypto.randomBytes(12).toString('hex');
  const otpHash = hashChallengeOtp(jti, otpCode);
  const nowSec = Math.floor(Date.now() / 1000);

  let emailSent = false;
  let deliveryError: string | undefined;
  let activeProvider = sec.emailConfig.provider;
  const otpTargetEmail = sec.otpRecipientEmail || gmailInput;
  if (sec.emailConfig.configured) {
    const mailRes = await sendAdminVerificationEmail({
      toEmail: otpTargetEmail,
      otpCode,
      adminUsername: row?.admin_username || 'Robiul',
    });
    emailSent = mailRes.sent;
    activeProvider = mailRes.provider;
    if (!mailRes.sent) {
      deliveryError = mailRes.error;
      logServerError('/api/admin/auth/step3-gmail', `Email OTP delivery error: ${mailRes.error || 'unknown'}`);
    }
  }

  const step4Token = signToken(
    {
      userId: 0,
      email: 'admin-step4',
      role: 'admin_step_4',
      jti,
      otpHash,
      resendCount: 0,
      lastSentAt: emailSent ? nowSec : 0,
    },
    1800
  );

  res.json({
    stepToken: step4Token,
    nextStep: 4,
    stepExpiresAt: Date.now() + 1800 * 1000,
    verificationType: 'gmail_otp',
    emailConfigured: sec.emailConfig.configured,
    emailSent,
    emailProvider: activeProvider,
    otpTargetMasked: maskEmailHint(otpTargetEmail),
    deliveryError,
    hasRecoveryCodes: sec.unusedRecoveryCodesCount > 0 || sec.hasEnvRecoveryKey,
    unusedRecoveryCodesCount: sec.unusedRecoveryCodesCount,
    hasEnvRecoveryKey: sec.hasEnvRecoveryKey,
  });
});

// Step 4A: Verify 6-Digit Gmail Verification Code
app.post('/api/admin/auth/step4-gmail-otp/verify', authLimiter, (req, res) => {
  const stepToken = typeof req.body.stepToken === 'string' ? req.body.stepToken.trim() : '';
  const otp = sanitizeString(req.body.otp, 16).replace(/\D/g, '');

  const payload = verifyToken(stepToken);
  if (!payload || payload.role !== 'admin_step_4' || !payload.otpHash || isChallengeTokenBurned(stepToken)) {
    res.status(401).json({ restart: true, error: 'Gmail verification session expired. Please sign in again.' });
    return;
  }

  if (otp.length !== 6) {
    res.status(400).json({ error: 'Please enter the 6-digit Gmail verification code.' });
    return;
  }

  if (!verifyChallengeOtp(payload.jti, otp, payload.otpHash)) {
    const locked = recordStepFailureAndCheckBurn(payload.jti, stepToken, payload.exp);
    res.status(401).json({
      restart: locked,
      error: locked
        ? 'Too many incorrect verification code attempts. Please start again.'
        : 'Incorrect Gmail verification code. Please check your inbox and try again.',
    });
    return;
  }

  burnChallengeToken(stepToken, payload.exp);
  if (payload.jti) stepAttemptFailures.delete(payload.jti);

  const row = db.prepare(`SELECT admin_username FROM admin_config WHERE id = 1`).get() as
    | { admin_username: string }
    | undefined;
  const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
  setAdminSessionCookie(req, res, token);
  res.json({ token, role: 'admin', username: row?.admin_username || 'Robiul', expiresInSeconds: ADMIN_SESSION_TTL_SECONDS });
});

// Step 4B: Resend 6-Digit Gmail Verification Code (30s cooldown, max 3 resends per login session)
app.post('/api/admin/auth/step4-gmail-otp/resend', authLimiter, async (req, res) => {
  const stepToken = typeof req.body.stepToken === 'string' ? req.body.stepToken.trim() : '';
  const gmailInput = sanitizeString(req.body.gmail, 160).toLowerCase();

  const payload = verifyToken(stepToken);
  if (!payload || payload.role !== 'admin_step_4' || isChallengeTokenBurned(stepToken)) {
    res.status(401).json({ restart: true, error: 'Verification session expired. Please start again.' });
    return;
  }

  const row = db
    .prepare(`SELECT admin_username, admin_email_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_username: string; admin_email_hash: string } | undefined;

  if (!row || !gmailInput || !verifyPassword(gmailInput, row.admin_email_hash)) {
    res.status(403).json({ restart: true, error: 'Registered Gmail mismatch. Please restart login.' });
    return;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const resendCount = Number(payload.resendCount || 0);
  if (resendCount >= 5) {
    res.status(429).json({ error: 'Maximum code resend limit reached for this session. Restart login to try again.' });
    return;
  }
  const lastSentAt = Number(payload.lastSentAt || 0);
  if (lastSentAt > 0) {
    const elapsed = nowSec - lastSentAt;
    if (elapsed < 30) {
      res.status(429).json({ error: `Please wait ${30 - elapsed}s before requesting another code.` });
      return;
    }
  }

  const sec = getAdminVerificationState();
  if (!sec.emailConfig.configured) {
    res.status(400).json({ error: 'Brevo / Gmail verification email service is not configured yet.' });
    return;
  }

  burnChallengeToken(stepToken, payload.exp);
  if (payload.jti) stepAttemptFailures.delete(payload.jti);

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const jti = crypto.randomBytes(12).toString('hex');
  const otpHash = hashChallengeOtp(jti, otpCode);
  const otpTargetEmail = sec.otpRecipientEmail || gmailInput;
  const mailRes = await sendAdminVerificationEmail({
    toEmail: otpTargetEmail,
    otpCode,
    adminUsername: row.admin_username,
  });

  const nextToken = signToken(
    {
      userId: 0,
      email: 'admin-step4',
      role: 'admin_step_4',
      jti,
      otpHash,
      resendCount: mailRes.sent ? resendCount + 1 : resendCount,
      lastSentAt: mailRes.sent ? nowSec : 0,
    },
    1800
  );

  if (!mailRes.sent) {
    logServerError('/api/admin/auth/step4-gmail-otp/resend', mailRes.error || 'Resend failed');
    res.status(502).json({
      stepToken: nextToken,
      stepExpiresAt: Date.now() + 1800 * 1000,
      emailSent: false,
      error: mailRes.error || 'Could not send Gmail verification code.',
    });
    return;
  }

  res.json({
    stepToken: nextToken,
    stepExpiresAt: Date.now() + 1800 * 1000,
    emailSent: true,
    emailProvider: mailRes.provider,
  });
});

// Step 4D: Verify Custom Step-4 Secret Passcode
app.post('/api/admin/auth/step4-secret-code/verify', authLimiter, (req, res) => {
  const stepToken = typeof req.body.stepToken === 'string' ? req.body.stepToken.trim() : '';
  const secretCode = typeof req.body.secretCode === 'string' ? req.body.secretCode.trim() : '';

  const payload = verifyToken(stepToken);
  if (!payload || payload.role !== 'admin_step_4_secret' || isChallengeTokenBurned(stepToken)) {
    res.status(401).json({ restart: true, error: 'Verification session expired. Please sign in again.' });
    return;
  }

  if (secretCode.length < 4) {
    res.status(400).json({ error: 'Please enter your security passcode.' });
    return;
  }

  const row = db
    .prepare(`SELECT admin_username, admin_secret_number_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_username: string; admin_secret_number_hash?: string } | undefined;

  if (!row?.admin_secret_number_hash || !verifyPassword(secretCode, row.admin_secret_number_hash)) {
    const locked = recordStepFailureAndCheckBurn(payload.jti, stepToken, payload.exp);
    res.status(401).json({
      restart: locked,
      error: locked
        ? 'Too many incorrect passcode attempts. Please start again.'
        : 'Incorrect security passcode. Please try again.',
    });
    return;
  }

  burnChallengeToken(stepToken, payload.exp);
  if (payload.jti) stepAttemptFailures.delete(payload.jti);

  const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
  setAdminSessionCookie(req, res, token);
  res.json({ token, role: 'admin', username: row.admin_username || 'Robiul', expiresInSeconds: ADMIN_SESSION_TTL_SECONDS });
});

// Step 4C: Secure Alternative Recovery Method (Single-use Recovery Code or server ADMIN_RECOVERY_KEY)
app.post('/api/admin/auth/step4-recovery', authLimiter, (req, res) => {
  const stepToken = typeof req.body.stepToken === 'string' ? req.body.stepToken.trim() : '';
  const rawCode = typeof req.body.recoveryCode === 'string' ? req.body.recoveryCode.trim() : '';

  const payload = verifyToken(stepToken);
  if (
    !payload ||
    (payload.role !== 'admin_step_4' && payload.role !== 'admin_step_4_secret') ||
    isChallengeTokenBurned(stepToken)
  ) {
    res.status(401).json({ restart: true, error: 'Recovery session expired. Please sign in again.' });
    return;
  }

  if (!rawCode) {
    res.status(400).json({ error: 'Please enter a valid recovery code.' });
    return;
  }

  const envRecoveryKey = process.env.ADMIN_RECOVERY_KEY?.trim();
  let matched = false;
  let matchedCodeId: number | null = null;

  if (envRecoveryKey) {
    const a = Buffer.from(rawCode);
    const b = Buffer.from(envRecoveryKey);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      matched = true;
    }
  }

  if (!matched) {
    const normalized = normalizeRecoveryCode(rawCode);
    const unusedRows = db
      .prepare(`SELECT id, code_hash FROM admin_recovery_codes WHERE used_at IS NULL`)
      .all() as Array<{ id: number; code_hash: string }>;
    for (const r of unusedRows) {
      if (verifyPassword(normalized, r.code_hash)) {
        matched = true;
        matchedCodeId = r.id;
        break;
      }
    }
  }

  if (!matched) {
    const locked = recordStepFailureAndCheckBurn(payload.jti, stepToken, payload.exp);
    res.status(401).json({
      restart: locked,
      error: locked
        ? 'Too many invalid recovery attempts. Please start again.'
        : 'Invalid or already used recovery code.',
    });
    return;
  }

  if (matchedCodeId !== null) {
    db.prepare(`UPDATE admin_recovery_codes SET used_at = datetime('now') WHERE id = ?`).run(matchedCodeId);
  }
  burnChallengeToken(stepToken, payload.exp);
  if (payload.jti) stepAttemptFailures.delete(payload.jti);

  const row = db.prepare(`SELECT admin_username FROM admin_config WHERE id = 1`).get() as
    | { admin_username: string }
    | undefined;
  const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
  setAdminSessionCookie(req, res, token);
  res.json({ token, role: 'admin', username: row?.admin_username || 'Robiul', expiresInSeconds: ADMIN_SESSION_TTL_SECONDS });
});

// Step 4D: One-time Recovery Initialization ONLY when email service is not configured AND 0 recovery codes exist
app.post('/api/admin/auth/step4-bootstrap-recovery', authLimiter, (req, res) => {
  const stepToken = typeof req.body.stepToken === 'string' ? req.body.stepToken.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const payload = verifyToken(stepToken);
  if (!payload || payload.role !== 'admin_step_4' || isChallengeTokenBurned(stepToken)) {
    res.status(401).json({ restart: true, error: 'Session expired. Please start again.' });
    return;
  }

  const sec = getAdminVerificationState();
  if (sec.emailConfig.configured || sec.unusedRecoveryCodesCount > 0 || sec.hasEnvRecoveryKey) {
    res.status(403).json({
      error: 'Gmail verification or recovery codes are already configured. Use those to sign in.',
    });
    return;
  }

  const row = db
    .prepare(`SELECT admin_username, admin_password_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_username: string; admin_password_hash: string } | undefined;

  if (!password || !row || !verifyAdminPasswordValue(password, row.admin_password_hash)) {
    const locked = recordStepFailureAndCheckBurn(payload.jti, stepToken, payload.exp);
    res.status(401).json({
      restart: locked,
      error: 'Administrator password confirmation is incorrect.',
    });
    return;
  }

  burnChallengeToken(stepToken, payload.exp);
  const recoveryCodes = generateAndStoreRecoveryCodes(8);
  const token = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
  setAdminSessionCookie(req, res, token);
  res.json({
    token,
    role: 'admin',
    username: row.admin_username,
    recoveryCodes,
    expiresInSeconds: ADMIN_SESSION_TTL_SECONDS,
  });
});

app.get('/api/admin/auth/session', (req: AuthenticatedRequest, res) => {
  if (!req.auth || req.auth.role !== 'admin' || !req.rawToken) {
    res.json({ authenticated: false });
    return;
  }
  const row = db.prepare(`SELECT admin_username FROM admin_config WHERE id = 1`).get() as
    | { admin_username: string }
    | undefined;
  res.json({
    authenticated: true,
    token: req.rawToken,
    username: row?.admin_username || 'Robiul',
    expiresAt: req.auth.exp * 1000,
  });
});

app.post('/api/admin/auth/logout', (req: AuthenticatedRequest, res) => {
  if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
    res.status(403).json({ error: 'Cross-origin mutation blocked' });
    return;
  }
  if (req.rawToken) {
    revokeToken(req.rawToken, req.auth?.exp);
  }
  clearAdminSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/admin/auth/security-summary', requireAdmin, (_req, res) => {
  res.json(buildAdminSecuritySummaryPayload());
});

app.put('/api/admin/auth/verification-mode', requireAdmin, async (req, res) => {
  const currentPasscode = typeof req.body.currentPasscode === 'string' ? req.body.currentPasscode : '';
  const requestedMode = typeof req.body.loginMode === 'string' ? req.body.loginMode.trim() : '';
  const secretCode = typeof req.body.secretCode === 'string' ? req.body.secretCode.trim() : '';

  const row = db
    .prepare(`SELECT admin_password_hash, admin_secret_number_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_password_hash: string; admin_secret_number_hash?: string } | undefined;

  if (!row || !verifyAdminPasswordValue(currentPasscode, row.admin_password_hash)) {
    res.status(401).json({ error: 'Current administrator password is incorrect.' });
    return;
  }

  if (
    requestedMode !== 'password_only' &&
    requestedMode !== 'password_gmail' &&
    requestedMode !== 'brevo_otp' &&
    requestedMode !== 'secret_code'
  ) {
    res.status(400).json({ error: 'Invalid login verification mode.' });
    return;
  }

  if (requestedMode === 'brevo_otp' && !getEmailConfigStatus().configured) {
    res.status(400).json({ error: 'Please save your Brevo API Key and Verified Sender Gmail first before enabling Gmail OTP.' });
    return;
  }

  let nextSecretHash = row.admin_secret_number_hash || '';
  if (secretCode) {
    if (secretCode.length < 4) {
      res.status(400).json({ error: 'Secret Passcode must be at least 4 characters.' });
      return;
    }
    nextSecretHash = hashPassword(secretCode);
  }

  if (requestedMode === 'secret_code' && !nextSecretHash) {
    res.status(400).json({ error: 'Please enter a Step 4 Secret Passcode (at least 4 characters).' });
    return;
  }

  db.prepare(
    `UPDATE admin_config
     SET login_verification_mode = ?,
         admin_secret_number_hash = ?,
         otp_paused_v1_migrated = 1,
         otp_3step_v2_migrated = 1,
         otp_3step_v3_migrated = 1,
         updated_at = datetime('now')
     WHERE id = 1`
  ).run(requestedMode, nextSecretHash);
  checkpointDatabase('PASSIVE');
  const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);

  const securitySummary = buildAdminSecuritySummaryPayload();
  res.json({
    success: true,
    cloudSynced,
    loginMode: securitySummary.loginMode,
    authSteps: securitySummary.authSteps,
    hasSecretCode: securitySummary.hasSecretCode,
    securitySummary,
  });
});

app.put('/api/admin/auth/brevo-config', requireAdmin, async (req, res) => {
  const currentPasscode = typeof req.body.currentPasscode === 'string' ? req.body.currentPasscode : '';
  const brevoApiKey = typeof req.body.brevoApiKey === 'string' ? req.body.brevoApiKey.trim() : '';
  const brevoFrom = sanitizeString(req.body.brevoFrom, 160).toLowerCase();

  const row = db
    .prepare(`SELECT admin_password_hash, admin_email_hash, brevo_api_key_enc FROM admin_config WHERE id = 1`)
    .get() as { admin_password_hash: string; admin_email_hash: string; brevo_api_key_enc?: string } | undefined;

  if (!row || !verifyAdminPasswordValue(currentPasscode, row.admin_password_hash)) {
    res.status(401).json({ error: 'Current administrator password is incorrect.' });
    return;
  }

  if (!brevoFrom || !isValidEmailAddress(brevoFrom)) {
    res.status(400).json({ error: 'Please enter the verified sender Gmail/email from your Brevo account.' });
    return;
  }

  const rawOtpRecipient = typeof req.body.otpRecipientEmail === 'string'
    ? sanitizeString(req.body.otpRecipientEmail, 160).toLowerCase()
    : undefined;
  if (rawOtpRecipient !== undefined && rawOtpRecipient !== '' && !isValidEmailAddress(rawOtpRecipient)) {
    res.status(400).json({ error: 'Please enter a valid OTP receiving Gmail address.' });
    return;
  }

  const finalKeyEnc = brevoApiKey
    ? encryptSmtpSecret(brevoApiKey, row.admin_email_hash)
    : row.brevo_api_key_enc || '';

  if (!finalKeyEnc) {
    res.status(400).json({ error: 'Please enter your Brevo API Key (starts with xkeysib-).' });
    return;
  }

  if (rawOtpRecipient !== undefined) {
    db.prepare(
      `UPDATE admin_config SET brevo_api_key_enc = ?, brevo_from = ?, otp_recipient_email = ?, updated_at = datetime('now') WHERE id = 1`
    ).run(finalKeyEnc, brevoFrom, rawOtpRecipient);
    if (rawOtpRecipient) {
      db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = ?`).run(rawOtpRecipient);
    }
  } else {
    db.prepare(
      `UPDATE admin_config SET brevo_api_key_enc = ?, brevo_from = ?, updated_at = datetime('now') WHERE id = 1`
    ).run(finalKeyEnc, brevoFrom);
  }
  checkpointDatabase('PASSIVE');
  const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);

  const securitySummary = buildAdminSecuritySummaryPayload();
  res.json({ success: true, cloudSynced, emailConfig: securitySummary.emailConfig, securitySummary });
});

app.put('/api/admin/auth/email-config', requireAdmin, async (req, res) => {
  const currentPasscode = typeof req.body.currentPasscode === 'string' ? req.body.currentPasscode : '';
  const smtpHost = sanitizeString(req.body.smtpHost || 'smtp.gmail.com', 120) || 'smtp.gmail.com';
  const smtpPort = Number(req.body.smtpPort || 465);
  const smtpUser = sanitizeString(req.body.smtpUser, 160).toLowerCase();
  const smtpPass = typeof req.body.smtpPass === 'string' ? req.body.smtpPass.trim() : '';
  const smtpFrom = sanitizeString(req.body.smtpFrom, 180);

  const row = db
    .prepare(`SELECT admin_password_hash, admin_email_hash, smtp_pass_enc FROM admin_config WHERE id = 1`)
    .get() as { admin_password_hash: string; admin_email_hash: string; smtp_pass_enc?: string } | undefined;

  if (!row || !verifyAdminPasswordValue(currentPasscode, row.admin_password_hash)) {
    res.status(401).json({ error: 'Current administrator password is incorrect.' });
    return;
  }

  if (!smtpUser || !isValidEmailAddress(smtpUser)) {
    res.status(400).json({ error: 'Please enter a valid sender Gmail / email address.' });
    return;
  }

  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    res.status(400).json({ error: 'Invalid SMTP port.' });
    return;
  }

  const finalPassEnc = smtpPass
    ? encryptSmtpSecret(smtpPass.replace(/\s+/g, ''), row.admin_email_hash)
    : row.smtp_pass_enc || '';

  if (!finalPassEnc) {
    res.status(400).json({ error: 'Please enter your Gmail App Password (16 characters).' });
    return;
  }

  db.prepare(
    `UPDATE admin_config SET smtp_host = ?, smtp_port = ?, smtp_user = ?, smtp_pass_enc = ?, smtp_from = ?, updated_at = datetime('now') WHERE id = 1`
  ).run(smtpHost, smtpPort, smtpUser, finalPassEnc, smtpFrom);
  checkpointDatabase('PASSIVE');
  const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);

  const securitySummary = buildAdminSecuritySummaryPayload();
  res.json({ success: true, cloudSynced, emailConfig: securitySummary.emailConfig, securitySummary });
});

app.put('/api/admin/auth/otp-recipient', requireAdmin, async (req, res) => {
  const currentPasscode = typeof req.body.currentPasscode === 'string' ? req.body.currentPasscode : '';
  const otpRecipientEmail = sanitizeString(req.body.otpRecipientEmail, 160).toLowerCase();

  const row = db
    .prepare(`SELECT admin_password_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_password_hash: string } | undefined;

  if (!row || !verifyAdminPasswordValue(currentPasscode, row.admin_password_hash)) {
    res.status(401).json({ error: 'Current administrator password is incorrect.' });
    return;
  }

  if (otpRecipientEmail && !isValidEmailAddress(otpRecipientEmail)) {
    res.status(400).json({ error: 'Please enter a valid OTP receiving Gmail address (or leave blank to use login Gmail).' });
    return;
  }

  db.prepare(
    `UPDATE admin_config SET otp_recipient_email = ?, updated_at = datetime('now') WHERE id = 1`
  ).run(otpRecipientEmail);
  if (otpRecipientEmail) {
    db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = ?`).run(otpRecipientEmail);
  }
  checkpointDatabase('PASSIVE');
  const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);

  const securitySummary = buildAdminSecuritySummaryPayload();
  res.json({ success: true, cloudSynced, otpRecipientEmail, securitySummary });
});

app.post('/api/admin/auth/email-config/test', requireAdmin, async (req, res) => {
  const testEmail = sanitizeString(req.body.testEmail, 160).toLowerCase();
  if (!testEmail || !testEmail.includes('@')) {
    res.status(400).json({ error: 'Please enter a valid Gmail address to send a test email.' });
    return;
  }
  const row = db.prepare(`SELECT admin_username FROM admin_config WHERE id = 1`).get() as
    | { admin_username: string }
    | undefined;
  const result = await sendAdminVerificationEmail({
    toEmail: testEmail,
    otpCode: String(crypto.randomInt(100000, 1000000)),
    adminUsername: row?.admin_username || 'Admin',
    isTest: true,
  });
  if (!result.sent) {
    res.status(400).json({ error: result.error || 'Test email delivery failed.' });
    return;
  }
  res.json({ success: true, provider: result.provider });
});

app.post('/api/admin/auth/recovery-codes/regenerate', requireAdmin, async (req, res) => {
  const currentPasscode = typeof req.body.currentPasscode === 'string' ? req.body.currentPasscode : '';
  const row = db
    .prepare(`SELECT admin_password_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_password_hash: string } | undefined;

  if (!row || !verifyAdminPasswordValue(currentPasscode, row.admin_password_hash)) {
    res.status(401).json({ error: 'Current administrator password is incorrect.' });
    return;
  }

  const recoveryCodes = generateAndStoreRecoveryCodes(8);
  checkpointDatabase('PASSIVE');
  await syncDatabaseToCloudNow(db, DB_PATH);
  res.json({ recoveryCodes });
});

app.get('/api/admin/auth/me', requireAdmin, (_req, res) => {
  const row = db.prepare(`SELECT admin_username FROM admin_config WHERE id = 1`).get() as
    | { admin_username: string }
    | undefined;
  res.json({ username: row?.admin_username || '' });
});

app.put('/api/admin/auth/credentials', requireAdmin, async (req, res) => {
  const newUsername = sanitizeString(req.body.newUsername || req.body.username, 60);
  const currentPasscode = typeof req.body.currentPasscode === 'string' ? req.body.currentPasscode : '';
  const newPassword = typeof req.body.newPasscode === 'string'
    ? req.body.newPasscode
    : typeof req.body.newPassword === 'string'
    ? req.body.newPassword
    : '';
  const newGmail = sanitizeString(req.body.newGmail, 160).toLowerCase();
  const hasOtpRecipientField = Object.prototype.hasOwnProperty.call(req.body || {}, 'otpRecipientEmail') && req.body.updateOtpRecipient === true;
  const otpRecipientEmail = hasOtpRecipientField
    ? sanitizeString(req.body.otpRecipientEmail, 160).toLowerCase()
    : '';

  const row = db
    .prepare(
      `SELECT admin_username, admin_password_hash, admin_email_hash, COALESCE(admin_login_email_masked, '') AS admin_login_email_masked, COALESCE(otp_recipient_email, '') AS otp_recipient_email, brevo_api_key_enc, smtp_pass_enc, COALESCE(telegram_bot_token_enc, '') AS telegram_bot_token_enc FROM admin_config WHERE id = 1`
    )
    .get() as
    | {
        admin_username: string;
        admin_password_hash: string;
        admin_email_hash: string;
        admin_login_email_masked?: string;
        otp_recipient_email?: string;
        brevo_api_key_enc?: string;
        smtp_pass_enc?: string;
      }
    | undefined;

  if (!row || !verifyAdminPasswordValue(currentPasscode, row.admin_password_hash)) {
    res.status(401).json({ error: 'Current admin password is incorrect.' });
    return;
  }
  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }
  if (newGmail && !isValidEmailAddress(newGmail)) {
    res.status(400).json({ error: 'Please enter a valid Gmail address.' });
    return;
  }
  if (hasOtpRecipientField && otpRecipientEmail && !isValidEmailAddress(otpRecipientEmail)) {
    res.status(400).json({ error: 'Please enter a valid OTP receiving Gmail address.' });
    return;
  }

  const finalUsername = newUsername || row.admin_username;
  const finalPassHash = newPassword ? hashPassword(newPassword) : row.admin_password_hash;
  const finalEmailHash = newGmail ? hashPassword(newGmail) : row.admin_email_hash;
  const finalMaskedEmail = newGmail ? maskEmailHint(newGmail) : (row.admin_login_email_masked || '');
  const finalOtpRecipient = hasOtpRecipientField ? otpRecipientEmail : (row.otp_recipient_email || '');

  let nextBrevoKeyEnc = row.brevo_api_key_enc || '';
  let nextSmtpPassEnc = row.smtp_pass_enc || '';
  let nextTelegramTokenEnc = (row as any).telegram_bot_token_enc || '';
  if (finalEmailHash !== row.admin_email_hash) {
    if (nextBrevoKeyEnc) {
      const plainBrevo = decryptSmtpSecret(nextBrevoKeyEnc, row.admin_email_hash);
      if (plainBrevo) nextBrevoKeyEnc = encryptSmtpSecret(plainBrevo, finalEmailHash);
    }
    if (nextSmtpPassEnc) {
      const plainSmtp = decryptSmtpSecret(nextSmtpPassEnc, row.admin_email_hash);
      if (plainSmtp) nextSmtpPassEnc = encryptSmtpSecret(plainSmtp, finalEmailHash);
    }
    if (nextTelegramTokenEnc) {
      const plainTg = decryptSmtpSecret(nextTelegramTokenEnc, row.admin_email_hash);
      if (plainTg) nextTelegramTokenEnc = encryptSmtpSecret(plainTg, finalEmailHash);
    }
  }

  db.prepare(
    `UPDATE admin_config
     SET admin_username = ?,
         admin_password_hash = ?,
         admin_email_hash = ?,
         admin_login_email_masked = ?,
         otp_recipient_email = ?,
         brevo_api_key_enc = ?,
         smtp_pass_enc = ?,
         telegram_bot_token_enc = ?,
         gmail_v2_migrated = 1,
         gmail_v4_ronju_migrated = 1,
         gmail_v5_robiul_migrated = 1,
         gmail_v6_ronivv290_migrated = 1,
         otp_paused_v1_migrated = 1,
         otp_3step_v2_migrated = 1,
         otp_3step_v3_migrated = 1,
         updated_at = datetime('now')
     WHERE id = 1`
  ).run(finalUsername, finalPassHash, finalEmailHash, finalMaskedEmail, finalOtpRecipient, nextBrevoKeyEnc, nextSmtpPassEnc, nextTelegramTokenEnc);

  // Never let the owner's newly saved login or OTP Gmail remain blocked
  if (newGmail) {
    db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = ?`).run(newGmail);
  }
  if (finalOtpRecipient) {
    db.prepare(`DELETE FROM blocked_gmails WHERE lower(email) = ?`).run(finalOtpRecipient);
  }

  checkpointDatabase('PASSIVE');
  const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);
  invalidateStoreCache();

  // Refresh admin session cookie & token so the updated session continues seamlessly
  const freshToken = signToken({ userId: 0, email: 'admin@shopnexa.global', role: 'admin' }, ADMIN_SESSION_TTL_SECONDS);
  setAdminSessionCookie(req, res, freshToken);
  const securitySummary = buildAdminSecuritySummaryPayload();

  res.json({
    success: true,
    cloudSynced,
    token: freshToken,
    username: finalUsername,
    envPasscodeActive: securitySummary.hasEnvAdminPasscode,
    securitySummary,
  });
});

// ---------- CUSTOMER ADDRESSES ----------
app.get('/api/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`)
    .all(req.auth!.userId) as any[];
  res.json(rows.map((r) => ({ ...r, is_default: r.is_default === 1 })));
});

app.post('/api/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const validUserId = resolveValidUserId(req);
  if (!validUserId) {
    res.status(401).json({ error: 'Customer account required to save address.' });
    return;
  }
  const b = req.body || {};
  const fullName = sanitizeString(b.full_name, 500);
  const mobile = sanitizeString(b.mobile, 100);
  const country = sanitizeString(b.country || 'Bangladesh', 200);
  if (!fullName || !mobile) {
    res.status(400).json({ error: 'Full name and mobile number are required.' });
    return;
  }
  if (b.is_default) {
    db.prepare(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`).run(validUserId);
  }
  const result = db
    .prepare(
      `INSERT INTO addresses (
        user_id, label, is_default, full_name, mobile, alt_phone, email, country,
        division, district, upazila, thana, post_office, union_name, municipality, city, village, area,
        road_number, house_number, apartment_number, floor_number, state_province, street_address,
        postal_code, landmark, instructions
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      validUserId,
      sanitizeString(b.label || 'Home', 200),
      b.is_default ? 1 : 0,
      fullName,
      mobile,
      sanitizeString(b.alt_phone, 100),
      sanitizeString(b.email, 320),
      country,
      sanitizeString(b.division, 500),
      sanitizeString(b.district, 2000),
      sanitizeString(b.upazila, 2000),
      sanitizeString(b.thana, 2000),
      sanitizeString(b.post_office, 2000),
      sanitizeString(b.union_name, 2000),
      sanitizeString(b.municipality, 2000),
      sanitizeString(b.city, 2000),
      sanitizeString(b.village, 2000),
      sanitizeString(b.area, 2000),
      sanitizeString(b.road_number, 1000),
      sanitizeString(b.house_number, 1000),
      sanitizeString(b.apartment_number, 1000),
      sanitizeString(b.floor_number, 500),
      sanitizeString(b.state_province, 1000),
      sanitizeString(b.street_address, 5000),
      sanitizeString(b.postal_code, 200),
      sanitizeString(b.landmark, 2000),
      sanitizeString(b.instructions, 5000)
    );
  const created = db.prepare(`SELECT * FROM addresses WHERE id = ?`).get(result.lastInsertRowid) as any;
  res.status(201).json({ ...created, is_default: created.is_default === 1 });
});

app.put('/api/addresses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT id FROM addresses WHERE id = ? AND user_id = ?`).get(id, req.auth!.userId);
  if (!existing) {
    res.status(404).json({ error: 'Address not found' });
    return;
  }
  const b = req.body || {};
  if (b.is_default) {
    db.prepare(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`).run(req.auth!.userId);
  }
  db.prepare(
    `UPDATE addresses SET
      label = ?, is_default = ?, full_name = ?, mobile = ?, alt_phone = ?, email = ?, country = ?,
      division = ?, district = ?, upazila = ?, thana = ?, post_office = ?, union_name = ?, municipality = ?, city = ?,
      village = ?, area = ?, road_number = ?, house_number = ?, apartment_number = ?, floor_number = ?,
      state_province = ?, street_address = ?, postal_code = ?, landmark = ?, instructions = ?
    WHERE id = ? AND user_id = ?`
  ).run(
    sanitizeString(b.label || 'Home', 200),
    b.is_default ? 1 : 0,
    sanitizeString(b.full_name, 500),
    sanitizeString(b.mobile, 100),
    sanitizeString(b.alt_phone, 100),
    sanitizeString(b.email, 320),
    sanitizeString(b.country || 'Bangladesh', 200),
    sanitizeString(b.division, 500),
    sanitizeString(b.district, 2000),
    sanitizeString(b.upazila, 2000),
    sanitizeString(b.thana, 2000),
    sanitizeString(b.post_office, 2000),
    sanitizeString(b.union_name, 2000),
    sanitizeString(b.municipality, 2000),
    sanitizeString(b.city, 2000),
    sanitizeString(b.village, 2000),
    sanitizeString(b.area, 2000),
    sanitizeString(b.road_number, 1000),
    sanitizeString(b.house_number, 1000),
    sanitizeString(b.apartment_number, 1000),
    sanitizeString(b.floor_number, 500),
    sanitizeString(b.state_province, 1000),
    sanitizeString(b.street_address, 5000),
    sanitizeString(b.postal_code, 200),
    sanitizeString(b.landmark, 2000),
    sanitizeString(b.instructions, 5000),
    id,
    req.auth!.userId
  );
  const updated = db.prepare(`SELECT * FROM addresses WHERE id = ?`).get(id) as any;
  res.json({ ...updated, is_default: updated.is_default === 1 });
});

app.delete('/api/addresses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare(`DELETE FROM addresses WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.auth!.userId);
  res.json({ success: true });
});

// ---------- WISHLIST ----------
app.get('/api/wishlist', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db.prepare(`SELECT product_id FROM wishlist_items WHERE user_id = ?`).all(req.auth!.userId) as Array<{
    product_id: number;
  }>;
  res.json(rows.map((r) => r.product_id));
});

app.post('/api/wishlist/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
  const validUserId = resolveValidUserId(req);
  if (!validUserId) {
    res.status(401).json({ error: 'Customer account required.' });
    return;
  }
  const productId = Number(req.body.productId);
  const existing = db
    .prepare(`SELECT id FROM wishlist_items WHERE user_id = ? AND product_id = ?`)
    .get(validUserId, productId);
  if (existing) {
    db.prepare(`DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?`).run(validUserId, productId);
    res.json({ wishlisted: false });
  } else {
    db.prepare(`INSERT INTO wishlist_items (user_id, product_id) VALUES (?, ?)`).run(validUserId, productId);
    res.json({ wishlisted: true });
  }
});

// ---------- CART PERSISTENCE (DB-backed for signed-in customers) ----------
app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  const validUserId = resolveValidUserId(req);
  if (!validUserId) {
    res.json([]);
    return;
  }
  const rows = db.prepare(`SELECT * FROM cart_items WHERE user_id = ?`).all(validUserId) as any[];
  res.json(rows);
});

app.post('/api/cart/sync', requireAuth, (req: AuthenticatedRequest, res) => {
  const validUserId = resolveValidUserId(req);
  if (!validUserId) {
    res.json({ success: true });
    return;
  }
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM cart_items WHERE user_id = ?`).run(validUserId);
    const ins = db.prepare(
      `INSERT INTO cart_items (user_id, product_id, color_id, size_id, variation_id, quantity) VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const item of items) {
      if (item.product_id && item.quantity > 0) {
        ins.run(
          validUserId,
          Number(item.product_id),
          item.color_id ? Number(item.color_id) : null,
          item.size_id ? Number(item.size_id) : null,
          item.variation_id ? Number(item.variation_id) : null,
          Math.max(1, Number(item.quantity))
        );
      }
    }
  });
  tx();
  res.json({ success: true });
});

// ---------- AFFILIATE CLICK TRACKING & DIRECT REDIRECT (Public Storefront) ----------
app.post('/api/affiliate/track', (req: AuthenticatedRequest, res) => {
  const productId = Number(req.body?.product_id);
  const product = getProductById(productId);
  if (!product || product.product_type !== 'affiliate' || !product.affiliate_url) {
    res.status(404).json({ error: 'Trusted partner product or URL not found' });
    return;
  }
  const cleanUrl = product.affiliate_url.trim();
  if (!isValidSafeUrl(cleanUrl) || !/^https?:\/\//i.test(cleanUrl)) {
    res.status(400).json({ error: 'Invalid trusted partner URL' });
    return;
  }

  db.prepare(
    `INSERT INTO affiliate_clicks (product_id, user_id, selected_color, selected_size, selected_model, destination_url, referrer)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    product.id,
    resolveValidUserId(req),
    sanitizeString(req.body?.selected_color, 80),
    sanitizeString(req.body?.selected_size, 80),
    sanitizeString(req.body?.selected_model, 120),
    cleanUrl,
    sanitizeString(req.headers.referer || '', 240)
  );

  res.json({ redirectUrl: cleanUrl });
});

app.get('/api/affiliate/go/:id', (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const product = getProductById(productId);
  if (!product || product.product_type !== 'affiliate' || !product.affiliate_url) {
    res.status(404).send('Trusted partner product or URL not found');
    return;
  }
  const cleanUrl = product.affiliate_url.trim();
  if (!isValidSafeUrl(cleanUrl) || !/^https?:\/\//i.test(cleanUrl)) {
    res.status(400).send('Invalid trusted partner URL');
    return;
  }

  db.prepare(
    `INSERT INTO affiliate_clicks (product_id, user_id, selected_color, selected_size, selected_model, destination_url, referrer)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    product.id,
    resolveValidUserId(req),
    sanitizeString(req.query.color, 80),
    sanitizeString(req.query.size, 80),
    sanitizeString(req.query.model, 120),
    cleanUrl,
    sanitizeString(req.headers.referer || '', 240)
  );

  res.redirect(302, cleanUrl);
});

function isCouponExpired(expiresAt: string | null | undefined): boolean {
  const raw = String(expiresAt || '').trim();
  if (!raw) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const endOfDay = Date.parse(`${raw}T23:59:59.999Z`);
    return Number.isFinite(endOfDay) && endOfDay < Date.now();
  }
  const ts = Date.parse(raw);
  return Number.isFinite(ts) && ts < Date.now();
}

// ---------- COUPONS & SHIPPING CALCULATION ----------
app.post('/api/coupons/validate', (req, res) => {
  const code = sanitizeString(req.body.code, 40).toUpperCase();
  const subtotal = Number(req.body.subtotal || 0);
  const coupon = db.prepare(`SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1`).get(code) as any;
  if (!coupon) {
    res.status(404).json({ error: 'Coupon code is invalid or inactive.' });
    return;
  }
  if (isCouponExpired(coupon.expires_at)) {
    res.status(400).json({ error: 'This coupon has expired.' });
    return;
  }
  if (coupon.used_count >= coupon.max_uses) {
    res.status(400).json({ error: 'Coupon usage limit reached.' });
    return;
  }
  if (subtotal < coupon.min_order_value) {
    res.status(400).json({ error: `Minimum order value of $${coupon.min_order_value} required.` });
    return;
  }
  const discount =
    coupon.discount_type === 'percentage'
      ? Number(((subtotal * coupon.discount_value) / 100).toFixed(2))
      : Math.min(subtotal, coupon.discount_value);
  res.json({
    valid: true,
    code: coupon.code,
    discount_type: coupon.discount_type,
    discount_value: coupon.discount_value,
    discount_amount: discount,
    campaign_name: coupon.campaign_name,
  });
});

const COUNTRY_ALIAS_MAP: Record<string, string> = {
  'বাংলাদেশ': 'Bangladesh',
  'যুক্তরাষ্ট্র': 'United States',
  'যুক্তরাজ্য': 'United Kingdom',
  'সংযুক্ত আরব আমিরাত': 'United Arab Emirates',
  'সৌদি আরব': 'Saudi Arabia',
  'মালয়েশিয়া': 'Malaysia',
  'সিঙ্গাপুর': 'Singapore',
  'ভারত': 'India',
  'কানাডা': 'Canada',
  'অস্ট্রেলিয়া': 'Australia',
  'জার্মানি': 'Germany',
  'ফ্রান্স': 'France',
};

const BD_DISTRICT_BN_TO_EN: Record<string, string> = {
  'ঢাকা': 'dhaka',
  'ফরিদপুর': 'faridpur',
  'গাজীপুর': 'gazipur',
  'গোপালগঞ্জ': 'gopalganj',
  'কিশোরগঞ্জ': 'kishoreganj',
  'মাদারীপুর': 'madaripur',
  'মানিকগঞ্জ': 'manikganj',
  'মুন্সিগঞ্জ': 'munshiganj',
  'নারায়ণগঞ্জ': 'narayanganj',
  'নরসিংদী': 'narsingdi',
  'রাজবাড়ী': 'rajbari',
  'শরীয়তপুর': 'shariatpur',
  'টাঙ্গাইল': 'tangail',
  'চট্টগ্রাম': 'chattogram',
  'বান্দরবান': 'bandarban',
  'ব্রাহ্মণবাড়িয়া': 'brahmanbaria',
  'চাঁদপুর': 'chandpur',
  'কুমিল্লা': 'comilla',
  'কক্সবাজার': "cox's bazar",
  'ফেনী': 'feni',
  'খাগড়াছড়ি': 'khagrachhari',
  'লক্ষ্মীপুর': 'lakshmipur',
  'নোয়াখালী': 'noakhali',
  'রাঙ্গামাটি': 'rangamati',
  'রাজশাহী': 'rajshahi',
  'বগুড়া': 'bogura',
  'চাঁপাইনবাবগঞ্জ': 'chapainawabganj',
  'জয়পুরহাট': 'joypurhat',
  'নওগাঁ': 'naogaon',
  'নাটোর': 'natore',
  'পাবনা': 'pabna',
  'সিরাজগঞ্জ': 'sirajganj',
  'খুলনা': 'khulna',
  'বাগেরহাট': 'bagerhat',
  'চুয়াডাঙ্গা': 'chuadanga',
  'যশোর': 'jashore',
  'ঝিনাইদহ': 'jhenaidah',
  'কুষ্টিয়া': 'kushtia',
  'মাগুরা': 'magura',
  'মেহেরপুর': 'meherpur',
  'নড়াইল': 'narail',
  'সাতক্ষীরা': 'satkhira',
  'বরিশাল': 'barishal',
  'বরগুনা': 'barguna',
  'ভোলা': 'bhola',
  'ঝালকাঠি': 'jhalokati',
  'পটুয়াখালী': 'patuakhali',
  'পিরোজপুর': 'pirojpur',
  'সিলেট': 'sylhet',
  'হবিগঞ্জ': 'habiganj',
  'মৌলভীবাজার': 'moulvibazar',
  'সুনামগঞ্জ': 'sunamganj',
  'রংপুর': 'rangpur',
  'দিনাজপুর': 'dinajpur',
  'গাইবান্ধা': 'gaibandha',
  'কুড়িগ্রাম': 'kurigram',
  'লালমনিরহাট': 'lalmonirhat',
  'নীলফামারী': 'nilphamari',
  'পঞ্চগড়': 'panchagarh',
  'ঠাকুরগাঁও': 'thakurgaon',
  'ময়মনসিংহ': 'mymensingh',
  'জামালপুর': 'jamalpur',
  'নেত্রকোণা': 'netrokona',
  'শেরপুর': 'sherpur',
};

function normalizeCountryName(raw: unknown): string {
  const clean = sanitizeString(raw || 'Bangladesh', 200) || 'Bangladesh';
  return COUNTRY_ALIAS_MAP[clean] || clean;
}

function normalizeDistrictName(raw: unknown): string {
  const clean = sanitizeString(raw, 2000);
  if (!clean) return '';
  return (BD_DISTRICT_BN_TO_EN[clean] || clean).toLowerCase();
}

function findMatchingShippingZone(
  zones: any[],
  country: string,
  normalizedDistrict: string,
  rawArea?: unknown
): any | undefined {
  const countryLower = country.toLowerCase();
  const areaLower = sanitizeString(rawArea, 100).toLowerCase();
  return (
    (areaLower &&
      zones.find(
        (z) =>
          z.country.toLowerCase() === countryLower &&
          z.district.toLowerCase() === normalizedDistrict &&
          String(z.area || '').trim().toLowerCase() === areaLower
      )) ||
    zones.find(
      (z) =>
        z.country.toLowerCase() === countryLower &&
        z.district.toLowerCase() === normalizedDistrict &&
        !String(z.area || '').trim()
    ) ||
    zones.find(
      (z) =>
        z.country.toLowerCase() === countryLower &&
        z.district.toLowerCase() === normalizedDistrict
    ) ||
    zones.find((z) => {
      if (z.country.toLowerCase() !== countryLower) return false;
      const dist = String(z.district || '').trim().toLowerCase();
      return !dist || dist === 'all' || dist === 'all districts' || dist === 'nationwide' || dist === 'any' || dist === '*';
    }) ||
    zones.find((z) => z.country.toLowerCase() === countryLower) ||
    zones.find((z) => z.country.toLowerCase() === 'international') ||
    zones[0]
  );
}

function calculateOrderShippingUsd(
  zones: any[],
  country: string,
  normalizedDistrict: string,
  area: unknown,
  subtotalUsd: number,
  cartProducts: Array<{ shipping_cost?: number; currency?: string }>
): { shippingCharge: number; estimatedDelivery: string; zoneName: string; freeShippingThreshold: number } {
  const matched = findMatchingShippingZone(zones, country, normalizedDistrict, area);
  const freeThreshold = matched ? Number(matched.free_shipping_threshold || 0) : 0;
  const zoneCharge = matched
    ? freeThreshold > 0 && subtotalUsd >= freeThreshold
      ? 0
      : Number(matched.base_fee || 0)
    : 0;
  const estimatedDelivery = matched?.estimated_days || '3–7 Business Days';
  const zoneName = matched?.name || 'Standard';

  let maxProductOverrideUsd = 0;
  for (const prod of cartProducts) {
    const rawOverride = Number(prod.shipping_cost || 0);
    if (rawOverride > 0) {
      const converted = convertCurrencyServer(rawOverride, prod.currency || 'USD', 'USD');
      if (converted > maxProductOverrideUsd) {
        maxProductOverrideUsd = converted;
      }
    }
  }

  let shippingCharge = zoneCharge;
  if (maxProductOverrideUsd > 0) {
    const overrideRounded = Number(maxProductOverrideUsd.toFixed(2));
    if (freeThreshold > 0 && subtotalUsd >= freeThreshold) {
      shippingCharge = 0;
    } else if (country.toLowerCase() === 'bangladesh' || !matched) {
      shippingCharge = overrideRounded;
    } else {
      shippingCharge = Math.max(zoneCharge, overrideRounded);
    }
  }

  return { shippingCharge, estimatedDelivery, zoneName, freeShippingThreshold: freeThreshold };
}

app.post('/api/shipping/calculate', (req, res) => {
  const country = normalizeCountryName(req.body.country);
  const normalizedDistrict = normalizeDistrictName(req.body.district);
  const subtotal = Number(req.body.subtotal || 0);
  const reqItems = Array.isArray(req.body.items) ? req.body.items : [];

  const cartProducts: Array<{ shipping_cost?: number; currency?: string }> = [];
  for (const item of reqItems) {
    const pid = Number(item?.product_id);
    if (Number.isInteger(pid) && pid > 0) {
      const row = db
        .prepare(`SELECT shipping_cost, currency FROM products WHERE id = ?`)
        .get(pid) as { shipping_cost?: number; currency?: string } | undefined;
      if (row) cartProducts.push(row);
    }
  }

  const zones = db.prepare(`SELECT * FROM shipping_zones WHERE is_active = 1`).all() as any[];
  const quote = calculateOrderShippingUsd(zones, country, normalizedDistrict, req.body.area, subtotal, cartProducts);

  res.json({
    shipping_charge: quote.shippingCharge,
    estimated_days: quote.estimatedDelivery,
    zone_name: quote.zoneName,
    free_shipping_threshold: quote.freeShippingThreshold,
  });
});

// ---------- DIRECT ORDER CHECKOUT (OWN PRODUCTS ONLY) ----------
app.post('/api/orders', async (req: AuthenticatedRequest, res) => {
  try {
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    const rawAddress = b.address && typeof b.address === 'object' ? b.address : {};
    const customerName = sanitizeString(rawAddress.full_name || b.customer_name, 500);
    const customerEmail = sanitizeString(rawAddress.email || b.customer_email, 320);
    const customerPhone = sanitizeString(rawAddress.mobile || b.customer_phone, 100);
    const country = normalizeCountryName(rawAddress.country);
    const address = {
      label: sanitizeString(rawAddress.label || 'Home', 200),
      full_name: customerName,
      mobile: customerPhone,
      alt_phone: sanitizeString(rawAddress.alt_phone, 100),
      email: customerEmail,
      country,
      division: sanitizeString(rawAddress.division, 500),
      district: sanitizeString(rawAddress.district, 5000),
      upazila: sanitizeString(rawAddress.upazila, 5000),
      thana: sanitizeString(rawAddress.thana, 5000),
      post_office: sanitizeString(rawAddress.post_office, 5000),
      union_name: sanitizeString(rawAddress.union_name, 5000),
      municipality: sanitizeString(rawAddress.municipality, 5000),
      city: sanitizeString(rawAddress.city, 5000),
      village: sanitizeString(rawAddress.village, 5000),
      area: sanitizeString(rawAddress.area, 5000),
      road_number: sanitizeString(rawAddress.road_number, 2000),
      house_number: sanitizeString(rawAddress.house_number, 2000),
      apartment_number: sanitizeString(rawAddress.apartment_number, 2000),
      floor_number: sanitizeString(rawAddress.floor_number, 1000),
      state_province: sanitizeString(rawAddress.state_province, 2000),
      street_address: sanitizeString(rawAddress.street_address, 5000),
      postal_code: sanitizeString(rawAddress.postal_code, 500),
      landmark: sanitizeString(rawAddress.landmark, 5000),
      instructions: sanitizeString(rawAddress.instructions, 5000),
    };
    const normalizedDistrict = normalizeDistrictName(address.district);
    const paymentMethod = sanitizeString(b.payment_method, 40) as PaymentMethod;
    const transactionId = sanitizeString(b.transaction_id, 200);
    const couponCode = sanitizeString(b.coupon_code, 80).toUpperCase();

    if (!customerName || !customerPhone) {
      res.status(400).json({ error: 'Customer name and mobile number are required.' });
      return;
    }

    if (country.toLowerCase() !== 'bangladesh') {
      res.status(400).json({
        error: 'Own products are delivered within Bangladesh only. For worldwide orders, please use our Trusted Partner products.',
      });
      return;
    }

    if (!address.division || !address.district || !address.upazila) {
      res.status(400).json({
        error: 'Country, Division, District, and Upazila are all required for Bangladesh delivery.',
      });
      return;
    }

    if (!['bkash', 'nagad', 'cod'].includes(paymentMethod)) {
      res.status(400).json({ error: 'Select bKash, Nagad, or Cash on Delivery for Bangladesh orders.' });
      return;
    }

    if ((paymentMethod === 'bkash' || paymentMethod === 'nagad') && !transactionId) {
      res.status(400).json({
        error: `Please enter your ${paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} Send Money Transaction ID (TrxID). Never enter your PIN or OTP.`,
      });
      return;
    }

    if (paymentMethod === 'bkash' || paymentMethod === 'nagad') {
      const normalizedTrx = transactionId.trim().toUpperCase();
      if (/^\d{4,6}$/.test(normalizedTrx)) {
        res.status(400).json({
          error: 'Never enter your PIN or OTP! Please enter the actual Send Money Transaction ID (TrxID).',
        });
        return;
      }
      const existingTrx = db
        .prepare(`SELECT id FROM payment_records WHERE UPPER(TRIM(transaction_id)) = ? LIMIT 1`)
        .get(normalizedTrx) as { id?: number } | undefined;
      if (existingTrx?.id) {
        res.status(400).json({
          error: 'This Transaction ID (TrxID) has already been used in another order.',
        });
        return;
      }
    }

    const paySetting = db.prepare(`SELECT * FROM payment_settings WHERE gateway = ?`).get(paymentMethod) as any;
    if (!paySetting || paySetting.is_enabled !== 1) {
      res.status(400).json({ error: 'Selected payment method is currently disabled.' });
      return;
    }

    const txResult = db.transaction(() => {
      let subtotal = 0;
      const orderedProducts: Array<{ shipping_cost?: number; currency?: string }> = [];
      const preparedItems: Array<{
        productId: number;
        name: string;
        image: string;
        sku: string;
        colorName: string;
        sizeLabel: string;
        modelName: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
        colorId: number | null;
        sizeId: number | null;
        variationId: number | null;
        deductVar: boolean;
        deductColor: boolean;
        deductSize: boolean;
        deductTotal: boolean;
      }> = [];

      for (const reqItem of items) {
        const prod = getProductById(Number(reqItem.product_id));
        if (!prod) {
          throw new Error(`Product #${reqItem.product_id} does not exist.`);
        }
        if (prod.product_type !== 'own') {
          throw new Error(`${prod.name} is a trusted partner product and cannot be ordered via SHOPNEXA MERIDIAN STORE checkout.`);
        }
        if (prod.status === 'draft') {
          throw new Error(`${prod.name} is currently unavailable.`);
        }
        const qty = Math.max(1, Math.round(Number(reqItem.quantity || 1)));

        const selectedColor = reqItem.color_id ? prod.colors.find((c) => c.id === Number(reqItem.color_id)) : undefined;
        const selectedSize = reqItem.size_id ? prod.sizes.find((s) => s.id === Number(reqItem.size_id)) : undefined;
        const selectedVar = reqItem.variation_id
          ? prod.variations.find((v) => v.id === Number(reqItem.variation_id))
          : undefined;

        if (
          (selectedVar && selectedVar.is_available === false) ||
          (selectedColor && selectedColor.is_available === false) ||
          (selectedSize && selectedSize.is_available === false)
        ) {
          throw new Error(`Insufficient stock for ${prod.name}. Available: 0`);
        }

        const hasExplicitVarStock = prod.variations.some((v) => v.stock > 0);
        const hasExplicitColorStock = prod.colors.some((c) => c.stock > 0);
        const hasExplicitSizeStock = prod.sizes.some((s) => s.stock > 0);

        const deductVar = Boolean(selectedVar && hasExplicitVarStock);
        const deductColor = Boolean(selectedColor && hasExplicitColorStock);
        const deductSize = Boolean(selectedSize && hasExplicitSizeStock);

        const stockLimits = [
          deductVar ? selectedVar!.stock : null,
          deductColor ? selectedColor!.stock : null,
          deductSize ? selectedSize!.stock : null,
        ].filter((val): val is number => val !== null);

        const availableStock = stockLimits.length > 0 ? Math.min(...stockLimits) : prod.total_stock;

        if (availableStock < qty) {
          throw new Error(`Insufficient stock for ${prod.name}. Available: ${availableStock}`);
        }

        const varPrice = selectedVar && selectedVar.price > 0 ? selectedVar.price : 0;
        const sizePrice =
          selectedSize && selectedSize.price_override && selectedSize.price_override > 0
            ? selectedSize.price_override
            : 0;
        const colorPrice =
          selectedColor && selectedColor.price_override && selectedColor.price_override > 0
            ? selectedColor.price_override
            : 0;
        const baseUnitPrice = prod.sale_price > 0 ? prod.sale_price : prod.selling_price;
        const rawUnitPrice = varPrice || sizePrice || colorPrice || baseUnitPrice;

        const unitPrice = convertCurrencyServer(rawUnitPrice, prod.currency || 'USD', 'USD');
        const lineTotal = Number((unitPrice * qty).toFixed(2));
        subtotal += lineTotal;
        orderedProducts.push(prod);

        preparedItems.push({
          productId: prod.id,
          name: prod.name,
          image: selectedVar?.image_url || selectedColor?.images?.[0] || prod.images[0] || '',
          sku: selectedVar?.sku || selectedColor?.sku || prod.sku,
          colorName: selectedColor?.name || selectedVar?.color_name || '',
          sizeLabel: selectedSize?.label || selectedVar?.size_label || '',
          modelName: selectedVar?.model_name || selectedVar?.variant_name || '',
          quantity: qty,
          unitPrice,
          lineTotal,
          colorId: selectedColor?.id ?? null,
          sizeId: selectedSize?.id ?? null,
          variationId: selectedVar?.id ?? null,
          deductVar,
          deductColor,
          deductSize,
          deductTotal: !deductVar && !deductColor && !deductSize,
        });
      }

      let discountAmount = 0;
      let appliedCoupon = '';
      if (couponCode) {
        const coupon = db.prepare(`SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1`).get(couponCode) as any;
        if (
          coupon &&
          !isCouponExpired(coupon.expires_at) &&
          coupon.used_count < coupon.max_uses &&
          subtotal >= coupon.min_order_value
        ) {
          discountAmount =
            coupon.discount_type === 'percentage'
              ? Number(((subtotal * coupon.discount_value) / 100).toFixed(2))
              : Math.min(subtotal, coupon.discount_value);
          appliedCoupon = coupon.code;
          db.prepare(`UPDATE coupons SET used_count = used_count + 1 WHERE id = ?`).run(coupon.id);
        }
      }

      const zones = db.prepare(`SELECT * FROM shipping_zones WHERE is_active = 1`).all() as any[];
      const quote = calculateOrderShippingUsd(zones, country, normalizedDistrict, address.area, subtotal, orderedProducts);

      const shippingCharge = quote.shippingCharge;
      const estimatedDelivery = quote.estimatedDelivery;
      const taxAmount = 0;
      const finalTotal = Number(Math.max(0, subtotal - discountAmount + shippingCharge + taxAmount).toFixed(2));
      const orderNumber = `SNX-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const validUserId = resolveValidUserId(req);
      const orderRes = db
        .prepare(
          `INSERT INTO orders (
            order_number, user_id, customer_name, customer_email, customer_phone, alt_phone,
            address_json, country, payment_method, payment_status, transaction_id, gateway_reference,
            order_status, subtotal, discount_amount, coupon_code, shipping_charge, tax_amount, final_total,
            currency, estimated_delivery, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, '', 'Pending', ?, ?, ?, ?, ?, ?, 'USD', ?, ?)`
        )
        .run(
          orderNumber,
          validUserId,
          customerName,
          customerEmail,
          customerPhone,
          sanitizeString(address.alt_phone, 100),
          JSON.stringify(address),
          country,
          paymentMethod,
          transactionId,
          subtotal,
          discountAmount,
          appliedCoupon,
          shippingCharge,
          taxAmount,
          finalTotal,
          estimatedDelivery,
          sanitizeString(b.notes, 5000)
        );

      const orderId = Number(orderRes.lastInsertRowid);
      const insItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, product_name, product_image, sku, color_name, size_label, model_name, quantity, unit_price, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const pItem of preparedItems) {
        insItem.run(
          orderId,
          pItem.productId,
          pItem.name,
          pItem.image,
          pItem.sku,
          pItem.colorName,
          pItem.sizeLabel,
          pItem.modelName,
          pItem.quantity,
          pItem.unitPrice,
          pItem.lineTotal
        );
        if (pItem.deductVar && pItem.variationId) {
          db.prepare(`UPDATE product_variations SET stock = MAX(0, stock - ?) WHERE id = ?`).run(
            pItem.quantity,
            pItem.variationId
          );
        }
        if (pItem.deductColor && pItem.colorId) {
          db.prepare(`UPDATE product_colors SET stock = MAX(0, stock - ?) WHERE id = ?`).run(
            pItem.quantity,
            pItem.colorId
          );
        }
        if (pItem.deductSize && pItem.sizeId) {
          db.prepare(`UPDATE product_sizes SET stock = MAX(0, stock - ?) WHERE id = ?`).run(
            pItem.quantity,
            pItem.sizeId
          );
        }
        if (pItem.deductTotal) {
          db.prepare(`UPDATE products SET total_stock = MAX(0, total_stock - ?) WHERE id = ?`).run(
            pItem.quantity,
            pItem.productId
          );
        }
        recalculateProductMetrics(pItem.productId, { markOutOfStockOnZero: true });

        const updatedProd = db.prepare(`SELECT name, total_stock, low_stock_threshold FROM products WHERE id = ?`).get(
          pItem.productId
        ) as { name: string; total_stock: number; low_stock_threshold: number };
        if (updatedProd.total_stock <= updatedProd.low_stock_threshold) {
          void sendTelegramAlert(
            'low_stock',
            `Low Stock Warning: ${updatedProd.name} has ${updatedProd.total_stock} units remaining.`
          );
        }
      }

      db.prepare(
        `INSERT INTO payment_records (order_id, gateway, transaction_id, amount, currency, status, notes)
         VALUES (?, ?, ?, ?, 'USD', 'pending', ?)`
      ).run(orderId, paymentMethod, transactionId, finalTotal, 'Order placed via SHOPNEXA MERIDIAN STORE checkout');

      if (validUserId) {
        db.prepare(`DELETE FROM cart_items WHERE user_id = ?`).run(validUserId);
        createNotification(
          validUserId,
          'order',
          `Order ${orderNumber} Placed`,
          `Thank you ${customerName}. Your order total is $${finalTotal.toFixed(2)} via ${paymentMethod.toUpperCase()}.`
        );
      }

      return { orderId, orderNumber, finalTotal };
    })();

    // Perform server-side payment gateway check outside SQLite transaction
    const verification = await verifyGatewayTransaction(
      paymentMethod,
      transactionId,
      txResult.finalTotal,
      paySetting.sandbox_mode === 1
    );

    if (verification.verified) {
      db.prepare(
        `UPDATE orders SET payment_status = 'verified', gateway_reference = ?, order_status = 'Confirmed' WHERE id = ?`
      ).run(verification.gatewayReference, txResult.orderId);
      db.prepare(
        `UPDATE payment_records SET status = 'verified', verified_by = 'Gateway API', verified_at = datetime('now'), notes = ? WHERE order_id = ?`
      ).run(verification.message, txResult.orderId);
      void sendTelegramAlert(
        'payment',
        `Payment Verified for ${txResult.orderNumber}: $${txResult.finalTotal.toFixed(2)} (${paymentMethod.toUpperCase()})`
      );
    } else if (paymentMethod === 'bkash' || paymentMethod === 'nagad') {
      const aiCheck = await analyzeTrxIdWithAi({
        gateway: paymentMethod,
        transactionId,
        amount: txResult.finalTotal,
        isDuplicate: false,
      });
      const label =
        aiCheck.verdict === 'likely_valid'
          ? 'AI: ফরম্যাট সঠিক'
          : aiCheck.verdict === 'suspicious'
          ? 'AI: সন্দেহজনক'
          : 'AI: অবৈধ';
      const noteText = `[${label}${aiCheck.aiUsed ? ' • Gemini' : ''}] ${aiCheck.reasonBn}`;
      db.prepare(`UPDATE payment_records SET notes = ? WHERE order_id = ?`).run(
        noteText.slice(0, 500),
        txResult.orderId
      );

      const gwName = paymentMethod === 'bkash' ? 'bKash Send Money' : 'Nagad Send Money';
      const siteOrigin = (
        process.env.RENDER_EXTERNAL_URL ||
        'https://shopnexa-meridian-store-ryad.onrender.com'
      ).replace(/\/+$/, '');
      void sendTelegramAlert(
        'payment',
        `নতুন পেমেন্ট TrxID এসেছে!\n` +
          `Order: ${txResult.orderNumber}\n` +
          `Method: ${gwName}\n` +
          `TrxID: ${transactionId}\n` +
          `Amount: $${txResult.finalTotal.toFixed(2)}\n` +
          `Customer: ${customerName} (${customerPhone})\n` +
          `AI Check: ${label}${aiCheck.aiUsed ? ' (Gemini)' : ''}\n` +
          `AI Note: ${aiCheck.reasonBn}\n\n` +
          `নিজের বিকাশ/নগদ SMS মিলিয়ে Admin Panel থেকে Confirmed করুন:\n${siteOrigin}/admin`
      );
    }

    void sendTelegramAlert(
      'new_order',
      `New Order ${txResult.orderNumber}\nCustomer: ${customerName} (${customerPhone})\nTotal: $${txResult.finalTotal.toFixed(2)}\nPayment: ${paymentMethod.toUpperCase()}${transactionId ? `\nTrxID: ${transactionId}` : ''}`
    );

    checkpointDatabase('PASSIVE');
    invalidateStoreCache();
    void syncDatabaseToCloudNow(db, DB_PATH);
    const createdOrder = hydrateOrder(db.prepare(`SELECT * FROM orders WHERE id = ?`).get(txResult.orderId));
    res.status(201).json({ order: createdOrder, verification });
  } catch (err: any) {
    logServerError('/api/orders', err);
    res.status(400).json({ error: err?.message || 'Unable to place order' });
  }
});

app.get('/api/orders/my', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db.prepare(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`).all(req.auth!.userId) as any[];
  res.json(rows.map(hydrateOrder));
});

app.get('/api/orders/track/:orderNumber', (req, res) => {
  const orderNumber = sanitizeString(req.params.orderNumber, 60).toUpperCase();
  const row = db.prepare(`SELECT * FROM orders WHERE UPPER(order_number) = ?`).get(orderNumber) as any;
  if (!row) {
    res.status(404).json({ error: 'No order found matching that Order ID.' });
    return;
  }
  const order = hydrateOrder(row);
  let courierTrackingUrl = '';
  if (order.courier_id && order.tracking_number) {
    const courierRow = db
      .prepare(`SELECT tracking_url_template FROM couriers WHERE id = ?`)
      .get(order.courier_id) as { tracking_url_template?: string } | undefined;
    const tmpl = courierRow?.tracking_url_template?.trim() || '';
    if (tmpl) {
      const candidate = tmpl
        .replace(/\{tracking(_number)?\}/gi, encodeURIComponent(order.tracking_number))
        .replace(/%s/g, encodeURIComponent(order.tracking_number));
      const finalUrl = candidate === tmpl ? `${tmpl}${encodeURIComponent(order.tracking_number)}` : candidate;
      if (isValidSafeUrl(finalUrl)) {
        courierTrackingUrl = finalUrl;
      }
    }
  }
  const addr = order.address || ({} as any);
  res.json({
    order_number: order.order_number,
    order_status: order.order_status,
    payment_method: order.payment_method,
    payment_status: order.payment_status,
    tracking_number: order.tracking_number,
    courier_name: order.courier_name,
    courier_tracking_url: courierTrackingUrl,
    estimated_delivery: order.estimated_delivery,
    final_total: order.final_total,
    currency: order.currency,
    created_at: order.created_at,
    updated_at: order.updated_at,
    delivery_destination: {
      country: order.country || addr.country || '',
      division: addr.division || '',
      district: addr.district || '',
      upazila: addr.upazila || '',
      thana: addr.thana || '',
      post_office: addr.post_office || '',
      union_name: addr.union_name || '',
      municipality: addr.municipality || '',
      city: addr.city || '',
      village: addr.village || '',
      area: addr.area || '',
      postal_code: addr.postal_code || '',
    },
    items: order.items,
  });
});

// ---------- NOTIFICATIONS ----------
app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40`)
    .all(req.auth!.userId) as any[];
  res.json(rows.map((r) => ({ ...r, is_read: r.is_read === 1 })));
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.auth!.userId);
  res.json({ success: true });
});

// ---------- CUSTOMER REVIEWS & Q&A ----------
app.get('/api/reviews/:productId', (req, res) => {
  const pid = Number(req.params.productId);
  if (!Number.isInteger(pid) || pid <= 0) {
    res.json([]);
    return;
  }
  let cached = productReviewsCache.get(pid);
  if (!cached) {
    const rows = db
      .prepare(`SELECT * FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY id DESC`)
      .all(pid) as any[];
    const mapped = rows.map((r) => ({
      ...r,
      images: JSON.parse(r.images_json || '[]'),
      is_verified_purchase: r.is_verified_purchase === 1,
    }));
    cached = buildCachedPayload(mapped);
    setBoundedCacheEntry(productReviewsCache, pid, cached, 2000);
  }
  sendCachedPayload(
    req,
    res,
    cached,
    'application/json; charset=utf-8',
    'public, max-age=15, stale-while-revalidate=60'
  );
});

app.post('/api/reviews', (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const productId = Number(b.product_id);
  const authorName = sanitizeString(b.author_name, 80);
  const comment = sanitizeString(b.comment, 1500);
  const question = sanitizeString(b.question, 600);
  const rating = b.question ? 0 : Math.min(5, Math.max(1, Number(b.rating || 5)));

  if (!productId || !authorName || (!comment && !question)) {
    res.status(400).json({ error: 'Product, author name, and review comment or question are required.' });
    return;
  }

  const validReviewUserId = resolveValidUserId(req);
  let isVerifiedPurchase = 0;
  if (validReviewUserId) {
    const purchased = db
      .prepare(
        `SELECT o.id FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.user_id = ? AND oi.product_id = ?`
      )
      .get(validReviewUserId, productId);
    if (purchased) isVerifiedPurchase = 1;
  }

  const images = Array.isArray(b.images) ? b.images.filter((u: string) => isValidSafeUrl(u)).slice(0, 4) : [];

  const result = db
    .prepare(
      `INSERT INTO reviews (
        product_id, user_id, author_name, rating, title, comment, images_json, question, is_verified_purchase, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`
    )
    .run(
      productId,
      validReviewUserId,
      authorName,
      rating,
      sanitizeString(b.title, 120),
      comment,
      JSON.stringify(images),
      question,
      isVerifiedPurchase
    );

  recalculateProductRating(productId);
  invalidateStoreCache({ productId, clearSitemap: false });
  const created = db.prepare(`SELECT * FROM reviews WHERE id = ?`).get(result.lastInsertRowid) as any;
  res.status(201).json({
    ...created,
    images: JSON.parse(created.images_json || '[]'),
    is_verified_purchase: created.is_verified_purchase === 1,
  });
});

// ---------- NEWSLETTER & 12H COLLECTION REQUESTS ----------
db.exec(`
  CREATE TABLE IF NOT EXISTS collection_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    request_details TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

app.post('/api/newsletter', (req, res) => {
  const email = sanitizeString(req.body.email, 160).toLowerCase();
  const language = sanitizeString(req.body.language || 'en', 10);
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  db.prepare(`INSERT OR IGNORE INTO newsletter_subscribers (email, language) VALUES (?, ?)`).run(email, language);
  res.json({ message: 'Subscribed to SHOPNEXA MERIDIAN STORE releases and private offers.' });
});

app.post('/api/collection-requests', (req, res) => {
  const email = sanitizeString(req.body.email, 160).toLowerCase();
  const requestDetails = sanitizeString(req.body.request_details, 1000);
  const language = sanitizeString(req.body.language || 'en', 10);
  if (!email || !email.includes('@') || !requestDetails) {
    res.status(400).json({ error: 'Please enter your email and what product or collection you want.' });
    return;
  }
  db.prepare(`INSERT INTO collection_requests (email, request_details, language) VALUES (?, ?, ?)`).run(
    email,
    requestDetails,
    language
  );
  createNotification(
    null,
    'collection_request',
    'New 12h Collection Request',
    `${email} requested: ${requestDetails}`
  );
  void sendTelegramAlert('support', `New 12h Collection Request\nFrom: ${email}\nRequest: ${requestDetails}`);
  res.status(201).json({
    message: 'Request received! Your requested new collection will be updated within 12 hours.',
  });
});

// ============================================================================
// PROTECTED ADMIN ROUTES
// ============================================================================
app.get('/api/admin/analytics', requireAdmin, (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days || 30)));
  const orders = db.prepare(`SELECT * FROM orders ORDER BY id DESC`).all() as any[];
  const products = getAllProducts();
  const customers = db
    .prepare(`SELECT id, name, email, phone, role, avatar_url, status, created_at FROM users WHERE role = 'customer' ORDER BY id DESC`)
    .all();
  const clicks = db.prepare(`SELECT * FROM affiliate_clicks ORDER BY id DESC`).all() as any[];

  const totalRevenue = orders
    .filter((o) => !['Cancelled', 'Refunded'].includes(o.order_status))
    .reduce((sum, o) => sum + Number(o.final_total || 0), 0);

  const ownProducts = products.filter((p) => p.product_type === 'own');
  const affiliateProducts = products.filter((p) => p.product_type === 'affiliate');
  const totalStock = ownProducts.reduce((sum, p) => sum + p.total_stock, 0);
  const lowStockProducts = ownProducts.filter((p) => p.total_stock <= p.low_stock_threshold);

  // Daily revenue buckets for chart
  const cutoff = Date.now() - days * 86400000;
  const chartMap = new Map<string, { date: string; revenue: number; orders: number; clicks: number }>();
  for (const o of orders) {
    const t = new Date(o.created_at).getTime();
    if (t >= cutoff) {
      const day = o.created_at.slice(0, 10);
      const entry = chartMap.get(day) || { date: day, revenue: 0, orders: 0, clicks: 0 };
      if (!['Cancelled', 'Refunded'].includes(o.order_status)) {
        entry.revenue += Number(o.final_total || 0);
      }
      entry.orders += 1;
      chartMap.set(day, entry);
    }
  }
  for (const c of clicks) {
    const t = new Date(c.clicked_at).getTime();
    if (t >= cutoff) {
      const day = c.clicked_at.slice(0, 10);
      const entry = chartMap.get(day) || { date: day, revenue: 0, orders: 0, clicks: 0 };
      entry.clicks += 1;
      chartMap.set(day, entry);
    }
  }

  res.json({
    metrics: {
      totalSales: orders.filter((o) => o.order_status !== 'Cancelled').length,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalOrders: orders.length,
      pendingOrders: orders.filter((o) => o.order_status === 'Pending').length,
      confirmedOrders: orders.filter((o) => o.order_status === 'Confirmed').length,
      deliveredOrders: orders.filter((o) => o.order_status === 'Delivered').length,
      cancelledOrders: orders.filter((o) => o.order_status === 'Cancelled').length,
      totalCustomers: customers.length,
      totalProducts: products.length,
      ownProductCount: ownProducts.length,
      affiliateProductCount: affiliateProducts.length,
      totalStock,
      lowStockCount: lowStockProducts.length,
      affiliateClicks: clicks.length,
    },
    lowStockProducts,
    recentOrders: orders.slice(0, 10).map(hydrateOrder),
    recentCustomers: customers.slice(0, 10),
    salesSeries: Array.from(chartMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
  });
});

// Admin Category CRUD
app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const name = sanitizeString(req.body.name, 80);
  if (!name) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const slug =
    sanitizeString(req.body.slug, 80) ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  const result = db
    .prepare(`INSERT INTO categories (name, slug, description, image_url, sort_order, is_featured) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(
      name,
      slug,
      sanitizeString(req.body.description, 300),
      sanitizeString(req.body.image_url, 500),
      Number(req.body.sort_order || 99),
      req.body.is_featured ? 1 : 0
    );
  invalidateStoreCache();
  res.status(201).json(db.prepare(`SELECT * FROM categories WHERE id = ?`).get(result.lastInsertRowid));
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  try {
    db.prepare(`DELETE FROM categories WHERE id = ?`).run(Number(req.params.id));
    invalidateStoreCache();
    res.json({ success: true });
  } catch {
    res.status(400).json({ error: 'Cannot delete a category that currently holds products.' });
  }
});

// Admin Product CRUD (Own & Affiliate)
function upsertProductChildren(productId: number, b: any): void {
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

function getStorageSnapshot() {
  let mediaFilesCount = 0;
  let mediaBytes = 0;
  const dirsToScan = UPLOADS_DIR === LEGACY_UPLOADS_DIR ? [UPLOADS_DIR] : [UPLOADS_DIR, LEGACY_UPLOADS_DIR];
  for (const dir of dirsToScan) {
    if (!fs.existsSync(dir)) continue;
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const st = fs.statSync(path.join(dir, entry.name));
        mediaFilesCount += 1;
        mediaBytes += st.size;
      }
    } catch {
      // ignore unreadable directory
    }
  }

  let dbBytes = 0;
  try {
    if (fs.existsSync(DB_PATH)) dbBytes += fs.statSync(DB_PATH).size;
    if (fs.existsSync(`${DB_PATH}-wal`)) dbBytes += fs.statSync(`${DB_PATH}-wal`).size;
  } catch {
    // ignore stat failure
  }

  const persistence = getPersistenceInfo();
  let diskFreeBytes: number | null = null;
  let diskTotalBytes: number | null = null;
  let hostFreeBytes: number | null = null;
  let hostTotalBytes: number | null = null;
  try {
    const statfs = fs.statfsSync(DATA_DIR);
    hostFreeBytes = Number(statfs.bavail) * Number(statfs.bsize);
    hostTotalBytes = Number(statfs.blocks) * Number(statfs.bsize);
    if (persistence.persistent) {
      diskFreeBytes = hostFreeBytes;
      diskTotalBytes = hostTotalBytes;
    }
  } catch {
    // statfsSync may be unsupported on some containers
  }

  return {
    mediaFilesCount,
    mediaBytes,
    dbBytes,
    usedBytes: mediaBytes + dbBytes,
    diskFreeBytes,
    diskTotalBytes,
    hostFreeBytes,
    hostTotalBytes,
    persistence,
  };
}

function collectReferencedUploadFilenames(): Set<string> {
  const referenced = new Set<string>();
  const addUrl = (raw?: string | null) => {
    if (!raw || typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (trimmed.startsWith('/uploads/')) {
      referenced.add(path.basename(trimmed.split('?')[0]));
    }
  };
  const addJsonList = (jsonStr?: string | null) => {
    if (!jsonStr) return;
    try {
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed)) {
        for (const item of parsed) addUrl(typeof item === 'string' ? item : null);
      }
    } catch {
      // ignore invalid json
    }
  };

  for (const row of db.prepare(`SELECT images_json, video_url FROM products`).all() as any[]) {
    addJsonList(row.images_json);
    addUrl(row.video_url);
  }
  for (const row of db.prepare(`SELECT images_json FROM product_colors`).all() as any[]) {
    addJsonList(row.images_json);
  }
  for (const row of db.prepare(`SELECT image_url FROM product_variations`).all() as any[]) {
    addUrl(row.image_url);
  }
  for (const row of db.prepare(`SELECT image_url FROM categories`).all() as any[]) {
    addUrl(row.image_url);
  }
  for (const row of db.prepare(`SELECT product_image FROM order_items`).all() as any[]) {
    addUrl(row.product_image);
  }
  const settings = getSiteSettings();
  addUrl(settings.hero_image);
  addUrl(settings.logo_url);
  return referenced;
}

function cleanupUnusedMediaUrls(candidateUrls: string[]): number {
  const candidates = new Set<string>();
  for (const url of candidateUrls) {
    if (typeof url === 'string' && url.trim().startsWith('/uploads/')) {
      candidates.add(path.basename(url.trim().split('?')[0]));
    }
  }
  if (candidates.size === 0) return 0;

  const stillReferenced = collectReferencedUploadFilenames();
  let removed = 0;
  const removedNames: string[] = [];
  const dirsToCheck = UPLOADS_DIR === LEGACY_UPLOADS_DIR ? [UPLOADS_DIR] : [UPLOADS_DIR, LEGACY_UPLOADS_DIR];

  for (const fname of candidates) {
    if (!fname || fname === '.' || fname === '..' || stillReferenced.has(fname)) continue;
    removedNames.push(fname);
    for (const baseDir of dirsToCheck) {
      const resolved = path.resolve(baseDir, fname);
      if (!resolved.startsWith(baseDir + path.sep)) continue;
      try {
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          fs.unlinkSync(resolved);
          removed += 1;
        }
      } catch {
        // ignore unlink errors
      }
    }
  }
  if (removedNames.length > 0) {
    void deleteCloudMedia(removedNames);
  }
  return removed;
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

let lastExpiryPurgeAt = 0;

function purgeExpiredProducts(force = false): number {
  const nowMs = Date.now();
  if (!force && nowMs - lastExpiryPurgeAt < 5000) {
    return 0;
  }
  lastExpiryPurgeAt = nowMs;

  try {
    const rows = db
      .prepare(
        `SELECT id, images_json, video_url, expires_at
         FROM products
         WHERE expires_at IS NOT NULL AND expires_at != ''`
      )
      .all() as Array<{ id: number; images_json?: string; video_url?: string; expires_at: string }>;

    if (rows.length === 0) return 0;

    const expiredRows = rows.filter((r) => {
      const ts = Date.parse(r.expires_at);
      return Number.isFinite(ts) && ts <= nowMs;
    });

    if (expiredRows.length === 0) return 0;

    const candidateUrls: string[] = [];
    let deletedCount = 0;

    db.transaction(() => {
      const getColorMediaStmt = db.prepare(`SELECT images_json FROM product_colors WHERE product_id = ?`);
      const getVarMediaStmt = db.prepare(`SELECT image_url FROM product_variations WHERE product_id = ?`);
      const delCartStmt = db.prepare(`DELETE FROM cart_items WHERE product_id = ?`);
      const delWishStmt = db.prepare(`DELETE FROM wishlist_items WHERE product_id = ?`);
      const delRevStmt = db.prepare(`DELETE FROM reviews WHERE product_id = ?`);
      const delAffStmt = db.prepare(`DELETE FROM affiliate_clicks WHERE product_id = ?`);
      const delProdStmt = db.prepare(`DELETE FROM products WHERE id = ?`);

      for (const row of expiredRows) {
        try {
          const imgs = JSON.parse(row.images_json || '[]');
          if (Array.isArray(imgs)) candidateUrls.push(...imgs.filter((u: unknown): u is string => typeof u === 'string'));
        } catch {
          // ignore invalid JSON
        }
        if (row.video_url) candidateUrls.push(row.video_url);

        for (const cRow of getColorMediaStmt.all(row.id) as Array<{ images_json?: string }>) {
          try {
            const imgs = JSON.parse(cRow.images_json || '[]');
            if (Array.isArray(imgs)) candidateUrls.push(...imgs.filter((u: unknown): u is string => typeof u === 'string'));
          } catch {
            // ignore
          }
        }
        for (const vRow of getVarMediaStmt.all(row.id) as Array<{ image_url?: string }>) {
          if (vRow.image_url) candidateUrls.push(vRow.image_url);
        }

        delCartStmt.run(row.id);
        delWishStmt.run(row.id);
        delRevStmt.run(row.id);
        delAffStmt.run(row.id);
        const info = delProdStmt.run(row.id);
        if (info.changes > 0) deletedCount += 1;
      }
    })();

    if (deletedCount > 0) {
      cleanupUnusedMediaUrls(candidateUrls);
      checkpointDatabase('PASSIVE');
      invalidateStoreCache();
      void syncDatabaseToCloudNow(db, DB_PATH, { forceEmptyOverwrite: true });
    }
    return deletedCount;
  } catch (err) {
    logServerError('purgeExpiredProducts', err);
    return 0;
  }
}

app.get('/api/admin/storage-stats', requireAdmin, (_req, res) => {
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS total_products,
        COALESCE(SUM(CASE WHEN product_type = 'own' THEN 1 ELSE 0 END), 0) AS own_products,
        COALESCE(SUM(CASE WHEN product_type = 'affiliate' THEN 1 ELSE 0 END), 0) AS affiliate_products,
        COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS active_products,
        COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), 0) AS draft_products
      FROM products`
    )
    .get() as {
      total_products: number;
      own_products: number;
      affiliate_products: number;
      active_products: number;
      draft_products: number;
    };

  const snap = getStorageSnapshot();
  const cloud = getCloudStatus();
  res.json({
    ...counts,
    product_limit: null,
    unlimited_products: true,
    unlimited_images: true,
    no_expiration: true,
    auto_delete_timer: false,
    lifetime_policy: 'permanent_until_manual_delete',
    max_file_size_mb: 20,
    media_files_count: snap.mediaFilesCount,
    media_bytes: snap.mediaBytes,
    db_bytes: snap.dbBytes,
    used_bytes: snap.usedBytes,
    disk_free_bytes: snap.diskFreeBytes,
    disk_total_bytes: snap.diskTotalBytes,
    storage_persistent: snap.persistence.persistent,
    storage_mode: snap.persistence.mode,
    data_dir: snap.persistence.dataDir,
    uploads_dir: UPLOADS_DIR,
    cloud_db: {
      configured: cloud.configured,
      connected: cloud.connected,
      provider: cloud.provider,
      restored_on_boot: cloud.restoredOnBoot,
      last_sync_at: cloud.lastSyncAt,
      last_error: cloud.lastError,
    },
  });
});

app.get('/api/admin/upload-diagnostics', requireAdmin, (_req, res) => {
  let dbConnected = false;
  let categoriesCount = 0;
  let productsCount = 0;
  let recentUploadErrors = 0;
  try {
    const integrity = db.pragma('quick_check') as Array<{ quick_check?: string }>;
    dbConnected = Boolean(integrity.length && integrity[0]?.quick_check === 'ok');
    categoriesCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM categories`).get() as { cnt: number }).cnt;
    productsCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM products`).get() as { cnt: number }).cnt;
    recentUploadErrors = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM error_logs WHERE route LIKE '%product%' OR route LIKE '%upload%'`).get() as {
        cnt: number;
      }
    ).cnt;
  } catch {
    dbConnected = false;
  }

  let uploadsWritable = false;
  try {
    fs.accessSync(UPLOADS_DIR, fs.constants.W_OK);
    uploadsWritable = true;
  } catch {
    uploadsWritable = false;
  }

  const snap = getStorageSnapshot();

  res.json({
    ok: dbConnected && uploadsWritable && categoriesCount > 0,
    db_connected: dbConnected,
    uploads_writable: uploadsWritable,
    storage_persistent: snap.persistence.persistent,
    storage_mode: snap.persistence.mode,
    no_expiration: true,
    auto_delete_timer: false,
    max_file_size_mb: 20,
    unlimited_products: true,
    unlimited_images: true,
    categories_count: categoriesCount,
    products_count: productsCount,
    recent_upload_errors: recentUploadErrors,
    media_files_count: snap.mediaFilesCount,
    media_bytes: snap.mediaBytes,
    db_bytes: snap.dbBytes,
    used_bytes: snap.usedBytes,
    disk_free_bytes: snap.diskFreeBytes,
    disk_total_bytes: snap.diskTotalBytes,
    supported_formats: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'],
  });
});

app.get('/api/admin/products/:id/verify', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const verification = verifyProductUpload(id, UPLOADS_DIR);
  res.status(verification.passed ? 200 : 422).json(verification);
});

app.get('/api/admin/products', requireAdmin, (_req, res) => {
  purgeExpiredProducts();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.json(getAllProducts());
});

function validateProductInput(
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
      error: 'পণ্যের নাম দেওয়া আবশ্যক।',
      fixHint: 'অনুগ্রহ করে "পণ্যের নাম" ঘরে পণ্যের স্পষ্ট নাম লিখুন।',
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
      error: 'সঠিক ক্যাটাগরি নির্বাচন করা হয়নি।',
      fixHint: 'তালিকা থেকে একটি বৈধ ক্যাটাগরি নির্বাচন করুন।',
    };
  }
  const catRow = db.prepare(`SELECT id FROM categories WHERE id = ?`).get(categoryId);
  if (!catRow) {
    return {
      ok: false,
      status: 400,
      field: 'category_id',
      code: 'CATEGORY_NOT_FOUND',
      error: 'নির্বাচিত ক্যাটাগরিটি ডাটাবেজে পাওয়া যায়নি।',
      fixHint: 'অনুগ্রহ করে পেজটি রিলোড করে বিদ্যমান ক্যাটাগরি থেকে একটি বাছাই করুন।',
    };
  }

  const currency = sanitizeString(b.currency ?? existingProduct?.currency ?? 'BDT', 10).toUpperCase();
  if (!SUPPORTED_CURRENCIES.has(currency)) {
    return {
      ok: false,
      status: 400,
      field: 'currency',
      code: 'INVALID_CURRENCY',
      error: `অসমর্থিত কারেন্সি (${currency})।`,
      fixHint: 'কারেন্সি হিসেবে BDT (৳) অথবা USD ($) নির্বাচন করুন।',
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
      error: 'দামের ঘরে সঠিক সংখ্যা দেওয়া হয়নি।',
      fixHint: 'দামের ঘরে শুধু সংখ্যা লিখুন (যেমন: 1081 বা ১০৮১), কোনো অক্ষর লিখবেন না।',
    };
  }

  if (rawSelling < 0 || rawOriginal < 0 || rawSale < 0 || rawWholesale < 0 || rawShipping < 0) {
    return {
      ok: false,
      status: 400,
      field: 'selling_price',
      code: 'PRICE_NEGATIVE',
      error: 'পণ্যের দাম ঋণাত্মক হতে পারবে না।',
      fixHint: '০ বা তার বেশি বৈধ মূল্য লিখুন।',
    };
  }

  if (status === 'active' && productType === 'own' && rawSelling <= 0 && rawSale <= 0 && rawOriginal <= 0) {
    return {
      ok: false,
      status: 400,
      field: 'selling_price',
      code: 'ACTIVE_PRICE_REQUIRED',
      error: 'পণ্য মূল পেজে প্রকাশ করতে হলে বিক্রয় মূল্য ০-এর বেশি হতে হবে।',
      fixHint: 'বিক্রয় মূল্য / সেল প্রাইজ দিন অথবা পণ্যটি খসড়া (Draft) হিসেবে সেভ করুন।',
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
        error: 'বিশ্বস্ত পণ্যের জন্য সঠিক পার্টনার লিংক (http:// বা https://) প্রয়োজন।',
        fixHint: 'সম্পূর্ণ সঠিক লিংক দিন, যেমন: https://...',
      };
    }
  } else {
    // Strictly separate Own SHOPNEXA products from affiliate links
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
        error: `ছবির লিংকটি বৈধ নয়: ${clean.slice(0, 60)}`,
        fixHint: 'ছবিটি ডিভাইস থেকে আপলোড করুন অথবা সঠিক https:// বা /uploads/ লিংক ব্যবহার করুন।',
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
      error: 'ভিডিওর লিংকটি বৈধ নয়।',
      fixHint: 'সঠিক MP4/WebM ভিডিও আপলোড করুন বা বৈধ https:// লিংক দিন।',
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
      error: 'স্টকের পরিমাণ ০ বা তার বেশি হতে হবে।',
      fixHint: 'সঠিক স্টক সংখ্যা লিখুন (যেমন: 20 বা ২০) অথবা খালি রাখুন।',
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
        sanitizeString(v?.material, 200)
    )
    .map((v: any) => ({
      ...v,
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
        error: 'নিজস্ব পণ্য মূল পেজে চালু করতে অন্তত ১টি স্টক সংখ্যা লিখতে হবে।',
        fixHint: 'মোট স্টক সংখ্যা ঘরে ১ বা তার বেশি লিখুন, অথবা রঙ/সাইজ/ভ্যারিয়েশনে স্টক দিন, অথবা স্ট্যাটাস "খসড়া" করুন।',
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
          error: 'পণ্যের মেয়াদের সংখ্যা সঠিক পূর্ণ সংখ্যা হতে হবে।',
          fixHint: 'মাস বা বছরের ঘরে ১ বা তার বেশি পূর্ণ সংখ্যা লিখুন।',
        };
      }
      const maxVal = validityUnit === 'years' ? 100 : 1200;
      if (rawVal > maxVal) {
        return {
          ok: false,
          status: 400,
          field: 'validity_value',
          code: 'VALIDITY_TOO_LARGE',
          error:
            validityUnit === 'years'
              ? 'সর্বোচ্চ ১০০ বছর পর্যন্ত মেয়াদ দেওয়া যাবে।'
              : 'সর্বোচ্চ ১২০০ মাস পর্যন্ত মেয়াদ দেওয়া যাবে।',
          fixHint: 'দয়া করে একটি যুক্তিসঙ্গত মাস বা বছর দিন।',
        };
      }
      if (rawVal === 0) {
        validityUnit = 'none';
        validityValue = 0;
        expiresAt = null;
      } else {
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

app.post('/api/admin/products', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const requestId = sanitizeString(b.request_id, 80);

    if (requestId) {
      const existingByReq = db.prepare(`SELECT id FROM products WHERE request_id = ?`).get(requestId) as
        | { id: number }
        | undefined;
      if (existingByReq) {
        const existingProd = getProductById(existingByReq.id);
        if (existingProd) {
          const verification = verifyProductUpload(existingProd.id, UPLOADS_DIR);
          res.status(200).json({
            ...existingProd,
            share_path: `/?product=${existingProd.id}`,
            idempotent: true,
            verification,
          });
          return;
        }
      }
    }

    const validated = validateProductInput(b, false);
    if (validated.ok === false) {
      productError(
        res,
        validated.status,
        validated.field,
        validated.code,
        validated.error,
        validated.fixHint
      );
      return;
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
        productError(
          res,
          409,
          'product_code',
          'DUPLICATE_PRODUCT_CODE',
          `প্রোডাক্ট কোড "${productCode}" আগে থেকেই ব্যবহৃত হয়েছে।`,
          'প্রোডাক্ট কোড ঘরটি খালি রাখুন অথবা নতুন একটি কোড দিন।'
        );
        return;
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
          JSON.stringify(Array.isArray(b.highlights) ? b.highlights : []),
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
          JSON.stringify(b.specs || {}),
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
          requestId || null
        );
      const newPid = Number(ins.lastInsertRowid);
      upsertProductChildren(newPid, normalizedChildren);
      return newPid;
    })();

    const created = getProductById(pid);
    if (!created) {
      productError(
        res,
        500,
        'server',
        'READBACK_FAILED',
        'পণ্যটি সেভ হওয়ার পর ডাটাবেজ থেকে নিশ্চিত করা যায়নি।',
        'অ্যাডমিন তালিকা রিলোড করে দেখুন এবং প্রয়োজনে আবার চেষ্টা করুন।'
      );
      return;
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

    checkpointDatabase('PASSIVE');
    invalidateStoreCache({ productId: created.id });
    scheduleCloudSync(db, DB_PATH);
    scheduleProductTranslationsAndCloudSync(created.id);
    const refreshedCreated = getProductById(created.id) || created;
    res.status(201).json({
      ...refreshedCreated,
      share_path: `/?product=${created.id}`,
      verification,
      cloud_synced: true,
      background_sync: true,
    });
  } catch (err: any) {
    logServerError('/api/admin/products POST', err);
    const rawMsg = err instanceof Error ? err.message : '';
    if (rawMsg.includes('UNIQUE constraint failed: products.product_code')) {
      productError(
        res,
        409,
        'product_code',
        'DUPLICATE_PRODUCT_CODE',
        'এই প্রোডাক্ট কোডটি আগে থেকেই বিদ্যমান।',
        'প্রোডাক্ট কোড খালি রাখুন অথবা নতুন একটি কোড লিখুন।'
      );
      return;
    }
    productError(
      res,
      400,
      'server',
      'SAVE_FAILED',
      'ডাটাবেজে পণ্য সংরক্ষণ করা যায়নি।',
      'সব বাধ্যতামূলক তথ্য (নাম, দাম, ক্যাটাগরি) সঠিকভাবে পূরণ করে আবার চেষ্টা করুন।'
    );
  }
});

// Product Upload portal auth middleware (accepts active Admin session OR scoped upload session unlocked via Admin password)
function requireAdminOrUploader(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction): void {
  if (!req.auth || (req.auth.role !== 'admin' && req.auth.role !== 'product_manager')) {
    res.status(401).json({
      error: 'পণ্য আপলোড করতে অ্যাডমিন পাসওয়ার্ড দিয়ে আনলক করুন।',
      code: 'UPLOAD_AUTH_REQUIRED',
    });
    return;
  }
  if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
    res.status(403).json({ error: 'Cross-origin mutation blocked' });
    return;
  }
  next();
}

// Unlock the Product Upload page using the existing Admin password (issues a scoped 8-hour upload-only token)
app.post('/api/products/upload-unlock', authLimiter, (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const row = db
    .prepare(`SELECT admin_password_hash FROM admin_config WHERE id = 1`)
    .get() as { admin_password_hash?: string } | undefined;

  if (!envPass && !row?.admin_password_hash) {
    res.status(503).json({
      error: 'অ্যাডমিন পাসওয়ার্ড এখনো সেট করা হয়নি। প্রথমে অ্যাডমিন প্যানেলে পাসওয়ার্ড সেট করুন।',
    });
    return;
  }
  if (!password || !verifyAdminPasswordValue(password, row?.admin_password_hash || '')) {
    res.status(401).json({
      error: 'ভুল অ্যাডমিন পাসওয়ার্ড। আবার চেষ্টা করুন।',
    });
    return;
  }
  const expiresInSeconds = 8 * 60 * 60;
  const token = signToken(
    { userId: -1, email: 'product-upload@shopnexa.global', role: 'product_manager' },
    expiresInSeconds
  );
  res.json({ ok: true, token, expiresInSeconds });
});

async function persistUploadedImagesToCloud(files: Express.Multer.File[]): Promise<string[]> {
  const results: string[] = [];
  const cloudConfigured = getCloudStatus().configured;
  for (let i = 0; i < files.length; i += 2) {
    const batch = files.slice(i, i + 2);
    const saved = await Promise.all(
      batch.map(async (f) => {
        const savedPath = path.resolve(f.path);
        const realMime = detectMimeFromFile(savedPath, f.mimetype);
        let cloudSaved = await saveCloudMedia(f.filename, savedPath, realMime);
        if (!cloudSaved && cloudConfigured) {
          for (const delay of [500, 1000, 1800]) {
            await new Promise((resolve) => setTimeout(resolve, delay));
            cloudSaved = await saveCloudMedia(f.filename, savedPath, realMime);
            if (cloudSaved) break;
          }
        }
        if (!cloudSaved && cloudConfigured) {
          try {
            fs.unlinkSync(savedPath);
          } catch {
            // ignore cleanup error
          }
          const cloudErr: any = new Error('ছবিটি ক্লাউড স্টোরেজে সংরক্ষণ করা যায়নি। কয়েক সেকেন্ড পর আবার চেষ্টা করুন।');
          cloudErr.status = 503;
          throw cloudErr;
        }
        return `/uploads/${f.filename}`;
      })
    );
    results.push(...saved);
  }
  return results;
}

function formatMulterUploadError(uploadErr: any): string {
  if (uploadErr?.code === 'LIMIT_FILE_SIZE') return 'একটি ছবির সাইজ ২০ MB-এর বেশি। ছোট ছবি দিন।';
  if (uploadErr?.code === 'LIMIT_UNEXPECTED_FILE') return 'একসাথে সর্বোচ্চ ২০টি ছবি আপলোড করা যাবে।';
  return uploadErr?.message || 'Image upload failed.';
}

// Protected product upload endpoints (require Admin session or Admin password unlock)
app.post('/api/products/ai-auto-upload', requireAdminOrUploader, (req, res) => {
  upload.array('images', 20)(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      res.status(400).json({ error: formatMulterUploadError(uploadErr) });
      return;
    }
    try {
      const message = sanitizeString(req.body?.message, 2000);
      const productType: 'own' | 'affiliate' =
        String(req.body?.product_type || 'own').toLowerCase() === 'affiliate' ? 'affiliate' : 'own';
      const files = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];

      if (!message && files.length === 0) {
        res.status(400).json({ error: 'কমপক্ষে একটি ছবি অথবা পণ্যের বিবরণ দিন।' });
        return;
      }

      const images = await persistUploadedImagesToCloud(files);

      const defaultCat = (db.prepare(`SELECT id, name FROM categories ORDER BY sort_order ASC LIMIT 1`).get() as any) || {
        id: 1,
        name: 'General',
      };
      const priceMatch = message.match(/(?:৳|tk|bdt|\$)?\s*(\d{2,6}(?:\.\d{1,2})?)/i);
      const parsedPrice = priceMatch ? Math.max(0, Number(priceMatch[1]) || 0) : 0;
      const firstLine = message.split(/\r?\n/)[0]?.trim() || '';
      const fallbackName = (firstLine || 'New Product Draft').slice(0, 100);

      const draft = {
        name: fallbackName,
        brand: '',
        category_id: Number(defaultCat.id) || 1,
        category_name: String(defaultCat.name || 'General'),
        subcategory: '',
        country_of_origin: productType === 'own' ? 'Bangladesh' : 'Global',
        collection_tag: 'New Arrival',
        original_price: parsedPrice > 0 ? Math.round(parsedPrice * 1.15) : 0,
        selling_price: parsedPrice,
        discount_amount: parsedPrice > 0 ? Math.round(parsedPrice * 0.15) : 0,
        discount_percentage: parsedPrice > 0 ? 13 : 0,
        currency: 'BDT',
        total_stock: 10,
        package_weight: '',
        estimated_delivery: productType === 'own' ? '2-5 business days' : '7-14 business days',
        short_description: message.slice(0, 180) || 'Review and edit product details before saving.',
        full_description: message || 'Review and edit product details before saving.',
        highlights: message ? [message.slice(0, 100)] : [],
        specs: [],
        product_type: productType,
        images,
      };

      res.status(200).json({ ok: true, draft });
    } catch (err: any) {
      logServerError('/api/products/ai-auto-upload POST', err);
      res.status(Number(err?.status) || 500).json({ error: err?.message || 'ড্রাফট তৈরি করা যায়নি। ম্যানুয়াল ফর্ম ব্যবহার করে আবার চেষ্টা করুন।' });
    }
  });
});

app.post('/api/products/upload', requireAdminOrUploader, (req, res) => {
  upload.array('images', 20)(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      res.status(400).json({ error: formatMulterUploadError(uploadErr) });
      return;
    }
    try {
      const name = sanitizeString(req.body?.name, 500);
      const brand = sanitizeString(req.body?.brand, 200);
      const sellingPrice = Math.max(0, parseSafeNumber(req.body?.selling_price, 0));
      const originalPrice = Math.max(sellingPrice, parseSafeNumber(req.body?.original_price, sellingPrice));
      const totalStock = Math.max(0, Math.round(parseSafeNumber(req.body?.total_stock, 10)));
      const rawCatId = Math.round(parseSafeNumber(req.body?.category_id, 1));
      const catRow = db.prepare(`SELECT id FROM categories WHERE id = ?`).get(rawCatId) as any;
      const categoryId = catRow?.id
        ? Number(catRow.id)
        : Number((db.prepare(`SELECT id FROM categories ORDER BY sort_order ASC LIMIT 1`).get() as any)?.id || 1);
      const description = sanitizeString(req.body?.description, 20000);
      const thumbnailUrl = sanitizeString(req.body?.thumbnailUrl, 600);
      const productType: 'own' | 'affiliate' =
        String(req.body?.product_type || 'own').toLowerCase() === 'affiliate' ? 'affiliate' : 'own';

      if (!name) {
        res.status(400).json({ error: 'পণ্যের নাম দেওয়া আবশ্যক।' });
        return;
      }
      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        res.status(400).json({ error: 'সঠিক বিক্রয় মূল্য লিখুন।' });
        return;
      }

      const files = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];
      const uploadedImages = await persistUploadedImagesToCloud(files);
      const images = uploadedImages.length > 0 ? uploadedImages : thumbnailUrl ? [thumbnailUrl] : [];

      const uniqueSuffix = `${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const productCode = `SUB-${uniqueSuffix}`;
      const sku = `SKU-${uniqueSuffix}`;
      const discountAmount = Math.max(0, originalPrice - sellingPrice);
      const discountPercentage = originalPrice > 0 ? Math.round((discountAmount / originalPrice) * 100) : 0;

      // Saved as 'draft' so admin can review before going live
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
          name,
          brand,
          '',
          productType,
          categoryId,
          '',
          description.slice(0, 240),
          description,
          JSON.stringify([]),
          productType === 'own' ? 'Bangladesh' : 'Global',
          JSON.stringify(images),
          '',
          'draft',
          0,
          1,
          0,
          0,
          0,
          0,
          'Submitted',
          originalPrice,
          sellingPrice,
          discountAmount,
          discountPercentage,
          sellingPrice,
          'BDT',
          0,
          0,
          0,
          '',
          '',
          0,
          0,
          '',
          '',
          '',
          '',
          '',
          '',
          JSON.stringify({}),
          JSON.stringify([]),
          totalStock,
          2,
          '',
          productType === 'own' ? '2-5 business days' : '7-14 business days',
          '',
          '',
          0,
          'none',
          null,
          null
        );

      const newId = Number(ins.lastInsertRowid);
      const created = getProductById(newId);
      invalidateStoreCache({ productId: newId });
      scheduleCloudSync(db, DB_PATH);
      res.status(201).json({
        ok: true,
        id: newId,
        status: 'draft',
        message: 'পণ্যটি অ্যাডমিন রিভিউয়ের জন্য ড্রাফট হিসেবে জমা হয়েছে।',
        product: created,
      });
    } catch (err: any) {
      logServerError('/api/products/upload POST', err);
      res.status(Number(err?.status) || 500).json({ error: err?.message || 'পণ্য জমা করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।' });
    }
  });
});

app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = getProductById(id);
    if (!existing) {
      productError(
        res,
        404,
        'product',
        'PRODUCT_NOT_FOUND',
        'সংশোধন করার জন্য পণ্যটি পাওয়া যায়নি।',
        'পেজটি রিলোড করে আবার চেষ্টা করুন।'
      );
      return;
    }

    const b = req.body || {};
    const validated = validateProductInput(b, true, existing);
    if (validated.ok === false) {
      productError(
        res,
        validated.status,
        validated.field,
        validated.code,
        validated.error,
        validated.fixHint
      );
      return;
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

    const updatedProductCode = sanitizeString(b.product_code ?? existing.product_code, 120);
    if (updatedProductCode) {
      const duplicateCode = db
        .prepare(`SELECT id FROM products WHERE product_code = ? AND id != ?`)
        .get(updatedProductCode, id);
      if (duplicateCode) {
        productError(
          res,
          409,
          'product_code',
          'DUPLICATE_PRODUCT_CODE',
          `প্রোডাক্ট কোড "${updatedProductCode}" আগে থেকেই ব্যবহৃত হয়েছে।`,
          'প্রোডাক্ট কোড ঘরটি খালি রাখুন অথবা নতুন একটি কোড দিন।'
        );
        return;
      }
    }

    const normalizedChildren = {
      ...b,
      colors: v.colors,
      sizes: v.sizes,
      variations: v.variations,
    };

    db.transaction(() => {
      db.prepare(
        `UPDATE products SET
          product_code = ?, sku = ?, name = ?, brand = ?, manufacturer = ?, product_type = ?, category_id = ?, subcategory = ?,
          short_description = ?, full_description = ?, highlights_json = ?, country_of_origin = ?, images_json = ?, video_url = ?,
          status = ?, is_featured = ?, is_new_arrival = ?, is_trending = ?, is_best_seller = ?, is_special_offer = ?, is_recommended = ?, collection_tag = ?,
          original_price = ?, selling_price = ?, discount_amount = ?, discount_percentage = ?, sale_price = ?, currency = ?, wholesale_price = ?, shipping_cost = ?, tax_rate = ?, tax_info = ?,
          package_contents = ?, number_of_pieces = ?, package_quantity = ?, package_length = ?, package_width = ?, package_height = ?, package_weight = ?, shipping_weight = ?, included_accessories = ?,
          specs_json = ?, size_chart_json = ?, total_stock = ?, low_stock_threshold = ?, affiliate_url = ?, estimated_delivery = ?, shipping_info = ?, return_policy = ?, validity_value = ?, validity_unit = ?, expires_at = ?, updated_at = datetime('now')
        WHERE id = ?`
      ).run(
        updatedProductCode,
        sanitizeString(b.sku ?? existing.sku, 120),
        v.name,
        sanitizeString(b.brand ?? existing.brand, 200),
        sanitizeString(b.manufacturer ?? existing.manufacturer, 200),
        v.productType,
        v.categoryId,
        sanitizeString(b.subcategory ?? existing.subcategory, 200),
        sanitizeString(b.short_description ?? existing.short_description, 2000),
        sanitizeString(b.full_description ?? existing.full_description, 30000),
        JSON.stringify(Array.isArray(b.highlights) ? b.highlights : existing.highlights),
        sanitizeString(b.country_of_origin ?? existing.country_of_origin, 200),
        JSON.stringify(v.images),
        v.videoUrl,
        v.status,
        b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : existing.is_featured ? 1 : 0,
        b.is_new_arrival !== undefined ? (b.is_new_arrival ? 1 : 0) : existing.is_new_arrival ? 1 : 0,
        b.is_trending !== undefined ? (b.is_trending ? 1 : 0) : existing.is_trending ? 1 : 0,
        b.is_best_seller !== undefined ? (b.is_best_seller ? 1 : 0) : existing.is_best_seller ? 1 : 0,
        b.is_special_offer !== undefined ? (b.is_special_offer ? 1 : 0) : existing.is_special_offer ? 1 : 0,
        b.is_recommended !== undefined ? (b.is_recommended ? 1 : 0) : existing.is_recommended ? 1 : 0,
        sanitizeString(b.collection_tag ?? existing.collection_tag, 200),
        effectiveStoredOriginal,
        v.sellingPrice,
        discountAmount,
        discountPercentage,
        v.salePrice,
        v.currency,
        v.wholesalePrice,
        v.shippingCost,
        Math.max(0, parseSafeNumber(b.tax_rate ?? existing.tax_rate, 0) || 0),
        sanitizeString(b.tax_info ?? existing.tax_info, 500),
        sanitizeString(b.package_contents ?? existing.package_contents, 3000),
        Math.max(0, Math.round(parseSafeNumber(b.number_of_pieces ?? existing.number_of_pieces, 0) || 0)),
        Math.max(0, Math.round(parseSafeNumber(b.package_quantity ?? existing.package_quantity, 0) || 0)),
        sanitizeString(b.package_length ?? existing.package_length, 120),
        sanitizeString(b.package_width ?? existing.package_width, 120),
        sanitizeString(b.package_height ?? existing.package_height, 120),
        sanitizeString(b.package_weight ?? existing.package_weight, 120),
        sanitizeString(b.shipping_weight ?? existing.shipping_weight, 120),
        sanitizeString(b.included_accessories ?? existing.included_accessories, 1000),
        JSON.stringify(b.specs ?? existing.specs),
        JSON.stringify(Array.isArray(b.size_chart) ? b.size_chart : existing.size_chart),
        v.totalStock,
        Math.max(0, Math.round(parseSafeNumber(b.low_stock_threshold ?? existing.low_stock_threshold, 0) || 0)),
        v.affiliateUrl,
        sanitizeString(b.estimated_delivery ?? existing.estimated_delivery, 500),
        sanitizeString(b.shipping_info ?? existing.shipping_info, 2000),
        sanitizeString(b.return_policy ?? existing.return_policy, 2000),
        v.validityValue,
        v.validityUnit,
        v.expiresAt,
        id
      );
      upsertProductChildren(id, normalizedChildren);
    })();

    const updated = getProductById(id);
    if (!updated) {
      productError(
        res,
        500,
        'server',
        'UPDATE_READBACK_FAILED',
        'আপডেট করার পর পণ্যটি পাওয়া যায়নি।',
        'আবার চেষ্টা করুন।'
      );
      return;
    }

    const verification = verifyProductUpload(id, UPLOADS_DIR, {
      expectedImages: v.images,
      expectedCountry: sanitizeString(b.country_of_origin ?? existing.country_of_origin, 80),
      expectedCurrency: v.currency,
      expectedColorCount: v.colors.length,
      expectedSizeCount: v.sizes.length,
      expectedVariationCount: v.variations.length,
      expectedStatus: v.status,
    });

    if (b.bn_translation && typeof b.bn_translation === 'object') {
      const hasManualBn = Boolean(
        b.bn_translation.name?.trim() ||
          b.bn_translation.short_description?.trim() ||
          b.bn_translation.full_description?.trim()
      );
      if (hasManualBn) {
        const manualTr: ProductBnTranslation = {
          name: sanitizeString(b.bn_translation.name, 500),
          subcategory: sanitizeString(b.bn_translation.subcategory, 200),
          collection_tag: sanitizeString(b.bn_translation.collection_tag, 200),
          short_description: sanitizeString(b.bn_translation.short_description, 2000),
          full_description: sanitizeString(b.bn_translation.full_description, 30000),
          highlights: Array.isArray(b.bn_translation.highlights)
            ? b.bn_translation.highlights.map((h: any) => sanitizeString(h, 500)).filter(Boolean)
            : undefined,
          manual: true,
          source_hash: computeProductTranslationHash(updated),
          updated_at: new Date().toISOString(),
        };
        saveProductBnTranslation(updated.id, manualTr);
        updated.bn_translation = manualTr;
      } else {
        saveProductBnTranslation(updated.id, null);
        updated.bn_translation = null;
      }
    }

    checkpointDatabase('PASSIVE');
    invalidateStoreCache({ productId: updated.id });
    scheduleCloudSync(db, DB_PATH);
    scheduleProductTranslationsAndCloudSync(updated.id);
    const refreshedUpdated = getProductById(updated.id) || updated;
    res.json({
      ...refreshedUpdated,
      share_path: `/?product=${updated.id}`,
      verification,
      cloud_synced: true,
      background_sync: true,
    });
  } catch (err: any) {
    logServerError('/api/admin/products PUT', err);
    productError(
      res,
      400,
      'server',
      'UPDATE_FAILED',
      'পণ্যটি আপডেট করা যায়নি।',
      'সব তথ্য যাচাই করে আবার সংরক্ষণ করার চেষ্টা করুন।'
    );
  }
});

app.post('/api/admin/products/:id/client-translation', requireAdmin, async (req, res) => {
  try {
    const pid = Number(req.params.id);
    if (!Number.isInteger(pid) || pid <= 0) {
      res.status(404).json({ ok: false, error: 'Product not found' });
      return;
    }
    const prod = getProductById(pid);
    if (!prod) {
      res.status(404).json({ ok: false, error: 'Product not found' });
      return;
    }
    const lang = parseRequestedTranslationLang(req.body?.lang, 'bn');
    const trBody = req.body?.translation;
    if (!trBody || typeof trBody !== 'object') {
      res.status(400).json({ ok: false, error: 'Translation payload required' });
      return;
    }

    const cleanSpecs: Record<string, string> = {};
    if (trBody.specs && typeof trBody.specs === 'object' && !Array.isArray(trBody.specs)) {
      for (const [k, v] of Object.entries(trBody.specs)) {
        const cleanK = sanitizeString(String(k), 120);
        const cleanV = sanitizeString(String(v), 500);
        if (cleanK) cleanSpecs[cleanK] = cleanV;
      }
    }

    const cleanTr: ProductBnTranslation = {
      name: sanitizeString(trBody.name, 500) || prod.name,
      subcategory: sanitizeString(trBody.subcategory, 200),
      collection_tag: sanitizeString(trBody.collection_tag, 200),
      short_description: sanitizeString(trBody.short_description, 2000),
      full_description: sanitizeString(trBody.full_description, 30000),
      highlights: Array.isArray(trBody.highlights)
        ? trBody.highlights.map((h: any) => sanitizeString(String(h), 500)).filter(Boolean)
        : prod.highlights,
      tax_info: sanitizeString(trBody.tax_info, 500),
      package_contents: sanitizeString(trBody.package_contents, 1000),
      included_accessories: sanitizeString(trBody.included_accessories, 1000),
      shipping_info: sanitizeString(trBody.shipping_info, 2000),
      return_policy: sanitizeString(trBody.return_policy, 2000),
      color_names: Array.isArray(trBody.color_names)
        ? trBody.color_names.map((n: any, idx: number) => sanitizeString(String(n), 120) || prod.colors[idx]?.name || '')
        : undefined,
      variation_names: Array.isArray(trBody.variation_names)
        ? trBody.variation_names.map(
            (n: any, idx: number) =>
              sanitizeString(String(n), 160) || prod.variations[idx]?.variant_name || prod.variations[idx]?.model_name || ''
          )
        : undefined,
      specs: cleanSpecs,
      source_hash: trBody.source_hash === 'retry_pending' ? 'retry_pending' : computeProductTranslationHash(prod),
      updated_at: new Date().toISOString(),
    };

    saveProductTranslation(pid, lang, cleanTr);
    checkpointDatabase('PASSIVE');
    invalidateStoreCache({ productId: pid });
    const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);
    res.json({ ok: true, id: pid, lang, translation: cleanTr, cloud_synced: cloudSynced });
  } catch (err) {
    logServerError('/api/admin/products/:id/client-translation', err);
    res.status(500).json({ ok: false, error: 'Failed to save translation' });
  }
});

app.post('/api/admin/products/bulk-status', requireAdmin, async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(rawIds.map((v: unknown) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0))
    ) as number[];
    const status = sanitizeString(req.body?.status, 20);
    if (!ids.length || !['active', 'draft', 'out_of_stock'].includes(status)) {
      res.status(400).json({ error: 'Valid product IDs and status are required.' });
      return;
    }

    const placeholders = ids.map(() => '?').join(',');
    const result = db
      .prepare(`UPDATE products SET status = ?, updated_at = datetime('now') WHERE id IN (${placeholders})`)
      .run(status, ...ids);

    checkpointDatabase('PASSIVE');
    invalidateStoreCache();
    const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);
    res.json({ success: true, updatedCount: result.changes, status, cloud_synced: cloudSynced });
  } catch (err) {
    logServerError('/api/admin/products/bulk-status POST', err);
    res.status(500).json({ error: 'অনেকগুলো পণ্যের স্ট্যাটাস একসাথে আপডেট করা যায়নি।' });
  }
});

app.post('/api/admin/products/bulk-delete', requireAdmin, async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(rawIds.map((v: unknown) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0))
    ) as number[];
    if (!ids.length) {
      res.status(400).json({ error: 'Select at least one product to delete.' });
      return;
    }

    const candidateUrls: string[] = [];
    const deletedIds: number[] = [];
    const skippedOrderIds: number[] = [];

    db.transaction(() => {
      const checkOrderStmt = db.prepare(`SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1`);
      const getProdMediaStmt = db.prepare(`SELECT images_json, video_url FROM products WHERE id = ?`);
      const getColorMediaStmt = db.prepare(`SELECT images_json FROM product_colors WHERE product_id = ?`);
      const getVarMediaStmt = db.prepare(`SELECT image_url FROM product_variations WHERE product_id = ?`);
      const delCartStmt = db.prepare(`DELETE FROM cart_items WHERE product_id = ?`);
      const delWishStmt = db.prepare(`DELETE FROM wishlist_items WHERE product_id = ?`);
      const delRevStmt = db.prepare(`DELETE FROM reviews WHERE product_id = ?`);
      const delAffStmt = db.prepare(`DELETE FROM affiliate_clicks WHERE product_id = ?`);
      const delProdStmt = db.prepare(`DELETE FROM products WHERE id = ?`);

      for (const pid of ids) {
        if (checkOrderStmt.get(pid)) {
          skippedOrderIds.push(pid);
          continue;
        }
        const pRow = getProdMediaStmt.get(pid) as { images_json?: string; video_url?: string } | undefined;
        if (pRow) {
          try {
            const imgs = JSON.parse(pRow.images_json || '[]');
            if (Array.isArray(imgs)) candidateUrls.push(...imgs.filter((u) => typeof u === 'string'));
          } catch {
            // ignore
          }
          if (pRow.video_url) candidateUrls.push(pRow.video_url);
        }
        for (const cRow of getColorMediaStmt.all(pid) as Array<{ images_json?: string }>) {
          try {
            const imgs = JSON.parse(cRow.images_json || '[]');
            if (Array.isArray(imgs)) candidateUrls.push(...imgs.filter((u) => typeof u === 'string'));
          } catch {
            // ignore
          }
        }
        for (const vRow of getVarMediaStmt.all(pid) as Array<{ image_url?: string }>) {
          if (vRow.image_url) candidateUrls.push(vRow.image_url);
        }

        delCartStmt.run(pid);
        delWishStmt.run(pid);
        delRevStmt.run(pid);
        delAffStmt.run(pid);
        const info = delProdStmt.run(pid);
        if (info.changes > 0) deletedIds.push(pid);
      }
    })();

    const cleanedMediaCount = cleanupUnusedMediaUrls(candidateUrls);
    invalidateStoreCache();
    await syncDatabaseToCloudNow(db, DB_PATH, { forceEmptyOverwrite: true });
    res.json({
      success: true,
      deletedCount: deletedIds.length,
      deletedIds,
      skippedOrderIds,
      cleanedMediaCount,
    });
  } catch (err) {
    logServerError('/api/admin/products/bulk-delete POST', err);
    res.status(500).json({ error: 'নির্বাচিত পণ্যগুলো মুছে ফেলা যায়নি।' });
  }
});

app.delete('/api/admin/products/all', requireAdmin, async (_req, res) => {
  try {
    const candidateUrls: string[] = [];
    for (const row of db.prepare(`SELECT images_json, video_url FROM products WHERE id NOT IN (SELECT DISTINCT product_id FROM order_items)`).all() as any[]) {
      try {
        const imgs = JSON.parse(row.images_json || '[]');
        if (Array.isArray(imgs)) candidateUrls.push(...imgs.filter((u: unknown) => typeof u === 'string'));
      } catch {
        // ignore
      }
      if (row.video_url) candidateUrls.push(row.video_url);
    }

    const result = db.transaction(() => {
      db.prepare(`DELETE FROM cart_items`).run();
      db.prepare(`DELETE FROM wishlist_items`).run();
      db.prepare(`DELETE FROM reviews WHERE product_id NOT IN (SELECT DISTINCT product_id FROM order_items)`).run();
      db.prepare(`DELETE FROM affiliate_clicks WHERE product_id NOT IN (SELECT DISTINCT product_id FROM order_items)`).run();
      const del = db.prepare(`DELETE FROM products WHERE id NOT IN (SELECT DISTINCT product_id FROM order_items)`).run();
      const remaining = (db.prepare(`SELECT COUNT(*) AS cnt FROM products`).get() as { cnt: number }).cnt;
      return { deletedCount: del.changes, remainingCount: remaining };
    })();
    const cleanedMediaCount = cleanupUnusedMediaUrls(candidateUrls);
    invalidateStoreCache();
    await syncDatabaseToCloudNow(db, DB_PATH, { forceEmptyOverwrite: true });
    res.json({ success: true, ...result, cleanedMediaCount });
  } catch (err) {
    logServerError('/api/admin/products/all DELETE', err);
    res.status(500).json({ error: 'সব পণ্য মুছে ফেলা যায়নি।' });
  }
});

app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = getProductById(id);
    if (!existing) {
      productError(
        res,
        404,
        'product',
        'PRODUCT_NOT_FOUND',
        'মুছে ফেলার জন্য পণ্যটি পাওয়া যায়নি।',
        'তালিকা রিফ্রেশ করে আবার দেখুন।'
      );
      return;
    }
    const candidateUrls = [
      ...(existing.images || []),
      existing.video_url || '',
      ...existing.colors.flatMap((c) => c.images || []),
      ...existing.variations.map((v) => v.image_url || ''),
    ].filter(Boolean);

    db.prepare(`DELETE FROM products WHERE id = ?`).run(id);
    const cleanedMediaCount = cleanupUnusedMediaUrls(candidateUrls);
    checkpointDatabase('PASSIVE');
    invalidateStoreCache({ productId: id });
    await syncDatabaseToCloudNow(db, DB_PATH, { forceEmptyOverwrite: true });
    res.json({ success: true, deletedId: id, cleanedMediaCount });
  } catch (err) {
    logServerError('/api/admin/products DELETE', err);
    productError(
      res,
      400,
      'product',
      'DELETE_REFERENCED',
      'এই পণ্যটি ইতিমধ্যে ক্রেতার অর্ডারে যুক্ত থাকায় স্থায়ীভাবে মুছে ফেলা যাবে না।',
      'পণ্যটি মুছে ফেলার বদলে এডিট করে স্ট্যাটাস "খসড়া (Draft)" করে দিন — তাহলে ওয়েবসাইট থেকে লুকানো থাকবে।'
    );
  }
});

// Admin Order Management
app.get('/api/admin/orders', requireAdmin, (_req, res) => {
  const rows = db.prepare(`SELECT * FROM orders ORDER BY id DESC`).all() as any[];
  res.json(rows.map(hydrateOrder));
});

app.put('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const b = req.body || {};
  const nextStatus = sanitizeString(b.order_status || existing.order_status, 40) as OrderStatus;
  const nextPayStatus = sanitizeString(b.payment_status || existing.payment_status, 30) as PaymentStatus;
  const trackingNumber = sanitizeString(b.tracking_number ?? existing.tracking_number, 100);
  const courierId = b.courier_id !== undefined ? (b.courier_id ? Number(b.courier_id) : null) : existing.courier_id;

  db.prepare(
    `UPDATE orders
     SET order_status = ?, payment_status = ?, tracking_number = ?, courier_id = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextStatus, nextPayStatus, trackingNumber, courierId, sanitizeString(b.notes ?? existing.notes, 400), id);

  if (nextPayStatus !== existing.payment_status) {
    db.prepare(
      `UPDATE payment_records SET status = ?, verified_by = 'Administrator', verified_at = datetime('now') WHERE order_id = ?`
    ).run(nextPayStatus, id);
  }

  if (existing.user_id && nextStatus !== existing.order_status) {
    createNotification(
      existing.user_id,
      'order_status',
      `Order ${existing.order_number} Updated`,
      `Status changed to ${nextStatus}${trackingNumber ? ` · Tracking: ${trackingNumber}` : ''}.`
    );
  }

  void sendTelegramAlert(
    'order_status',
    `Order ${existing.order_number} -> ${nextStatus} (Payment: ${nextPayStatus})${trackingNumber ? ` | Tracking: ${trackingNumber}` : ''}`
  );

  checkpointDatabase('PASSIVE');
  scheduleCloudSync(db, DB_PATH);
  res.json(hydrateOrder(db.prepare(`SELECT * FROM orders WHERE id = ?`).get(id)));
});

// Admin Customers
app.get('/api/admin/customers', requireAdmin, (_req, res) => {
  const users = db
    .prepare(`SELECT id, name, email, phone, role, avatar_url, status, created_at FROM users WHERE role = 'customer' ORDER BY id DESC`)
    .all() as any[];
  const enriched = users.map((u) => {
    const orders = db.prepare(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`).all(u.id) as any[];
    const addresses = db.prepare(`SELECT * FROM addresses WHERE user_id = ?`).all(u.id) as any[];
    return {
      ...u,
      order_count: orders.length,
      total_spent: orders.reduce((s, o) => s + Number(o.final_total || 0), 0),
      addresses,
      orders: orders.map(hydrateOrder),
    };
  });
  res.json(enriched);
});

app.put('/api/admin/customers/:id/status', requireAdmin, (req, res) => {
  const status = req.body.status === 'suspended' ? 'suspended' : 'active';
  db.prepare(`UPDATE users SET status = ? WHERE id = ? AND role = 'customer'`).run(status, Number(req.params.id));
  res.json({ success: true, status });
});

// Admin Affiliate Click Reports
app.get('/api/admin/affiliate-reports', requireAdmin, (_req, res) => {
  const clicks = db
    .prepare(
      `SELECT ac.*, p.name AS product_name, p.product_code, p.affiliate_url
       FROM affiliate_clicks ac
       LEFT JOIN products p ON p.id = ac.product_id
       ORDER BY ac.id DESC
       LIMIT 200`
    )
    .all();
  const byProduct = db
    .prepare(
      `SELECT p.id, p.name, p.product_code, p.affiliate_url, COUNT(ac.id) AS click_count
       FROM products p
       LEFT JOIN affiliate_clicks ac ON ac.product_id = p.id
       WHERE p.product_type = 'affiliate'
       GROUP BY p.id
       ORDER BY click_count DESC`
    )
    .all();
  res.json({ clicks, byProduct });
});

// Admin Coupons
app.get('/api/admin/coupons', requireAdmin, (_req, res) => {
  const rows = db.prepare(`SELECT * FROM coupons ORDER BY id DESC`).all() as any[];
  res.json(rows.map((r) => ({ ...r, is_active: r.is_active === 1 })));
});

app.post('/api/admin/coupons', requireAdmin, (req, res) => {
  const b = req.body || {};
  const code = sanitizeString(b.code, 40).toUpperCase();
  if (!code) {
    res.status(400).json({ error: 'Coupon code is required.' });
    return;
  }
  const result = db
    .prepare(
      `INSERT INTO coupons (code, discount_type, discount_value, min_order_value, max_uses, expires_at, is_active, campaign_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      b.discount_type === 'fixed' ? 'fixed' : 'percentage',
      Number(b.discount_value || 10),
      Number(b.min_order_value || 0),
      Math.max(1, Number(b.max_uses || 100)),
      sanitizeString(b.expires_at, 40),
      b.is_active === false ? 0 : 1,
      sanitizeString(b.campaign_name, 100)
    );
  const created = db.prepare(`SELECT * FROM coupons WHERE id = ?`).get(result.lastInsertRowid) as any;
  res.status(201).json({ ...created, is_active: created.is_active === 1 });
});

app.delete('/api/admin/coupons/:id', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM coupons WHERE id = ?`).run(Number(req.params.id));
  res.json({ success: true });
});

// Admin Reviews Moderation
app.get('/api/admin/reviews', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, p.name AS product_name
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       ORDER BY r.id DESC`
    )
    .all() as any[];
  res.json(
    rows.map((r) => ({
      ...r,
      images: JSON.parse(r.images_json || '[]'),
      is_verified_purchase: r.is_verified_purchase === 1,
    }))
  );
});

app.put('/api/admin/reviews/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT product_id, status, answer FROM reviews WHERE id = ?`).get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Review not found' });
    return;
  }
  const status = ['pending', 'approved', 'rejected'].includes(req.body.status) ? req.body.status : existing.status;
  const answer = sanitizeString(req.body.answer ?? existing.answer, 1000);
  db.prepare(`UPDATE reviews SET status = ?, answer = ? WHERE id = ?`).run(status, answer, id);
  recalculateProductRating(existing.product_id);
  invalidateStoreCache({ productId: Number(existing.product_id), clearSitemap: false });
  res.json({ success: true });
});

// Admin Shipping Zones & Couriers
app.get('/api/admin/shipping', requireAdmin, (_req, res) => {
  const zones = (db.prepare(`SELECT * FROM shipping_zones ORDER BY id ASC`).all() as any[]).map((z) => ({
    ...z,
    is_active: z.is_active === 1,
  }));
  const couriers = (db.prepare(`SELECT * FROM couriers ORDER BY id ASC`).all() as any[]).map((c) => ({
    ...c,
    is_active: c.is_active === 1,
  }));
  res.json({ zones, couriers });
});

app.post('/api/admin/shipping-zones', requireAdmin, (req, res) => {
  const b = req.body || {};
  const zoneName = sanitizeString(b.name, 100);
  const zoneCountry = normalizeCountryName(b.country);
  if (!zoneName || !zoneCountry) {
    res.status(400).json({ error: 'Shipping zone name and country are required.' });
    return;
  }
  const resIns = db
    .prepare(
      `INSERT INTO shipping_zones (name, country, district, area, base_fee, per_kg_fee, free_shipping_threshold, estimated_days, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      zoneName,
      zoneCountry,
      normalizeDistrictName(b.district),
      sanitizeString(b.area, 100),
      Math.max(0, Number(b.base_fee || 0)),
      Math.max(0, Number(b.per_kg_fee || 0)),
      Math.max(0, Number(b.free_shipping_threshold || 0)),
      sanitizeString(b.estimated_days, 80)
    );
  invalidateStoreCache({ clearSitemap: false });
  res.status(201).json(db.prepare(`SELECT * FROM shipping_zones WHERE id = ?`).get(resIns.lastInsertRowid));
});

app.delete('/api/admin/shipping-zones/:id', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM shipping_zones WHERE id = ?`).run(Number(req.params.id));
  invalidateStoreCache({ clearSitemap: false });
  res.json({ success: true });
});

app.post('/api/admin/couriers', requireAdmin, (req, res) => {
  const b = req.body || {};
  const courierName = sanitizeString(b.name, 100);
  if (!courierName) {
    res.status(400).json({ error: 'Courier name is required.' });
    return;
  }
  const tmpl = sanitizeString(b.tracking_url_template, 300);
  if (tmpl && !isValidSafeUrl(tmpl)) {
    res.status(400).json({ error: 'Invalid tracking URL template.' });
    return;
  }
  const resIns = db
    .prepare(
      `INSERT INTO couriers (name, contact_phone, tracking_url_template, supported_regions, base_rate, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`
    )
    .run(
      courierName,
      sanitizeString(b.contact_phone, 40),
      tmpl,
      sanitizeString(b.supported_regions, 120),
      Math.max(0, Number(b.base_rate || 0))
    );
  res.status(201).json(db.prepare(`SELECT * FROM couriers WHERE id = ?`).get(resIns.lastInsertRowid));
});

app.put('/api/admin/couriers/:id', requireAdmin, (req, res) => {
  const b = req.body || {};
  const tmpl = sanitizeString(b.tracking_url_template, 300);
  if (tmpl && !isValidSafeUrl(tmpl)) {
    res.status(400).json({ error: 'Invalid tracking URL template.' });
    return;
  }
  db.prepare(
    `UPDATE couriers SET name = ?, contact_phone = ?, tracking_url_template = ?, supported_regions = ?, base_rate = ?, is_active = ? WHERE id = ?`
  ).run(
    sanitizeString(b.name, 100),
    sanitizeString(b.contact_phone, 40),
    tmpl,
    sanitizeString(b.supported_regions, 120),
    Math.max(0, Number(b.base_rate || 0)),
    b.is_active === false ? 0 : 1,
    Number(req.params.id)
  );
  res.json({ success: true });
});

app.delete('/api/admin/couriers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare(`UPDATE orders SET courier_id = NULL WHERE courier_id = ?`).run(id);
  db.prepare(`DELETE FROM couriers WHERE id = ?`).run(id);
  res.json({ success: true });
});

// Admin Payment Settings & Records
app.get('/api/admin/payments', requireAdmin, (_req, res) => {
  const settings = (db.prepare(`SELECT * FROM payment_settings ORDER BY id ASC`).all() as any[]).map((p) => ({
    ...p,
    is_enabled: p.is_enabled === 1,
    sandbox_mode: p.sandbox_mode === 1,
    env_configured: isGatewayEnvConfigured(p.gateway),
  }));
  const records = db
    .prepare(
      `SELECT pr.*, o.order_number, o.customer_name
       FROM payment_records pr
       LEFT JOIN orders o ON o.id = pr.order_id
       ORDER BY pr.id DESC
       LIMIT 150`
    )
    .all();
  res.json({ settings, records });
});

app.put('/api/admin/payments/:gateway', requireAdmin, (req, res) => {
  const gateway = sanitizeString(req.params.gateway, 40);
  const b = req.body || {};
  const result = db
    .prepare(
      `UPDATE payment_settings
       SET is_enabled = ?, display_name = ?, instructions = ?, merchant_number = ?, sandbox_mode = ?, updated_at = datetime('now')
       WHERE gateway = ?`
    )
    .run(
      b.is_enabled ? 1 : 0,
      sanitizeString(b.display_name, 100),
      sanitizeString(b.instructions, 500),
      sanitizeString(b.merchant_number, 60),
      b.sandbox_mode ? 1 : 0,
      gateway
    );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Payment gateway not found' });
    return;
  }
  checkpointDatabase('PASSIVE');
  invalidateStoreCache({ clearSitemap: false });
  res.json({ success: true });
});

app.post('/api/payments/verify-trx', authLimiter, async (req, res) => {
  try {
    const gatewayRaw = sanitizeString(req.body?.gateway, 20).toLowerCase();
    if (gatewayRaw !== 'bkash' && gatewayRaw !== 'nagad') {
      res.status(400).json({ error: 'Only bKash and Nagad Send Money TrxID checks are supported.' });
      return;
    }
    const transactionId = sanitizeString(req.body?.transactionId, 60).toUpperCase();
    const amount = Number(req.body?.amount || 0);
    const existing = transactionId
      ? (db
          .prepare(`SELECT id FROM payment_records WHERE UPPER(TRIM(transaction_id)) = ? LIMIT 1`)
          .get(transactionId) as { id?: number } | undefined)
      : undefined;

    const result = await analyzeTrxIdWithAi({
      gateway: gatewayRaw,
      transactionId,
      amount: Number.isFinite(amount) && amount > 0 ? amount : undefined,
      isDuplicate: Boolean(existing?.id),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to verify TrxID.' });
  }
});

app.post('/api/admin/payments/verify-trx', requireAdmin, async (req, res) => {
  try {
    const gatewayRaw = sanitizeString(req.body?.gateway, 20).toLowerCase();
    if (gatewayRaw !== 'bkash' && gatewayRaw !== 'nagad') {
      res.status(400).json({ error: 'Only bKash and Nagad Send Money TrxID checks are supported.' });
      return;
    }
    const transactionId = sanitizeString(req.body?.transactionId, 60).toUpperCase();
    const recordId = Number(req.body?.recordId || 0);
    const amount = Number(req.body?.amount || 0);
    const existing = transactionId
      ? (db
          .prepare(
            recordId > 0
              ? `SELECT id FROM payment_records WHERE UPPER(TRIM(transaction_id)) = ? AND id != ? LIMIT 1`
              : `SELECT id FROM payment_records WHERE UPPER(TRIM(transaction_id)) = ? LIMIT 1`
          )
          .get(...(recordId > 0 ? [transactionId, recordId] : [transactionId])) as { id?: number } | undefined)
      : undefined;

    const result = await analyzeTrxIdWithAi({
      gateway: gatewayRaw,
      transactionId,
      amount: Number.isFinite(amount) && amount > 0 ? amount : undefined,
      isDuplicate: Boolean(existing?.id),
    });

    if (recordId > 0) {
      const label =
        result.verdict === 'likely_valid'
          ? 'AI: ফরম্যাট সঠিক'
          : result.verdict === 'suspicious'
          ? 'AI: সন্দেহজনক'
          : 'AI: অবৈধ';
      const noteText = `[${label}${result.aiUsed ? ' • Gemini' : ''}] ${result.reasonBn}`;
      db.prepare(`UPDATE payment_records SET notes = ? WHERE id = ?`).run(noteText.slice(0, 500), recordId);
      checkpointDatabase('PASSIVE');
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to verify TrxID.' });
  }
});

// Admin Website Settings & Backup
app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const urlFields = [
    'facebook_url',
    'youtube_url',
    'telegram_channel_url',
    'instagram_url',
    'telegram_support_url',
    'hero_image',
    'logo_url',
    'android_apk_url',
  ];
  for (const f of urlFields) {
    if (b[f] && !isValidSafeUrl(b[f])) {
      res.status(400).json({ error: `Invalid URL provided for ${f}` });
      return;
    }
  }
  const saved = saveSiteSettings(b);
  checkpointDatabase('PASSIVE');
  invalidateStoreCache();
  const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);
  res.json({ ...saved, telegram_configured: isTelegramConfigured(), cloud_synced: cloudSynced });
});

app.post('/api/admin/upload-apk', requireAdmin, (req, res) => {
  apkUpload.single('apk')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'APK upload failed';
      res.status(400).json({ error: msg });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please select a valid .apk file.' });
      return;
    }

    const savedPath = path.resolve(req.file.path);
    try {
      const fd = fs.openSync(savedPath, 'r');
      const header = Buffer.alloc(4);
      fs.readSync(fd, header, 0, 4, 0);
      fs.closeSync(fd);
      if (header[0] !== 0x50 || header[1] !== 0x4b || header[2] !== 0x03 || header[3] !== 0x04) {
        fs.unlinkSync(savedPath);
        res.status(400).json({ error: 'Invalid .apk package signature. Please upload a valid Android .apk file.' });
        return;
      }
    } catch {
      try {
        if (fs.existsSync(savedPath)) fs.unlinkSync(savedPath);
      } catch {
        // ignore cleanup error
      }
      res.status(500).json({ error: 'Could not verify uploaded APK file.' });
      return;
    }

    const apkPublicUrl = `/uploads/${req.file.filename}`;
    const cloudSaved = await saveCloudMedia(req.file.filename, savedPath, 'application/vnd.android.package-archive');
    const saved = saveSiteSettings({ android_apk_url: apkPublicUrl });
    checkpointDatabase('PASSIVE');
    invalidateStoreCache();
    scheduleCloudSync(db, DB_PATH);

    res.json({
      ok: true,
      url: apkPublicUrl,
      filename: req.file.filename,
      size: req.file.size,
      cloud_saved: cloudSaved,
      settings: { ...saved, telegram_configured: isTelegramConfigured() },
    });
  });
});

app.get('/api/admin/telegram/config', requireAdmin, (_req, res) => {
  res.json(getTelegramConfigSummary());
});

app.put('/api/admin/telegram/config', requireAdmin, async (req, res) => {
  try {
    const rawToken = typeof req.body?.botToken === 'string' ? req.body.botToken : '';
    const rawChatId = typeof req.body?.chatId === 'string' ? req.body.chatId : '';
    const normalizedToken = normalizeTelegramBotToken(rawToken);
    let normalizedChatId = normalizeTelegramChatId(rawChatId) || extractChatIdFromTelegramUrl(rawToken);

    if (normalizedToken && !isValidTelegramBotToken(normalizedToken)) {
      res.status(400).json({
        error: 'সঠিক Telegram Bot Token বা API লিঙ্ক দিন (যেমন: 123456789:ABCdef...)।',
      });
      return;
    }

    const tokenToUse = normalizedToken || getSavedDbTelegramToken();
    if (!tokenToUse) {
      res.status(400).json({
        error: 'প্রথমে Telegram Bot Token বা API লিঙ্ক পেস্ট করুন।',
      });
      return;
    }

    let detectedBotUsername = '';
    if (!normalizedChatId) {
      const detected = await detectTelegramChatId(tokenToUse);
      if (detected.ok && detected.chatId) {
        normalizedChatId = detected.chatId;
        detectedBotUsername = detected.botUsername || '';
      } else {
        saveDbTelegramCredentials(normalizedToken || '', '');
        checkpointDatabase('PASSIVE');
        void syncDatabaseToCloudNow(db, DB_PATH);
        res.status(400).json({
          error:
            detected.error ||
            'Bot Token সেভ করা হয়েছে, কিন্তু Chat ID পাওয়া যায়নি। বটে Start চেপে আবার চেষ্টা করুন অথবা Chat ID লিখুন।',
          tokenSaved: true,
          botUsername: detected.botUsername || '',
          telegramConfig: getTelegramConfigSummary(),
          securitySummary: buildAdminSecuritySummaryPayload(),
        });
        return;
      }
    }

    if (!isValidTelegramChatId(normalizedChatId)) {
      res.status(400).json({
        error: 'সঠিক Telegram Chat ID দিন (যেমন: 123456789 বা -100... অথবা @channel)।',
      });
      return;
    }

    saveDbTelegramCredentials(normalizedToken || '', normalizedChatId);
    checkpointDatabase('PASSIVE');
    const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);
    invalidateStoreCache();

    const securitySummary = buildAdminSecuritySummaryPayload();
    res.json({
      success: true,
      cloudSynced,
      botUsername: detectedBotUsername,
      telegramConfig: securitySummary.telegramConfig,
      securitySummary,
    });
  } catch (err) {
    logServerError('/api/admin/telegram/config PUT', err);
    res.status(500).json({ error: 'টেলিগ্রাম সেটিংস সেভ করা যায়নি। আবার চেষ্টা করুন।' });
  }
});

app.post('/api/admin/telegram/detect-chat-id', requireAdmin, async (req, res) => {
  const rawToken = typeof req.body?.botToken === 'string' ? req.body.botToken : '';
  const result = await detectTelegramChatId(rawToken);
  res.status(result.ok ? 200 : 400).json(result);
});

app.delete('/api/admin/telegram/config', requireAdmin, async (_req, res) => {
  try {
    clearDbTelegramCredentials();
    checkpointDatabase('PASSIVE');
    const cloudSynced = await syncDatabaseToCloudNow(db, DB_PATH);
    invalidateStoreCache();
    const securitySummary = buildAdminSecuritySummaryPayload();
    res.json({
      success: true,
      cloudSynced,
      telegramConfig: securitySummary.telegramConfig,
      securitySummary,
    });
  } catch (err) {
    logServerError('/api/admin/telegram/config DELETE', err);
    res.status(500).json({ error: 'টেলিগ্রাম সেটিংস মুছতে সমস্যা হয়েছে।' });
  }
});

app.post('/api/admin/telegram/test', requireAdmin, async (_req, res) => {
  if (!isTelegramConfigured()) {
    res.status(400).json({
      sent: false,
      error: 'টেলিগ্রাম বট এখনো চালু হয়নি। “ওয়েবসাইট, পাসওয়ার্ড ও ব্যাকআপ” ট্যাবে Bot Token ও Chat ID সেভ করুন।',
    });
    return;
  }
  const result = await sendTelegramTestAlert();
  res.status(result.sent ? 200 : 400).json(result);
});

const downloadTickets = new Map<string, { type: 'zip' | 'backup' | 'github-zip'; expiresAt: number }>();

function authorizeAdminOrDownloadTicket(
  req: AuthenticatedRequest,
  res: express.Response,
  expectedType: 'zip' | 'backup' | 'github-zip'
): boolean {
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
  if (ticket) {
    const entry = downloadTickets.get(ticket);
    downloadTickets.delete(ticket);
    if (entry && entry.type === expectedType && entry.expiresAt > Date.now()) {
      return true;
    }
    res.status(403).json({ error: 'Invalid or expired download ticket. Please retry from Dashboard.' });
    return false;
  }
  if (!req.auth || req.auth.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required' });
    return false;
  }
  return true;
}

app.post('/api/admin/download-ticket', requireAdmin, (req, res) => {
  const now = Date.now();
  for (const [k, v] of downloadTickets.entries()) {
    if (v.expiresAt <= now) downloadTickets.delete(k);
  }
  const rawType = req.body?.type;
  const type: 'zip' | 'backup' | 'github-zip' =
    rawType === 'backup' ? 'backup' : rawType === 'github-zip' ? 'github-zip' : 'zip';
  const ticket = crypto.randomBytes(24).toString('hex');
  downloadTickets.set(ticket, { type, expiresAt: now + 60_000 });
  res.json({ ticket });
});

app.get('/api/admin/backup', (req, res) => {
  if (!authorizeAdminOrDownloadTicket(req as AuthenticatedRequest, res, 'backup')) return;
  if (!fs.existsSync(DB_PATH)) {
    res.status(404).json({ error: 'Database file not found' });
    return;
  }
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // proceed even if WAL checkpoint is unsupported
  }
  res.setHeader('Cache-Control', 'no-store');
  res.download(DB_PATH, `shopnexa-backup-${new Date().toISOString().slice(0, 10)}.db`);
});

app.post('/api/admin/restore-backup', requireAdmin, (req, res) => {
  backupUpload.single('database')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'Invalid backup file upload';
      res.status(400).json({ error: msg });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please select a .db or .zip backup file to restore' });
      return;
    }
    const uploadedPath = path.resolve(req.file.path);
    const extractedTempFiles: string[] = [];
    try {
      if (!uploadedPath.startsWith(TMP_RESTORE_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload file path' });
        return;
      }

      const origExt = path.extname(req.file.originalname || uploadedPath).toLowerCase();
      if (origExt === '.zip') {
        const zip = new AdmZip(uploadedPath);
        const entries = zip.getEntries();
        const dbEntry = entries.find(
          (e) => !e.isDirectory && (e.entryName === 'data/shopnexa.db' || e.entryName.endsWith('/shopnexa.db') || e.entryName === 'shopnexa.db')
        );
        if (!dbEntry) {
          res.status(400).json({ error: 'ZIP archive does not contain data/shopnexa.db' });
          return;
        }
        const tempDbPath = path.join(TMP_RESTORE_DIR, `zip-db-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`);
        fs.writeFileSync(tempDbPath, dbEntry.getData());
        extractedTempFiles.push(tempDbPath);

        const result = restoreDatabaseFromFile(tempDbPath);
        let restoredImagesCount = 0;
        const uploadsBase = path.resolve(UPLOADS_DIR) + path.sep;
        for (const entry of entries) {
          if (entry.isDirectory) continue;
          const normalizedName = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
          if (!normalizedName.startsWith('uploads/')) continue;
          const relSub = normalizedName.slice('uploads/'.length);
          if (!relSub || relSub.includes('..')) continue;
          const fileBase = path.basename(relSub);
          const destPath = path.resolve(UPLOADS_DIR, fileBase);
          if (!destPath.startsWith(uploadsBase)) continue;
          fs.writeFileSync(destPath, entry.getData());
          await saveCloudMedia(fileBase, destPath);
          restoredImagesCount += 1;
        }
        checkpointDatabase('TRUNCATE');
        invalidateStoreCache();
        await syncDatabaseToCloudNow(db, DB_PATH, { forceEmptyOverwrite: true });
        res.json({
          success: true,
          restoredTables: result.restoredTables,
          restoredImagesCount,
          counts: result.counts,
        });
        return;
      }

      const result = restoreDatabaseFromFile(uploadedPath);
      checkpointDatabase('TRUNCATE');
      invalidateStoreCache();
      await syncDatabaseToCloudNow(db, DB_PATH, { forceEmptyOverwrite: true });
      res.json({
        success: true,
        restoredTables: result.restoredTables,
        restoredImagesCount: 0,
        counts: result.counts,
      });
    } catch (err) {
      logServerError('/api/admin/restore-backup', err);
      const message = err instanceof Error ? err.message : 'Database restore failed';
      res.status(400).json({ error: message });
    } finally {
      for (const tmp of [uploadedPath, ...extractedTempFiles]) {
        try {
          if (fs.existsSync(tmp)) {
            fs.unlinkSync(tmp);
          }
        } catch {
          // ignore temp cleanup failure
        }
      }
    }
  });
});

app.get('/api/admin/export-zip', (req, res) => {
  if (!authorizeAdminOrDownloadTicket(req as AuthenticatedRequest, res, 'zip')) return;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const zipFilename = `shopnexa-complete-a-to-z-backup-${dateStamp}.zip`;

  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // proceed even if WAL checkpoint is unsupported
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);
  res.setHeader('Cache-Control', 'no-store');

  const archive = new ZipArchive({ zlib: { level: 6 } });

  archive.on('error', (err: ArchiverError) => {
    logServerError('/api/admin/export-zip', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to build A-to-Z website ZIP archive' });
    } else {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableFinished) {
      archive.abort();
    }
  });

  archive.pipe(res);

  const rootDir = process.cwd();
  const topDirs = ['src', 'server', 'public'];
  for (const dirName of topDirs) {
    const absDir = path.join(rootDir, dirName);
    if (fs.existsSync(absDir)) {
      archive.directory(absDir, dirName);
    }
  }
  if (fs.existsSync(UPLOADS_DIR)) {
    archive.directory(UPLOADS_DIR, 'uploads');
  }
  if (UPLOADS_DIR !== LEGACY_UPLOADS_DIR && fs.existsSync(LEGACY_UPLOADS_DIR)) {
    archive.directory(LEGACY_UPLOADS_DIR, 'uploads');
  }

  const rootFiles = [
    'server.ts',
    'index.html',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    'render.yaml',
    'metadata.json',
    '.env.example',
  ];
  for (const fileName of rootFiles) {
    const absFile = path.join(rootDir, fileName);
    if (fs.existsSync(absFile)) {
      archive.file(absFile, { name: fileName });
    }
  }

  if (fs.existsSync(DB_PATH)) {
    archive.file(DB_PATH, { name: 'data/shopnexa.db' });
  }

  const fullExportSnapshot = {
    exportedAt: new Date().toISOString(),
    siteSettings: getSiteSettings(),
    categories: db.prepare(`SELECT * FROM categories ORDER BY sort_order ASC, id ASC`).all(),
    products: getAllProducts(),
    orders: (db.prepare(`SELECT * FROM orders ORDER BY id DESC`).all() as any[]).map(hydrateOrder),
    customers: db
      .prepare(`SELECT id, name, email, phone, role, avatar_url, status, created_at FROM users ORDER BY id DESC`)
      .all(),
    coupons: db.prepare(`SELECT * FROM coupons ORDER BY id DESC`).all(),
    reviews: db.prepare(`SELECT * FROM reviews ORDER BY id DESC`).all(),
    shippingZones: db.prepare(`SELECT * FROM shipping_zones ORDER BY id ASC`).all(),
    couriers: db.prepare(`SELECT * FROM couriers ORDER BY id ASC`).all(),
    paymentSettings: db.prepare(`SELECT * FROM payment_settings ORDER BY id ASC`).all(),
    paymentRecords: db.prepare(`SELECT * FROM payment_records ORDER BY id DESC`).all(),
    newsletterSubscribers: db.prepare(`SELECT * FROM newsletter_subscribers ORDER BY id DESC`).all(),
    affiliateClicks: db.prepare(`SELECT * FROM affiliate_clicks ORDER BY id DESC`).all(),
  };

  archive.append(JSON.stringify(fullExportSnapshot, null, 2), {
    name: 'database-a-to-z-export.json',
  });

  void archive.finalize();
});

function appendCleanDirectoryToZip(
  archive: ZipArchive,
  absDir: string,
  zipPrefix: string,
  liteOnly = false
): void {
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(absDir, entry.name);
    const relName = `${zipPrefix}/${entry.name}`;
    if (relName === 'public/assets/aistudio' || relName.startsWith('public/assets/aistudio/')) {
      continue;
    }
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'dev-dist' || entry.name === '.git') {
        continue;
      }
      appendCleanDirectoryToZip(archive, fullPath, relName, liteOnly);
    } else if (entry.isFile()) {
      if (entry.name.endsWith('.db') || entry.name.endsWith('.db-wal') || entry.name.endsWith('.db-shm') || entry.name === '.DS_Store') {
        continue;
      }
      if (liteOnly && (entry.name.endsWith('.mp4') || (zipPrefix === 'public' && entry.name.endsWith('.png')))) {
        continue;
      }
      archive.file(fullPath, { name: relName });
    }
  }
}

function isAiStudioPreviewRequest(req: express.Request): boolean {
  if (process.env.RENDER === 'true' || Boolean(process.env.RENDER_EXTERNAL_URL)) {
    return false;
  }
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || req.hostname || '')
    .split(',')[0]
    .trim()
    .split(':')[0]
    .toLowerCase();
  if (!rawHost || rawHost.endsWith('.onrender.com')) {
    return false;
  }
  return (
    rawHost === 'localhost' ||
    rawHost === '127.0.0.1' ||
    rawHost.endsWith('.run.app') ||
    rawHost.endsWith('.usercontent.goog')
  );
}

function streamMorningPatchZip(res: express.Response, routeLabel: string): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const zipFilename = `shopnexa-register-checkout-update-${dateStamp}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);
  res.setHeader('Cache-Control', 'no-store');

  const archive = new ZipArchive({ zlib: { level: 6 } });

  archive.on('error', (err: ArchiverError) => {
    logServerError(routeLabel, err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to build register/checkout update ZIP archive' });
    } else {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableFinished) {
      archive.abort();
    }
  });

  archive.pipe(res);

  const rootDir = process.cwd();
  const patchFiles = [
    'src/App.tsx',
    'src/components/CheckoutView.tsx',
    'src/components/HomeView.tsx',
    'server.ts',
  ];
  for (const relPath of patchFiles) {
    const absFile = path.join(rootDir, relPath);
    if (fs.existsSync(absFile)) {
      archive.file(absFile, { name: relPath });
    }
  }

  void archive.finalize();
}

function streamCleanGithubDeployZip(res: express.Response, routeLabel: string, liteOnly = false): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const zipFilename = liteOnly
    ? `shopnexa-updated-code-${dateStamp}.zip`
    : `shopnexa-github-deploy-ready-${dateStamp}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);
  res.setHeader('Cache-Control', 'no-store');

  const archive = new ZipArchive({ zlib: { level: 6 } });

  archive.on('error', (err: ArchiverError) => {
    logServerError(routeLabel, err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to build clean GitHub deploy ZIP archive' });
    } else {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableFinished) {
      archive.abort();
    }
  });

  archive.pipe(res);

  const rootDir = process.cwd();
  for (const dirName of ['src', 'server', 'public', '.github']) {
    appendCleanDirectoryToZip(archive, path.join(rootDir, dirName), dirName, liteOnly);
  }

  const cleanRootFiles = [
    'README.md',
    'server.ts',
    'index.html',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    'render.yaml',
    'metadata.json',
    '.env.example',
    '.gitignore',
  ];
  for (const fileName of cleanRootFiles) {
    const absFile = path.join(rootDir, fileName);
    if (fs.existsSync(absFile)) {
      archive.file(absFile, { name: fileName });
    }
  }

  void archive.finalize();
}

app.get('/api/preview/export-2-updates-zip', (req, res) => {
  if (!isAiStudioPreviewRequest(req)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  streamMorningPatchZip(res, '/api/preview/export-2-updates-zip');
});

app.get('/api/preview/export-2-updates-file', (req, res) => {
  if (!isAiStudioPreviewRequest(req)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const target = String(req.query.file || '');
  const allowed: Record<string, string> = {
    'App.tsx': 'src/App.tsx',
    'CheckoutView.tsx': 'src/components/CheckoutView.tsx',
    'HomeView.tsx': 'src/components/HomeView.tsx',
    'server.ts': 'server.ts',
  };
  const relPath = allowed[target];
  if (!relPath) {
    res.status(400).json({ error: 'Invalid file parameter' });
    return;
  }
  const absFile = path.join(process.cwd(), relPath);
  if (!fs.existsSync(absFile)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${target}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(absFile);
});

function streamAi10PhotosPatchZip(res: express.Response, routeLabel: string): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const zipFilename = `shopnexa-10-photos-ai-update-${dateStamp}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);
  res.setHeader('Cache-Control', 'no-store');

  const archive = new ZipArchive({ zlib: { level: 6 } });

  archive.on('error', (err: ArchiverError) => {
    logServerError(routeLabel, err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to build 10-photo AI update ZIP archive' });
    } else {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableFinished) {
      archive.abort();
    }
  });

  archive.pipe(res);

  const rootDir = process.cwd();
  const patchFiles: Array<{ src: string; name: string }> = [
    { src: 'vite.config.ts', name: 'vite.config.ts' },
    { src: 'server.ts', name: 'server.ts' },
    { src: 'server/productAi.ts', name: 'productAi.ts' },
    { src: 'src/components/AdminProductEditor.tsx', name: 'AdminProductEditor.tsx' },
  ];
  for (const item of patchFiles) {
    const absFile = path.join(rootDir, item.src);
    if (fs.existsSync(absFile)) {
      archive.file(absFile, { name: item.name });
    }
  }

  const readmeText = [
    'SHOPNEXA - 10 Photos Gemini AI Update (EASY ROOT UPLOAD)',
    '========================================================',
    '',
    'Simply upload ALL 4 files directly into your GitHub repository ROOT folder:',
    '1. vite.config.ts',
    '2. server.ts',
    '3. productAi.ts',
    '4. AdminProductEditor.tsx',
    '',
    'No subfolders needed! During Render build (npm run build), vite.config.ts',
    'automatically copies:',
    '- AdminProductEditor.tsx -> src/components/AdminProductEditor.tsx',
    '- productAi.ts           -> server/productAi.ts',
    '(even if renamed by phone browser like AdminProductEditor (1).tsx).',
    '',
  ].join('\n');
  archive.append(readmeText, { name: 'README-UPLOAD.txt' });

  void archive.finalize();
}

app.get('/api/preview/export-10-photos-zip', (req, res) => {
  if (!isAiStudioPreviewRequest(req)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  streamAi10PhotosPatchZip(res, '/api/preview/export-10-photos-zip');
});

app.get('/api/preview/export-10-photos-file', (req, res) => {
  if (!isAiStudioPreviewRequest(req)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const target = String(req.query.file || '');
  const allowed: Record<string, string> = {
    'vite.config.ts': 'vite.config.ts',
    'server.ts': 'server.ts',
    'productAi.ts': 'server/productAi.ts',
    'AdminProductEditor.tsx': 'src/components/AdminProductEditor.tsx',
    'auto-place-updates.yml': '.github/workflows/auto-place-updates.yml',
  };
  const relPath = allowed[target];
  if (!relPath) {
    res.status(400).json({ error: 'Invalid file parameter' });
    return;
  }
  const absFile = path.join(process.cwd(), relPath);
  if (!fs.existsSync(absFile)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${target}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(absFile);
});

app.get('/api/preview/export-github-zip', (req, res) => {
  if (!isAiStudioPreviewRequest(req)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  if (req.query.only === 'patch') {
    streamMorningPatchZip(res, '/api/preview/export-github-zip');
    return;
  }
  streamCleanGithubDeployZip(res, '/api/preview/export-github-zip', req.query.lite === '1');
});

app.get('/api/admin/export-github-zip', (req, res) => {
  if (!authorizeAdminOrDownloadTicket(req as AuthenticatedRequest, res, 'github-zip')) return;
  if (req.query.only === 'patch') {
    streamMorningPatchZip(res, '/api/admin/export-github-zip');
    return;
  }
  streamCleanGithubDeployZip(res, '/api/admin/export-github-zip', req.query.lite === '1');
});

app.get('/api/admin/error-logs', requireAdmin, (_req, res) => {
  res.json(db.prepare(`SELECT * FROM error_logs ORDER BY id DESC LIMIT 100`).all());
});

app.get('/api/admin/blocked-gmails', requireAdmin, (_req, res) => {
  res.json(db.prepare(`SELECT * FROM blocked_gmails ORDER BY id DESC LIMIT 100`).all());
});

app.delete('/api/admin/blocked-gmails/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT email FROM blocked_gmails WHERE id = ?`).get(id) as
    | { email: string }
    | undefined;
  if (existing) {
    db.prepare(`DELETE FROM blocked_gmails WHERE id = ?`).run(id);
    db.prepare(`UPDATE users SET status = 'active' WHERE email = ? AND status = 'blocked'`).run(existing.email);
  }
  res.json({ deleted: true });
});

registerProductManagerRoutes(app, { invalidateStoreCache });
registerAiEditorRoute(app, requireAdmin);
registerCustomerSupportRoute(app, db);

app.get(['/health', '/api/health'], (_req, res) => {
  const cloud = getCloudStatus();
  res.status(200).json({
    status: 'ok',
    service: 'SHOPNEXA MERIDIAN STORE',
    cloud_configured: cloud.configured,
    cloud_connected: cloud.connected,
  });
});

function resolvePublicBaseUrl(req: express.Request): string {
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const rawProto = req.get('x-forwarded-proto') || req.protocol || 'https';
  const proto = rawProto.split(',')[0].trim() === 'http' ? 'http' : 'https';
  const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  if (host && host.includes('onrender.com')) {
    return `https://${host}`;
  }
  if (envAppUrl) {
    return envAppUrl;
  }
  if (host) {
    return `${proto}://${host}`;
  }
  return '';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toSitemapDate(raw?: string | null): string {
  const fallback = new Date().toISOString().slice(0, 10);
  if (!raw) return fallback;
  const isoMatch = String(raw).trim().match(/^\d{4}-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[0];
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toISOString().slice(0, 10);
}

app.get(/^\/+robots\.txt$/i, (req, res) => {
  const baseUrl = resolvePublicBaseUrl(req);
  const rules = [
    'Allow: /',
    'Allow: /assets/',
    'Allow: /sitemap.xml',
    'Allow: /uploads/',
    'Allow: /api/store/',
    'Allow: /api/products/',
    'Allow: /api/reviews/',
    'Allow: /api/exchange-rates',
    'Disallow: /api/admin/',
    'Disallow: /api/auth/',
    'Disallow: /api/orders/',
    'Disallow: /api/cart/',
    'Disallow: /api/wishlist/',
    'Disallow: /api/notifications',
    'Disallow: /api/addresses',
    'Disallow: /api/upload',
    'Disallow: /admin',
  ].join('\n');
  res
    .status(200)
    .set('Cache-Control', 'public, max-age=60, must-revalidate')
    .type('text/plain; charset=utf-8')
    .send(
      `User-agent: Googlebot\n${rules}\n\n` +
        `User-agent: Google-InspectionTool\n${rules}\n\n` +
        `User-agent: *\n${rules}\n\n` +
        `Sitemap: ${baseUrl}/sitemap.xml\n`
    );
});

app.get(/^\/+sitemap\.xml$/i, (req, res) => {
  purgeExpiredProducts();
  const baseUrl = resolvePublicBaseUrl(req);
  let cachedSitemap = sitemapCache.get(baseUrl);
  if (!cachedSitemap) {
    const today = new Date().toISOString().slice(0, 10);

    const settingsRow = db.prepare(`SELECT MAX(updated_at) AS latest FROM site_settings`).get() as
      | { latest?: string }
      | undefined;
    const latestProdRow = db
      .prepare(`SELECT MAX(updated_at) AS latest FROM products WHERE status = 'active'`)
      .get() as { latest?: string } | undefined;

    const settingsLastMod = toSitemapDate(settingsRow?.latest);
    const homeLastMod = [settingsLastMod, toSitemapDate(latestProdRow?.latest), today]
      .sort()
      .reverse()[0];

    const entries: Array<{
      loc: string;
      lastmod: string;
      changefreq: 'daily' | 'weekly' | 'monthly';
      priority: string;
      imageLoc?: string;
      imageTitle?: string;
    }> = [
      {
        loc: `${baseUrl}/`,
        lastmod: homeLastMod,
        changefreq: 'daily',
        priority: '1.0',
        imageLoc: `${baseUrl}/pwa-512x512.png`,
        imageTitle: 'SHOPNEXA MERIDIAN STORE – THE FUTURE OF SHOPPING',
      },
      {
        loc: `${baseUrl}/?page=shop`,
        lastmod: homeLastMod,
        changefreq: 'daily',
        priority: '0.9',
      },
      {
        loc: `${baseUrl}/?page=track`,
        lastmod: today,
        changefreq: 'weekly',
        priority: '0.7',
      },
      {
        loc: `${baseUrl}/?policy=shipping`,
        lastmod: settingsLastMod,
        changefreq: 'monthly',
        priority: '0.5',
      },
      {
        loc: `${baseUrl}/?policy=returns`,
        lastmod: settingsLastMod,
        changefreq: 'monthly',
        priority: '0.5',
      },
      {
        loc: `${baseUrl}/?policy=privacy`,
        lastmod: settingsLastMod,
        changefreq: 'monthly',
        priority: '0.5',
      },
      {
        loc: `${baseUrl}/?policy=terms`,
        lastmod: settingsLastMod,
        changefreq: 'monthly',
        priority: '0.5',
      },
    ];

    const activeCategories = db
      .prepare(`SELECT id, created_at FROM categories ORDER BY sort_order ASC, id ASC LIMIT 50`)
      .all() as Array<{ id: number; created_at?: string }>;
    for (const cat of activeCategories) {
      entries.push({
        loc: `${baseUrl}/?page=shop&category=${cat.id}`,
        lastmod: toSitemapDate(cat.created_at),
        changefreq: 'weekly',
        priority: '0.75',
      });
    }

    const activeProducts = db
      .prepare(
        `SELECT id, name, images_json, updated_at
         FROM products
         WHERE status = 'active'
         ORDER BY updated_at DESC, id DESC
         LIMIT 50000`
      )
      .all() as Array<{ id: number; name: string; images_json: string; updated_at?: string }>;

    for (const prod of activeProducts) {
      let imageLoc: string | undefined;
      try {
        const parsed = JSON.parse(prod.images_json || '[]') as unknown;
        if (Array.isArray(parsed)) {
          const firstUrl = parsed.find(
            (item): item is string =>
              typeof item === 'string' &&
              item.trim().length > 0 &&
              !item.trim().toLowerCase().startsWith('data:')
          );
          if (firstUrl) {
            const cleaned = firstUrl.trim();
            imageLoc = cleaned.startsWith('http://') || cleaned.startsWith('https://')
              ? cleaned
              : `${baseUrl}${cleaned.startsWith('/') ? cleaned : `/${cleaned}`}`;
          }
        }
      } catch {
        // ignore invalid images_json
      }

      entries.push({
        loc: `${baseUrl}/?product=${prod.id}`,
        lastmod: toSitemapDate(prod.updated_at),
        changefreq: 'daily',
        priority: '0.85',
        imageLoc,
        imageTitle: prod.name,
      });
    }

    const xmlBody = entries
      .map((item) => {
        const imageBlock = item.imageLoc
          ? `\n    <image:image>\n      <image:loc>${escapeXml(item.imageLoc)}</image:loc>${
              item.imageTitle ? `\n      <image:title>${escapeXml(item.imageTitle)}</image:title>` : ''
            }\n    </image:image>`
          : '';
        return (
          `  <url>\n` +
          `    <loc>${escapeXml(item.loc)}</loc>\n` +
          `    <lastmod>${escapeXml(item.lastmod)}</lastmod>\n` +
          `    <changefreq>${item.changefreq}</changefreq>\n` +
          `    <priority>${item.priority}</priority>${imageBlock}\n` +
          `  </url>`
        );
      })
      .join('\n');

    const fullXml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
      `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
      `${xmlBody}\n` +
      `</urlset>\n`;
    cachedSitemap = buildCachedPayload(fullXml);
    setBoundedCacheEntry(sitemapCache, baseUrl, cachedSitemap, 20);
  }

  sendCachedPayload(
    req,
    res,
    cachedSitemap,
    'application/xml; charset=utf-8',
    'public, max-age=60, stale-while-revalidate=300'
  );
});

// ---------- SERVER STARTUP (Vite dev middleware or static dist) ----------
async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    let cachedIndexHtml: string | null = null;
    try {
      if (fs.existsSync(indexHtmlPath)) {
        cachedIndexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
      }
    } catch {
      cachedIndexHtml = null;
    }

    const escapeHtmlAttr = (val: string): string =>
      val
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const rewriteHtmlOrigin = (html: string, baseUrl: string): string => {
      if (!baseUrl) return html;
      let out = html;
      for (const origin of DEFAULT_DEPLOY_ORIGINS) {
        out = out.replaceAll(origin, baseUrl);
      }
      return out;
    };

    const cachedIndexPayload = cachedIndexHtml ? buildCachedPayload(cachedIndexHtml) : null;

    // Serve clean VitePWA Workbox /sw.js without third-party scripts for fast, reliable WebAPK installation.
    app.get('/sw.js', (_req, res) => {
      const swPath = path.join(distDir, 'sw.js');
      let existingSw = '';
      try {
        if (fs.existsSync(swPath)) {
          existingSw = fs.readFileSync(swPath, 'utf8');
        }
      } catch {
        existingSw = '';
      }
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.send(existingSw);
    });

    app.get('/manifest.webmanifest', (_req, res, next) => {
      const manifestPath = path.join(distDir, 'manifest.webmanifest');
      if (!fs.existsSync(manifestPath)) {
        next();
        return;
      }
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(manifestPath);
    });

    app.get('/manifest.json', (_req, res, next) => {
      const manifestPath = path.join(distDir, 'manifest.webmanifest');
      if (!fs.existsSync(manifestPath)) {
        next();
        return;
      }
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(manifestPath);
    });

    app.get('/.well-known/assetlinks.json', (_req, res) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      const envJson = (process.env.ANDROID_ASSETLINKS_JSON || '').trim();
      if (envJson) {
        try {
          const parsed = JSON.parse(envJson);
          res.status(200).json(parsed);
          return;
        } catch {
          // Fall through to file check / 404
        }
      }
      const candidates = [
        path.join(distDir, '.well-known', 'assetlinks.json'),
        path.join(process.cwd(), 'public', '.well-known', 'assetlinks.json'),
      ];
      for (const file of candidates) {
        try {
          if (fs.existsSync(file)) {
            res.status(200).sendFile(file);
            return;
          }
        } catch {
          // Ignore unreadable path
        }
      }
      res.status(404).json({ error: 'assetlinks.json not configured' });
    });

    app.use(
      express.static(distDir, {
        index: false,
        etag: true,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === 'sw.js' || base === 'manifest.webmanifest' || base === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
          }
        },
      })
    );

    app.all('/api/*', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found' });
    });

    app.get('*', (req, res) => {
      if (!req.path.startsWith('/admin')) {
        res.set('X-Robots-Tag', 'index, follow, max-image-preview:large');
      }

      const queryPid = Number(req.query?.product);
      const pathPidMatch = req.path.match(/^\/(?:product|p)\/(\d+)(?:[-/].*)?$/i);
      const pid =
        Number.isInteger(queryPid) && queryPid > 0
          ? queryPid
          : pathPidMatch && Number.isInteger(Number(pathPidMatch[1])) && Number(pathPidMatch[1]) > 0
          ? Number(pathPidMatch[1])
          : 0;

      if (pid > 0 && cachedIndexHtml) {
        const baseUrl = resolvePublicBaseUrl(req);
        const cacheKey = `${pid}:${baseUrl}`;
        let cachedSeoPayload = productSeoHtmlCache.get(cacheKey);
        if (!cachedSeoPayload) {
          const prod = getProductById(pid);
          if (prod && prod.status !== 'draft') {
            const productUrl = `${baseUrl}/?product=${prod.id}`;
            const titleText = `${prod.name} — SHOPNEXA MERIDIAN STORE`;
            const descSource = (prod.short_description || prod.full_description || '').replace(/\s+/g, ' ').trim();
            const descText =
              descSource.slice(0, 180) ||
              'Shop curated products and explore the full SHOPNEXA MERIDIAN STORE collection.';

            const firstImage = Array.isArray(prod.images)
              ? prod.images.find(
                  (img): img is string =>
                    typeof img === 'string' &&
                    img.trim().length > 0 &&
                    !img.trim().toLowerCase().startsWith('data:')
                )
              : undefined;
            let imageUrl = `${baseUrl}/pwa-512x512.png`;
            if (firstImage) {
              const trimmed = firstImage.trim();
              if (/^https?:\/\//i.test(trimmed)) {
                imageUrl = trimmed;
              } else if (trimmed.startsWith('/')) {
                imageUrl = `${baseUrl}${trimmed}`;
              }
            }

            const safeTitle = escapeHtmlAttr(titleText);
            const safeDesc = escapeHtmlAttr(descText);
            const safeUrl = escapeHtmlAttr(productUrl);
            const safeImg = escapeHtmlAttr(imageUrl);

            const html = rewriteHtmlOrigin(cachedIndexHtml, baseUrl)
              .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safeTitle}</title>`)
              .replace(
                /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
                () => `<link rel="canonical" href="${safeUrl}" />`
              )
              .replace(
                /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta name="description" content="${safeDesc}" />`
              )
              .replace(
                /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta property="og:title" content="${safeTitle}" />`
              )
              .replace(
                /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta property="og:description" content="${safeDesc}" />`
              )
              .replace(
                /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta property="og:url" content="${safeUrl}" />`
              )
              .replace(
                /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta property="og:image" content="${safeImg}" />`
              )
              .replace(
                /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta name="twitter:title" content="${safeTitle}" />`
              )
              .replace(
                /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta name="twitter:description" content="${safeDesc}" />`
              )
              .replace(
                /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
                () => `<meta name="twitter:image" content="${safeImg}" />`
              );

            cachedSeoPayload = buildCachedPayload(html);
            setBoundedCacheEntry(productSeoHtmlCache, cacheKey, cachedSeoPayload, 2000);
          }
        }
        if (cachedSeoPayload) {
          sendCachedPayload(
            req,
            res,
            cachedSeoPayload,
            'text/html; charset=utf-8',
            'public, max-age=15, stale-while-revalidate=60'
          );
          return;
        }
      }

      if (cachedIndexHtml) {
        const baseUrl = resolvePublicBaseUrl(req);
        if (baseUrl) {
          let originPayload = indexHtmlByOriginCache.get(baseUrl);
          if (!originPayload) {
            originPayload = buildCachedPayload(rewriteHtmlOrigin(cachedIndexHtml, baseUrl));
            setBoundedCacheEntry(indexHtmlByOriginCache, baseUrl, originPayload, 20);
          }
          sendCachedPayload(
            req,
            res,
            originPayload,
            'text/html; charset=utf-8',
            'public, max-age=15, stale-while-revalidate=60'
          );
          return;
        }
      }

      if (cachedIndexPayload) {
        sendCachedPayload(
          req,
          res,
          cachedIndexPayload,
          'text/html; charset=utf-8',
          'public, max-age=15, stale-while-revalidate=60'
        );
        return;
      }

      res.sendFile(indexHtmlPath);
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SHOPNEXA MERIDIAN STORE server listening on port ${PORT}`);
  });
  // Keep sockets open longer than upstream Cloud Run / reverse-proxy idle pools (prevents ECONNRESET drops)
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 120_000;

  // Prevent Render Free Tier 15-minute idle sleep (which causes Render's proxy to return Disallow: / for robots.txt)
  const isRunningOnRender = Boolean(
    process.env.RENDER ||
      process.env.RENDER_SERVICE_ID ||
      (process.env.RENDER_EXTERNAL_URL || '').includes('onrender.com')
  );
  const renderExternalUrl = (
    process.env.RENDER_EXTERNAL_URL ||
    (isRunningOnRender ? 'https://shopnexa-meridian-store-ryad.onrender.com' : '')
  )
    .trim()
    .replace(/\/+$/, '');
  let keepAliveTimer: NodeJS.Timeout | null = null;
  if (isRunningOnRender && renderExternalUrl && process.env.DISABLE_KEEPALIVE !== 'true') {
    const pingHealth = () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      fetch(`${renderExternalUrl}/health`, {
        method: 'GET',
        headers: { 'User-Agent': 'SHOPNEXA-KeepAlive/1.0' },
        signal: controller.signal,
      })
        .catch(() => null)
        .finally(() => clearTimeout(timeout));
    };
    keepAliveTimer = setInterval(pingHealth, 8 * 60 * 1000);
    keepAliveTimer.unref();
  }

  purgeExpiredProducts(true);
  const expiryTimer = setInterval(() => {
    purgeExpiredProducts(true);
  }, 60_000);
  expiryTimer.unref();

  // Gently warm up missing translations (prioritizing bn -> es -> en -> ar) with pacing to avoid provider 429 bursts
  setTimeout(() => {
    void (async () => {
      try {
        const activeProducts = getAllProducts({ excludeDrafts: true });
        let consecutivePending = 0;
        for (const lang of ['bn', 'es', 'en', 'ar'] as const) {
          for (const p of activeProducts) {
            if (needsLangTranslationRefresh(p, lang)) {
              const res = await translateAndPersistProductLang(p.id, lang);
              if (!res || res.source_hash === 'retry_pending') {
                consecutivePending += 1;
                if (consecutivePending >= 3) return;
              } else {
                consecutivePending = 0;
              }
              await new Promise((r) => setTimeout(r, 1500));
            }
          }
        }
      } catch (err) {
        console.warn('[Translate Warmup]', err instanceof Error ? err.message : err);
      }
    })();
  }, 4000).unref();

  const gracefulShutdown = async () => {
    if (keepAliveTimer) clearInterval(keepAliveTimer);
    clearInterval(expiryTimer);
    checkpointDatabase('TRUNCATE');
    await syncDatabaseToCloudNow(db, DB_PATH).catch(() => false);
    await closeCloudSync().catch(() => null);
    try {
      db.close();
    } catch {
      // ignore close errors
    }
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGTERM', () => void gracefulShutdown());
  process.once('SIGINT', () => void gracefulShutdown());
}

void startServer();
