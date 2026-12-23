import crypto from 'crypto';
import path from 'path';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  adminAuditLogs,
  appSettings,
  chapters,
  comboPlans,
  courses,
  crops,
  diseasesAndPests,
  farmCalendarEvents,
  inquiries,
  lessons,
  liveSessionQuestions,
  liveSessions,
  notifications,
  offersAndBanners,
  payments,
  pdfResources,
  subscriptions,
  testimonials,
  users,
} from '../../db/schema.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import {
  ensureLocalAdminDbUser,
  getAdminAuthConfigStatus,
  setupInitialAdminCredentials,
  signAdminToken,
  updateStoredAdminCredentials,
  verifyAdminCredentials,
} from '../adminAuth.ts';
import {
  csvEscape,
  DEFAULT_ADMIN_PAYMENT_CONFIG,
  ensureUploadDirectories,
  fetchYouTubeMetadata,
  getIntegrationStatus,
  hashSecret,
  logAdminAction,
  normalizePaymentConfig,
  PRIVATE_PDFS_DIR,
  PRIVATE_VIDEOS_DIR,
  PUBLIC_UPLOADS_DIR,
  verifySecret,
} from '../utils.ts';

ensureUploadDirectories();

const publicImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PUBLIC_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.jpg';
      cb(null, `img_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed.'));
  },
});

const privatePdfUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PRIVATE_PDFS_DIR),
    filename: (_req, file, cb) => {
      cb(null, `pdf_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.pdf`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Only PDF files are allowed.'));
  },
});

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']);
const privateVideoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PRIVATE_VIDEOS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.mp4';
      cb(null, `vid_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 150 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_VIDEO_MIMES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only MP4, WebM, or MOV video files are allowed.'));
  },
});

const adminAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

export const adminPublicAuthRouter = Router();

adminPublicAuthRouter.get('/status', async (_req, res) => {
  try {
    const status = await getAdminAuthConfigStatus();
    res.json(status);
  } catch (error) {
    console.error('Admin auth status failed:', error);
    res.status(500).json({ error: 'Failed to load admin login status.' });
  }
});

adminPublicAuthRouter.post('/setup', adminAuthLimiter, async (req, res) => {
  try {
    const schema = z.object({
      username: z
        .string()
        .trim()
        .min(3)
        .max(40)
        .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dot, underscore, or hyphen'),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Username (min 3 chars) and password (min 8 chars) required.',
      });
      return;
    }

    const result = await setupInitialAdminCredentials(parsed.data.username, parsed.data.password);
    if (!result.ok || !result.username) {
      res.status(403).json({ error: result.error ?? 'Admin setup already completed.' });
      return;
    }

    const dbUser = await ensureLocalAdminDbUser(result.username);
    const token = signAdminToken(result.username);
    await logAdminAction(dbUser.id, 'ADMIN_CREDENTIALS_INITIALIZED', 'user', dbUser.id, {
      username: result.username,
    });
    res.status(201).json({ token, user: dbUser });
  } catch (error) {
    console.error('Admin initial setup failed:', error);
    res.status(500).json({ error: 'Failed to configure admin account.' });
  }
});

adminPublicAuthRouter.post('/login', adminAuthLimiter, async (req, res) => {
  try {
    const schema = z.object({
      username: z.string().trim().min(1).max(60),
      password: z.string().min(1).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const status = await getAdminAuthConfigStatus();
    if (!status.configured) {
      res.status(400).json({ error: 'Admin password is not configured yet. Complete setup first.' });
      return;
    }

    const check = await verifyAdminCredentials(parsed.data.username, parsed.data.password);
    if (!check.ok) {
      res.status(401).json({ error: 'Invalid admin username or password.' });
      return;
    }

    const dbUser = await ensureLocalAdminDbUser(check.canonicalUsername);
    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Admin account is disabled.' });
      return;
    }

    const token = signAdminToken(check.canonicalUsername);
    await logAdminAction(dbUser.id, 'ADMIN_PASSWORD_LOGIN', 'user', dbUser.id, {
      username: check.canonicalUsername,
    });
    res.json({ token, user: dbUser });
  } catch (error) {
    console.error('Admin password login failed:', error);
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

export const adminBootstrapRouter = Router();

adminBootstrapRouter.get('/bootstrap-status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [{ value: adminCount }] = await db
      .select({ value: count() })
      .from(users)
      .where(eq(users.role, 'admin'));
    const hasEnvPasscode = Boolean((process.env['ADMIN_PASSCODE'] ?? '').trim());
    const storedHashRows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, 'admin_passcode_hash'))
      .limit(1);

    res.json({
      hasAdmin: Number(adminCount) > 0,
      isCurrentUserAdmin: req.dbUser?.role === 'admin',
      hasEnvPasscode,
      hasClaimedPasscode: storedHashRows.length > 0,
    });
  } catch (error) {
    console.error('Admin bootstrap status failed:', error);
    res.status(500).json({ error: 'Failed to check admin status.' });
  }
});

adminBootstrapRouter.post('/claim', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ passcode: z.string().min(6).max(128) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
      return;
    }

    const envPasscode = (process.env['ADMIN_PASSCODE'] ?? '').trim();
    if (envPasscode) {
      const a = Buffer.from(parsed.data.passcode);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid Admin passcode.' });
        return;
      }
      const updated = await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id))
        .returning();
      await logAdminAction(updated[0].id, 'ADMIN_ROLE_VERIFIED', 'user', updated[0].id);
      res.json({ user: updated[0] });
      return;
    }

    // First-run bootstrap: lock once an admin exists or passcode hash is saved
    const [{ value: adminCount }] = await db
      .select({ value: count() })
      .from(users)
      .where(eq(users.role, 'admin'));
    const storedHashRows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, 'admin_passcode_hash'))
      .limit(1);

    if (Number(adminCount) === 0 && storedHashRows.length === 0) {
      const passcodeHash = hashSecret(parsed.data.passcode);
      await db
        .insert(appSettings)
        .values({ key: 'admin_passcode_hash', valueJson: { hash: passcodeHash } })
        .onConflictDoNothing();
      const updated = await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id))
        .returning();
      await logAdminAction(updated[0].id, 'FIRST_ADMIN_CLAIMED', 'user', updated[0].id);
      res.json({ user: updated[0] });
      return;
    }

    if (storedHashRows.length > 0) {
      const hashObj = storedHashRows[0].valueJson as { hash?: string };
      if (hashObj?.hash && verifySecret(parsed.data.passcode, hashObj.hash)) {
        const updated = await db
          .update(users)
          .set({ role: 'admin', updatedAt: new Date() })
          .where(eq(users.id, req.dbUser!.id))
          .returning();
        await logAdminAction(updated[0].id, 'ADMIN_CLAIMED_WITH_PASSCODE', 'user', updated[0].id);
        res.json({ user: updated[0] });
        return;
      }
    }

    res.status(403).json({ error: 'Admin access already claimed. Invalid passcode.' });
  } catch (error) {
    console.error('Admin claim failed:', error);
    res.status(500).json({ error: 'Failed to verify admin access.' });
  }
});

export const adminRouter = Router();
adminRouter.use(requireAdmin);

// 1. Dashboard (strictly real DB values)
adminRouter.get('/dashboard', async (_req, res) => {
  try {
    const now = new Date();
    const [
      allUsers,
      allSubs,
      allPayments,
      allInquiries,
      allSessions,
      allCrops,
      allCourses,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(subscriptions),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(inquiries),
      db.select().from(liveSessions),
      db.select().from(crops),
      db.select().from(courses),
    ]);

    const farmers = allUsers.filter((u) => u.role === 'farmer');
    const verifiedMobiles = farmers.filter((u) => u.mobileVerified).length;
    const activeSubs = allSubs.filter((s) => s.status === 'active' && s.expiresAt > now);
    const expiredSubs = allSubs.filter((s) => s.status === 'expired' || s.expiresAt <= now);
    const individualCropSubs = activeSubs.filter((s) => s.planType === 'crop' || s.planType === 'course');
    const comboSubs = activeSubs.filter((s) => s.planType === 'all_crops_combo');

    const verifiedPayments = allPayments.filter((p) => p.status === 'verified');
    const actualRevenueInr = verifiedPayments.reduce((acc, p) => acc + p.amountInr, 0);
    const pendingInquiries = allInquiries.filter((i) => i.status === 'Pending' || i.status === 'In Review').length;
    const upcomingSessions = allSessions.filter((s) => s.status !== 'ended').length;

    // Popular crops by actual active subscription count
    const cropSubMap = new Map<number, number>();
    for (const s of activeSubs) {
      if (s.cropId) {
        cropSubMap.set(s.cropId, (cropSubMap.get(s.cropId) ?? 0) + 1);
      }
    }
    const popularCrops = allCrops
      .map((c) => ({
        id: c.id,
        name: c.nameEn,
        nameMr: c.nameMr,
        activeSubscribers: cropSubMap.get(c.id) ?? 0,
      }))
      .sort((a, b) => b.activeSubscribers - a.activeSubscribers);

    const courseSubMap = new Map<number, number>();
    for (const s of activeSubs) {
      if (s.courseId) {
        courseSubMap.set(s.courseId, (courseSubMap.get(s.courseId) ?? 0) + 1);
      }
    }
    const popularCourses = allCourses
      .map((c) => ({
        id: c.id,
        title: c.title,
        activeSubscribers: courseSubMap.get(c.id) ?? 0,
      }))
      .sort((a, b) => b.activeSubscribers - a.activeSubscribers);

    res.json({
      kpis: {
        totalRegisteredFarmers: farmers.length,
        verifiedMobileRegistrations: verifiedMobiles,
        activeSubscriptions: activeSubs.length,
        expiredSubscriptions: expiredSubs.length,
        individualCropSubscriptions: individualCropSubs.length,
        allCropsComboSubscriptions: comboSubs.length,
        verifiedPaymentsCount: verifiedPayments.length,
        actualRevenueInr,
        pendingInquiries,
        upcomingLiveSessions: upcomingSessions,
      },
      popularCrops,
      popularCourses,
      recentPayments: allPayments.slice(0, 10),
      integrations: getIntegrationStatus(),
    });
  } catch (error) {
    console.error('Admin dashboard fetch failed:', error);
    res.status(500).json({ error: 'Failed to load dashboard data.' });
  }
});

// 2. Farmers / Users
adminRouter.get('/farmers', async (_req, res) => {
  try {
    const [farmerRows, subRows, payRows] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(subscriptions),
      db.select().from(payments),
    ]);
    const list = farmerRows.map((u) => ({
      ...u,
      subscriptions: subRows.filter((s) => s.userId === u.id),
      payments: payRows.filter((p) => p.userId === u.id),
    }));
    res.json({ farmers: list });
  } catch (error) {
    console.error('Admin farmers fetch failed:', error);
    res.status(500).json({ error: 'Failed to load farmers.' });
  }
});

adminRouter.patch('/farmers/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({ isActive: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Invalid input.' });
      return;
    }
    const updated = await db
      .update(users)
      .set({ isActive: parsed.data.isActive, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (updated.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await logAdminAction(req.dbUser!.id, parsed.data.isActive ? 'ENABLE_FARMER' : 'DISABLE_FARMER', 'user', id);
    res.json({ farmer: updated[0] });
  } catch (error) {
    console.error('Update farmer status failed:', error);
    res.status(500).json({ error: 'Failed to update farmer status.' });
  }
});

// 3. Crops CRUD + image upload
adminRouter.post('/upload-image', publicImageUpload.single('image'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Image file required.' });
    return;
  }
  res.json({ url: `/uploads/public/${req.file.filename}` });
});

adminRouter.get('/crops', async (_req, res) => {
  const rows = await db.select().from(crops).orderBy(crops.sortOrder, crops.id);
  res.json({ crops: rows });
});

const cropSchema = z.object({
  slug: z.string().trim().min(2).max(64).regex(/^[a-z0-9-]+$/),
  nameMr: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  descriptionMr: z.string().trim().min(1).max(2000),
  descriptionHi: z.string().trim().min(1).max(2000),
  descriptionEn: z.string().trim().min(1).max(2000),
  season: z.string().trim().min(1).max(40),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  subscriptionPriceInr: z.coerce.number().int().min(0).max(100000),
  accessDurationDays: z.coerce.number().int().min(1).max(3650),
  isPublished: z.boolean(),
  isFeatured: z.boolean(),
  sortOrder: z.coerce.number().int().default(0),
  guidanceJson: z.record(z.string(), z.string()).optional().nullable(),
});

adminRouter.post('/crops', async (req: AuthRequest, res) => {
  try {
    const parsed = cropSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid crop data.' });
      return;
    }
    let nextSortOrder = parsed.data.sortOrder;
    if (!nextSortOrder || nextSortOrder <= 0) {
      const existing = await db.select({ sortOrder: crops.sortOrder }).from(crops);
      const maxOrder = existing.reduce((max, row) => Math.max(max, row.sortOrder ?? 0), 0);
      nextSortOrder = maxOrder + 1;
    }
    const inserted = await db
      .insert(crops)
      .values({
        ...parsed.data,
        sortOrder: nextSortOrder,
        guidanceJson: (parsed.data.guidanceJson as never) ?? null,
      })
      .returning();
    await logAdminAction(req.dbUser!.id, 'CREATE_CROP', 'crop', inserted[0].id, { slug: inserted[0].slug });
    res.status(201).json({ crop: inserted[0] });
  } catch (error) {
    console.error('Create crop failed:', error);
    res.status(500).json({ error: 'Failed to create crop.' });
  }
});

adminRouter.post('/crops/reorder', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      orderedIds: z.array(z.coerce.number().int().positive()).min(1).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid crop order payload.' });
      return;
    }
    for (let i = 0; i < parsed.data.orderedIds.length; i++) {
      await db
        .update(crops)
        .set({ sortOrder: i + 1, updatedAt: new Date() })
        .where(eq(crops.id, parsed.data.orderedIds[i]));
    }
    await logAdminAction(req.dbUser!.id, 'REORDER_CROPS', 'crop', 'bulk', {
      count: parsed.data.orderedIds.length,
    });
    const rows = await db.select().from(crops).orderBy(crops.sortOrder, crops.id);
    res.json({ crops: rows });
  } catch (error) {
    console.error('Reorder crops failed:', error);
    res.status(500).json({ error: 'Failed to reorder crops.' });
  }
});

adminRouter.put('/crops/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = cropSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid crop id.' });
      return;
    }
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid crop input.' });
      return;
    }
    const { guidanceJson, ...cropFields } = parsed.data;
    const updatePayload = {
      ...cropFields,
      ...(guidanceJson !== undefined
        ? { guidanceJson: (guidanceJson as never) }
        : {}),
      updatedAt: new Date(),
    };
    const updated = await db
      .update(crops)
      .set(updatePayload)
      .where(eq(crops.id, id))
      .returning();
    if (updated.length === 0) {
      res.status(404).json({ error: 'Crop not found.' });
      return;
    }
    await logAdminAction(req.dbUser!.id, 'UPDATE_CROP', 'crop', id);
    res.json({ crop: updated[0] });
  } catch (error) {
    console.error('Update crop failed:', error);
    res.status(500).json({ error: 'Failed to update crop.' });
  }
});

adminRouter.delete('/crops/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid crop id.' });
      return;
    }
    const deleted = await db.delete(crops).where(eq(crops.id, id)).returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Crop not found.' });
      return;
    }
    await logAdminAction(req.dbUser!.id, 'DELETE_CROP', 'crop', id, { slug: deleted[0].slug });
    res.json({ deleted: true, id });
  } catch (error) {
    console.error('Delete crop failed:', error);
    res.status(500).json({ error: 'Failed to delete crop.' });
  }
});

adminRouter.patch('/crops/:id/pricing', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    nameMr: z.string().trim().min(1).max(120),
    nameEn: z.string().trim().min(1).max(120),
    subscriptionPriceInr: z.coerce.number().int().min(0).max(100000),
    accessDurationDays: z.coerce.number().int().min(1).max(3650),
    isPublished: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid crop subscription pricing update.' });
    return;
  }
  const updated = await db
    .update(crops)
    .set({
      nameMr: parsed.data.nameMr,
      nameEn: parsed.data.nameEn,
      subscriptionPriceInr: parsed.data.subscriptionPriceInr,
      accessDurationDays: parsed.data.accessDurationDays,
      ...(parsed.data.isPublished !== undefined ? { isPublished: parsed.data.isPublished } : {}),
      updatedAt: new Date(),
    })
    .where(eq(crops.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Crop not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_CROP_PRICING', 'crop', id, {
    priceInr: parsed.data.subscriptionPriceInr,
    accessDurationDays: parsed.data.accessDurationDays,
  });
  res.json({ crop: updated[0] });
});

// 4-6. Courses, Chapters, Lessons (Videos)
adminRouter.get('/courses', async (_req, res) => {
  const [courseRows, chapterRows, lessonRows] = await Promise.all([
    db.select().from(courses).orderBy(desc(courses.createdAt)),
    db.select().from(chapters).orderBy(chapters.sortOrder, chapters.id),
    db.select().from(lessons).orderBy(lessons.sortOrder, lessons.id),
  ]);
  res.json({ courses: courseRows, chapters: chapterRows, lessons: lessonRows });
});

const courseSchema = z.object({
  cropId: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(3000),
  language: z.enum(['mr', 'hi', 'en']).default('mr'),
  thumbnailUrl: z.string().trim().max(500).optional().nullable(),
  learningObjectives: z.array(z.string().trim()).default([]),
  priceInr: z.coerce.number().int().min(0).max(100000),
  accessDurationDays: z.coerce.number().int().min(1).max(3650),
  isPublished: z.boolean(),
  isPopular: z.boolean(),
});

adminRouter.post('/courses', async (req: AuthRequest, res) => {
  const parsed = courseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid course data.' });
    return;
  }
  const inserted = await db.insert(courses).values(parsed.data).returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_COURSE', 'course', inserted[0].id);
  res.status(201).json({ course: inserted[0] });
});

adminRouter.put('/courses/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = courseSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid course input.' });
    return;
  }
  const updated = await db
    .update(courses)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(courses.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_COURSE', 'course', id);
  res.json({ course: updated[0] });
});

adminRouter.patch('/courses/:id/pricing', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    title: z.string().trim().min(2).max(200),
    priceInr: z.coerce.number().int().min(0).max(100000),
    accessDurationDays: z.coerce.number().int().min(1).max(3650),
    isPublished: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid course pricing update.' });
    return;
  }
  const updated = await db
    .update(courses)
    .set({
      title: parsed.data.title,
      priceInr: parsed.data.priceInr,
      accessDurationDays: parsed.data.accessDurationDays,
      ...(parsed.data.isPublished !== undefined ? { isPublished: parsed.data.isPublished } : {}),
      updatedAt: new Date(),
    })
    .where(eq(courses.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_COURSE_PRICING', 'course', id, {
    priceInr: parsed.data.priceInr,
  });
  res.json({ course: updated[0] });
});

adminRouter.delete('/courses/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid course ID.' });
    return;
  }
  await db.delete(courses).where(eq(courses.id, id));
  await logAdminAction(req.dbUser!.id, 'DELETE_COURSE', 'course', id);
  res.json({ deleted: true });
});

adminRouter.post('/chapters', async (req: AuthRequest, res) => {
  const schema = z.object({
    courseId: z.coerce.number().int().positive(),
    title: z.string().trim().min(2).max(200),
    sortOrder: z.coerce.number().int().default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chapter payload.' });
    return;
  }
  const inserted = await db.insert(chapters).values(parsed.data).returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_CHAPTER', 'chapter', inserted[0].id);
  res.status(201).json({ chapter: inserted[0] });
});

adminRouter.put('/chapters/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    title: z.string().trim().min(2).max(200),
    sortOrder: z.coerce.number().int().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid chapter input.' });
    return;
  }
  const updated = await db
    .update(chapters)
    .set({
      title: parsed.data.title,
      ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
    })
    .where(eq(chapters.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Chapter not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_CHAPTER', 'chapter', id);
  res.json({ chapter: updated[0] });
});

adminRouter.delete('/chapters/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid chapter ID.' });
    return;
  }
  await db.delete(chapters).where(eq(chapters.id, id));
  await logAdminAction(req.dbUser!.id, 'DELETE_CHAPTER', 'chapter', id);
  res.json({ deleted: true });
});

adminRouter.post('/upload-video', privateVideoUpload.single('video'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Video file required.' });
    return;
  }
  res.json({ filename: req.file.filename, originalName: req.file.originalname });
});

adminRouter.post('/video-metadata', async (req, res) => {
  const schema = z.object({ url: z.string().trim().min(3).max(500) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid YouTube link required.' });
    return;
  }
  const meta = await fetchYouTubeMetadata(parsed.data.url);
  if (!meta) {
    res.status(400).json({ error: 'Enter a valid YouTube video URL or 11-character ID.' });
    return;
  }

  // Match title against existing crops to help auto-select crop without mixing
  let suggestedCropId: number | null = null;
  if (meta.title) {
    const lowerTitle = meta.title.toLowerCase();
    const allCrops = await db.select().from(crops);
    const matched = allCrops.find(
      (c) =>
        lowerTitle.includes(c.nameEn.toLowerCase()) ||
        lowerTitle.includes(c.slug.toLowerCase()) ||
        meta.title!.includes(c.nameMr) ||
        meta.title!.includes(c.nameHi),
    );
    if (matched) suggestedCropId = matched.id;
  }

  res.json({ ...meta, suggestedCropId });
});

adminRouter.post('/lessons', async (req: AuthRequest, res) => {
  const schema = z.object({
    cropId: z.coerce.number().int().positive().optional().nullable(),
    chapterId: z.coerce.number().int().positive().optional().nullable(),
    courseId: z.coerce.number().int().positive().optional().nullable(),
    title: z.string().trim().max(200).optional().default(''),
    description: z.string().trim().max(2000).optional().nullable(),
    lessonType: z.enum(['video', 'article', 'pdf']).default('video'),
    videoSource: z.enum(['youtube', 'private_upload']).default('youtube'),
    videoRef: z.string().trim().max(500).optional().nullable(),
    thumbnailUrl: z.string().trim().max(500).optional().nullable(),
    pdfId: z.coerce.number().int().positive().optional().nullable(),
    durationMinutes: z.coerce.number().int().min(1).max(600).default(10),
    isFreePreview: z.boolean().default(false),
    notifyFarmers: z.boolean().default(true),
    sortOrder: z.coerce.number().int().default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid lesson data.' });
    return;
  }

  let resolvedCourseId = parsed.data.courseId ?? null;
  let resolvedChapterId = parsed.data.chapterId ?? null;
  let resolvedCropId = parsed.data.cropId ?? null;

  // Ensure strict crop isolation: if chapterId is supplied, resolve its course & crop
  if (resolvedChapterId && !resolvedCourseId) {
    const chRows = await db.select().from(chapters).where(eq(chapters.id, resolvedChapterId)).limit(1);
    if (chRows[0]) resolvedCourseId = chRows[0].courseId;
  }
  if (resolvedCourseId && !resolvedCropId) {
    const cRows = await db.select().from(courses).where(eq(courses.id, resolvedCourseId)).limit(1);
    if (cRows[0]) resolvedCropId = cRows[0].cropId;
  }

  if (!resolvedCropId) {
    res.status(400).json({ error: 'Select the crop for this video so content stays strictly organized per crop.' });
    return;
  }

  const cropRows = await db.select().from(crops).where(eq(crops.id, resolvedCropId)).limit(1);
  if (cropRows.length === 0) {
    res.status(404).json({ error: 'Selected crop not found.' });
    return;
  }
  const crop = cropRows[0];

  // If no course selected for this crop, find or create a dedicated course strictly for THIS crop
  if (!resolvedCourseId) {
    const existingCropCourses = await db
      .select()
      .from(courses)
      .where(eq(courses.cropId, crop.id))
      .limit(1);
    if (existingCropCourses.length > 0) {
      resolvedCourseId = existingCropCourses[0].id;
    } else {
      const createdCourse = await db
        .insert(courses)
        .values({
          cropId: crop.id,
          title: `${crop.nameMr} (${crop.nameEn}) — संपूर्ण पीक मार्गदर्शन`,
          description: crop.descriptionMr,
          language: 'mr',
          thumbnailUrl: parsed.data.thumbnailUrl || crop.imageUrl || null,
          priceInr: crop.subscriptionPriceInr,
          accessDurationDays: crop.accessDurationDays,
          isPublished: true,
          isPopular: true,
        })
        .returning();
      resolvedCourseId = createdCourse[0].id;
    }
  } else if (parsed.data.thumbnailUrl) {
    await db
      .update(courses)
      .set({ thumbnailUrl: parsed.data.thumbnailUrl })
      .where(and(eq(courses.id, resolvedCourseId), isNull(courses.thumbnailUrl)));
  }

  // If no chapter selected inside that crop's course, find or create its chapter
  if (!resolvedChapterId) {
    const existingCh = await db
      .select()
      .from(chapters)
      .where(eq(chapters.courseId, resolvedCourseId))
      .limit(1);
    if (existingCh.length > 0) {
      resolvedChapterId = existingCh[0].id;
    } else {
      const createdCh = await db
        .insert(chapters)
        .values({
          courseId: resolvedCourseId,
          title: `${crop.nameMr} — व्हिडिओ धडे`,
          sortOrder: 0,
        })
        .returning();
      resolvedChapterId = createdCh[0].id;
    }
  }

  // Caption/Title is optional; derive clean fallback if omitted
  const cleanTitle =
    parsed.data.title.trim() ||
    (parsed.data.description?.trim().slice(0, 80) || `${crop.nameMr} पीक मार्गदर्शन व्हिडिओ`);

  const inserted = await db
    .insert(lessons)
    .values({
      chapterId: resolvedChapterId,
      courseId: resolvedCourseId,
      title: cleanTitle,
      description: parsed.data.description ?? null,
      lessonType: parsed.data.lessonType,
      videoSource: parsed.data.videoSource,
      videoRef: parsed.data.videoRef ?? null,
      pdfId: parsed.data.pdfId ?? null,
      durationMinutes: parsed.data.durationMinutes,
      isFreePreview: parsed.data.isFreePreview,
      sortOrder: parsed.data.sortOrder,
    })
    .returning();

  // Notify farmers automatically when a new video is uploaded/published
  if (parsed.data.notifyFarmers) {
    await db.insert(notifications).values({
      userId: null,
      title: `नवीन ${crop.nameMr} व्हिडिओ: ${cleanTitle}`,
      body:
        parsed.data.description?.trim() ||
        `${crop.nameMr} (${crop.nameEn}) विभागामध्ये नवीन मार्गदर्शन व्हिडिओ उपलब्ध झाला आहे.`,
      type: 'video',
      targetCropId: crop.id,
      targetSubscriptionType: 'all',
    });
  }

  await logAdminAction(req.dbUser!.id, 'CREATE_LESSON', 'lesson', inserted[0].id, {
    cropId: crop.id,
    videoSource: parsed.data.videoSource,
  });
  res.status(201).json({ lesson: inserted[0], cropId: crop.id, courseId: resolvedCourseId });
});

adminRouter.put('/lessons/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    title: z.string().trim().max(200).optional(),
    description: z.string().trim().max(2000).optional().nullable(),
    videoSource: z.enum(['youtube', 'private_upload']).optional(),
    videoRef: z.string().trim().max(500).optional().nullable(),
    durationMinutes: z.coerce.number().int().min(1).max(600).optional(),
    isFreePreview: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid lesson update payload.' });
    return;
  }
  const updates: Record<string, unknown> = { ...parsed.data };
  if (typeof parsed.data.title === 'string' && !parsed.data.title.trim()) {
    delete updates.title;
  }
  const updated = await db
    .update(lessons)
    .set(updates)
    .where(eq(lessons.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_LESSON', 'lesson', id);
  res.json({ lesson: updated[0] });
});

adminRouter.delete('/lessons/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid lesson ID.' });
    return;
  }
  await db.delete(lessons).where(eq(lessons.id, id));
  await logAdminAction(req.dbUser!.id, 'DELETE_LESSON', 'lesson', id);
  res.json({ deleted: true });
});

// 7. Live Sessions
adminRouter.get('/live-sessions', async (_req, res) => {
  const [sessions, questions] = await Promise.all([
    db.select().from(liveSessions).orderBy(desc(liveSessions.scheduledAt)),
    db.select().from(liveSessionQuestions).orderBy(desc(liveSessionQuestions.createdAt)),
  ]);
  res.json({ sessions, questions });
});

adminRouter.post('/live-sessions', async (req: AuthRequest, res) => {
  const schema = z.object({
    cropId: z.coerce.number().int().positive().optional().nullable(),
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().min(5).max(2000),
    scheduledAt: z.string().min(4),
    provider: z.enum(['youtube_live', 'agora', 'zoom', 'custom_hls']),
    streamUrl: z.string().trim().max(500).optional().nullable(),
    requiresSubscription: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid live session details.' });
    return;
  }
  const inserted = await db
    .insert(liveSessions)
    .values({
      ...parsed.data,
      scheduledAt: new Date(parsed.data.scheduledAt),
      status: 'scheduled',
    })
    .returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_LIVE_SESSION', 'live_session', inserted[0].id);
  res.status(201).json({ session: inserted[0] });
});

adminRouter.patch('/live-sessions/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    cropId: z.coerce.number().int().positive().optional().nullable(),
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().min(3).max(2000).optional(),
    scheduledAt: z.string().min(4).optional(),
    provider: z.enum(['youtube_live', 'agora', 'zoom', 'custom_hls']).optional(),
    status: z.enum(['scheduled', 'live', 'ended']).optional(),
    recordingUrl: z.string().trim().max(500).optional().nullable(),
    streamUrl: z.string().trim().max(500).optional().nullable(),
    requiresSubscription: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid update payload.' });
    return;
  }
  const updates: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.scheduledAt) {
    updates.scheduledAt = new Date(parsed.data.scheduledAt);
  }
  const updated = await db
    .update(liveSessions)
    .set(updates)
    .where(eq(liveSessions.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Live session not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_LIVE_SESSION', 'live_session', id, parsed.data);
  res.json({ session: updated[0] });
});

adminRouter.patch('/live-session-questions/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({ answer: z.string().trim().min(2).max(2000) });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid answer.' });
    return;
  }
  const updated = await db
    .update(liveSessionQuestions)
    .set({ answer: parsed.data.answer })
    .where(eq(liveSessionQuestions.id, id))
    .returning();
  res.json({ question: updated[0] });
});

// 8-9. Subscriptions & Combo Plan
adminRouter.get('/subscriptions', async (_req, res) => {
  const [subs, combos] = await Promise.all([
    db.select().from(subscriptions).orderBy(desc(subscriptions.createdAt)),
    db.select().from(comboPlans),
  ]);
  res.json({ subscriptions: subs, comboPlans: combos });
});

adminRouter.post('/subscriptions', async (req: AuthRequest, res) => {
  const schema = z.object({
    userId: z.coerce.number().int().positive(),
    planType: z.enum(['crop', 'course', 'all_crops_combo']),
    cropId: z.coerce.number().int().positive().optional().nullable(),
    courseId: z.coerce.number().int().positive().optional().nullable(),
    comboPlanId: z.coerce.number().int().positive().optional().nullable(),
    durationDays: z.coerce.number().int().min(1).max(3650).default(365),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subscription grant payload.' });
    return;
  }
  const startsAt = new Date();
  const expiresAt = new Date(startsAt.getTime() + parsed.data.durationDays * 86400000);
  const inserted = await db
    .insert(subscriptions)
    .values({
      userId: parsed.data.userId,
      planType: parsed.data.planType,
      cropId: parsed.data.cropId ?? null,
      courseId: parsed.data.courseId ?? null,
      comboPlanId: parsed.data.comboPlanId ?? null,
      status: 'active',
      startsAt,
      expiresAt,
    })
    .returning();
  await db.insert(notifications).values({
    userId: parsed.data.userId,
    title: 'नवीन सबस्क्रिप्शन सक्रिय झाले',
    body: `तुमचे ${parsed.data.planType.replace(/_/g, ' ')} सबस्क्रिप्शन ${parsed.data.durationDays} दिवसांसाठी सक्रिय झाले आहे.`,
    type: 'crop_update',
    targetCropId: parsed.data.cropId ?? null,
  });
  await logAdminAction(req.dbUser!.id, 'GRANT_SUBSCRIPTION', 'subscription', inserted[0].id);
  res.status(201).json({ subscription: inserted[0] });
});

adminRouter.patch('/subscriptions/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    planType: z.enum(['crop', 'course', 'all_crops_combo']).optional(),
    status: z.enum(['active', 'expired', 'cancelled']).optional(),
    extendDays: z.coerce.number().int().min(1).max(3650).optional(),
    expiresAt: z.string().trim().min(4).max(40).optional(),
    cropId: z.coerce.number().int().positive().optional().nullable(),
    courseId: z.coerce.number().int().positive().optional().nullable(),
    comboPlanId: z.coerce.number().int().positive().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid subscription update.' });
    return;
  }
  const existing = await db.select().from(subscriptions).where(eq(subscriptions.id, id)).limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }
  const cur = existing[0];
  let nextExpiry = cur.expiresAt;
  if (parsed.data.expiresAt) {
    const d = new Date(
      parsed.data.expiresAt.length === 10
        ? `${parsed.data.expiresAt}T23:59:59.000Z`
        : parsed.data.expiresAt,
    );
    if (Number.isNaN(d.getTime())) {
      res.status(400).json({ error: 'Invalid expiry date.' });
      return;
    }
    nextExpiry = d;
  } else if (parsed.data.extendDays) {
    const base = cur.expiresAt > new Date() ? cur.expiresAt : new Date();
    nextExpiry = new Date(base.getTime() + parsed.data.extendDays * 86400000);
  }
  const updated = await db
    .update(subscriptions)
    .set({
      planType: parsed.data.planType ?? cur.planType,
      status: parsed.data.status ?? (parsed.data.extendDays ? 'active' : cur.status),
      expiresAt: nextExpiry,
      ...(parsed.data.cropId !== undefined ? { cropId: parsed.data.cropId } : {}),
      ...(parsed.data.courseId !== undefined ? { courseId: parsed.data.courseId } : {}),
      ...(parsed.data.comboPlanId !== undefined ? { comboPlanId: parsed.data.comboPlanId } : {}),
    })
    .where(eq(subscriptions.id, id))
    .returning();
  await logAdminAction(req.dbUser!.id, 'UPDATE_SUBSCRIPTION', 'subscription', id, parsed.data);
  res.json({ subscription: updated[0] });
});

const comboPlanSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(2000),
  priceInr: z.coerce.number().int().min(0).max(100000),
  accessDurationDays: z.coerce.number().int().min(1).max(3650),
  includedFeatures: z.array(z.string().trim()).default([]),
  includeAllCrops: z.boolean().default(true),
  includedCropIds: z.array(z.number().int().positive()).default([]),
  isActive: z.boolean().default(true),
});

adminRouter.post('/combo-plans', async (req: AuthRequest, res) => {
  const parsed = comboPlanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subscription plan data.' });
    return;
  }
  const inserted = await db.insert(comboPlans).values(parsed.data).returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_COMBO_PLAN', 'combo_plan', inserted[0].id);
  res.status(201).json({ comboPlan: inserted[0] });
});

adminRouter.put('/combo-plans/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = comboPlanSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid combo plan data.' });
    return;
  }
  const updated = await db
    .update(comboPlans)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(comboPlans.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Combo plan not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_COMBO_PLAN', 'combo_plan', id);
  res.json({ comboPlan: updated[0] });
});

adminRouter.delete('/combo-plans/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid combo plan ID.' });
    return;
  }
  await db.delete(comboPlans).where(eq(comboPlans.id, id));
  await logAdminAction(req.dbUser!.id, 'DELETE_COMBO_PLAN', 'combo_plan', id);
  res.json({ deleted: true });
});

// 10. Payments Verification & CSV Export
adminRouter.get('/payments', async (_req, res) => {
  const rows = await db.select().from(payments).orderBy(desc(payments.createdAt));
  res.json({ payments: rows });
});

adminRouter.patch('/payments/:id/verify', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['verified', 'failed', 'refunded']),
      notes: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Invalid payment verification action.' });
      return;
    }

    const existingRows = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
    if (existingRows.length === 0) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }
    const pay = existingRows[0];

    const receiptNumber =
      parsed.data.status === 'verified'
        ? pay.receiptNumber ?? `SM-${new Date().getFullYear()}-${String(pay.id).padStart(6, '0')}`
        : pay.receiptNumber;

    const updatedPay = await db
      .update(payments)
      .set({
        status: parsed.data.status,
        notes: parsed.data.notes ?? pay.notes,
        receiptNumber,
        verifiedAt: parsed.data.status === 'verified' ? new Date() : pay.verifiedAt,
        verifiedByUserId: req.dbUser!.id,
      })
      .where(eq(payments.id, id))
      .returning();

    let createdSub = null;
    if (parsed.data.status === 'verified') {
      let durationDays = 365;
      if (pay.planType === 'crop' && pay.cropId) {
        const c = await db.select().from(crops).where(eq(crops.id, pay.cropId)).limit(1);
        if (c[0]) durationDays = c[0].accessDurationDays;
      } else if (pay.planType === 'course' && pay.courseId) {
        const c = await db.select().from(courses).where(eq(courses.id, pay.courseId)).limit(1);
        if (c[0]) durationDays = c[0].accessDurationDays;
      } else if (pay.planType === 'all_crops_combo') {
        const c = await db.select().from(comboPlans).limit(1);
        if (c[0]) durationDays = c[0].accessDurationDays;
      }

      const existingSub = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.paymentId, pay.id))
        .limit(1);
      if (existingSub.length === 0) {
        const startsAt = new Date();
        const expiresAt = new Date(startsAt.getTime() + durationDays * 86400000);
        const subRows = await db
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
        createdSub = subRows[0];
      }

      await db.insert(notifications).values({
        userId: pay.userId,
        title: 'Subscription Activated',
        body: `Your payment (${receiptNumber}) has been verified and your subscription is now active.`,
        type: 'crop_update',
      });
    } else if (parsed.data.status === 'refunded') {
      await db
        .update(subscriptions)
        .set({ status: 'cancelled' })
        .where(eq(subscriptions.paymentId, pay.id));
    }

    await logAdminAction(req.dbUser!.id, `PAYMENT_${parsed.data.status.toUpperCase()}`, 'payment', id, {
      receiptNumber,
      amountInr: pay.amountInr,
    });

    res.json({ payment: updatedPay[0], subscription: createdSub });
  } catch (error) {
    console.error('Payment verification failed:', error);
    res.status(500).json({ error: 'Failed to update payment status.' });
  }
});

adminRouter.get('/reports/payments.csv', async (_req, res) => {
  const rows = await db.select().from(payments).orderBy(desc(payments.createdAt));
  const header = [
    'ID',
    'User ID',
    'Plan Type',
    'Amount INR',
    'Channel',
    'Transaction ID',
    'Receipt Number',
    'Status',
    'Created At',
  ]
    .map(csvEscape)
    .join(',');
  const lines = rows.map((p) =>
    [
      p.id,
      p.userId,
      p.planType,
      p.amountInr,
      p.paymentChannel,
      p.transactionId,
      p.receiptNumber ?? '',
      p.status,
      p.createdAt.toISOString(),
    ]
      .map(csvEscape)
      .join(','),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="payments-report.csv"');
  res.send([header, ...lines].join('\n'));
});

// 11. Farmer Inquiries (Ask Admin)
adminRouter.get('/inquiries', async (_req, res) => {
  const rows = await db.select().from(inquiries).orderBy(desc(inquiries.createdAt));
  res.json({ inquiries: rows });
});

adminRouter.patch('/inquiries/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    status: z.enum(['Pending', 'In Review', 'Answered', 'Closed']),
    adminReply: z.string().trim().max(3000).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid inquiry update.' });
    return;
  }
  const updated = await db
    .update(inquiries)
    .set({
      status: parsed.data.status,
      adminReply: parsed.data.adminReply ?? null,
      repliedAt: parsed.data.adminReply ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(inquiries.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Inquiry not found.' });
    return;
  }
  if (parsed.data.adminReply) {
    await db.insert(notifications).values({
      userId: updated[0].userId,
      title: 'Admin replied to your inquiry',
      body: `Reply on "${updated[0].subject}": ${parsed.data.adminReply.slice(0, 120)}`,
      type: 'inquiry_reply',
    });
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_INQUIRY', 'inquiry', id, { status: parsed.data.status });
  res.json({ inquiry: updated[0] });
});

// 12. PDFs & Diseases & Recommended Calendar
adminRouter.get('/pdfs', async (_req, res) => {
  const rows = await db.select().from(pdfResources).orderBy(desc(pdfResources.createdAt));
  res.json({ pdfs: rows });
});

adminRouter.post('/pdfs', privatePdfUpload.single('file'), async (req: AuthRequest, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'PDF file is required.' });
      return;
    }
    const schema = z.object({
      cropId: z.coerce.number().int().positive().optional().nullable(),
      category: z.string().trim().min(2).max(80),
      title: z.string().trim().min(2).max(200),
      description: z.string().trim().max(1000).optional().nullable(),
      isFree: z.union([z.boolean(), z.string()]).transform((v) => v === true || v === 'true'),
      isPublished: z.union([z.boolean(), z.string()]).transform((v) => v === true || v === 'true'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid PDF metadata.' });
      return;
    }
    const inserted = await db
      .insert(pdfResources)
      .values({
        cropId: parsed.data.cropId ?? null,
        category: parsed.data.category,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        fileUrl: req.file.filename,
        isFree: parsed.data.isFree,
        isPublished: parsed.data.isPublished,
      })
      .returning();
    await logAdminAction(req.dbUser!.id, 'UPLOAD_PDF', 'pdf', inserted[0].id);
    res.status(201).json({ pdf: inserted[0] });
  } catch (error) {
    console.error('Upload PDF failed:', error);
    res.status(500).json({ error: 'Failed to upload PDF.' });
  }
});

adminRouter.put('/pdfs/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    cropId: z.coerce.number().int().positive().optional().nullable(),
    category: z.string().trim().min(2).max(80),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(1000).optional().nullable(),
    isFree: z.boolean(),
    isPublished: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid PDF update payload.' });
    return;
  }
  const updated = await db
    .update(pdfResources)
    .set({
      cropId: parsed.data.cropId ?? null,
      category: parsed.data.category,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      isFree: parsed.data.isFree,
      isPublished: parsed.data.isPublished,
    })
    .where(eq(pdfResources.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'PDF not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_PDF', 'pdf', id);
  res.json({ pdf: updated[0] });
});

adminRouter.delete('/pdfs/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid PDF ID.' });
    return;
  }
  await db.delete(pdfResources).where(eq(pdfResources.id, id));
  await logAdminAction(req.dbUser!.id, 'DELETE_PDF', 'pdf', id);
  res.json({ deleted: true });
});

adminRouter.get('/diseases', async (_req, res) => {
  const rows = await db.select().from(diseasesAndPests).orderBy(desc(diseasesAndPests.createdAt));
  res.json({ items: rows });
});

adminRouter.post('/diseases', async (req: AuthRequest, res) => {
  const schema = z.object({
    cropId: z.coerce.number().int().positive(),
    category: z.enum(['disease', 'pest']),
    name: z.string().trim().min(2).max(200),
    symptoms: z.string().trim().min(5).max(3000),
    prevention: z.string().trim().min(5).max(3000),
    management: z.string().trim().min(5).max(3000),
    safetyPrecautions: z.string().trim().min(5).max(2000),
    waitingPeriodGuidance: z.string().trim().max(1000).optional().nullable(),
    irrigationFertilizerGuidance: z.string().trim().max(2000).optional().nullable(),
    imageUrl: z.string().trim().max(500).optional().nullable(),
    videoRef: z.string().trim().max(500).optional().nullable(),
    isPublished: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid disease/pest entry.' });
    return;
  }
  const inserted = await db.insert(diseasesAndPests).values(parsed.data).returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_DISEASE_GUIDE', 'disease', inserted[0].id);
  res.status(201).json({ item: inserted[0] });
});

adminRouter.put('/diseases/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    cropId: z.coerce.number().int().positive(),
    category: z.enum(['disease', 'pest']),
    name: z.string().trim().min(2).max(200),
    symptoms: z.string().trim().min(5).max(3000),
    prevention: z.string().trim().min(5).max(3000),
    management: z.string().trim().min(5).max(3000),
    safetyPrecautions: z.string().trim().min(5).max(2000),
    waitingPeriodGuidance: z.string().trim().max(1000).optional().nullable(),
    irrigationFertilizerGuidance: z.string().trim().max(2000).optional().nullable(),
    isPublished: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid disease update.' });
    return;
  }
  const updated = await db
    .update(diseasesAndPests)
    .set(parsed.data)
    .where(eq(diseasesAndPests.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Item not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_DISEASE_GUIDE', 'disease', id);
  res.json({ item: updated[0] });
});

adminRouter.delete('/diseases/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID.' });
    return;
  }
  await db.delete(diseasesAndPests).where(eq(diseasesAndPests.id, id));
  await logAdminAction(req.dbUser!.id, 'DELETE_DISEASE_GUIDE', 'disease', id);
  res.json({ deleted: true });
});

adminRouter.get('/calendar/recommended', async (_req, res) => {
  const rows = await db
    .select()
    .from(farmCalendarEvents)
    .where(eq(farmCalendarEvents.isAdminRecommended, true))
    .orderBy(desc(farmCalendarEvents.eventDate));
  res.json({ events: rows });
});

const calendarSchema = z.object({
  cropId: z.coerce.number().int().positive(),
  regionDistrict: z.string().trim().max(80).optional().nullable(),
  activityType: z.enum(['Sowing', 'Fertilizer', 'Irrigation', 'Crop protection', 'Harvesting', 'Note']),
  title: z.string().trim().min(2).max(160),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(500).optional().nullable(),
});

adminRouter.post('/calendar/recommended', async (req: AuthRequest, res) => {
  const parsed = calendarSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule entry.' });
    return;
  }
  const inserted = await db
    .insert(farmCalendarEvents)
    .values({
      userId: null,
      cropId: parsed.data.cropId,
      regionDistrict: parsed.data.regionDistrict ?? null,
      isAdminRecommended: true,
      activityType: parsed.data.activityType,
      title: parsed.data.title,
      eventDate: parsed.data.eventDate,
      notes: parsed.data.notes ?? null,
      reminderEnabled: false,
    })
    .returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_RECOMMENDED_SCHEDULE', 'calendar', inserted[0].id);
  res.status(201).json({ event: inserted[0] });
});

adminRouter.put('/calendar/recommended/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = calendarSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid schedule update.' });
    return;
  }
  const updated = await db
    .update(farmCalendarEvents)
    .set({
      cropId: parsed.data.cropId,
      regionDistrict: parsed.data.regionDistrict ?? null,
      activityType: parsed.data.activityType,
      title: parsed.data.title,
      eventDate: parsed.data.eventDate,
      notes: parsed.data.notes ?? null,
    })
    .where(and(eq(farmCalendarEvents.id, id), eq(farmCalendarEvents.isAdminRecommended, true)))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Schedule entry not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_RECOMMENDED_SCHEDULE', 'calendar', id);
  res.json({ event: updated[0] });
});

adminRouter.delete('/calendar/recommended/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid schedule ID.' });
    return;
  }
  await db
    .delete(farmCalendarEvents)
    .where(and(eq(farmCalendarEvents.id, id), eq(farmCalendarEvents.isAdminRecommended, true)));
  await logAdminAction(req.dbUser!.id, 'DELETE_RECOMMENDED_SCHEDULE', 'calendar', id);
  res.json({ deleted: true });
});

// 13. Notifications Broadcast
adminRouter.get('/notifications', async (_req, res) => {
  const rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(50);
  res.json({ notifications: rows });
});

adminRouter.post('/notifications', async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().trim().min(2).max(160),
    body: z.string().trim().min(4).max(1000),
    type: z.enum(['course', 'video', 'live_session', 'inquiry_reply', 'subscription_expiry', 'crop_update', 'offer']),
    targetCropId: z.coerce.number().int().positive().optional().nullable(),
    targetDistrict: z.string().trim().max(80).optional().nullable(),
    targetSubscriptionType: z.enum(['all', 'subscribed', 'free', 'combo']).default('all'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid notification payload.' });
    return;
  }
  const inserted = await db
    .insert(notifications)
    .values({
      userId: null,
      title: parsed.data.title,
      body: parsed.data.body,
      type: parsed.data.type,
      targetCropId: parsed.data.targetCropId ?? null,
      targetDistrict: parsed.data.targetDistrict || null,
      targetSubscriptionType: parsed.data.targetSubscriptionType,
    })
    .returning();
  await logAdminAction(req.dbUser!.id, 'SEND_NOTIFICATION', 'notification', inserted[0].id);
  res.status(201).json({ notification: inserted[0] });
});

// 14. Offers, Banners, Testimonials
adminRouter.get('/offers', async (_req, res) => {
  const [offers, revs] = await Promise.all([
    db.select().from(offersAndBanners).orderBy(desc(offersAndBanners.createdAt)),
    db.select().from(testimonials).orderBy(desc(testimonials.createdAt)),
  ]);
  res.json({ offers, testimonials: revs });
});

const offerSchema = z.object({
  placement: z.enum(['hero', 'promo_banner']),
  title: z.string().trim().min(2).max(200),
  subtitle: z.string().trim().max(500).optional().nullable(),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  ctaLabel: z.string().trim().max(80).optional().nullable(),
  ctaRoute: z.string().trim().max(120).optional().nullable(),
  validFrom: z.string().trim().max(30).optional().nullable(),
  validUntil: z.string().trim().max(30).optional().nullable(),
  terms: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().default(true),
});

adminRouter.post('/offers', async (req: AuthRequest, res) => {
  const parsed = offerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid offer/banner payload.' });
    return;
  }
  const inserted = await db.insert(offersAndBanners).values(parsed.data).returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_OFFER_BANNER', 'offer', inserted[0].id);
  res.status(201).json({ offer: inserted[0] });
});

adminRouter.put('/offers/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = offerSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid offer update.' });
    return;
  }
  const updated = await db
    .update(offersAndBanners)
    .set(parsed.data)
    .where(eq(offersAndBanners.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Offer not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_OFFER_BANNER', 'offer', id);
  res.json({ offer: updated[0] });
});

adminRouter.delete('/offers/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid offer ID.' });
    return;
  }
  await db.delete(offersAndBanners).where(eq(offersAndBanners.id, id));
  await logAdminAction(req.dbUser!.id, 'DELETE_OFFER_BANNER', 'offer', id);
  res.json({ deleted: true });
});

const testimonialSchema = z.object({
  farmerName: z.string().trim().min(2).max(120),
  villageDistrict: z.string().trim().min(2).max(120),
  cropName: z.string().trim().min(2).max(80),
  quote: z.string().trim().min(10).max(600),
  isPublished: z.boolean().default(true),
});

adminRouter.post('/testimonials', async (req: AuthRequest, res) => {
  const parsed = testimonialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid testimonial data.' });
    return;
  }
  const inserted = await db.insert(testimonials).values(parsed.data).returning();
  await logAdminAction(req.dbUser!.id, 'CREATE_TESTIMONIAL', 'testimonial', inserted[0].id);
  res.status(201).json({ testimonial: inserted[0] });
});

adminRouter.put('/testimonials/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = testimonialSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid testimonial update.' });
    return;
  }
  const updated = await db
    .update(testimonials)
    .set(parsed.data)
    .where(eq(testimonials.id, id))
    .returning();
  if (updated.length === 0) {
    res.status(404).json({ error: 'Testimonial not found.' });
    return;
  }
  await logAdminAction(req.dbUser!.id, 'UPDATE_TESTIMONIAL', 'testimonial', id);
  res.json({ testimonial: updated[0] });
});

adminRouter.delete('/testimonials/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid testimonial ID.' });
    return;
  }
  await db.delete(testimonials).where(eq(testimonials.id, id));
  res.json({ deleted: true });
});

// 15-18. Settings, Credentials Rotation & Audit Logs
adminRouter.post('/change-password', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      username: z
        .string()
        .trim()
        .min(3)
        .max(40)
        .regex(/^[a-zA-Z0-9._-]+$/),
      currentPassword: z.string().max(128).optional(),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid username (min 3 chars) and new password (min 8 chars) required.' });
      return;
    }

    const status = await getAdminAuthConfigStatus();
    if (status.envControlled) {
      res.status(400).json({ error: 'Admin password is controlled by server ADMIN_PASSWORD secret.' });
      return;
    }

    if (status.configured && !req.user) {
      const check = await verifyAdminCredentials(status.usernameHint, parsed.data.currentPassword ?? '');
      if (!check.ok) {
        res.status(403).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    const updated = await updateStoredAdminCredentials(parsed.data.username, parsed.data.newPassword);
    if (!updated.ok || !updated.username) {
      res.status(400).json({ error: updated.error ?? 'Failed to update credentials.' });
      return;
    }

    const dbUser = await ensureLocalAdminDbUser(updated.username);
    const token = signAdminToken(updated.username);
    await logAdminAction(req.dbUser!.id, 'ADMIN_CREDENTIALS_UPDATED', 'user', dbUser.id, {
      username: updated.username,
    });
    res.json({ updated: true, username: updated.username, token, user: dbUser });
  } catch (error) {
    console.error('Admin password change failed:', error);
    res.status(500).json({ error: 'Failed to update admin password.' });
  }
});

adminRouter.post('/upload-payment-qr', publicImageUpload.single('image'), async (req: AuthRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please select a QR scanner image (PNG/JPG/WebP).' });
    return;
  }
  const url = `/uploads/public/${req.file.filename}`;
  await logAdminAction(req.dbUser!.id, 'UPLOAD_PAYMENT_QR', 'settings', 'payment_config', { url });
  res.status(201).json({ url });
});

adminRouter.get('/launch-offer', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, 'launch_offer_config'))
      .limit(1);
    const raw = (rows[0]?.valueJson ?? {}) as {
      enabled?: boolean;
      limit?: number;
      priceInr?: number;
      comboPriceInr?: number;
    };
    const [subCountRow] = await db
      .select({ cnt: sql<number>`count(distinct ${subscriptions.userId})` })
      .from(subscriptions);
    const claimed = Number(subCountRow?.cnt ?? 0);
    const config = {
      enabled: raw.enabled !== false,
      limit: Math.max(1, Number(raw.limit ?? 100) || 100),
      priceInr: Math.max(1, Number(raw.priceInr ?? 99) || 99),
      comboPriceInr: Math.max(1, Number(raw.comboPriceInr ?? 800) || 800),
    };
    res.json({
      config,
      claimed,
      remaining: Math.max(0, config.limit - claimed),
    });
  } catch (error) {
    console.error('Load launch offer failed:', error);
    res.status(500).json({ error: 'Failed to load launch offer settings.' });
  }
});

adminRouter.put('/launch-offer', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      enabled: z.boolean(),
      limit: z.coerce.number().int().min(1).max(100000),
      priceInr: z.coerce.number().int().min(1).max(100000),
      comboPriceInr: z.coerce.number().int().min(1).max(100000),
      syncCatalogPrices: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid offer settings.' });
      return;
    }

    const config = {
      enabled: parsed.data.enabled,
      limit: parsed.data.limit,
      priceInr: parsed.data.priceInr,
      comboPriceInr: parsed.data.comboPriceInr,
    };

    await db
      .insert(appSettings)
      .values({ key: 'launch_offer_config', valueJson: config })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { valueJson: config, updatedAt: new Date() },
      });

    if (parsed.data.syncCatalogPrices) {
      await db
        .update(crops)
        .set({ subscriptionPriceInr: config.priceInr, updatedAt: new Date() });
      await db
        .update(courses)
        .set({ priceInr: config.priceInr, updatedAt: new Date() });
      await db
        .update(comboPlans)
        .set({ priceInr: config.comboPriceInr, updatedAt: new Date() })
        .where(eq(comboPlans.includeAllCrops, true));
    }

    const [subCountRow] = await db
      .select({ cnt: sql<number>`count(distinct ${subscriptions.userId})` })
      .from(subscriptions);
    const claimed = Number(subCountRow?.cnt ?? 0);

    await logAdminAction(req.dbUser!.id, 'UPDATE_LAUNCH_OFFER', 'settings', 'launch_offer_config', {
      ...config,
      syncCatalogPrices: Boolean(parsed.data.syncCatalogPrices),
    });

    res.json({
      config,
      claimed,
      remaining: Math.max(0, config.limit - claimed),
    });
  } catch (error) {
    console.error('Update launch offer failed:', error);
    res.status(500).json({ error: 'Failed to save launch offer settings.' });
  }
});

adminRouter.get('/settings', async (_req, res) => {
  const rows = await db.select().from(appSettings);
  const map: Record<string, unknown> = {};
  for (const r of rows) {
    if (r.key !== 'admin_passcode_hash' && r.key !== 'admin_credentials') {
      map[r.key] = r.valueJson;
    }
  }
  map['payment_config'] = normalizePaymentConfig(map['payment_config'] ?? DEFAULT_ADMIN_PAYMENT_CONFIG);
  const adminAuthStatus = await getAdminAuthConfigStatus();
  res.json({ settings: map, integrations: getIntegrationStatus(), adminAuth: adminAuthStatus });
});

adminRouter.put('/settings/:key', async (req: AuthRequest, res) => {
  const key = String(req.params.key || '').trim();
  if (!['general', 'language', 'legal', 'payment_config'].includes(key)) {
    res.status(400).json({ error: 'Invalid settings key.' });
    return;
  }
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ error: 'Settings object required.' });
    return;
  }
  const valueToSave: Record<string, unknown> =
    key === 'payment_config'
      ? (normalizePaymentConfig(req.body) as unknown as Record<string, unknown>)
      : (req.body as Record<string, unknown>);

  const updated = await db
    .insert(appSettings)
    .values({ key, valueJson: valueToSave })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson: valueToSave, updatedAt: new Date() },
    })
    .returning();
  await logAdminAction(req.dbUser!.id, 'UPDATE_SETTINGS', 'settings', key, {
    mode: key === 'payment_config' ? valueToSave['activeMode'] : undefined,
  });
  res.json({ setting: updated[0] });
});

adminRouter.get('/audit-logs', async (_req, res) => {
  const rows = await db
    .select()
    .from(adminAuditLogs)
    .orderBy(desc(adminAuditLogs.createdAt))
    .limit(100);
  res.json({ logs: rows });
});

// Prevent unused import lint warnings
void gt;
void sql;
