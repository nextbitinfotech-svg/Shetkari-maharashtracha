import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface CropGuidanceStages {
  introduction: string;
  landPreparation: string;
  seedSelection: string;
  sowing: string;
  fertilizerManagement: string;
  irrigation: string;
  diseaseIdentification: string;
  pestManagement: string;
  cropProtection: string;
  harvesting: string;
  postHarvestGuidance: string;
  advancedTechniques: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('farmer'), // 'farmer' | 'admin'
  fullName: text('full_name'),
  mobileNumber: text('mobile_number'),
  mobileVerified: boolean('mobile_verified').notNull().default(false),
  state: text('state').default('Maharashtra'),
  district: text('district'),
  taluka: text('taluka'),
  village: text('village'),
  preferredLanguage: text('preferred_language').notNull().default('mr'), // 'mr' | 'hi' | 'en'
  mainCrop: text('main_crop'),
  farmingExperience: text('farming_experience'),
  landArea: text('land_area'),
  profileCompleted: boolean('profile_completed').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  deletionRequestedAt: timestamp('deletion_requested_at'),
  deletionReason: text('deletion_reason'),
  fcmToken: text('fcm_token'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const crops = pgTable('crops', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameMr: text('name_mr').notNull(),
  nameHi: text('name_hi').notNull(),
  nameEn: text('name_en').notNull(),
  descriptionMr: text('description_mr').notNull(),
  descriptionHi: text('description_hi').notNull(),
  descriptionEn: text('description_en').notNull(),
  season: text('season').notNull().default('Kharif'),
  imageUrl: text('image_url'),
  subscriptionPriceInr: integer('subscription_price_inr').notNull().default(149),
  accessDurationDays: integer('access_duration_days').notNull().default(365),
  isPublished: boolean('is_published').notNull().default(true),
  isFeatured: boolean('is_featured').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  guidanceJson: jsonb('guidance_json').$type<CropGuidanceStages>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  cropId: integer('crop_id')
    .references(() => crops.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  language: text('language').notNull().default('mr'),
  thumbnailUrl: text('thumbnail_url'),
  learningObjectives: jsonb('learning_objectives').$type<string[]>().default([]).notNull(),
  priceInr: integer('price_inr').notNull().default(500),
  accessDurationDays: integer('access_duration_days').notNull().default(365),
  isPublished: boolean('is_published').notNull().default(false),
  isPopular: boolean('is_popular').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chapters = pgTable('chapters', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pdfResources = pgTable('pdf_resources', {
  id: serial('id').primaryKey(),
  cropId: integer('crop_id').references(() => crops.id, { onDelete: 'set null' }),
  category: text('category').notNull().default('Crop guide'),
  title: text('title').notNull(),
  description: text('description'),
  fileUrl: text('file_url').notNull(),
  isFree: boolean('is_free').notNull().default(false),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const lessons = pgTable('lessons', {
  id: serial('id').primaryKey(),
  chapterId: integer('chapter_id')
    .references(() => chapters.id, { onDelete: 'cascade' })
    .notNull(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description'),
  lessonType: text('lesson_type').notNull().default('video'), // 'video' | 'article' | 'pdf'
  videoSource: text('video_source').default('youtube'), // 'youtube' | 'private_upload'
  videoRef: text('video_ref'),
  pdfId: integer('pdf_id').references(() => pdfResources.id, { onDelete: 'set null' }),
  durationMinutes: integer('duration_minutes').notNull().default(10),
  isFreePreview: boolean('is_free_preview').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const lessonProgress = pgTable('lesson_progress', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  lessonId: integer('lesson_id')
    .references(() => lessons.id, { onDelete: 'cascade' })
    .notNull(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  completed: boolean('completed').notNull().default(false),
  lastPositionSeconds: integer('last_position_seconds').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const comboPlans = pgTable('combo_plans', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  priceInr: integer('price_inr').notNull().default(999),
  accessDurationDays: integer('access_duration_days').notNull().default(365),
  includedFeatures: jsonb('included_features').$type<string[]>().default([]).notNull(),
  includeAllCrops: boolean('include_all_crops').notNull().default(true),
  includedCropIds: jsonb('included_crop_ids').$type<number[]>().default([]).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  planType: text('plan_type').notNull(), // 'crop' | 'course' | 'all_crops_combo'
  cropId: integer('crop_id').references(() => crops.id, { onDelete: 'set null' }),
  courseId: integer('course_id').references(() => courses.id, { onDelete: 'set null' }),
  comboPlanId: integer('combo_plan_id').references(() => comboPlans.id, { onDelete: 'set null' }),
  amountInr: integer('amount_inr').notNull(),
  paymentChannel: text('payment_channel').notNull(), // 'google_play_billing' | 'web_gateway' | 'manual_reference'
  transactionId: text('transaction_id').notNull(),
  receiptNumber: text('receipt_number').unique(),
  status: text('status').notNull().default('pending'), // 'pending' | 'verified' | 'failed' | 'refunded'
  notes: text('notes'),
  verifiedAt: timestamp('verified_at'),
  verifiedByUserId: integer('verified_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  planType: text('plan_type').notNull(), // 'crop' | 'course' | 'all_crops_combo'
  cropId: integer('crop_id').references(() => crops.id, { onDelete: 'set null' }),
  courseId: integer('course_id').references(() => courses.id, { onDelete: 'set null' }),
  comboPlanId: integer('combo_plan_id').references(() => comboPlans.id, { onDelete: 'set null' }),
  paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('active'), // 'active' | 'expired' | 'cancelled'
  startsAt: timestamp('starts_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const diseasesAndPests = pgTable('diseases_and_pests', {
  id: serial('id').primaryKey(),
  cropId: integer('crop_id')
    .references(() => crops.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('disease'), // 'disease' | 'pest'
  name: text('name').notNull(),
  symptoms: text('symptoms').notNull(),
  prevention: text('prevention').notNull(),
  management: text('management').notNull(),
  safetyPrecautions: text('safety_precautions').notNull(),
  waitingPeriodGuidance: text('waiting_period_guidance'),
  imageUrl: text('image_url'),
  videoRef: text('video_ref'),
  pdfId: integer('pdf_id').references(() => pdfResources.id, { onDelete: 'set null' }),
  irrigationFertilizerGuidance: text('irrigation_fertilizer_guidance'),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const liveSessions = pgTable('live_sessions', {
  id: serial('id').primaryKey(),
  cropId: integer('crop_id').references(() => crops.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  scheduledAt: timestamp('scheduled_at').notNull(),
  provider: text('provider').notNull().default('youtube_live'),
  streamUrl: text('stream_url'),
  recordingUrl: text('recording_url'),
  status: text('status').notNull().default('scheduled'), // 'scheduled' | 'live' | 'ended'
  requiresSubscription: boolean('requires_subscription').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const liveSessionQuestions = pgTable('live_session_questions', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id')
    .references(() => liveSessions.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  question: text('question').notNull(),
  answer: text('answer'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inquiries = pgTable('inquiries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  cropId: integer('crop_id').references(() => crops.id, { onDelete: 'set null' }),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  supportingDetails: text('supporting_details'),
  photoUrl: text('photo_url'),
  status: text('status').notNull().default('Pending'), // 'Pending' | 'In Review' | 'Answered' | 'Closed'
  adminReply: text('admin_reply'),
  repliedAt: timestamp('replied_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const farmExpenses = pgTable('farm_expenses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  cropId: integer('crop_id').references(() => crops.id, { onDelete: 'set null' }),
  cropNameCustom: text('crop_name_custom'),
  category: text('category').notNull(),
  amountInr: integer('amount_inr').notNull(),
  expenseDate: text('expense_date').notNull(),
  notes: text('notes'),
  receiptUrl: text('receipt_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const farmCalendarEvents = pgTable('farm_calendar_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  cropId: integer('crop_id').references(() => crops.id, { onDelete: 'set null' }),
  regionDistrict: text('region_district'),
  isAdminRecommended: boolean('is_admin_recommended').notNull().default(false),
  activityType: text('activity_type').notNull(),
  title: text('title').notNull(),
  eventDate: text('event_date').notNull(),
  notes: text('notes'),
  reminderEnabled: boolean('reminder_enabled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  type: text('type').notNull().default('crop_update'),
  targetCropId: integer('target_crop_id'),
  targetDistrict: text('target_district'),
  targetSubscriptionType: text('target_subscription_type'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userNotificationReads = pgTable('user_notification_reads', {
  id: serial('id').primaryKey(),
  notificationId: integer('notification_id')
    .references(() => notifications.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  readAt: timestamp('read_at').defaultNow().notNull(),
});

export const offersAndBanners = pgTable('offers_and_banners', {
  id: serial('id').primaryKey(),
  placement: text('placement').notNull().default('hero'), // 'hero' | 'promo_banner'
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  imageUrl: text('image_url'),
  ctaLabel: text('cta_label'),
  ctaRoute: text('cta_route'),
  validFrom: text('valid_from'),
  validUntil: text('valid_until'),
  terms: text('terms'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const testimonials = pgTable('testimonials', {
  id: serial('id').primaryKey(),
  farmerName: text('farmer_name').notNull(),
  villageDistrict: text('village_district').notNull(),
  cropName: text('crop_name').notNull(),
  quote: text('quote').notNull(),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id')
    .references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  detailsJson: jsonb('details_json').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const coursesRelations = relations(courses, ({ one, many }) => ({
  crop: one(crops, { fields: [courses.cropId], references: [crops.id] }),
  chapters: many(chapters),
  lessons: many(lessons),
}));

export const chaptersRelations = relations(chapters, ({ one, many }) => ({
  course: one(courses, { fields: [chapters.courseId], references: [courses.id] }),
  lessons: many(lessons),
}));

export const lessonsRelations = relations(lessons, ({ one }) => ({
  chapter: one(chapters, { fields: [lessons.chapterId], references: [chapters.id] }),
  course: one(courses, { fields: [lessons.courseId], references: [courses.id] }),
}));
