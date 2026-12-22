import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  comboPlans,
  courses,
  crops,
  farmCalendarEvents,
  farmExpenses,
  inquiries,
  lessonProgress,
  lessons,
  liveSessionQuestions,
  liveSessions,
  notifications,
  payments,
  pdfResources,
  subscriptions,
  userNotificationReads,
  users,
} from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import {
  checkUserAccess,
  csvEscape,
  ensureUploadDirectories,
  getActiveUserSubscriptions,
  getIntegrationStatus,
  getOtpRuntimeConfig,
  INQUIRY_UPLOADS_DIR,
  PRIVATE_PDFS_DIR,
  RECEIPT_UPLOADS_DIR,
  resolveSafeFile,
  sanitizeTwilioErrorText,
} from '../utils.ts';

ensureUploadDirectories();

const inquiryUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, INQUIRY_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.jpg';
      cb(null, `inq_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed.'));
    }
  },
});

const receiptUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, RECEIPT_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.jpg';
      cb(null, `rec_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only image or PDF receipts are allowed.'));
    }
  },
});

export const farmerRouter = Router();

farmerRouter.use(requireAuth);

farmerRouter.post('/auth/sync', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const activeSubs = await getActiveUserSubscriptions(dbUser.id);
    res.json({
      user: dbUser,
      subscriptions: activeSubs,
      integrations: getIntegrationStatus(),
    });
  } catch (error) {
    console.error('Auth sync error:', error);
    res.status(500).json({ error: 'Failed to sync user session.' });
  }
});

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  mobileNumber: z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit mobile number'),
  state: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(80),
  taluka: z.string().trim().min(2).max(80),
  village: z.string().trim().min(2).max(80),
  preferredLanguage: z.enum(['mr', 'hi', 'en']),
  mainCrop: z.string().trim().max(80).optional().nullable(),
  farmingExperience: z.string().trim().max(60).optional().nullable(),
  landArea: z.string().trim().max(60).optional().nullable(),
});

farmerRouter.put('/farmer/profile', async (req: AuthRequest, res) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
      return;
    }
    const data = parsed.data;
    const current = req.dbUser!;
    const mobileChanged = current.mobileNumber !== data.mobileNumber;

    const updated = await db
      .update(users)
      .set({
        fullName: data.fullName,
        mobileNumber: data.mobileNumber,
        mobileVerified: mobileChanged ? false : current.mobileVerified,
        state: data.state,
        district: data.district,
        taluka: data.taluka,
        village: data.village,
        preferredLanguage: data.preferredLanguage,
        mainCrop: data.mainCrop || null,
        farmingExperience: data.farmingExperience || null,
        landArea: data.landArea || null,
        profileCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Update farmer profile failed:', error);
    res.status(500).json({ error: 'Failed to save farmer profile.' });
  }
});

farmerRouter.put('/farmer/language', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ preferredLanguage: z.enum(['mr', 'hi', 'en']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid language code.' });
      return;
    }
    const updated = await db
      .update(users)
      .set({ preferredLanguage: parsed.data.preferredLanguage, updatedAt: new Date() })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Language update failed:', error);
    res.status(500).json({ error: 'Failed to update language.' });
  }
});

farmerRouter.post('/farmer/request-deletion', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ reason: z.string().trim().max(500).optional() });
    const parsed = schema.safeParse(req.body);
    const updated = await db
      .update(users)
      .set({
        deletionRequestedAt: new Date(),
        deletionReason: parsed.success ? parsed.data.reason ?? 'User requested account deletion' : 'User requested account deletion',
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: updated[0], message: 'Account deletion request recorded.' });
  } catch (error) {
    console.error('Deletion request failed:', error);
    res.status(500).json({ error: 'Failed to record deletion request.' });
  }
});

// Real OTP flow — only operates when SMS OTP provider credentials & sender identity are configured
interface OtpRecord {
  codeHash: string;
  mobile: string;
  mode: 'local' | 'twilio_verify';
  createdAt: number;
  expiresAt: number;
  attempts: number;
}
const otpStore = new Map<string, OtpRecord>();

function mapTwilioErrorMessage(httpStatus: number, twilioCode?: number, twilioDetail?: string): string {
  const detailSuffix =
    twilioCode || twilioDetail
      ? ` [Twilio ${twilioCode ?? httpStatus}${twilioDetail ? `: ${twilioDetail}` : ''}]`
      : '';
  switch (twilioCode) {
    case 21212:
    case 21606:
    case 21659:
      return `Invalid or non-SMS TWILIO_FROM_NUMBER for your Twilio account.${detailSuffix} You can save your profile without OTP.`;
    case 21612:
      return `Twilio cannot send to +91 with this sender (India DLT / Alphanumeric sender restriction — use a purchased SMS Twilio phone number or Twilio Verify Service).${detailSuffix}`;
    case 21608:
      return `Twilio Trial account restriction: verify +91 mobile in Twilio Console → Verified Caller IDs, or upgrade your Twilio account.${detailSuffix}`;
    case 21408:
      return `India (+91) SMS Geo-Permissions are disabled in Twilio Console → Messaging → Settings → Geo Permissions.${detailSuffix}`;
    case 21703:
    case 21704:
      return `Your Twilio Messaging Service has no SMS phone numbers in its Sender Pool.${detailSuffix}`;
    case 20404:
      return `Twilio Service SID was not found in your Twilio account.${detailSuffix}`;
    case 21211:
    case 21614:
      return `The entered mobile number cannot receive SMS messages.${detailSuffix}`;
    case 20003:
      return `Twilio authentication failed — verify TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.${detailSuffix}`;
    default:
      if (httpStatus === 422 || httpStatus === 400) {
        return `Twilio rejected the SMS request.${detailSuffix} You can still save your profile without OTP verification.`;
      }
      return `Unable to dispatch SMS OTP right now.${detailSuffix} You can save your profile without OTP verification.`;
  }
}

farmerRouter.post('/otp/send', async (req: AuthRequest, res) => {
  const otpConfig = getOtpRuntimeConfig();
  if (!otpConfig.configured || !otpConfig.provider) {
    res.status(503).json({
      configured: false,
      otpOptional: true,
      error: 'SMS OTP sender credentials are not completely configured on the server. You can save your profile directly.',
    });
    return;
  }

  const schema = z.object({
    mobileNumber: z
      .string()
      .trim()
      .regex(/^[6-9][0-9]{9}$/, 'Enter a valid 10-digit Indian mobile number starting with 6-9.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Valid 10-digit mobile number required.' });
    return;
  }

  const uid = req.dbUser!.uid;
  const existing = otpStore.get(uid);
  const now = Date.now();
  if (existing && now - existing.createdAt < 30_000) {
    const waitSeconds = Math.ceil((30_000 - (now - existing.createdAt)) / 1000);
    res.status(429).json({
      error: `Please wait ${waitSeconds}s before requesting another OTP.`,
    });
    return;
  }

  const otpCode = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(otpCode).digest('hex');
  const isTwilioVerify = otpConfig.provider === 'twilio' && Boolean(otpConfig.twilio.verifyServiceSid);

  otpStore.set(uid, {
    codeHash,
    mobile: parsed.data.mobileNumber,
    mode: isTwilioVerify ? 'twilio_verify' : 'local',
    createdAt: now,
    expiresAt: now + 5 * 60 * 1000,
    attempts: 0,
  });

  try {
    if (otpConfig.provider === 'msg91') {
      const resp = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authkey: otpConfig.msg91.authKey },
        body: JSON.stringify({
          template_id: otpConfig.msg91.templateId,
          mobile: `91${parsed.data.mobileNumber}`,
          otp: otpCode,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!resp.ok) {
        otpStore.delete(uid);
        console.warn(`[OTP] MSG91 delivery rejected (status=${resp.status})`);
        res.status(resp.status >= 400 && resp.status < 500 ? 422 : 502).json({
          otpOptional: true,
          error: 'SMS OTP could not be delivered right now. You can save your profile without OTP verification.',
        });
        return;
      }
    } else if (otpConfig.provider === 'twilio') {
      const { sid, token, from, messagingServiceSid, verifyServiceSid } = otpConfig.twilio;
      const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;

      let resp: Response;
      if (verifyServiceSid) {
        const params = new URLSearchParams({
          To: `+91${parsed.data.mobileNumber}`,
          Channel: 'sms',
        });
        resp = await fetch(
          `https://verify.twilio.com/v2/Services/${encodeURIComponent(verifyServiceSid)}/Verifications`,
          {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params.toString(),
            signal: AbortSignal.timeout(10_000),
          },
        );
      } else {
        const params = new URLSearchParams({
          To: `+91${parsed.data.mobileNumber}`,
          Body: `Shetkari Maharashtracha OTP: ${otpCode}. Valid for 5 minutes.`,
        });
        if (/^MG[a-z0-9]{10,}$/i.test(messagingServiceSid)) {
          params.set('MessagingServiceSid', messagingServiceSid);
        } else {
          params.set('From', from);
        }

        resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
          signal: AbortSignal.timeout(10_000),
        });
      }

      if (!resp.ok) {
        otpStore.delete(uid);
        let twilioCode: number | undefined;
        let twilioDetail = '';
        try {
          const errBody = (await resp.json()) as { code?: number; message?: string };
          if (typeof errBody?.code === 'number') {
            twilioCode = errBody.code;
          }
          if (typeof errBody?.message === 'string') {
            twilioDetail = sanitizeTwilioErrorText(errBody.message);
          }
        } catch {
          // Ignore malformed error body
        }
        console.warn(
          `[OTP] Twilio delivery rejected (status=${resp.status}, code=${twilioCode ?? 'unknown'}, detail=${twilioDetail || 'none'})`,
        );
        res.status(resp.status === 422 || resp.status === 400 ? 422 : 502).json({
          otpOptional: true,
          code: twilioCode ?? null,
          error: mapTwilioErrorMessage(resp.status, twilioCode, twilioDetail),
        });
        return;
      }
    }

    res.json({ sent: true, provider: otpConfig.provider, senderMode: otpConfig.senderMode });
  } catch (err) {
    otpStore.delete(uid);
    const reason = err instanceof Error ? err.name : 'NetworkError';
    console.warn(`[OTP] Delivery request failed (${reason})`);
    res.status(502).json({
      otpOptional: true,
      error: 'Unable to reach SMS OTP provider. You can save your profile without OTP verification.',
    });
  }
});

farmerRouter.post('/otp/verify', async (req: AuthRequest, res) => {
  const otpConfig = getOtpRuntimeConfig();
  if (!otpConfig.configured) {
    res.status(503).json({
      configured: false,
      error: 'SMS OTP provider credentials are not configured on the server.',
    });
    return;
  }

  const schema = z.object({ otp: z.string().trim().regex(/^[0-9]{4,8}$/) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid OTP code required.' });
    return;
  }

  const uid = req.dbUser!.uid;
  const record = otpStore.get(uid);
  if (!record || record.expiresAt < Date.now()) {
    otpStore.delete(uid);
    res.status(400).json({ error: 'OTP expired or not requested.' });
    return;
  }

  if (record.attempts >= 5) {
    otpStore.delete(uid);
    res.status(429).json({ error: 'Too many invalid OTP attempts. Please request a new OTP.' });
    return;
  }

  if (record.mode === 'twilio_verify' && otpConfig.twilio.verifyServiceSid) {
    try {
      const { sid, token, verifyServiceSid } = otpConfig.twilio;
      const params = new URLSearchParams({
        To: `+91${record.mobile}`,
        Code: parsed.data.otp,
      });
      const resp = await fetch(
        `https://verify.twilio.com/v2/Services/${encodeURIComponent(verifyServiceSid)}/VerificationCheck`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
          signal: AbortSignal.timeout(10_000),
        },
      );
      const data = (await resp.json().catch(() => ({}))) as { status?: string; message?: string };
      if (!resp.ok || data.status !== 'approved') {
        record.attempts += 1;
        res.status(400).json({ error: 'Invalid or expired OTP code.' });
        return;
      }
    } catch {
      res.status(502).json({ error: 'Unable to verify OTP with Twilio Verify.' });
      return;
    }
  } else {
    if (!/^[0-9]{6}$/.test(parsed.data.otp)) {
      res.status(400).json({ error: '6-digit OTP required.' });
      return;
    }
    const incomingHash = crypto.createHash('sha256').update(parsed.data.otp).digest('hex');
    const incomingBuf = Buffer.from(incomingHash);
    const storedBuf = Buffer.from(record.codeHash);
    if (incomingBuf.length !== storedBuf.length || !crypto.timingSafeEqual(incomingBuf, storedBuf)) {
      record.attempts += 1;
      res.status(400).json({ error: 'Invalid OTP code.' });
      return;
    }
  }

  otpStore.delete(uid);
  const updated = await db
    .update(users)
    .set({
      mobileNumber: record.mobile,
      mobileVerified: true,
      updatedAt: new Date(),
    })
    .where(eq(users.id, req.dbUser!.id))
    .returning();

  res.json({ verified: true, user: updated[0] });
});

// Learning progress & protected PDFs
farmerRouter.get('/learning/my-courses', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [activeSubs, allCourses, progressRows, allLessons] = await Promise.all([
      getActiveUserSubscriptions(userId),
      db.select().from(courses).where(eq(courses.isPublished, true)),
      db.select().from(lessonProgress).where(eq(lessonProgress.userId, userId)),
      db.select({ id: lessons.id, courseId: lessons.courseId }).from(lessons),
    ]);

    const accessibleCourses = [];
    for (const c of allCourses) {
      const hasAccess = await checkUserAccess(userId, req.dbUser!.role, {
        courseId: c.id,
        cropId: c.cropId,
      });
      if (hasAccess) {
        const courseLessonIds = allLessons.filter((l) => l.courseId === c.id).map((l) => l.id);
        const completedCount = progressRows.filter(
          (p) => p.courseId === c.id && p.completed && courseLessonIds.includes(p.lessonId),
        ).length;
        accessibleCourses.push({
          ...c,
          totalLessons: courseLessonIds.length,
          completedLessons: completedCount,
        });
      }
    }

    res.json({
      subscriptions: activeSubs,
      courses: accessibleCourses,
      progress: progressRows,
    });
  } catch (error) {
    console.error('My courses fetch failed:', error);
    res.status(500).json({ error: 'Failed to load your courses.' });
  }
});

farmerRouter.post('/learning/progress', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      lessonId: z.number().int().positive(),
      courseId: z.number().int().positive(),
      completed: z.boolean(),
      lastPositionSeconds: z.number().int().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid progress payload.' });
      return;
    }

    const lessonRows = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, parsed.data.lessonId))
      .limit(1);
    if (lessonRows.length === 0) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    const lesson = lessonRows[0];
    const unlocked =
      lesson.isFreePreview ||
      (await checkUserAccess(req.dbUser!.id, req.dbUser!.role, { courseId: lesson.courseId }));
    if (!unlocked) {
      res.status(403).json({ error: 'Subscription required for this lesson.' });
      return;
    }

    const existing = await db
      .select()
      .from(lessonProgress)
      .where(
        and(
          eq(lessonProgress.userId, req.dbUser!.id),
          eq(lessonProgress.lessonId, parsed.data.lessonId),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(lessonProgress)
        .set({
          completed: parsed.data.completed,
          lastPositionSeconds: parsed.data.lastPositionSeconds ?? existing[0].lastPositionSeconds,
          updatedAt: new Date(),
        })
        .where(eq(lessonProgress.id, existing[0].id))
        .returning();
      res.json({ progress: updated[0] });
    } else {
      const inserted = await db
        .insert(lessonProgress)
        .values({
          userId: req.dbUser!.id,
          lessonId: parsed.data.lessonId,
          courseId: parsed.data.courseId,
          completed: parsed.data.completed,
          lastPositionSeconds: parsed.data.lastPositionSeconds ?? 0,
        })
        .returning();
      res.json({ progress: inserted[0] });
    }
  } catch (error) {
    console.error('Update progress failed:', error);
    res.status(500).json({ error: 'Failed to save progress.' });
  }
});

farmerRouter.get('/pdfs/:id/download', async (req: AuthRequest, res) => {
  try {
    const pdfId = Number(req.params.id);
    if (!Number.isInteger(pdfId) || pdfId <= 0) {
      res.status(400).json({ error: 'Invalid PDF ID.' });
      return;
    }
    const rows = await db.select().from(pdfResources).where(eq(pdfResources.id, pdfId)).limit(1);
    if (rows.length === 0 || (!rows[0].isPublished && req.dbUser!.role !== 'admin')) {
      res.status(404).json({ error: 'PDF resource not found.' });
      return;
    }
    const pdf = rows[0];
    const unlocked =
      pdf.isFree ||
      (await checkUserAccess(req.dbUser!.id, req.dbUser!.role, { cropId: pdf.cropId }));
    if (!unlocked) {
      res.status(403).json({ error: 'Active subscription required to download this PDF.' });
      return;
    }

    const resolved = resolveSafeFile(PRIVATE_PDFS_DIR, path.basename(pdf.fileUrl));
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'PDF file unavailable on storage.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(resolved)}"`);
    fs.createReadStream(resolved).pipe(res);
  } catch (error) {
    console.error('PDF download error:', error);
    res.status(500).json({ error: 'Failed to stream PDF resource.' });
  }
});

// Subscriptions & server-verified Payments
farmerRouter.get('/subscriptions', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [subs, payRows] = await Promise.all([
      db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt)),
      db.select().from(payments).where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt)),
    ]);
    res.json({ subscriptions: subs, payments: payRows });
  } catch (error) {
    console.error('Subscriptions fetch failed:', error);
    res.status(500).json({ error: 'Failed to fetch subscriptions.' });
  }
});

farmerRouter.post('/payments/checkout', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      planType: z.enum(['crop', 'course', 'all_crops_combo']),
      cropId: z.number().int().positive().optional().nullable(),
      courseId: z.number().int().positive().optional().nullable(),
      comboPlanId: z.number().int().positive().optional().nullable(),
      paymentChannel: z.enum(['google_play_billing', 'web_gateway', 'manual_reference']),
      collectionMethod: z.enum(['razorpay', 'paytm_scanner', 'upi_direct']).optional(),
      transactionReference: z.string().trim().min(4).max(120).optional(),
      notes: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid checkout details.' });
      return;
    }

    const {
      planType,
      cropId,
      courseId,
      comboPlanId,
      paymentChannel,
      collectionMethod,
      transactionReference,
      notes,
    } = parsed.data;
    const methodLabel =
      collectionMethod === 'razorpay'
        ? 'Razorpay'
        : collectionMethod === 'paytm_scanner'
          ? 'Paytm/UPI Scanner'
          : collectionMethod === 'upi_direct'
            ? 'UPI Direct App (GPay/PhonePe)'
            : null;
    const combinedNotes = [methodLabel ? `[${methodLabel}]` : null, notes?.trim() || null]
      .filter(Boolean)
      .join(' ');

    let amountInr = 0;
    if (planType === 'crop') {
      if (!cropId) {
        res.status(400).json({ error: 'Crop selection is required.' });
        return;
      }
      const cropRows = await db.select().from(crops).where(eq(crops.id, cropId)).limit(1);
      if (cropRows.length === 0 || !cropRows[0].isPublished) {
        res.status(404).json({ error: 'Selected crop is unavailable.' });
        return;
      }
      amountInr = cropRows[0].subscriptionPriceInr;
    } else if (planType === 'course') {
      if (!courseId) {
        res.status(400).json({ error: 'Course selection is required.' });
        return;
      }
      const courseRows = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
      if (courseRows.length === 0 || !courseRows[0].isPublished) {
        res.status(404).json({ error: 'Selected course is unavailable.' });
        return;
      }
      amountInr = courseRows[0].priceInr;
    } else {
      const comboRows = comboPlanId
        ? await db.select().from(comboPlans).where(eq(comboPlans.id, comboPlanId)).limit(1)
        : await db.select().from(comboPlans).where(eq(comboPlans.isActive, true)).limit(1);
      if (comboRows.length === 0 || !comboRows[0].isActive) {
        res.status(404).json({ error: 'Combo plan is unavailable.' });
        return;
      }
      amountInr = comboRows[0].priceInr;
    }

    const integrations = getIntegrationStatus();

    // If web_gateway selected, verify Razorpay credentials exist and create real order
    if (paymentChannel === 'web_gateway') {
      if (!integrations.payments.webGatewayConfigured) {
        res.status(503).json({
          configured: false,
          error:
            'Automated web payment gateway credentials are not configured on the server yet. Please submit a verified UTR/Payment Reference for Admin verification or configure payment secrets.',
        });
        return;
      }
      const keyId = process.env['RAZORPAY_KEY_ID']!;
      const keySecret = process.env['RAZORPAY_KEY_SECRET']!;
      const orderResp = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInr * 100,
          currency: 'INR',
          receipt: `sm_${req.dbUser!.id}_${Date.now()}`,
        }),
      });
      if (!orderResp.ok) {
        res.status(502).json({ error: 'Unable to initiate gateway order.' });
        return;
      }
      const orderJson = (await orderResp.json()) as { id: string };
      const inserted = await db
        .insert(payments)
        .values({
          userId: req.dbUser!.id,
          planType,
          cropId: cropId ?? null,
          courseId: courseId ?? null,
          comboPlanId: comboPlanId ?? null,
          amountInr,
          paymentChannel: 'web_gateway',
          transactionId: orderJson.id,
          status: 'pending',
          notes: notes ?? null,
        })
        .returning();
      res.json({ payment: inserted[0], gatewayOrderId: orderJson.id, keyId });
      return;
    }

    if (paymentChannel === 'google_play_billing' && !integrations.payments.googlePlayVerificationConfigured) {
      res.status(503).json({
        configured: false,
        error:
          'Google Play Developer API service account is not configured on this web server. In-app Play Billing purchases must be verified by the backend using GOOGLE_PLAY_SERVICE_ACCOUNT_JSON.',
      });
      return;
    }

    if (!transactionReference) {
      res.status(400).json({ error: 'Transaction / UPI reference ID is required.' });
      return;
    }

    // Record genuine pending transaction for server/Admin verification — NEVER grant access automatically
    const inserted = await db
      .insert(payments)
      .values({
        userId: req.dbUser!.id,
        planType,
        cropId: cropId ?? null,
        courseId: courseId ?? null,
        comboPlanId: comboPlanId ?? null,
        amountInr,
        paymentChannel,
        transactionId: transactionReference,
        status: 'pending',
        notes: combinedNotes || 'Submitted for server-side payment verification',
      })
      .returning();

    res.status(201).json({
      payment: inserted[0],
      message:
        'Payment reference recorded with Pending status. Access will be unlocked immediately once verified.',
    });
  } catch (error) {
    console.error('Checkout failed:', error);
    res.status(500).json({ error: 'Failed to record payment request.' });
  }
});

farmerRouter.post('/payments/verify-razorpay', async (req: AuthRequest, res) => {
  const secret = process.env['RAZORPAY_KEY_SECRET'];
  if (!secret) {
    res.status(503).json({ error: 'Web gateway secret not configured.' });
    return;
  }
  const schema = z.object({
    paymentId: z.number().int().positive(),
    razorpayOrderId: z.string().min(4),
    razorpayPaymentId: z.string().min(4),
    razorpaySignature: z.string().min(8),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment verification payload.' });
    return;
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${parsed.data.razorpayOrderId}|${parsed.data.razorpayPaymentId}`)
    .digest('hex');

  if (
    expectedSig.length !== parsed.data.razorpaySignature.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(parsed.data.razorpaySignature))
  ) {
    await db
      .update(payments)
      .set({ status: 'failed', notes: 'Signature verification failed' })
      .where(and(eq(payments.id, parsed.data.paymentId), eq(payments.userId, req.dbUser!.id)));
    res.status(400).json({ error: 'Payment signature verification failed.' });
    return;
  }

  const payRows = await db
    .select()
    .from(payments)
    .where(and(eq(payments.id, parsed.data.paymentId), eq(payments.userId, req.dbUser!.id)))
    .limit(1);
  if (payRows.length === 0) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }
  const pay = payRows[0];
  const receiptNumber = `SM-${new Date().getFullYear()}-${String(pay.id).padStart(6, '0')}`;
  const updatedPay = await db
    .update(payments)
    .set({
      status: 'verified',
      transactionId: parsed.data.razorpayPaymentId,
      receiptNumber,
      verifiedAt: new Date(),
    })
    .where(eq(payments.id, pay.id))
    .returning();

  const durationDays = 365;
  const startsAt = new Date();
  const expiresAt = new Date(startsAt.getTime() + durationDays * 86400000);
  const sub = await db
    .insert(subscriptions)
    .values({
      userId: pay.userId,
      planType: pay.planType,
      cropId: pay.cropId,
      courseId: pay.courseId,
      comboPlanId: pay.comboPlanId,
      paymentId: pay.id,
      status: 'active',
      startsAt,
      expiresAt,
    })
    .returning();

  res.json({ payment: updatedPay[0], subscription: sub[0] });
});

// Ask Admin (Inquiries)
farmerRouter.get('/inquiries', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(inquiries)
      .where(eq(inquiries.userId, req.dbUser!.id))
      .orderBy(desc(inquiries.createdAt));
    res.json({ inquiries: rows });
  } catch (error) {
    console.error('Inquiries fetch failed:', error);
    res.status(500).json({ error: 'Failed to load inquiries.' });
  }
});

farmerRouter.post('/inquiries', inquiryUpload.single('photo'), async (req: AuthRequest, res) => {
  try {
    if (req.dbUser!.role !== 'admin') {
      const activeSubs = await getActiveUserSubscriptions(req.dbUser!.id);
      if (activeSubs.length === 0) {
        res.status(403).json({
          error:
            'तज्ज्ञांचा सल्ला फक्त सबस्क्राईब केलेल्या शेतकऱ्यांसाठी उपलब्ध आहे. कृपया ₹१४९ पीक किंवा ₹८०० कॉम्बो सबस्क्रिप्शन घ्या.',
        });
        return;
      }
    }

    const schema = z.object({
      cropId: z.coerce.number().int().positive().optional().nullable(),
      subject: z.string().trim().min(3).max(160),
      description: z.string().trim().min(10).max(2000),
      supportingDetails: z.string().trim().max(1000).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid inquiry data.' });
      return;
    }

    const photoUrl = req.file ? `/api/media/private/inquiries/${req.file.filename}` : null;
    const inserted = await db
      .insert(inquiries)
      .values({
        userId: req.dbUser!.id,
        cropId: parsed.data.cropId ?? null,
        subject: parsed.data.subject,
        description: parsed.data.description,
        supportingDetails: parsed.data.supportingDetails ?? null,
        photoUrl,
        status: 'Pending',
      })
      .returning();

    res.status(201).json({ inquiry: inserted[0] });
  } catch (error) {
    console.error('Create inquiry failed:', error);
    res.status(500).json({ error: 'Failed to submit inquiry.' });
  }
});

// Farm Expense Diary
const expenseCategories = [
  'Seeds',
  'Fertilizers',
  'Crop protection',
  'Spraying',
  'Labour',
  'Irrigation',
  'Machinery',
  'Transport',
  'Other expenses',
] as const;

farmerRouter.get('/expenses', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(farmExpenses)
      .where(eq(farmExpenses.userId, req.dbUser!.id))
      .orderBy(desc(farmExpenses.expenseDate), desc(farmExpenses.id));
    res.json({ expenses: rows });
  } catch (error) {
    console.error('Expenses fetch failed:', error);
    res.status(500).json({ error: 'Failed to load expense diary.' });
  }
});

farmerRouter.post('/expenses', receiptUpload.single('receipt'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      cropId: z.coerce.number().int().positive().optional().nullable(),
      cropNameCustom: z.string().trim().max(80).optional().nullable(),
      category: z.enum(expenseCategories),
      amountInr: z.coerce.number().int().positive().max(100000000),
      expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().max(500).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense details.' });
      return;
    }

    const receiptUrl = req.file ? `/api/media/private/receipts/${req.file.filename}` : null;
    const inserted = await db
      .insert(farmExpenses)
      .values({
        userId: req.dbUser!.id,
        cropId: parsed.data.cropId ?? null,
        cropNameCustom: parsed.data.cropNameCustom ?? null,
        category: parsed.data.category,
        amountInr: parsed.data.amountInr,
        expenseDate: parsed.data.expenseDate,
        notes: parsed.data.notes ?? null,
        receiptUrl,
      })
      .returning();

    res.status(201).json({ expense: inserted[0] });
  } catch (error) {
    console.error('Add expense failed:', error);
    res.status(500).json({ error: 'Failed to record expense.' });
  }
});

farmerRouter.put('/expenses/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }
    const schema = z.object({
      cropId: z.coerce.number().int().positive().optional().nullable(),
      cropNameCustom: z.string().trim().max(80).optional().nullable(),
      category: z.enum(expenseCategories),
      amountInr: z.coerce.number().int().positive().max(100000000),
      expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().max(500).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense details.' });
      return;
    }
    const updated = await db
      .update(farmExpenses)
      .set({
        cropId: parsed.data.cropId ?? null,
        cropNameCustom: parsed.data.cropNameCustom ?? null,
        category: parsed.data.category,
        amountInr: parsed.data.amountInr,
        expenseDate: parsed.data.expenseDate,
        notes: parsed.data.notes ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(farmExpenses.id, id), eq(farmExpenses.userId, req.dbUser!.id)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Expense entry not found.' });
      return;
    }
    res.json({ expense: updated[0] });
  } catch (error) {
    console.error('Update expense failed:', error);
    res.status(500).json({ error: 'Failed to update expense.' });
  }
});

farmerRouter.delete('/expenses/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }
    const deleted = await db
      .delete(farmExpenses)
      .where(and(eq(farmExpenses.id, id), eq(farmExpenses.userId, req.dbUser!.id)))
      .returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Expense entry not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete expense failed:', error);
    res.status(500).json({ error: 'Failed to delete expense.' });
  }
});

farmerRouter.get('/expenses/export.csv', async (req: AuthRequest, res) => {
  try {
    const [rows, cropList] = await Promise.all([
      db
        .select()
        .from(farmExpenses)
        .where(eq(farmExpenses.userId, req.dbUser!.id))
        .orderBy(desc(farmExpenses.expenseDate)),
      db.select().from(crops),
    ]);
    const cropMap = new Map(cropList.map((c) => [c.id, c.nameEn]));
    const header = ['Date', 'Crop', 'Category', 'Amount (INR)', 'Notes'].map(csvEscape).join(',');
    const lines = rows.map((r) =>
      [
        r.expenseDate,
        r.cropId ? cropMap.get(r.cropId) ?? '' : r.cropNameCustom ?? '',
        r.category,
        r.amountInr,
        r.notes ?? '',
      ]
        .map(csvEscape)
        .join(','),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="farm-expenses.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (error) {
    console.error('Export expenses failed:', error);
    res.status(500).json({ error: 'Failed to export expenses.' });
  }
});

// Farm Calendar
farmerRouter.get('/calendar', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(farmCalendarEvents)
      .where(
        or(
          eq(farmCalendarEvents.userId, req.dbUser!.id),
          eq(farmCalendarEvents.isAdminRecommended, true),
        ),
      )
      .orderBy(desc(farmCalendarEvents.eventDate));
    res.json({ events: rows });
  } catch (error) {
    console.error('Calendar fetch failed:', error);
    res.status(500).json({ error: 'Failed to load farm calendar.' });
  }
});

farmerRouter.post('/calendar', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      cropId: z.number().int().positive().optional().nullable(),
      activityType: z.enum(['Sowing', 'Fertilizer', 'Irrigation', 'Crop protection', 'Harvesting', 'Note']),
      title: z.string().trim().min(2).max(160),
      eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().max(500).optional().nullable(),
      reminderEnabled: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid calendar entry.' });
      return;
    }

    const inserted = await db
      .insert(farmCalendarEvents)
      .values({
        userId: req.dbUser!.id,
        cropId: parsed.data.cropId ?? null,
        isAdminRecommended: false,
        activityType: parsed.data.activityType,
        title: parsed.data.title,
        eventDate: parsed.data.eventDate,
        notes: parsed.data.notes ?? null,
        reminderEnabled: Boolean(parsed.data.reminderEnabled),
      })
      .returning();

    res.status(201).json({ event: inserted[0] });
  } catch (error) {
    console.error('Add calendar event failed:', error);
    res.status(500).json({ error: 'Failed to save calendar event.' });
  }
});

farmerRouter.delete('/calendar/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid event ID.' });
      return;
    }
    const deleted = await db
      .delete(farmCalendarEvents)
      .where(and(eq(farmCalendarEvents.id, id), eq(farmCalendarEvents.userId, req.dbUser!.id)))
      .returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Calendar event not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete calendar event failed:', error);
    res.status(500).json({ error: 'Failed to delete calendar event.' });
  }
});

// Live session questions
farmerRouter.post('/live-sessions/:id/questions', async (req: AuthRequest, res) => {
  try {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const schema = z.object({ question: z.string().trim().min(5).max(500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please write a clear question (minimum 5 characters).' });
      return;
    }
    const sessionRows = await db
      .select()
      .from(liveSessions)
      .where(eq(liveSessions.id, sessionId))
      .limit(1);
    if (sessionRows.length === 0) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }

    const inserted = await db
      .insert(liveSessionQuestions)
      .values({
        sessionId,
        userId: req.dbUser!.id,
        question: parsed.data.question,
      })
      .returning();
    res.status(201).json({ question: inserted[0] });
  } catch (error) {
    console.error('Submit live question failed:', error);
    res.status(500).json({ error: 'Failed to submit question.' });
  }
});

// Notifications
farmerRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const district = req.dbUser!.district;
    const activeSubs = await getActiveUserSubscriptions(userId);
    const hasAnySub = activeSubs.length > 0;
    const hasCombo = activeSubs.some((s) => s.planType === 'all_crops_combo');

    const [allNotes, readRows] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(or(eq(notifications.userId, userId), isNull(notifications.userId)))
        .orderBy(desc(notifications.createdAt))
        .limit(50),
      db
        .select()
        .from(userNotificationReads)
        .where(eq(userNotificationReads.userId, userId)),
    ]);

    const readSet = new Set(readRows.map((r) => r.notificationId));
    const visible = allNotes
      .filter((n) => {
        if (n.userId === userId) return true;
        if (n.targetDistrict && district && n.targetDistrict.toLowerCase() !== district.toLowerCase()) {
          return false;
        }
        if (n.targetSubscriptionType === 'subscribed' && !hasAnySub) return false;
        if (n.targetSubscriptionType === 'free' && hasAnySub) return false;
        if (n.targetSubscriptionType === 'combo' && !hasCombo) return false;
        return true;
      })
      .map((n) => ({ ...n, isRead: readSet.has(n.id) }));

    res.json({ notifications: visible });
  } catch (error) {
    console.error('Notifications fetch failed:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

farmerRouter.post('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const notificationId = Number(req.params.id);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    const existing = await db
      .select()
      .from(userNotificationReads)
      .where(
        and(
          eq(userNotificationReads.notificationId, notificationId),
          eq(userNotificationReads.userId, req.dbUser!.id),
        ),
      )
      .limit(1);
    if (existing.length === 0) {
      await db.insert(userNotificationReads).values({
        notificationId,
        userId: req.dbUser!.id,
      });
    }
    res.json({ read: true });
  } catch (error) {
    console.error('Mark notification read failed:', error);
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
});

// Private inquiry & receipt photo access (strictly scoped to owner or Admin)
farmerRouter.get('/media/private/:folder/:filename', async (req: AuthRequest, res) => {
  try {
    const folder = String(req.params.folder || '');
    const filename = String(req.params.filename || '');
    const baseDir =
      folder === 'inquiries'
        ? INQUIRY_UPLOADS_DIR
        : folder === 'receipts'
          ? RECEIPT_UPLOADS_DIR
          : null;
    if (!baseDir) {
      res.status(400).json({ error: 'Invalid media folder.' });
      return;
    }

    const expectedPath = `/api/media/private/${folder}/${path.basename(filename)}`;
    if (req.dbUser!.role !== 'admin') {
      if (folder === 'inquiries') {
        const own = await db
          .select({ id: inquiries.id })
          .from(inquiries)
          .where(and(eq(inquiries.userId, req.dbUser!.id), eq(inquiries.photoUrl, expectedPath)))
          .limit(1);
        if (own.length === 0) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
      } else if (folder === 'receipts') {
        const own = await db
          .select({ id: farmExpenses.id })
          .from(farmExpenses)
          .where(and(eq(farmExpenses.userId, req.dbUser!.id), eq(farmExpenses.receiptUrl, expectedPath)))
          .limit(1);
        if (own.length === 0) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
      }
    }

    const resolved = resolveSafeFile(baseDir, filename);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.sendFile(resolved);
  } catch (error) {
    console.error('Private media read failed:', error);
    res.status(500).json({ error: 'Failed to load media file.' });
  }
});
