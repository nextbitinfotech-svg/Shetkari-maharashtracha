export type LanguageCode = 'mr' | 'hi' | 'en';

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

export interface Crop {
  id: number;
  slug: string;
  nameMr: string;
  nameHi: string;
  nameEn: string;
  descriptionMr: string;
  descriptionHi: string;
  descriptionEn: string;
  season: string;
  imageUrl: string | null;
  subscriptionPriceInr: number;
  accessDurationDays: number;
  isPublished: boolean;
  isFeatured: boolean;
  sortOrder: number;
  guidanceJson: CropGuidanceStages | null;
}

export interface Course {
  id: number;
  cropId: number;
  title: string;
  description: string;
  language: LanguageCode;
  thumbnailUrl: string | null;
  learningObjectives: string[];
  priceInr: number;
  accessDurationDays: number;
  isPublished: boolean;
  isPopular: boolean;
  totalLessons?: number;
  completedLessons?: number;
}

export interface Chapter {
  id: number;
  courseId: number;
  title: string;
  sortOrder: number;
}

export interface Lesson {
  id: number;
  chapterId: number;
  courseId: number;
  title: string;
  description: string | null;
  lessonType: 'video' | 'article' | 'pdf';
  videoSource: 'youtube' | 'private_upload' | null;
  videoRef: string | null;
  pdfId: number | null;
  durationMinutes: number;
  isFreePreview: boolean;
  sortOrder: number;
  unlocked?: boolean;
}

export interface ComboPlan {
  id: number;
  title: string;
  description: string;
  priceInr: number;
  accessDurationDays: number;
  includedFeatures: string[];
  includeAllCrops: boolean;
  includedCropIds: number[];
  isActive: boolean;
}

export interface Subscription {
  id: number;
  userId: number;
  planType: 'crop' | 'course' | 'all_crops_combo';
  cropId: number | null;
  courseId: number | null;
  comboPlanId: number | null;
  paymentId: number | null;
  status: 'active' | 'expired' | 'cancelled';
  startsAt: string;
  expiresAt: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: number;
  userId: number;
  planType: 'crop' | 'course' | 'all_crops_combo';
  cropId: number | null;
  courseId: number | null;
  comboPlanId: number | null;
  amountInr: number;
  paymentChannel: 'google_play_billing' | 'web_gateway' | 'manual_reference';
  transactionId: string;
  receiptNumber: string | null;
  status: 'pending' | 'verified' | 'failed' | 'refunded';
  notes: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface DiseasePestItem {
  id: number;
  cropId: number;
  category: 'disease' | 'pest';
  name: string;
  symptoms: string;
  prevention: string;
  management: string;
  safetyPrecautions: string;
  waitingPeriodGuidance: string | null;
  imageUrl: string | null;
  videoRef: string | null;
  pdfId: number | null;
  irrigationFertilizerGuidance: string | null;
  isPublished: boolean;
}

export interface LiveSession {
  id: number;
  cropId: number | null;
  title: string;
  description: string;
  scheduledAt: string;
  provider: string;
  streamUrl: string | null;
  recordingUrl: string | null;
  status: 'scheduled' | 'live' | 'ended';
  requiresSubscription: boolean;
  hasAccess?: boolean;
}

export interface Inquiry {
  id: number;
  userId: number;
  cropId: number | null;
  subject: string;
  description: string;
  supportingDetails: string | null;
  photoUrl: string | null;
  status: 'Pending' | 'In Review' | 'Answered' | 'Closed';
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface FarmExpense {
  id: number;
  userId: number;
  cropId: number | null;
  cropNameCustom: string | null;
  category: string;
  amountInr: number;
  expenseDate: string;
  notes: string | null;
  receiptUrl: string | null;
}

export interface FarmCalendarEvent {
  id: number;
  userId: number | null;
  cropId: number | null;
  regionDistrict: string | null;
  isAdminRecommended: boolean;
  activityType: string;
  title: string;
  eventDate: string;
  notes: string | null;
  reminderEnabled: boolean;
}

export interface PdfResource {
  id: number;
  cropId: number | null;
  category: string;
  title: string;
  description: string | null;
  isFree: boolean;
  unlocked?: boolean;
  createdAt: string;
}

export interface AppNotification {
  id: number;
  title: string;
  body: string;
  type: string;
  createdAt: string;
  isRead?: boolean;
}

export interface OfferBanner {
  id: number;
  placement: 'hero' | 'promo_banner';
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaRoute: string | null;
  validFrom: string | null;
  validUntil: string | null;
  terms: string | null;
  isActive: boolean;
}

export interface Testimonial {
  id: number;
  farmerName: string;
  villageDistrict: string;
  cropName: string;
  quote: string;
  isPublished: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  role: 'farmer' | 'admin';
  fullName: string | null;
  mobileNumber: string | null;
  mobileVerified: boolean;
  state: string | null;
  district: string | null;
  taluka: string | null;
  village: string | null;
  preferredLanguage: LanguageCode;
  mainCrop: string | null;
  farmingExperience: string | null;
  landArea: string | null;
  profileCompleted: boolean;
  isActive: boolean;
  deletionRequestedAt: string | null;
}

export interface IntegrationStatus {
  otp: { configured: boolean; provider: string | null; senderMode?: string | null };
  payments: {
    googlePlayVerificationConfigured: boolean;
    webGatewayConfigured: boolean;
    webGatewayProvider: string | null;
  };
  notifications: { fcmConfigured: boolean; inAppEnabled: boolean };
}

export type PaymentCollectionMode = 'razorpay' | 'paytm_scanner' | 'upi_direct';
export type UpiAppOption = 'gpay' | 'phonepe' | 'paytm' | 'any_upi';
export type SettlementDestinationType =
  | 'razorpay_settlement'
  | 'bank_account'
  | 'upi_id'
  | 'paytm_merchant';

export interface PublicPaymentConfig {
  activeMode: PaymentCollectionMode;
  merchantName: string;
  upiId: string | null;
  qrImageUrl: string | null;
  enabledUpiApps: UpiAppOption[];
  razorpayDisplayLabel: string;
  razorpayPaymentLink: string | null;
  instructionsMr: string | null;
}

export interface AdminPaymentConfig extends PublicPaymentConfig {
  settlementType: SettlementDestinationType;
  settlementAccountTitle: string;
  settlementBankName: string;
  settlementAccountNumber: string;
  settlementIfsc: string;
  settlementUpiId: string;
  settlementNotes: string;
}

