import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  appSettings,
  chapters,
  comboPlans,
  courses,
  crops,
  diseasesAndPests,
  farmCalendarEvents,
  lessons,
  liveSessions,
  offersAndBanners,
  pdfResources,
  subscriptions,
  testimonials,
} from '../../db/schema.ts';
import { optionalAuth, type AuthRequest } from '../../middleware/auth.ts';
import { ensureInitialCatalog } from '../seedCatalog.ts';
import {
  checkUserAccess,
  getIntegrationStatus,
  normalizePaymentConfig,
  PRIVATE_VIDEOS_DIR,
  resolveSafeFile,
  sanitizePublicPaymentConfig,
  signVideoStreamToken,
  verifyVideoStreamToken,
} from '../utils.ts';

function resolvePlayableVideoRef(lesson: {
  id: number;
  videoSource: string | null;
  videoRef: string | null;
}, unlocked: boolean): string | null {
  if (!unlocked || !lesson.videoRef) return null;
  if (lesson.videoSource === 'private_upload') {
    return `/api/videos/${lesson.id}/stream?st=${encodeURIComponent(signVideoStreamToken(lesson.id))}`;
  }
  return lesson.videoRef;
}

export const publicRouter = Router();

publicRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'shetkari-maharashtracha' });
});

publicRouter.get('/integrations/status', (_req, res) => {
  res.json(getIntegrationStatus());
});

publicRouter.get('/bootstrap', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureInitialCatalog();

    const [
      publishedCrops,
      publishedCourses,
      activeCombos,
      activeOffers,
      upcomingSessions,
      publishedTestimonials,
      settingsRows,
      recentVideos,
    ] = await Promise.all([
      db
        .select()
        .from(crops)
        .where(eq(crops.isPublished, true))
        .orderBy(asc(crops.sortOrder), asc(crops.id)),
      db
        .select()
        .from(courses)
        .where(eq(courses.isPublished, true))
        .orderBy(desc(courses.isPopular), desc(courses.createdAt)),
      db.select().from(comboPlans).where(eq(comboPlans.isActive, true)).limit(50),
      db.select().from(offersAndBanners).where(eq(offersAndBanners.isActive, true)).orderBy(desc(offersAndBanners.createdAt)),
      db.select().from(liveSessions).orderBy(asc(liveSessions.scheduledAt)).limit(10),
      db.select().from(testimonials).where(eq(testimonials.isPublished, true)).orderBy(desc(testimonials.createdAt)).limit(8),
      db.select().from(appSettings),
      db
        .select({
          id: lessons.id,
          courseId: lessons.courseId,
          title: lessons.title,
          description: lessons.description,
          durationMinutes: lessons.durationMinutes,
          isFreePreview: lessons.isFreePreview,
          videoSource: lessons.videoSource,
          videoRef: lessons.videoRef,
          createdAt: lessons.createdAt,
        })
        .from(lessons)
        .where(eq(lessons.lessonType, 'video'))
        .orderBy(desc(lessons.createdAt))
        .limit(24),
    ]);

    const settingsMap: Record<string, unknown> = {};
    let rawPaymentConfig: unknown = null;
    for (const row of settingsRows) {
      if (row.key === 'payment_config') {
        rawPaymentConfig = row.valueJson;
      } else if (row.key !== 'admin_passcode_hash' && row.key !== 'admin_credentials') {
        settingsMap[row.key] = row.valueJson;
      }
    }
    const publicPaymentConfig = sanitizePublicPaymentConfig(normalizePaymentConfig(rawPaymentConfig));

    const sanitizedSessions = await Promise.all(
      upcomingSessions.map(async (session) => {
        const hasAccess = !session.requiresSubscription
          ? true
          : await checkUserAccess(req.dbUser?.id, req.dbUser?.role, {
              cropId: session.cropId,
            });
        return {
          ...session,
          streamUrl: hasAccess ? session.streamUrl : null,
          recordingUrl: hasAccess ? session.recordingUrl : null,
          hasAccess,
        };
      }),
    );

    const courseById = new Map(publishedCourses.map((c) => [c.id, c]));
    const cropById = new Map(publishedCrops.map((c) => [c.id, c]));
    const visibleVideos = await Promise.all(
      recentVideos
        .filter((v) => courseById.has(v.courseId))
        .slice(0, 12)
        .map(async (v) => {
          const course = courseById.get(v.courseId)!;
          const crop = cropById.get(course.cropId) ?? null;
          const unlocked =
            v.isFreePreview ||
            (await checkUserAccess(req.dbUser?.id, req.dbUser?.role, {
              courseId: course.id,
              cropId: course.cropId,
            }));
          return {
            id: v.id,
            courseId: v.courseId,
            cropId: course.cropId,
            cropSlug: crop?.slug ?? null,
            cropNameMr: crop?.nameMr ?? null,
            cropNameEn: crop?.nameEn ?? null,
            title: v.title,
            description: v.description,
            durationMinutes: v.durationMinutes,
            isFreePreview: v.isFreePreview,
            videoSource: v.videoSource,
            videoRef: resolvePlayableVideoRef(v, unlocked),
            unlocked,
            createdAt: v.createdAt,
          };
        }),
    );

    const [subCountRow] = await db
      .select({ cnt: sql<number>`count(distinct ${subscriptions.userId})` })
      .from(subscriptions);
    const claimedSubscribers = Number(subCountRow?.cnt ?? 0);

    const rawOffer = settingsMap['launch_offer_config'] as
      | { enabled?: boolean; limit?: number; priceInr?: number; comboPriceInr?: number }
      | undefined;
    const offerEnabled = rawOffer?.enabled !== false;
    const offerLimit = Math.max(1, Number(rawOffer?.limit ?? 100) || 100);
    const offerPriceInr = Math.max(1, Number(rawOffer?.priceInr ?? 99) || 99);
    const offerComboPriceInr = Math.max(1, Number(rawOffer?.comboPriceInr ?? 800) || 800);

    res.json({
      crops: publishedCrops,
      courses: publishedCourses,
      comboPlans: activeCombos,
      offersAndBanners: activeOffers,
      liveSessions: sanitizedSessions,
      testimonials: publishedTestimonials,
      recentVideos: visibleVideos,
      launchOffer: {
        enabled: offerEnabled,
        limit: offerLimit,
        claimed: claimedSubscribers,
        remaining: Math.max(0, offerLimit - claimedSubscribers),
        priceInr: offerPriceInr,
        comboPriceInr: offerComboPriceInr,
      },
      settings: settingsMap,
      paymentConfig: publicPaymentConfig,
      integrations: getIntegrationStatus(),
    });
  } catch (error) {
    console.error('Bootstrap fetch failed:', error);
    res.status(500).json({ error: 'Unable to load platform catalog right now.' });
  }
});

publicRouter.get('/crops', async (_req, res) => {
  try {
    await ensureInitialCatalog();
    const rows = await db
      .select()
      .from(crops)
      .where(eq(crops.isPublished, true))
      .orderBy(asc(crops.sortOrder), asc(crops.id));
    res.json({ crops: rows });
  } catch (error) {
    console.error('Fetch crops failed:', error);
    res.status(500).json({ error: 'Failed to fetch crops.' });
  }
});

publicRouter.get('/crops/:slug', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureInitialCatalog();
    const slug = String(req.params.slug || '').trim();
    const cropRows = await db.select().from(crops).where(eq(crops.slug, slug)).limit(1);
    if (cropRows.length === 0 || (!cropRows[0].isPublished && req.dbUser?.role !== 'admin')) {
      res.status(404).json({ error: 'Crop not found.' });
      return;
    }
    const crop = cropRows[0];
    const [cropCourses, cropDiseases, cropPdfs, recommendedCalendar] = await Promise.all([
      db.select().from(courses).where(eq(courses.cropId, crop.id)).orderBy(desc(courses.createdAt)),
      db.select().from(diseasesAndPests).where(eq(diseasesAndPests.cropId, crop.id)).orderBy(desc(diseasesAndPests.createdAt)),
      db.select().from(pdfResources).where(eq(pdfResources.cropId, crop.id)).orderBy(desc(pdfResources.createdAt)),
      db
        .select()
        .from(farmCalendarEvents)
        .where(eq(farmCalendarEvents.cropId, crop.id))
        .orderBy(asc(farmCalendarEvents.eventDate)),
    ]);

    const hasCropAccess = await checkUserAccess(req.dbUser?.id, req.dbUser?.role, {
      cropId: crop.id,
    });

    const visibleCropCourses = cropCourses.filter((c) => c.isPublished || req.dbUser?.role === 'admin');
    const visibleCourseIds = visibleCropCourses.map((c) => c.id);
    const cropVideoRows =
      visibleCourseIds.length > 0
        ? await db
            .select()
            .from(lessons)
            .where(inArray(lessons.courseId, visibleCourseIds))
            .orderBy(desc(lessons.createdAt))
        : [];

    const cropVideos = cropVideoRows
      .filter((l) => l.lessonType === 'video')
      .map((l) => {
        const unlocked = l.isFreePreview || hasCropAccess;
        return {
          id: l.id,
          chapterId: l.chapterId,
          courseId: l.courseId,
          title: l.title,
          description: l.description,
          lessonType: l.lessonType,
          videoSource: l.videoSource,
          videoRef: resolvePlayableVideoRef(l, unlocked),
          pdfId: null,
          durationMinutes: l.durationMinutes,
          isFreePreview: l.isFreePreview,
          sortOrder: l.sortOrder,
          unlocked,
        };
      });

    res.json({
      crop,
      hasAccess: hasCropAccess,
      courses: visibleCropCourses,
      videos: cropVideos,
      diseasesAndPests: cropDiseases.filter((d) => d.isPublished || req.dbUser?.role === 'admin'),
      pdfs: cropPdfs
        .filter((p) => p.isPublished || req.dbUser?.role === 'admin')
        .map((p) => ({
          id: p.id,
          cropId: p.cropId,
          category: p.category,
          title: p.title,
          description: p.description,
          isFree: p.isFree,
          unlocked: p.isFree || hasCropAccess,
          createdAt: p.createdAt,
        })),
      recommendedCalendar: recommendedCalendar.filter((e) => e.isAdminRecommended),
    });
  } catch (error) {
    console.error('Fetch crop detail failed:', error);
    res.status(500).json({ error: 'Failed to load crop details.' });
  }
});

publicRouter.get('/courses', async (_req, res) => {
  try {
    await ensureInitialCatalog();
    const rows = await db
      .select()
      .from(courses)
      .where(eq(courses.isPublished, true))
      .orderBy(desc(courses.isPopular), desc(courses.createdAt));
    res.json({ courses: rows });
  } catch (error) {
    console.error('Fetch courses failed:', error);
    res.status(500).json({ error: 'Failed to load courses.' });
  }
});

publicRouter.get('/courses/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const courseId = Number(req.params.id);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      res.status(400).json({ error: 'Invalid course ID.' });
      return;
    }
    const courseRows = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
    if (courseRows.length === 0 || (!courseRows[0].isPublished && req.dbUser?.role !== 'admin')) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const course = courseRows[0];
    const [courseChapters, courseLessons, cropRows] = await Promise.all([
      db.select().from(chapters).where(eq(chapters.courseId, courseId)).orderBy(asc(chapters.sortOrder), asc(chapters.id)),
      db.select().from(lessons).where(eq(lessons.courseId, courseId)).orderBy(asc(lessons.sortOrder), asc(lessons.id)),
      db.select().from(crops).where(eq(crops.id, course.cropId)).limit(1),
    ]);

    const hasAccess = await checkUserAccess(req.dbUser?.id, req.dbUser?.role, {
      courseId: course.id,
      cropId: course.cropId,
    });

    const sanitizedLessons = courseLessons.map((lesson) => {
      const unlocked = lesson.isFreePreview || hasAccess;
      return {
        id: lesson.id,
        chapterId: lesson.chapterId,
        courseId: lesson.courseId,
        title: lesson.title,
        description: lesson.description,
        lessonType: lesson.lessonType,
        videoSource: lesson.videoSource,
        videoRef: resolvePlayableVideoRef(lesson, unlocked),
        pdfId: unlocked ? lesson.pdfId : null,
        durationMinutes: lesson.durationMinutes,
        isFreePreview: lesson.isFreePreview,
        sortOrder: lesson.sortOrder,
        unlocked,
      };
    });

    res.json({
      course,
      crop: cropRows[0] ?? null,
      hasAccess,
      chapters: courseChapters,
      lessons: sanitizedLessons,
    });
  } catch (error) {
    console.error('Fetch course detail failed:', error);
    res.status(500).json({ error: 'Failed to load course details.' });
  }
});

publicRouter.get('/diseases', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const cropIdParam = req.query.cropId ? Number(req.query.cropId) : null;
    const rows = cropIdParam
      ? await db.select().from(diseasesAndPests).where(eq(diseasesAndPests.cropId, cropIdParam))
      : await db.select().from(diseasesAndPests).orderBy(desc(diseasesAndPests.createdAt));

    res.json({
      items: rows.filter((r) => r.isPublished || req.dbUser?.role === 'admin'),
    });
  } catch (error) {
    console.error('Fetch diseases failed:', error);
    res.status(500).json({ error: 'Failed to load disease and pest library.' });
  }
});

publicRouter.get('/pdfs', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(pdfResources)
      .where(eq(pdfResources.isPublished, true))
      .orderBy(desc(pdfResources.createdAt));

    const items = await Promise.all(
      rows.map(async (p) => {
        const unlocked =
          p.isFree ||
          (await checkUserAccess(req.dbUser?.id, req.dbUser?.role, {
            cropId: p.cropId,
          }));
        return {
          id: p.id,
          cropId: p.cropId,
          category: p.category,
          title: p.title,
          description: p.description,
          isFree: p.isFree,
          unlocked,
          createdAt: p.createdAt,
        };
      }),
    );

    res.json({ pdfs: items });
  } catch (error) {
    console.error('Fetch PDFs failed:', error);
    res.status(500).json({ error: 'Failed to load PDF library.' });
  }
});

publicRouter.get('/live-sessions', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(liveSessions)
      .orderBy(asc(liveSessions.scheduledAt));

    const items = await Promise.all(
      rows.map(async (s) => {
        const hasAccess = !s.requiresSubscription
          ? true
          : await checkUserAccess(req.dbUser?.id, req.dbUser?.role, { cropId: s.cropId });
        return {
          ...s,
          streamUrl: hasAccess ? s.streamUrl : null,
          recordingUrl: hasAccess ? s.recordingUrl : null,
          hasAccess,
        };
      }),
    );
    res.json({ sessions: items });
  } catch (error) {
    console.error('Fetch live sessions failed:', error);
    res.status(500).json({ error: 'Failed to load live sessions.' });
  }
});

publicRouter.get('/videos/:lessonId/stream', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const lessonId = Number(req.params.lessonId);
    if (!Number.isInteger(lessonId) || lessonId <= 0) {
      res.status(400).json({ error: 'Invalid lesson ID.' });
      return;
    }

    const rows = await db.select().from(lessons).where(eq(lessons.id, lessonId)).limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Video lesson not found.' });
      return;
    }
    const lesson = rows[0];
    const courseRows = await db.select().from(courses).where(eq(courses.id, lesson.courseId)).limit(1);
    const cropId = courseRows[0]?.cropId ?? null;

    const stToken = typeof req.query.st === 'string' ? req.query.st : '';
    const tokenValid = stToken ? verifyVideoStreamToken(stToken, lesson.id) : false;

    const unlocked =
      tokenValid ||
      lesson.isFreePreview ||
      (await checkUserAccess(req.dbUser?.id, req.dbUser?.role, {
        courseId: lesson.courseId,
        cropId,
      }));
    if (!unlocked) {
      res.status(403).json({ error: 'Active subscription required to watch this video.' });
      return;
    }

    if (lesson.videoSource !== 'private_upload' || !lesson.videoRef) {
      res.status(400).json({ error: 'Lesson does not use a private uploaded video file.' });
      return;
    }

    const resolved = resolveSafeFile(PRIVATE_VIDEOS_DIR, path.basename(lesson.videoRef));
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Video file not found on storage.' });
      return;
    }

    const stat = fs.statSync(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const mime =
      ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Math.max(0, parseInt(parts[0] || '0', 10));
      const end = parts[1] ? Math.min(stat.size - 1, parseInt(parts[1], 10)) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': mime,
      });
      fs.createReadStream(resolved, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(resolved).pipe(res);
  } catch (error) {
    console.error('Stream video error:', error);
    res.status(500).json({ error: 'Failed to stream video.' });
  }
});

publicRouter.get('/legal', async (_req, res) => {
  try {
    await ensureInitialCatalog();
    const rows = await db.select().from(appSettings);
    const map: Record<string, unknown> = {};
    for (const r of rows) {
      if (
        r.key !== 'admin_passcode_hash' &&
        r.key !== 'admin_credentials' &&
        r.key !== 'payment_config'
      ) {
        map[r.key] = r.valueJson;
      }
    }
    res.json({
      legal: map['legal'] ?? {},
      general: map['general'] ?? {},
    });
  } catch (error) {
    console.error('Fetch legal info failed:', error);
    res.status(500).json({ error: 'Failed to fetch legal documents.' });
  }
});
