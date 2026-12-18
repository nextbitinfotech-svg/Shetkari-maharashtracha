import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { appSettings, users } from '../db/schema.ts';
import type { DbUser } from '../middleware/auth.ts';
import { hashSecret, verifySecret } from './utils.ts';

const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function getSessionSigningKey(): string {
  const envKey = (process.env['ADMIN_SESSION_SECRET'] ?? '').trim();
  return envKey || IN_MEMORY_SESSION_SECRET;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export interface StoredAdminCredentials {
  username: string;
  passwordHash: string;
  updatedAt?: string;
}

export async function getStoredAdminCredentials(): Promise<StoredAdminCredentials | null> {
  const rows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'admin_credentials'))
    .limit(1);
  if (rows.length === 0) return null;
  const val = rows[0].valueJson as Partial<StoredAdminCredentials> | null;
  if (!val?.username || !val?.passwordHash) return null;
  return {
    username: String(val.username).trim().toLowerCase(),
    passwordHash: String(val.passwordHash),
    updatedAt: val.updatedAt,
  };
}

export async function getAdminAuthConfigStatus(): Promise<{
  configured: boolean;
  usernameHint: string;
  envControlled: boolean;
}> {
  const envUser = (process.env['ADMIN_USERNAME'] ?? '').trim().toLowerCase();
  const envPassword = (process.env['ADMIN_PASSWORD'] ?? '').trim();
  const stored = await getStoredAdminCredentials();

  return {
    configured: Boolean(envPassword || stored),
    usernameHint: envUser || stored?.username || 'manoj',
    envControlled: Boolean(envPassword),
  };
}

export async function verifyAdminCredentials(
  username: string,
  password: string,
): Promise<{ ok: boolean; canonicalUsername: string }> {
  const cleanUser = username.trim().toLowerCase();
  const envUser = (process.env['ADMIN_USERNAME'] ?? '').trim().toLowerCase();
  const envPassword = (process.env['ADMIN_PASSWORD'] ?? '').trim();
  const stored = await getStoredAdminCredentials();

  const expectedUsername = envUser || stored?.username || 'manoj';
  if (!timingSafeTextEqual(cleanUser, expectedUsername)) {
    return { ok: false, canonicalUsername: expectedUsername };
  }

  if (envPassword) {
    return {
      ok: timingSafeTextEqual(password, envPassword),
      canonicalUsername: expectedUsername,
    };
  }

  if (stored?.passwordHash) {
    return {
      ok: verifySecret(password, stored.passwordHash),
      canonicalUsername: expectedUsername,
    };
  }

  return { ok: false, canonicalUsername: expectedUsername };
}

export async function setupInitialAdminCredentials(
  username: string,
  password: string,
): Promise<{ ok: boolean; error?: string; username?: string }> {
  const cleanUser = username.trim().toLowerCase();
  const envPassword = (process.env['ADMIN_PASSWORD'] ?? '').trim();
  if (envPassword) {
    return { ok: false, error: 'Admin password is managed by server environment configuration.' };
  }

  const envUser = (process.env['ADMIN_USERNAME'] ?? '').trim().toLowerCase();
  const canonicalUser = envUser || cleanUser;
  const passwordHash = hashSecret(password);

  const inserted = await db
    .insert(appSettings)
    .values({
      key: 'admin_credentials',
      valueJson: {
        username: canonicalUser,
        passwordHash,
        updatedAt: new Date().toISOString(),
      },
    })
    .onConflictDoNothing()
    .returning();

  if (inserted.length === 0) {
    return { ok: false, error: 'Admin credentials are already configured. Please sign in.' };
  }

  return { ok: true, username: canonicalUser };
}

export async function updateStoredAdminCredentials(
  username: string,
  newPassword: string,
): Promise<{ ok: boolean; error?: string; username?: string }> {
  const envPassword = (process.env['ADMIN_PASSWORD'] ?? '').trim();
  if (envPassword) {
    return { ok: false, error: 'Admin password is controlled by server environment variables.' };
  }
  const cleanUser = (process.env['ADMIN_USERNAME'] ?? '').trim().toLowerCase() || username.trim().toLowerCase();
  const passwordHash = hashSecret(newPassword);

  await db
    .insert(appSettings)
    .values({
      key: 'admin_credentials',
      valueJson: {
        username: cleanUser,
        passwordHash,
        updatedAt: new Date().toISOString(),
      },
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: {
          username: cleanUser,
          passwordHash,
          updatedAt: new Date().toISOString(),
        },
        updatedAt: new Date(),
      },
    });

  return { ok: true, username: cleanUser };
}

export interface AdminTokenPayload {
  sub: 'local-admin';
  username: string;
  iat: number;
  exp: number;
}

export function signAdminToken(username: string): string {
  const now = Date.now();
  const payload: AdminTokenPayload = {
    sub: 'local-admin',
    username: username.trim().toLowerCase(),
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payloadB64)
    .digest('base64url');
  return `adm.${payloadB64}.${sig}`;
}

export function verifyAdminTokenSignature(token: string): AdminTokenPayload | null {
  if (!token.startsWith('adm.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as AdminTokenPayload;
    if (parsed.sub !== 'local-admin' || !parsed.username || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function ensureLocalAdminDbUser(username: string): Promise<DbUser> {
  const cleanUser = username.trim().toLowerCase() || 'manoj';
  const uid = `admin:${cleanUser}`;
  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing.length > 0) {
    const cur = existing[0];
    if (cur.role !== 'admin') {
      const updated = await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, cur.id))
        .returning();
      return updated[0];
    }
    return cur;
  }

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email: `${cleanUser}@admin.local`,
      role: 'admin',
      fullName: cleanUser.charAt(0).toUpperCase() + cleanUser.slice(1),
      preferredLanguage: 'mr',
      profileCompleted: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { role: 'admin', updatedAt: new Date() },
    })
    .returning();
  return inserted[0];
}
