import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { db } from './db.ts';

export interface EmailConfigStatus {
  configured: boolean;
  provider: 'resend' | 'brevo' | 'smtp' | 'none';
  source: 'env' | 'db' | 'none';
  host: string;
  port: number;
  maskedUser: string;
  fromEmail: string;
  brevoFrom: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpFrom: string;
  hasDbBrevoKey: boolean;
  hasDbSmtpPass: boolean;
  hasEnvBrevo: boolean;
  hasEnvSmtp: boolean;
}

interface MailTransportCandidate {
  provider: 'resend' | 'brevo' | 'smtp';
  source: 'env' | 'db';
  apiKey?: string;
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

function deriveDbCipherKey(adminEmailHash: string): Buffer {
  const baseSecret = process.env.SESSION_SECRET?.trim() || `shopnexa-smtp-v1:${adminEmailHash}`;
  return crypto.createHash('sha256').update(baseSecret).digest();
}

export function encryptSmtpSecret(plaintext: string, adminEmailHash: string): string {
  if (!plaintext) return '';
  const key = deriveDbCipherKey(adminEmailHash);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSmtpSecret(cipherText: string, adminEmailHash: string): string {
  if (!cipherText || !cipherText.includes(':')) return '';
  const parts = cipherText.split(':');
  if (parts.length !== 3) return '';
  try {
    const key = deriveDbCipherKey(adminEmailHash);
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return trimmed ? '***' : '';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  return `${local[0]}***${local[local.length - 1]}${domain}`;
}

function resolveAllMailTransports(): MailTransportCandidate[] {
  const candidates: MailTransportCandidate[] = [];

  const row = db
    .prepare(
      `SELECT admin_email_hash, smtp_host, smtp_port, smtp_user, smtp_pass_enc, smtp_from, brevo_api_key_enc, brevo_from
       FROM admin_config
       WHERE id = 1`
    )
    .get() as
    | {
        admin_email_hash: string;
        smtp_host?: string;
        smtp_port?: number;
        smtp_user?: string;
        smtp_pass_enc?: string;
        smtp_from?: string;
        brevo_api_key_enc?: string;
        brevo_from?: string;
      }
    | undefined;

  // Dashboard-saved DB Brevo config takes priority so live edits apply immediately.
  if (row?.brevo_api_key_enc?.trim()) {
    const decryptedBrevoKey = decryptSmtpSecret(row.brevo_api_key_enc, row.admin_email_hash || '');
    if (decryptedBrevoKey) {
      const senderEmail =
        row.brevo_from?.trim() ||
        process.env.BREVO_FROM?.trim() ||
        row.smtp_user?.trim() ||
        '';
      candidates.push({
        provider: 'brevo',
        source: 'db',
        apiKey: decryptedBrevoKey,
        host: 'api.brevo.com',
        port: 443,
        user: senderEmail || 'brevo-api',
        pass: decryptedBrevoKey,
        from: senderEmail,
      });
    }
  }

  const envBrevoKey = process.env.BREVO_API_KEY?.trim() || '';
  if (envBrevoKey) {
    const senderEmail =
      row?.brevo_from?.trim() ||
      process.env.BREVO_FROM?.trim() ||
      row?.smtp_user?.trim() ||
      process.env.SMTP_USER?.trim() ||
      '';
    candidates.push({
      provider: 'brevo',
      source: 'env',
      apiKey: envBrevoKey,
      host: 'api.brevo.com',
      port: 443,
      user: senderEmail || 'brevo-api',
      pass: envBrevoKey,
      from: senderEmail,
    });
  }

  const resendKey = process.env.RESEND_API_KEY?.trim() || '';
  if (resendKey) {
    const from =
      process.env.RESEND_FROM?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      'SHOPNEXA MERIDIAN STORE <onboarding@resend.dev>';
    candidates.push({
      provider: 'resend',
      source: 'env',
      apiKey: resendKey,
      host: 'api.resend.com',
      port: 443,
      user: 'resend',
      pass: resendKey,
      from,
    });
  }

  // Dashboard-saved DB SMTP config takes priority over env SMTP so edits apply immediately.
  if (row?.smtp_user?.trim() && row?.smtp_pass_enc?.trim()) {
    const decryptedPass = decryptSmtpSecret(row.smtp_pass_enc, row.admin_email_hash || '');
    if (decryptedPass) {
      const host = row.smtp_host?.trim() || 'smtp.gmail.com';
      const port = Number(row.smtp_port || 465);
      const user = row.smtp_user.trim();
      const from = row.smtp_from?.trim() || `SHOPNEXA MERIDIAN STORE <${user}>`;
      candidates.push({
        provider: 'smtp',
        source: 'db',
        host,
        port: Number.isFinite(port) && port > 0 ? port : 465,
        user,
        pass: decryptedPass,
        from,
      });
    }
  }

  const envUser = process.env.SMTP_USER?.trim() || '';
  const envPass = process.env.SMTP_PASS?.trim() || '';
  if (envUser && envPass) {
    const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 465);
    const from = process.env.SMTP_FROM?.trim() || `SHOPNEXA MERIDIAN STORE <${envUser}>`;
    candidates.push({
      provider: 'smtp',
      source: 'env',
      host,
      port: Number.isFinite(port) && port > 0 ? port : 465,
      user: envUser,
      pass: envPass,
      from,
    });
  }

  return candidates;
}

export function getEmailConfigStatus(): EmailConfigStatus {
  const row = db
    .prepare(
      `SELECT admin_email_hash, smtp_host, smtp_port, smtp_user, smtp_pass_enc, smtp_from, brevo_api_key_enc, brevo_from
       FROM admin_config
       WHERE id = 1`
    )
    .get() as
    | {
        admin_email_hash?: string;
        smtp_host?: string;
        smtp_port?: number;
        smtp_user?: string;
        smtp_pass_enc?: string;
        smtp_from?: string;
        brevo_api_key_enc?: string;
        brevo_from?: string;
      }
    | undefined;

  const hasDbBrevoKey = Boolean(
    row?.brevo_api_key_enc?.trim() && decryptSmtpSecret(row.brevo_api_key_enc, row.admin_email_hash || '')
  );
  const hasDbSmtpPass = Boolean(
    row?.smtp_pass_enc?.trim() && decryptSmtpSecret(row.smtp_pass_enc, row.admin_email_hash || '')
  );
  const hasEnvBrevo = Boolean(process.env.BREVO_API_KEY?.trim());
  const hasEnvSmtp = Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
  const meta = {
    brevoFrom: row?.brevo_from?.trim() || process.env.BREVO_FROM?.trim() || '',
    smtpHost: row?.smtp_host?.trim() || process.env.SMTP_HOST?.trim() || 'smtp.gmail.com',
    smtpPort: Number(row?.smtp_port || process.env.SMTP_PORT || 465) || 465,
    smtpUser: row?.smtp_user?.trim() || '',
    smtpFrom: row?.smtp_from?.trim() || '',
    hasDbBrevoKey,
    hasDbSmtpPass,
    hasEnvBrevo,
    hasEnvSmtp,
  };

  const candidates = resolveAllMailTransports();
  if (candidates.length === 0) {
    return {
      configured: false,
      provider: 'none',
      source: 'none',
      host: meta.smtpHost,
      port: meta.smtpPort,
      maskedUser: '',
      fromEmail: '',
      ...meta,
    };
  }
  const primary = candidates[0];
  return {
    configured: true,
    provider: primary.provider,
    source: primary.source,
    host: primary.host,
    port: primary.port,
    maskedUser: primary.user ? maskEmailAddress(primary.user) : '',
    fromEmail: primary.from,
    ...meta,
  };
}

async function sendViaSmtpPort(
  cfg: MailTransportCandidate,
  port: number,
  mail: { to: string; subject: string; text: string; html: string }
): Promise<void> {
  const smtpOptions: Parameters<typeof nodemailer.createTransport>[0] & { family?: number } = {
    host: cfg.host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    family: 4,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 10000,
  };
  const transporter = nodemailer.createTransport(smtpOptions);

  await transporter.sendMail({
    from: cfg.from,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}

export async function sendAdminVerificationEmail(params: {
  toEmail: string;
  otpCode: string;
  adminUsername: string;
  isTest?: boolean;
}): Promise<{ sent: boolean; provider: 'resend' | 'brevo' | 'smtp' | 'none'; error?: string }> {
  const candidates = resolveAllMailTransports();
  if (candidates.length === 0) {
    return {
      sent: false,
      provider: 'none',
      error: 'Email service (Resend / Brevo / SMTP) is not configured on the server yet.',
    };
  }

  const subject = params.isTest
    ? 'SHOPNEXA MERIDIAN STORE — Gmail Verification Test Successful'
    : `${params.otpCode} — SHOPNEXA MERIDIAN STORE Admin Verification Code`;

  const textBody = params.isTest
    ? `Hello ${params.adminUsername},\n\nYour SHOPNEXA MERIDIAN STORE Gmail verification service is working properly.\n\nTest Code: ${params.otpCode}`
    : `Hello ${params.adminUsername},\n\nYour 6-digit Admin Login Gmail Verification Code is:\n\n${params.otpCode}\n\nThis code expires in 30 minutes. Do not share this code with anyone.\nIf you did not request this login, ignore this message and check your Admin Security Logs.`;

  const escapeHtml = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;background:#09090b;color:#f4f4f5;padding:32px;border:1px solid #c9a227;">
      <div style="max-width:480px;margin:0 auto;background:#141417;border:1px solid #27272a;padding:28px;">
        <p style="font-size:12px;letter-spacing:0.2em;color:#e4c76b;margin:0 0 8px 0;font-weight:bold;">
          SHOPNEXA MERIDIAN STORE ADMIN SECURITY
        </p>
        <h2 style="margin:0 0 12px 0;color:#ffffff;font-size:20px;">
          ${params.isTest ? 'Gmail Verification Test' : 'Verify Your Admin Gmail Login'}
        </h2>
        <p style="color:#a1a1aa;font-size:13px;line-height:1.6;margin:0 0 20px 0;">
          Hello <strong>${escapeHtml(params.adminUsername)}</strong>,<br />
          ${
            params.isTest
              ? 'Your Gmail verification delivery is connected and ready for 4-step Admin Verification.'
              : 'Enter the 6-digit verification code below to complete Step 4 and unlock the SHOPNEXA MERIDIAN STORE Admin Dashboard.'
          }
        </p>
        <div style="background:#09090b;border:1px solid #c9a227;padding:18px;text-align:center;margin:0 0 20px 0;">
          <span style="font-family:monospace;font-size:32px;font-weight:bold;letter-spacing:0.28em;color:#e4c76b;">
            ${escapeHtml(params.otpCode)}
          </span>
        </div>
        <p style="color:#71717a;font-size:12px;line-height:1.5;margin:0;">
          This verification code is valid for 30 minutes and can only be used once. Never share this code with anyone.
        </p>
      </div>
    </div>
  `;

  const errors: string[] = [];

  for (const cfg of candidates) {
    if (cfg.provider === 'resend' && cfg.apiKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: cfg.from,
            to: [params.toEmail],
            subject,
            text: textBody,
            html: htmlBody,
          }),
        });
        if (res.ok) {
          return { sent: true, provider: 'resend' };
        }
        const errText = await res.text().catch(() => 'Resend API request failed');
        errors.push(`Resend: ${errText.slice(0, 160)}`);
      } catch (err) {
        errors.push(`Resend: ${err instanceof Error ? err.message : 'Request failed'}`);
      }
      continue;
    }

    if (cfg.provider === 'brevo' && cfg.apiKey) {
      try {
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': cfg.apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sender: { name: 'SHOPNEXA MERIDIAN STORE', email: cfg.from || params.toEmail },
            to: [{ email: params.toEmail }],
            subject,
            textContent: textBody,
            htmlContent: htmlBody,
          }),
        });
        if (res.ok) {
          return { sent: true, provider: 'brevo' };
        }
        const errText = await res.text().catch(() => 'Brevo API request failed');
        errors.push(`Brevo: ${errText.slice(0, 160)}`);
      } catch (err) {
        errors.push(`Brevo: ${err instanceof Error ? err.message : 'Request failed'}`);
      }
      continue;
    }

    if (cfg.provider === 'smtp') {
      const portsToTry = cfg.port === 587 ? [587, 465] : [cfg.port, 587];
      for (const port of portsToTry) {
        try {
          await sendViaSmtpPort(cfg, port, {
            to: params.toEmail,
            subject,
            text: textBody,
            html: htmlBody,
          });
          return { sent: true, provider: 'smtp' };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'SMTP send failed';
          errors.push(`SMTP:${port}: ${msg}`);
        }
      }
    }
  }

  return {
    sent: false,
    provider: candidates[0].provider,
    error: errors.join(' | ').slice(0, 280) || 'Failed to send verification email.',
  };
}
