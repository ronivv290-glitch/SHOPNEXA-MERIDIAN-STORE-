// Mocked cloud sync layer — removes native better-sqlite3 and external PostgreSQL (pg) dependencies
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
  provider: 'In-Memory Mock (Cloud Sync Disabled)',
  restoredOnBoot: false,
  lastSyncAt: null,
  lastError: null,
  restoredMediaCount: 0,
};

export async function restoreCloudBeforeDbOpen(_dbPath: string, _uploadsDir: string): Promise<void> {
  console.warn('[AI Studio] Cloud PostgreSQL & SQLite not connected — using in-memory mock database');
}

export async function saveCloudMedia(
  _filename: string,
  _filePath: string,
  _mimeType?: string
): Promise<boolean> {
  return false;
}

export async function fetchCloudMedia(
  _filename: string,
  _uploadsDir: string
): Promise<{ data: Buffer; mimeType: string } | null> {
  return null;
}

export async function deleteCloudMedia(_filenames: string[]): Promise<void> {
  // no-op
}

export async function syncDatabaseToCloudNow(
  _db: unknown,
  _dbPath: string,
  _options?: { forceEmptyOverwrite?: boolean }
): Promise<boolean> {
  return false;
}

export function scheduleCloudSync(_db: unknown, _dbPath: string): void {
  // no-op
}

export async function closeCloudSync(): Promise<void> {
  // no-op
}

export function getCloudStatus(): CloudStatus {
  return { ...cloudState };
}
