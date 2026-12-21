import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  ensureLocalAdminDbUser,
  getAdminAuthConfigStatus,
  verifyAdminTokenSignature,
} from '../server/adminAuth.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUser;
}

export async function upsertAuthUser(decoded: DecodedIdToken): Promise<DbUser> {
  const uid = decoded.uid;
  const email = decoded.email ?? '';
  const rawPhone = decoded.phone_number ?? '';
  const normalizedPhone =
    rawPhone.startsWith('+91') && rawPhone.length === 13
      ? rawPhone.slice(3)
      : rawPhone || null;
  try {
    const adminEmailsRaw = process.env['ADMIN_EMAILS'] ?? '';
    const adminEmails = adminEmailsRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const shouldGrantEnvAdmin = Boolean(
      decoded.email_verified && email && adminEmails.includes(email.toLowerCase()),
    );

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      const nextPhone = current.mobileNumber || normalizedPhone;
      const nextVerified = current.mobileVerified || Boolean(normalizedPhone);
      if (shouldGrantEnvAdmin && current.role !== 'admin') {
        const updated = await db
          .update(users)
          .set({
            role: 'admin',
            email,
            mobileNumber: nextPhone,
            mobileVerified: nextVerified,
            updatedAt: new Date(),
          })
          .where(eq(users.id, current.id))
          .returning();
        return updated[0];
      }
      if (
        current.email !== email ||
        current.mobileNumber !== nextPhone ||
        current.mobileVerified !== nextVerified
      ) {
        const updated = await db
          .update(users)
          .set({
            email,
            mobileNumber: nextPhone,
            mobileVerified: nextVerified,
            updatedAt: new Date(),
          })
          .where(eq(users.id, current.id))
          .returning();
        return updated[0];
      }
      return current;
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        mobileNumber: normalizedPhone,
        mobileVerified: Boolean(normalizedPhone),
        role: shouldGrantEnvAdmin ? 'admin' : 'farmer',
        fullName: decoded.name ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Authentication sync failed. Please try again later.', { cause: error });
  }
}

function isFirebaseJwtFormat(token: string): boolean {
  if (!token || token.startsWith('adm.') || token === 'null' || token === 'undefined') {
    return false;
  }
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token);
}

async function resolveLocalAdminFromToken(token: string): Promise<
  | { ok: true; user: DbUser }
  | { ok: false; status: 401 | 403; error: string }
> {
  const payload = verifyAdminTokenSignature(token);
  if (!payload) {
    return { ok: false, status: 401, error: 'Unauthorized: Invalid or expired admin session' };
  }
  const status = await getAdminAuthConfigStatus();
  if (!status.configured || payload.username !== status.usernameHint) {
    return { ok: false, status: 401, error: 'Unauthorized: Admin credentials changed or inactive' };
  }
  const dbUser = await ensureLocalAdminDbUser(payload.username);
  if (!dbUser.isActive || dbUser.role !== 'admin') {
    return { ok: false, status: 403, error: 'Forbidden: Administrator account is disabled' };
  }
  return { ok: true, user: dbUser };
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  if (token.startsWith('adm.')) {
    try {
      const resolved = await resolveLocalAdminFromToken(token);
      if (resolved.ok) {
        req.dbUser = resolved.user;
      }
    } catch {
      // Ignore invalid optional admin token
    }
    next();
    return;
  }
  if (!isFirebaseJwtFormat(token)) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.dbUser = await upsertAuthUser(decoded);
  } catch (error) {
    console.warn('Optional auth token invalid:', error);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || !isFirebaseJwtFormat(token)) {
    res.status(401).json({ error: 'Unauthorized: Invalid session token format' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const dbUser = await upsertAuthUser(decoded);
    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Account has been disabled by administrator.' });
      return;
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token.startsWith('adm.')) {
      try {
        const resolved = await resolveLocalAdminFromToken(token);
        if (!resolved.ok) {
          res.status(resolved.status).json({ error: resolved.error });
          return;
        }
        req.dbUser = resolved.user;
        next();
        return;
      } catch (err) {
        console.error('Local admin session verification error:', err);
        res.status(500).json({ error: 'Failed to verify admin session' });
        return;
      }
    }
  }

  await requireAuth(req, res, async () => {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Administrator role required' });
      return;
    }
    next();
  });
};
