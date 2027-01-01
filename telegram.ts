import { db, getSiteSettings } from './db.ts';
import { decryptSmtpSecret, encryptSmtpSecret } from './mailer.ts';

export type TelegramAlertType =
  | 'new_order'
  | 'new_customer'
  | 'payment'
  | 'low_stock'
  | 'order_status'
  | 'support';

export interface TelegramConfigSummary {
  configured: boolean;
  source: 'db' | 'env' | 'none';
  maskedToken: string;
  chatId: string;
  hasDbToken: boolean;
  hasDbConfig: boolean;
  hasEnvConfig: boolean;
}

const TOKEN_REGEX = /^\d{6,15}:[A-Za-z0-9_-]{25,80}$/;
const CHAT_ID_REGEX = /^(?:-?\d{4,20}|@[A-Za-z0-9_]{5,32})$/;

let columnsEnsured = false;

export function ensureTelegramColumns(): void {
  if (columnsEnsured) return;
  try {
    const cols = db.prepare(`PRAGMA table_info(admin_config)`).all() as Array<{ name: string }>;
    if (cols.length === 0) return;
    if (!cols.some((c) => c.name === 'telegram_bot_token_enc')) {
      db.exec(`ALTER TABLE admin_config ADD COLUMN telegram_bot_token_enc TEXT NOT NULL DEFAULT ''`);
    }
    if (!cols.some((c) => c.name === 'telegram_chat_id')) {
      db.exec(`ALTER TABLE admin_config ADD COLUMN telegram_chat_id TEXT NOT NULL DEFAULT ''`);
    }
    columnsEnsured = true;
  } catch (err) {
    console.warn('[Telegram] Column migration skipped:', err instanceof Error ? err.message : err);
  }
}

/**
 * Accepts either a raw BotFather token (123456789:ABC...) or a pasted Telegram API URL
 * (e.g. https://api.telegram.org/bot123456789:ABC.../sendMessage) and extracts the token.
 */
export function normalizeTelegramBotToken(raw: string): string {
  let value = (raw || '').trim();
  if (!value) return '';
  const urlMatch = value.match(/https?:\/\/api\.telegram\.org\/bot([^/\s?&#]+)/i);
  if (urlMatch && urlMatch[1]) {
    value = urlMatch[1].trim();
  } else if (/^bot\d{6,15}:/i.test(value)) {
    value = value.slice(3).trim();
  }
  return value.replace(/\s+/g, '');
}

export function isValidTelegramBotToken(token: string): boolean {
  return TOKEN_REGEX.test(token);
}

export function extractChatIdFromTelegramUrl(raw: string): string {
  const text = (raw || '').trim();
  if (!text) return '';
  const match = text.match(/[?&]chat_id=([^&\s#]+)/i);
  if (!match || !match[1]) return '';
  try {
    return normalizeTelegramChatId(decodeURIComponent(match[1]));
  } catch {
    return normalizeTelegramChatId(match[1]);
  }
}

export function normalizeTelegramChatId(raw: string): string {
  let value = (raw || '').trim();
  if (!value) return '';
  const tmeMatch = value.match(/^https?:\/\/t\.me\/([A-Za-z0-9_]{5,32})(?:\/.*|\?.*)?$/i);
  if (tmeMatch && tmeMatch[1]) {
    return `@${tmeMatch[1]}`;
  }
  return value.replace(/\s+/g, '');
}

export function isValidTelegramChatId(chatId: string): boolean {
  return CHAT_ID_REGEX.test(chatId);
}

function maskBotToken(token: string): string {
  if (!token || token.length < 12) return '';
  const colonIdx = token.indexOf(':');
  if (colonIdx > 0) {
    return `${token.slice(0, Math.min(colonIdx, 6))}***:${token.slice(-4)}`;
  }
  return `${token.slice(0, 4)}***${token.slice(-4)}`;
}

function getDbTelegramRow(): {
  admin_email_hash: string;
  telegram_bot_token_enc: string;
  telegram_chat_id: string;
} | null {
  ensureTelegramColumns();
  try {
    const row = db
      .prepare(
        `SELECT admin_email_hash,
                COALESCE(telegram_bot_token_enc, '') AS telegram_bot_token_enc,
                COALESCE(telegram_chat_id, '') AS telegram_chat_id
         FROM admin_config
         WHERE id = 1`
      )
      .get() as
      | {
          admin_email_hash: string;
          telegram_bot_token_enc: string;
          telegram_chat_id: string;
        }
      | undefined;
    return row || null;
  } catch {
    return null;
  }
}

export function getActiveTelegramCredentials(): {
  token: string;
  chatId: string;
  source: 'db' | 'env' | 'none';
} {
  const row = getDbTelegramRow();
  if (row && row.telegram_bot_token_enc && row.telegram_chat_id) {
    const decrypted = normalizeTelegramBotToken(
      decryptSmtpSecret(row.telegram_bot_token_enc, row.admin_email_hash)
    );
    const chatId = normalizeTelegramChatId(row.telegram_chat_id);
    if (isValidTelegramBotToken(decrypted) && isValidTelegramChatId(chatId)) {
      return { token: decrypted, chatId, source: 'db' };
    }
  }
  const envToken = normalizeTelegramBotToken(process.env.TELEGRAM_BOT_TOKEN || '');
  const envChatId = normalizeTelegramChatId(process.env.TELEGRAM_CHAT_ID || '');
  if (isValidTelegramBotToken(envToken) && isValidTelegramChatId(envChatId)) {
    return { token: envToken, chatId: envChatId, source: 'env' };
  }
  return { token: '', chatId: '', source: 'none' };
}

export function getTelegramConfigSummary(): TelegramConfigSummary {
  const row = getDbTelegramRow();
  const dbTokenPlain =
    row && row.telegram_bot_token_enc
      ? normalizeTelegramBotToken(decryptSmtpSecret(row.telegram_bot_token_enc, row.admin_email_hash))
      : '';
  const hasDbToken = isValidTelegramBotToken(dbTokenPlain);
  const dbChatId = row?.telegram_chat_id ? normalizeTelegramChatId(row.telegram_chat_id) : '';
  const hasDbConfig = hasDbToken && isValidTelegramChatId(dbChatId);

  const envToken = normalizeTelegramBotToken(process.env.TELEGRAM_BOT_TOKEN || '');
  const envChatId = normalizeTelegramChatId(process.env.TELEGRAM_CHAT_ID || '');
  const hasEnvConfig = isValidTelegramBotToken(envToken) && isValidTelegramChatId(envChatId);

  if (hasDbConfig) {
    return {
      configured: true,
      source: 'db',
      maskedToken: maskBotToken(dbTokenPlain),
      chatId: dbChatId,
      hasDbToken: true,
      hasDbConfig: true,
      hasEnvConfig,
    };
  }
  if (hasEnvConfig) {
    return {
      configured: true,
      source: 'env',
      maskedToken: maskBotToken(envToken),
      chatId: envChatId,
      hasDbToken,
      hasDbConfig: false,
      hasEnvConfig: true,
    };
  }
  return {
    configured: false,
    source: 'none',
    maskedToken: hasDbToken ? maskBotToken(dbTokenPlain) : '',
    chatId: dbChatId,
    hasDbToken,
    hasDbConfig: false,
    hasEnvConfig: false,
  };
}

export function saveDbTelegramCredentials(tokenPlain: string, chatIdRaw: string): void {
  ensureTelegramColumns();
  const row = db
    .prepare(`SELECT admin_email_hash, COALESCE(telegram_bot_token_enc, '') AS telegram_bot_token_enc FROM admin_config WHERE id = 1`)
    .get() as { admin_email_hash: string; telegram_bot_token_enc: string } | undefined;
  if (!row) {
    throw new Error('Admin configuration record not found.');
  }
  const encryptedToken = tokenPlain
    ? encryptSmtpSecret(tokenPlain, row.admin_email_hash)
    : row.telegram_bot_token_enc;
  db.prepare(
    `UPDATE admin_config
     SET telegram_bot_token_enc = ?,
         telegram_chat_id = ?,
         updated_at = datetime('now')
     WHERE id = 1`
  ).run(encryptedToken, chatIdRaw);
}

export function clearDbTelegramCredentials(): void {
  ensureTelegramColumns();
  db.prepare(
    `UPDATE admin_config
     SET telegram_bot_token_enc = '',
         telegram_chat_id = '',
         updated_at = datetime('now')
     WHERE id = 1`
  ).run();
}

export function getSavedDbTelegramToken(): string {
  const row = getDbTelegramRow();
  if (!row || !row.telegram_bot_token_enc) return '';
  const decrypted = normalizeTelegramBotToken(
    decryptSmtpSecret(row.telegram_bot_token_enc, row.admin_email_hash)
  );
  return isValidTelegramBotToken(decrypted) ? decrypted : '';
}

export function isTelegramConfigured(): boolean {
  const creds = getActiveTelegramCredentials();
  return Boolean(creds.token && creds.chatId);
}

export async function detectTelegramChatId(tokenInput?: string): Promise<{
  ok: boolean;
  botUsername?: string;
  chatId?: string;
  chatTitle?: string;
  error?: string;
}> {
  const candidate = tokenInput ? normalizeTelegramBotToken(tokenInput) : getSavedDbTelegramToken();
  if (!isValidTelegramBotToken(candidate)) {
    return {
      ok: false,
      error: 'সঠিক Telegram Bot Token দিন (যেমন: 123456789:ABCdef...)।',
    };
  }

  try {
    const meRes = await fetch(`https://api.telegram.org/bot${candidate}/getMe`, {
      signal: AbortSignal.timeout(10000),
    });
    const meData = (await meRes.json().catch(() => null)) as any;
    if (!meRes.ok || !meData?.ok) {
      return {
        ok: false,
        error: 'Bot Token সঠিক নয়। @BotFather থেকে পাওয়া আসল Token আবার কপি করে দিন।',
      };
    }
    const botUsername = typeof meData?.result?.username === 'string' ? `@${meData.result.username}` : '';

    const updRes = await fetch(`https://api.telegram.org/bot${candidate}/getUpdates?limit=20`, {
      signal: AbortSignal.timeout(10000),
    });
    const updData = (await updRes.json().catch(() => null)) as any;
    const updates = Array.isArray(updData?.result) ? updData.result : [];
    for (let i = updates.length - 1; i >= 0; i--) {
      const chat =
        updates[i]?.message?.chat ||
        updates[i]?.channel_post?.chat ||
        updates[i]?.my_chat_member?.chat;
      if (chat && chat.id !== undefined) {
        const chatTitle =
          chat.title ||
          [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
          (chat.username ? `@${chat.username}` : '');
        return {
          ok: true,
          botUsername,
          chatId: String(chat.id),
          chatTitle,
        };
      }
    }

    return {
      ok: false,
      botUsername,
      error: botUsername
        ? `টোকেন সঠিক (${botUsername})! এখন টেলিগ্রামে ${botUsername} বটে গিয়ে Start বাটনে চাপ দিয়ে একটা মেসেজ পাঠান, তারপর আবার "অটো Chat ID খুঁজে নিন" চাপুন।`
        : 'টোকেন সঠিক! এখন টেলিগ্রামে আপনার বটে Start চাপুন, তারপর আবার চেষ্টা করুন।',
    };
  } catch {
    return {
      ok: false,
      error: 'টেলিগ্রাম সার্ভারের সাথে সংযোগ করা যায়নি। একটু পর আবার চেষ্টা করুন।',
    };
  }
}

export async function sendTelegramAlert(
  type: TelegramAlertType,
  message: string,
  options?: { force?: boolean }
): Promise<boolean> {
  const result = await sendTelegramAlertDetailed(type, message, options);
  return result.sent;
}

export async function sendTelegramAlertDetailed(
  type: TelegramAlertType,
  message: string,
  options?: { force?: boolean }
): Promise<{ sent: boolean; error?: string }> {
  const { token, chatId } = getActiveTelegramCredentials();
  if (!token || !chatId) {
    return {
      sent: false,
      error: 'টেলিগ্রাম বট সেট করা নেই। ড্যাশবোর্ডে Bot Token ও Chat ID সেভ করুন।',
    };
  }

  try {
    if (!options?.force) {
      const settings = getSiteSettings();
      const flag = settings.telegram_alerts?.[type];
      if (flag === false) {
        return { sent: false };
      }
      if (type !== 'payment' && type !== 'new_order' && !flag) {
        return { sent: false };
      }
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `SHOPNEXA MERIDIAN STORE Alert\n${message}`,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      return { sent: true };
    }
    const errBody = (await res.json().catch(() => null)) as any;
    const desc = typeof errBody?.description === 'string' ? errBody.description : '';
    if (/chat not found/i.test(desc)) {
      return {
        sent: false,
        error: 'Chat ID পাওয়া যায়নি। টেলিগ্রামে আপনার বট খুলে একবার Start চাপুন অথবা চ্যানেলে বটটিকে Admin করুন।',
      };
    }
    if (/unauthorized/i.test(desc)) {
      return { sent: false, error: 'Bot Token সঠিক নয় বা বাতিল করা হয়েছে।' };
    }
    return { sent: false, error: desc || 'টেলিগ্রাম মেসেজ পাঠানো যায়নি।' };
  } catch {
    return { sent: false, error: 'টেলিগ্রাম সার্ভারের সাথে সংযোগ করা যায়নি।' };
  }
}

export async function sendTelegramTestAlert(): Promise<{ sent: boolean; error?: string }> {
  return sendTelegramAlertDetailed(
    'support',
    '✅ টেস্ট অ্যালার্ট সফল! SHOPNEXA MERIDIAN STORE-এর সব অর্ডার, পেমেন্ট ও সাপোর্ট নোটিফিকেশন এখন এখানে আসবে।',
    { force: true }
  );
}
