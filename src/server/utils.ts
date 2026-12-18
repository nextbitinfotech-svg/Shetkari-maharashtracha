import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminAuditLogs, appSettings, comboPlans, courses, subscriptions } from '../db/schema.ts';
import type {
  AdminPaymentConfig,
  PaymentCollectionMode,
  PublicPaymentConfig,
  SettlementDestinationType,
  UpiAppOption,
} from '../types/platform.ts';

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
export const PUBLIC_UPLOADS_DIR = path.resolve(UPLOADS_ROOT, 'public');
export const PRIVATE_PDFS_DIR = path.resolve(UPLOADS_ROOT, 'private_pdfs');
export const PRIVATE_VIDEOS_DIR = path.resolve(UPLOADS_ROOT, 'private_videos');
export const INQUIRY_UPLOADS_DIR = path.resolve(UPLOADS_ROOT, 'inquiries');
export const RECEIPT_UPLOADS_DIR = path.resolve(UPLOADS_ROOT, 'receipts');

export function ensureUploadDirectories(): void {
  for (const dir of [
    UPLOADS_ROOT,
    PUBLIC_UPLOADS_DIR,
    PRIVATE_PDFS_DIR,
    PRIVATE_VIDEOS_DIR,
    INQUIRY_UPLOADS_DIR,
    RECEIPT_UPLOADS_DIR,
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function resolveSafeFile(baseDir: string, filename: string): string | null {
  const cleanName = path.basename(filename);
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function logAdminAction(
  adminUserId: number | null,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  detailsJson?: Record<string, unknown>,
): Promise<void> {
  try {
    await db.insert(adminAuditLogs).values({
      adminUserId: adminUserId ?? null,
      action,
      entityType,
      entityId: entityId !== undefined && entityId !== null ? String(entityId) : null,
      detailsJson: detailsJson ?? null,
    });
  } catch (err) {
    console.error('Failed to write admin audit log:', err);
  }
}

export async function getActiveUserSubscriptions(userId: number) {
  const now = new Date();
  return db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.status, 'active'),
        gt(subscriptions.expiresAt, now),
      ),
    );
}

export async function checkUserAccess(
  userId: number | undefined,
  userRole: string | undefined,
  options: { cropId?: number | null; courseId?: number | null },
): Promise<boolean> {
  if (!userId) return false;
  if (userRole === 'admin') return true;

  const activeSubs = await getActiveUserSubscriptions(userId);
  if (activeSubs.length === 0) return false;

  let targetCropId = options.cropId ?? null;
  if (!targetCropId && options.courseId) {
    const courseRows = await db
      .select({ cropId: courses.cropId })
      .from(courses)
      .where(eq(courses.id, options.courseId))
      .limit(1);
    if (courseRows.length > 0) {
      targetCropId = courseRows[0].cropId;
    }
  }

  for (const sub of activeSubs) {
    if (sub.planType === 'course' && options.courseId && sub.courseId === options.courseId) {
      return true;
    }
    if (sub.planType === 'crop' && targetCropId && sub.cropId === targetCropId) {
      return true;
    }
    if (sub.planType === 'all_crops_combo') {
      if (!sub.comboPlanId) {
        return true;
      }
      const comboRows = await db
        .select()
        .from(comboPlans)
        .where(eq(comboPlans.id, sub.comboPlanId))
        .limit(1);
      if (comboRows.length === 0) return true;
      const combo = comboRows[0];
      if (combo.includeAllCrops) return true;
      if (targetCropId && Array.isArray(combo.includedCropIds)) {
        if (combo.includedCropIds.includes(targetCropId)) return true;
      }
    }
  }

  return false;
}

function cleanEnv(key: string): string {
  let val = (process.env[key] ?? '').trim();
  if (
    (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
    (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
  ) {
    val = val.slice(1, -1).trim();
  }
  if (!val || val === 'undefined' || val === 'null') return '';
  return val;
}

export function normalizeTwilioFrom(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return '';
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.slice(1).replace(/[\s()-]/g, '');
  }
  return trimmed;
}

export function isValidTwilioSender(from: string, messagingServiceSid: string, verifyServiceSid = ''): boolean {
  if (/^VA[a-z0-9]{10,}$/i.test(verifyServiceSid)) {
    return true;
  }
  if (/^(?:MG|VA)[a-z0-9]{10,}$/i.test(messagingServiceSid)) {
    return true;
  }
  const cleanedFrom = from.trim();
  if (!cleanedFrom || cleanedFrom === 'undefined' || cleanedFrom === 'null') return false;
  if (/^\+[1-9]\d{6,14}$/.test(cleanedFrom)) return true;
  // Twilio alphanumeric sender ID: 1-11 chars of letters, digits, space
  if (/^[a-zA-Z0-9][a-zA-Z0-9 ]{0,10}$/.test(cleanedFrom) && /[a-zA-Z]/.test(cleanedFrom)) return true;
  return false;
}

export function sanitizeTwilioErrorText(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/\b(?:AC|MG|VA|SM|MM|VE)[a-f0-9]{16,}\b/gi, '[SID]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

export function getOtpRuntimeConfig() {
  const explicitProvider = cleanEnv('OTP_PROVIDER').toLowerCase();
  const msg91AuthKey = cleanEnv('MSG91_AUTH_KEY');
  const msg91TemplateId = cleanEnv('MSG91_TEMPLATE_ID');
  const twilioSid = cleanEnv('TWILIO_ACCOUNT_SID');
  const twilioToken = cleanEnv('TWILIO_AUTH_TOKEN');
  const twilioFrom = normalizeTwilioFrom(cleanEnv('TWILIO_FROM_NUMBER'));
  const rawServiceSid = cleanEnv('TWILIO_MESSAGING_SERVICE_SID');
  const explicitVerifySid = cleanEnv('TWILIO_VERIFY_SERVICE_SID');

  // If a VA... Verify Service SID was placed in TWILIO_MESSAGING_SERVICE_SID, handle it seamlessly
  const verifyServiceSid = /^VA[a-z0-9]{10,}$/i.test(explicitVerifySid)
    ? explicitVerifySid
    : /^VA[a-z0-9]{10,}$/i.test(rawServiceSid)
      ? rawServiceSid
      : '';
  const messagingServiceSid = /^MG[a-z0-9]{10,}$/i.test(rawServiceSid) ? rawServiceSid : '';

  const msg91Ready = Boolean(msg91AuthKey);
  const twilioReady = Boolean(
    /^AC[a-z0-9]{10,}$/i.test(twilioSid) &&
      twilioToken &&
      isValidTwilioSender(twilioFrom, messagingServiceSid, verifyServiceSid),
  );

  let provider: 'msg91' | 'twilio' | null = null;
  if (explicitProvider === 'msg91' && msg91Ready) {
    provider = 'msg91';
  } else if (explicitProvider === 'twilio' && twilioReady) {
    provider = 'twilio';
  } else if (!explicitProvider) {
    if (msg91Ready) provider = 'msg91';
    else if (twilioReady) provider = 'twilio';
  }

  const twilioSenderMode =
    provider === 'twilio'
      ? verifyServiceSid
        ? 'verify_service'
        : messagingServiceSid
          ? 'messaging_service'
          : 'from_number'
      : null;

  return {
    configured: provider !== null,
    provider,
    senderMode: twilioSenderMode,
    msg91: { authKey: msg91AuthKey, templateId: msg91TemplateId },
    twilio: {
      sid: twilioSid,
      token: twilioToken,
      from: twilioFrom,
      messagingServiceSid,
      verifyServiceSid,
    },
  };
}

export function getIntegrationStatus() {
  const otpConfig = getOtpRuntimeConfig();
  const razorpayConfigured = Boolean(
    cleanEnv('RAZORPAY_KEY_ID') && cleanEnv('RAZORPAY_KEY_SECRET'),
  );
  const googlePlayVerificationConfigured = Boolean(
    cleanEnv('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'),
  );
  const fcmConfigured = cleanEnv('FCM_SERVER_ENABLED') === 'true';

  return {
    otp: {
      configured: otpConfig.configured,
      provider: otpConfig.provider,
      senderMode: otpConfig.senderMode,
    },
    payments: {
      googlePlayVerificationConfigured,
      webGatewayConfigured: razorpayConfigured,
      webGatewayProvider: razorpayConfigured ? 'razorpay' : null,
    },
    notifications: {
      fcmConfigured,
      inAppEnabled: true,
    },
  };
}

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
]);

export function extractYouTubeVideoId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!ALLOWED_YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    if (parsed.hostname.toLowerCase() === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = parsed.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (['embed', 'live', 'shorts'].includes(parts[0] ?? '') && parts[1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[1])) {
      return parts[1];
    }
  } catch {
    return null;
  }
  return null;
}

export async function fetchYouTubeMetadata(urlOrId: string): Promise<{
  videoId: string;
  watchUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  title: string | null;
  authorName: string | null;
} | null> {
  const videoId = extractYouTubeVideoId(urlOrId);
  if (!videoId) return null;

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
  const defaultThumb = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

  let title: string | null = null;
  let authorName: string | null = null;
  let thumbnailUrl = defaultThumb;

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
    const resp = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
    if (resp.ok) {
      const data = (await resp.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (data.title) title = String(data.title);
      if (data.author_name) authorName = String(data.author_name);
      if (data.thumbnail_url && data.thumbnail_url.startsWith('https://')) {
        thumbnailUrl = data.thumbnail_url;
      }
    }
  } catch {
    // Return safe fallback metadata based on verified videoId
  }

  return { videoId, watchUrl, embedUrl, thumbnailUrl, title, authorName };
}

const VIDEO_STREAM_SECRET =
  (process.env['ADMIN_SESSION_SECRET'] ?? '').trim() || crypto.randomBytes(32).toString('hex');

export function signVideoStreamToken(lessonId: number, ttlMs = 6 * 60 * 60 * 1000): string {
  const exp = Date.now() + ttlMs;
  const payload = `${lessonId}:${exp}`;
  const sig = crypto.createHmac('sha256', VIDEO_STREAM_SECRET).update(payload).digest('base64url');
  return `${exp}.${sig}`;
}

export function verifyVideoStreamToken(token: string, lessonId: number): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  const sig = parts[1];
  if (!Number.isFinite(exp) || exp <= Date.now() || !sig) return false;

  const expected = crypto
    .createHmac('sha256', VIDEO_STREAM_SECRET)
    .update(`${lessonId}:${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const DEFAULT_ADMIN_PAYMENT_CONFIG: AdminPaymentConfig = {
  activeMode: 'razorpay',
  merchantName: 'शेतकरी महाराष्ट्राचा',
  upiId: null,
  qrImageUrl: null,
  enabledUpiApps: ['gpay', 'phonepe', 'paytm', 'any_upi'],
  razorpayDisplayLabel: 'Razorpay (UPI / Card / NetBanking / Wallet)',
  razorpayPaymentLink: null,
  instructionsMr: null,
  settlementType: 'razorpay_settlement',
  settlementAccountTitle: 'Manoj Garkhade',
  settlementBankName: '',
  settlementAccountNumber: '',
  settlementIfsc: '',
  settlementUpiId: '',
  settlementNotes: '',
};

const VALID_MODES = new Set<PaymentCollectionMode>(['razorpay', 'paytm_scanner', 'upi_direct']);
const VALID_UPI_APPS = new Set<UpiAppOption>(['gpay', 'phonepe', 'paytm', 'any_upi']);
const VALID_SETTLEMENTS = new Set<SettlementDestinationType>([
  'razorpay_settlement',
  'bank_account',
  'upi_id',
  'paytm_merchant',
]);

function sanitizeSafeQrUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith('/uploads/public/') || trimmed.startsWith('/api/uploads/')) &&
    !trimmed.includes('..')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('https://')) return trimmed;
  return null;
}

function sanitizeSafeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

export function normalizePaymentConfig(raw: unknown): AdminPaymentConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const activeMode = VALID_MODES.has(src.activeMode as PaymentCollectionMode)
    ? (src.activeMode as PaymentCollectionMode)
    : DEFAULT_ADMIN_PAYMENT_CONFIG.activeMode;
  const settlementType = VALID_SETTLEMENTS.has(src.settlementType as SettlementDestinationType)
    ? (src.settlementType as SettlementDestinationType)
    : DEFAULT_ADMIN_PAYMENT_CONFIG.settlementType;

  const rawApps = Array.isArray(src.enabledUpiApps) ? src.enabledUpiApps : DEFAULT_ADMIN_PAYMENT_CONFIG.enabledUpiApps;
  const filteredApps = rawApps.filter((a): a is UpiAppOption => VALID_UPI_APPS.has(a as UpiAppOption));

  const upiRaw = typeof src.upiId === 'string' ? src.upiId.trim().slice(0, 120) : '';

  return {
    activeMode,
    merchantName:
      typeof src.merchantName === 'string' && src.merchantName.trim()
        ? src.merchantName.trim().slice(0, 120)
        : DEFAULT_ADMIN_PAYMENT_CONFIG.merchantName,
    upiId: upiRaw || null,
    qrImageUrl: sanitizeSafeQrUrl(src.qrImageUrl),
    enabledUpiApps: filteredApps.length > 0 ? filteredApps : DEFAULT_ADMIN_PAYMENT_CONFIG.enabledUpiApps,
    razorpayDisplayLabel:
      typeof src.razorpayDisplayLabel === 'string' && src.razorpayDisplayLabel.trim()
        ? src.razorpayDisplayLabel.trim().slice(0, 140)
        : DEFAULT_ADMIN_PAYMENT_CONFIG.razorpayDisplayLabel,
    razorpayPaymentLink: sanitizeSafeHttpsUrl(src.razorpayPaymentLink),
    instructionsMr:
      typeof src.instructionsMr === 'string' && src.instructionsMr.trim()
        ? src.instructionsMr.trim().slice(0, 400)
        : null,
    settlementType,
    settlementAccountTitle:
      typeof src.settlementAccountTitle === 'string'
        ? src.settlementAccountTitle.trim().slice(0, 120)
        : DEFAULT_ADMIN_PAYMENT_CONFIG.settlementAccountTitle,
    settlementBankName:
      typeof src.settlementBankName === 'string' ? src.settlementBankName.trim().slice(0, 120) : '',
    settlementAccountNumber:
      typeof src.settlementAccountNumber === 'string' ? src.settlementAccountNumber.trim().slice(0, 60) : '',
    settlementIfsc:
      typeof src.settlementIfsc === 'string' ? src.settlementIfsc.trim().toUpperCase().slice(0, 20) : '',
    settlementUpiId:
      typeof src.settlementUpiId === 'string' ? src.settlementUpiId.trim().slice(0, 120) : '',
    settlementNotes:
      typeof src.settlementNotes === 'string' ? src.settlementNotes.trim().slice(0, 300) : '',
  };
}

export function sanitizePublicPaymentConfig(config: AdminPaymentConfig): PublicPaymentConfig {
  return {
    activeMode: config.activeMode,
    merchantName: config.merchantName,
    upiId: config.upiId,
    qrImageUrl: config.qrImageUrl,
    enabledUpiApps: config.enabledUpiApps,
    razorpayDisplayLabel: config.razorpayDisplayLabel,
    razorpayPaymentLink: config.razorpayPaymentLink,
    instructionsMr: config.instructionsMr,
  };
}

export async function getPaymentConfigSetting(): Promise<AdminPaymentConfig> {
  const rows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'payment_config'))
    .limit(1);
  if (rows.length === 0) return { ...DEFAULT_ADMIN_PAYMENT_CONFIG };
  return normalizePaymentConfig(rows[0].valueJson);
}

