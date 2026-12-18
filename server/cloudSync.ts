import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { Pool } from 'pg';

type SqliteDb = InstanceType<typeof Database>;

export interface CloudStatus {
  configured: boolean;
  connected: boolean;
  provider: string;
  restoredOnBoot: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  restoredMediaCount: number;
}

const cloudState: CloudStatus = {
  configured: false,
  connected: false,
  provider: 'PostgreSQL Cloud (Neon / Supabase)',
  restoredOnBoot: false,
  lastSyncAt: null,
  lastError: null,
  restoredMediaCount: 0,
};

let pool: Pool | null = null;
let tablesReady = false;
let tablesInitPromise: Promise<void> | null = null;
let syncInFlight: Promise<boolean> | null = null;
let syncPending = false;
let syncPendingForceEmpty = false;
let debounceTimer: NodeJS.Timeout | null = null;

function getDatabaseUrl(): string {
  const raw =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    process.env.SUPABASE_DB_URL ||
    '';
  return raw.trim();
}

function detectProviderLabel(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('neon.tech')) return 'Neon PostgreSQL (Permanent Cloud)';
  if (lower.includes('supabase.co') || lower.includes('supabase.com')) {
    return 'Supabase PostgreSQL (Permanent Cloud)';
  }
  return 'External PostgreSQL (Permanent Cloud)';
}

function getPool(): Pool | null {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    cloudState.configured = false;
    return null;
  }

  cloudState.configured = true;
  cloudState.provider = detectProviderLabel(dbUrl);

  if (!pool) {
    try {
      const isLocal =
        /^(postgres(?:ql)?:\/\/)?[^@]*@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(dbUrl) ||
        dbUrl.includes('sslmode=disable');

      pool = new Pool({
        connectionString: dbUrl,
        ssl: isLocal ? undefined : { rejectUnauthorized: false },
        max: 5,
        connectionTimeoutMillis: 8000,
        idleTimeoutMillis: 30000,
      });

      pool.on('error', (err) => {
        cloudState.lastError = err.message;
        console.error('[CloudSync] Idle PostgreSQL client error:', err.message);
      });
    } catch (err) {
      cloudState.connected = false;
      cloudState.lastError = err instanceof Error ? err.message : String(err);
      console.warn('[CloudSync] PostgreSQL not connected — falling back to local SQLite:', cloudState.lastError);
      return null;
    }
  }

  return pool;
}

async function ensureCloudTables(activePool: Pool): Promise<void> {
  if (tablesReady) return;
  if (tablesInitPromise) {
    await tablesInitPromise;
    return;
  }
  tablesInitPromise = (async () => {
    await activePool.query(`
      CREATE TABLE IF NOT EXISTS shopnexa_db_snapshot (
        id INTEGER PRIMARY KEY,
        db_bytes BYTEA NOT NULL,
        product_count INTEGER NOT NULL DEFAULT 0,
        order_count INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS shopnexa_media (
        filename TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        data BYTEA NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS shopnexa_products_mirror (
        id INTEGER PRIMARY KEY,
        product_code TEXT NOT NULL,
        name TEXT NOT NULL,
        product_type TEXT NOT NULL,
        status TEXT NOT NULL,
        selling_price DOUBLE PRECISION NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'BDT',
        affiliate_url TEXT NOT NULL DEFAULT '',
        country_of_origin TEXT NOT NULL DEFAULT '',
        payload_json TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    tablesReady = true;
  })();
  try {
    await tablesInitPromise;
  } finally {
    tablesInitPromise = null;
  }
}

function guessMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  return 'application/octet-stream';
}

export async function restoreCloudBeforeDbOpen(dbPath: string, uploadsDir: string): Promise<void> {
  const activePool = getPool();
  if (!activePool) return;

  try {
    await ensureCloudTables(activePool);
    cloudState.connected = true;
    cloudState.lastError = null;

    const localDbMissingOrEmpty =
      !fs.existsSync(dbPath) || fs.statSync(dbPath).size < 4096;

    let localHasZeroRecords = false;
    let localDbCorrupt = false;
    if (!localDbMissingOrEmpty) {
      let roDb: SqliteDb | null = null;
      try {
        roDb = new Database(dbPath, { readonly: true, fileMustExist: true });
        const qCheck = roDb.pragma('quick_check(1)') as Array<{ quick_check?: string }>;
        if (qCheck?.[0]?.quick_check !== 'ok') {
          localDbCorrupt = true;
        } else {
          const pRow = roDb.prepare(`SELECT COUNT(*) AS cnt FROM products`).get() as { cnt: number } | undefined;
          const oRow = roDb.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number } | undefined;
          if (Number(pRow?.cnt || 0) === 0 && Number(oRow?.cnt || 0) === 0) {
            localHasZeroRecords = true;
          }
        }
      } catch {
        localDbCorrupt = true;
      } finally {
        try {
          roDb?.close();
        } catch {
          // ignore close failure
        }
      }
    }

    if (localDbMissingOrEmpty || localHasZeroRecords || localDbCorrupt) {
      const snapRes = await activePool.query<{
        db_bytes: Buffer;
        product_count: number;
        order_count: number;
        updated_at: Date;
      }>(
        `SELECT db_bytes, product_count, order_count, updated_at
         FROM shopnexa_db_snapshot
         WHERE id = 1`
      );

      const snap = snapRes.rows[0];
      const cloudHasRecords = Boolean(snap && (Number(snap.product_count || 0) > 0 || Number(snap.order_count || 0) > 0));
      if (snap && snap.db_bytes && snap.db_bytes.length >= 4096 && (localDbMissingOrEmpty || localDbCorrupt || cloudHasRecords)) {
        const dir = path.dirname(dbPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        const tmpFile = `${dbPath}.cloud-restore.tmp`;
        fs.writeFileSync(tmpFile, snap.db_bytes);

        let snapHealthy = false;
        let checkDb: SqliteDb | null = null;
        try {
          checkDb = new Database(tmpFile, { readonly: true, fileMustExist: true });
          const qCheck = checkDb.pragma('quick_check(1)') as Array<{ quick_check?: string }>;
          snapHealthy = qCheck?.[0]?.quick_check === 'ok';
        } catch {
          snapHealthy = false;
        } finally {
          try {
            checkDb?.close();
          } catch {
            // ignore close failure
          }
        }

        if (snapHealthy) {
          if (localDbCorrupt && fs.existsSync(dbPath)) {
            const stamp = Date.now();
            try {
              fs.renameSync(dbPath, `${dbPath}.corrupt-${stamp}`);
            } catch {
              // ignore backup rename failure
            }
          }
          for (const sidecar of [`${dbPath}-wal`, `${dbPath}-shm`]) {
            try {
              if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
            } catch {
              // ignore sidecar cleanup error
            }
          }
          fs.renameSync(tmpFile, dbPath);
          cloudState.restoredOnBoot = true;
          cloudState.lastSyncAt = snap.updated_at ? new Date(snap.updated_at).toISOString() : new Date().toISOString();
          console.log(
            `[CloudSync] Restored database from ${cloudState.provider} (${snap.product_count} products, ${snap.order_count} orders)`
          );
        } else {
          try {
            if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
          } catch {
            // ignore temp cleanup
          }
          console.error('[CloudSync] Cloud snapshot failed integrity check; skipping cloud restore.');
        }
      }
    }

    // Restore missing uploaded media files in the background after startup so PORT binds immediately
    // (/uploads/:filename already falls back to fetchCloudMedia on demand if requested earlier)
    void (async () => {
      try {
        if (!fs.existsSync(uploadsDir)) {
          fs.mkdirSync(uploadsDir, { recursive: true });
        }
        const listRes = await activePool.query<{ filename: string }>(
          `SELECT filename FROM shopnexa_media ORDER BY updated_at ASC`
        );
        let restoredFiles = 0;
        for (const row of listRes.rows) {
          const safeName = path.basename(row.filename);
          if (!safeName || safeName === '.' || safeName === '..') continue;
          const destPath = path.join(uploadsDir, safeName);
          if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) continue;
          const mediaRes = await activePool.query<{ data: Buffer }>(
            `SELECT data FROM shopnexa_media WHERE filename = $1`,
            [safeName]
          );
          const buf = mediaRes.rows[0]?.data;
          if (buf && buf.length > 0) {
            fs.writeFileSync(destPath, buf);
            restoredFiles += 1;
          }
        }
        cloudState.restoredMediaCount = restoredFiles;
        if (restoredFiles > 0) {
          console.log(`[CloudSync] Restored ${restoredFiles} media file(s) from ${cloudState.provider}`);
        }
      } catch (mediaErr) {
        const msg = mediaErr instanceof Error ? mediaErr.message : String(mediaErr);
        console.error('[CloudSync] Background media restore warning:', msg);
      }
    })();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    cloudState.connected = false;
    cloudState.lastError = msg;
    console.error('[CloudSync] Boot restore error (continuing with local storage):', msg);
  }
}

export async function saveCloudMedia(
  filename: string,
  filePath: string,
  mimeType?: string
): Promise<boolean> {
  const activePool = getPool();
  if (!activePool) return false;

  try {
    await ensureCloudTables(activePool);
    const safeName = path.basename(filename);
    if (!safeName || !fs.existsSync(filePath)) return false;
    const buffer = fs.readFileSync(filePath);
    const mime = mimeType || guessMimeType(safeName);

    await activePool.query(
      `INSERT INTO shopnexa_media (filename, mime_type, data, size_bytes, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (filename) DO UPDATE
       SET mime_type = EXCLUDED.mime_type,
           data = EXCLUDED.data,
           size_bytes = EXCLUDED.size_bytes,
           updated_at = NOW()`,
      [safeName, mime, buffer, buffer.length]
    );

    cloudState.connected = true;
    cloudState.lastError = null;
    cloudState.lastSyncAt = new Date().toISOString();
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    cloudState.lastError = msg;
    console.error('[CloudSync] Media upload sync failed:', msg);
    return false;
  }
}

export async function fetchCloudMedia(
  filename: string,
  uploadsDir: string
): Promise<{ data: Buffer; mimeType: string } | null> {
  const activePool = getPool();
  if (!activePool) return null;

  try {
    await ensureCloudTables(activePool);
    const safeName = path.basename(filename);
    if (!safeName || safeName === '.' || safeName === '..') return null;

    const res = await activePool.query<{ data: Buffer; mime_type: string }>(
      `SELECT data, mime_type FROM shopnexa_media WHERE filename = $1`,
      [safeName]
    );
    const row = res.rows[0];
    if (!row || !row.data) return null;

    try {
      if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
      fs.writeFileSync(path.join(uploadsDir, safeName), row.data);
    } catch {
      // ignore disk cache write failure
    }

    cloudState.connected = true;
    cloudState.lastError = null;
    return {
      data: row.data,
      mimeType: row.mime_type || guessMimeType(safeName),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    cloudState.lastError = msg;
    return null;
  }
}

export async function deleteCloudMedia(filenames: string[]): Promise<void> {
  const activePool = getPool();
  if (!activePool || filenames.length === 0) return;

  try {
    await ensureCloudTables(activePool);
    const cleanNames = Array.from(
      new Set(filenames.map((f) => path.basename(f)).filter((f) => f && f !== '.' && f !== '..'))
    );
    if (cleanNames.length === 0) return;
    await activePool.query(`DELETE FROM shopnexa_media WHERE filename = ANY($1::text[])`, [cleanNames]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    cloudState.lastError = msg;
    console.error('[CloudSync] Media cleanup failed:', msg);
  }
}

async function runSnapshotSyncOnce(
  db: SqliteDb,
  dbPath: string,
  options?: { forceEmptyOverwrite?: boolean }
): Promise<boolean> {
  const activePool = getPool();
  if (!activePool) return false;

  const tmpSnapPath = `${dbPath}.cloud-snap-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.tmp`;

  try {
    await ensureCloudTables(activePool);

    const productCount = Number(
      (db.prepare(`SELECT COUNT(*) AS cnt FROM products`).get() as { cnt: number } | undefined)?.cnt || 0
    );
    const orderCount = Number(
      (db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number } | undefined)?.cnt || 0
    );

    if (productCount === 0 && orderCount === 0 && !options?.forceEmptyOverwrite) {
      const existingCloud = await activePool.query<{ product_count: number; order_count: number }>(
        `SELECT product_count, order_count FROM shopnexa_db_snapshot WHERE id = 1`
      );
      const cRow = existingCloud.rows[0];
      if (cRow && (Number(cRow.product_count || 0) > 0 || Number(cRow.order_count || 0) > 0)) {
        cloudState.connected = true;
        cloudState.lastError = null;
        return true;
      }
    }

    await db.backup(tmpSnapPath);
    const dbBytes = fs.readFileSync(tmpSnapPath);

    const productRows = db
      .prepare(
        `SELECT id, product_code, name, product_type, status, selling_price, currency, affiliate_url, country_of_origin,
                images_json, short_description, total_stock, updated_at
         FROM products
         ORDER BY id ASC`
      )
      .all() as Array<{
      id: number;
      product_code: string;
      name: string;
      product_type: string;
      status: string;
      selling_price: number;
      currency: string;
      affiliate_url: string;
      country_of_origin: string;
      images_json: string;
      short_description: string;
      total_stock: number;
      updated_at: string;
    }>;

    const client = await activePool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO shopnexa_db_snapshot (id, db_bytes, product_count, order_count, updated_at)
         VALUES (1, $1, $2, $3, NOW())
         ON CONFLICT (id) DO UPDATE
         SET db_bytes = EXCLUDED.db_bytes,
             product_count = EXCLUDED.product_count,
             order_count = EXCLUDED.order_count,
             updated_at = NOW()`,
        [dbBytes, productCount, orderCount]
      );

      await client.query(`DELETE FROM shopnexa_products_mirror`);
      if (productRows.length > 0) {
        const ids = productRows.map((p) => Number(p.id));
        const codes = productRows.map((p) => String(p.product_code || ''));
        const names = productRows.map((p) => String(p.name || ''));
        const types = productRows.map((p) => String(p.product_type || 'own'));
        const statuses = productRows.map((p) => String(p.status || 'active'));
        const prices = productRows.map((p) => Number(p.selling_price || 0));
        const currencies = productRows.map((p) => String(p.currency || 'BDT'));
        const urls = productRows.map((p) => String(p.affiliate_url || ''));
        const origins = productRows.map((p) => String(p.country_of_origin || ''));
        const payloads = productRows.map((p) => JSON.stringify(p));

        await client.query(
          `INSERT INTO shopnexa_products_mirror
            (id, product_code, name, product_type, status, selling_price, currency, affiliate_url, country_of_origin, payload_json, updated_at)
           SELECT *, NOW() FROM UNNEST(
             $1::int[], $2::text[], $3::text[], $4::text[], $5::text[],
             $6::double precision[], $7::text[], $8::text[], $9::text[], $10::jsonb[]
           )`,
          [ids, codes, names, types, statuses, prices, currencies, urls, origins, payloads]
        );
      }

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => null);
      throw txErr;
    } finally {
      client.release();
    }

    cloudState.connected = true;
    cloudState.lastError = null;
    cloudState.lastSyncAt = new Date().toISOString();
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    cloudState.lastError = msg;
    console.error('[CloudSync] Database sync failed:', msg);
    return false;
  } finally {
    try {
      if (fs.existsSync(tmpSnapPath)) fs.unlinkSync(tmpSnapPath);
    } catch {
      // ignore temp cleanup failure
    }
  }
}

export async function syncDatabaseToCloudNow(
  db: SqliteDb,
  dbPath: string,
  options?: { forceEmptyOverwrite?: boolean }
): Promise<boolean> {
  if (!getDatabaseUrl()) return false;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  if (syncInFlight) {
    syncPending = true;
    if (options?.forceEmptyOverwrite) syncPendingForceEmpty = true;
    await syncInFlight;
    if (syncPending) {
      const nextForce = syncPendingForceEmpty;
      syncPending = false;
      syncPendingForceEmpty = false;
      return syncDatabaseToCloudNow(db, dbPath, { forceEmptyOverwrite: nextForce });
    }
    return cloudState.connected;
  }

  syncInFlight = runSnapshotSyncOnce(db, dbPath, options);
  try {
    const ok = await syncInFlight;
    return ok;
  } finally {
    syncInFlight = null;
    if (syncPending) {
      const nextForce = syncPendingForceEmpty;
      syncPending = false;
      syncPendingForceEmpty = false;
      void syncDatabaseToCloudNow(db, dbPath, { forceEmptyOverwrite: nextForce });
    }
  }
}

export function scheduleCloudSync(db: SqliteDb, dbPath: string): void {
  if (!getDatabaseUrl()) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void syncDatabaseToCloudNow(db, dbPath);
  }, 600);
  debounceTimer.unref();
}

export async function closeCloudSync(): Promise<void> {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (pool) {
    try {
      await pool.end();
    } catch {
      // ignore pool close error
    }
    pool = null;
  }
}

export function getCloudStatus(): CloudStatus {
  const dbUrl = getDatabaseUrl();
  cloudState.configured = Boolean(dbUrl);
  if (dbUrl) {
    cloudState.provider = detectProviderLabel(dbUrl);
  }
  return { ...cloudState };
}
