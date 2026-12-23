import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  Bell,
  BookOpen,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Pencil,
  Settings,
  ShieldAlert,
  Sparkles,
  Sprout,
  Trash2,
  Upload,
  Users,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import {
  AdminCropCoursePricingModule,
  AdminDiseasesModule,
  AdminInquiriesModule,
  AdminNotificationsAndOffersModule,
  AdminPaymentConfigModule,
  AdminPdfsAndCalendarModule,
  AdminSettingsAndPlayStoreModule,
} from '../components/AdminModulesPart2.tsx';
import { VideoEmbed, extractYouTubeId } from '../components/VideoEmbed.tsx';
import {
  getAdminBearerToken,
  logOut,
  setAdminBearerToken,
  signInWithGoogle,
  authFetch,
} from '../lib/firebase.ts';
import type {
  Chapter,
  ComboPlan,
  Course,
  Crop,
  DiseasePestItem,
  Inquiry,
  IntegrationStatus,
  Lesson,
  LiveSession,
  OfferBanner,
  PaymentRecord,
  PdfResource,
  Subscription,
  Testimonial,
  UserProfile,
} from '../types/platform.ts';

type AdminTab =
  | 'dashboard'
  | 'farmers'
  | 'crops'
  | 'courses'
  | 'live_sessions'
  | 'subscriptions'
  | 'payments'
  | 'inquiries'
  | 'diseases'
  | 'pdfs_calendar'
  | 'notifications_offers'
  | 'settings'
  | 'audit_logs';

interface AdminPanelProps {
  authReady: boolean;
  firebaseUid: string | null;
  userProfile: UserProfile | null;
  onUserProfileChange: (p: UserProfile | null) => void;
  onBackToFarmer: () => void;
}

interface DashboardResponse {
  kpis: {
    totalRegisteredFarmers: number;
    verifiedMobileRegistrations: number;
    activeSubscriptions: number;
    expiredSubscriptions: number;
    individualCropSubscriptions: number;
    allCropsComboSubscriptions: number;
    verifiedPaymentsCount: number;
    actualRevenueInr: number;
    pendingInquiries: number;
    upcomingLiveSessions: number;
  };
  popularCrops: Array<{ id: number; name: string; nameMr: string; activeSubscribers: number }>;
  popularCourses: Array<{ id: number; title: string; activeSubscribers: number }>;
  recentPayments: PaymentRecord[];
  integrations: IntegrationStatus;
}

export function AdminPanel({
  authReady,
  firebaseUid,
  userProfile,
  onUserProfileChange,
  onBackToFarmer,
}: AdminPanelProps) {
  const [authStatus, setAuthStatus] = useState<{
    configured: boolean;
    usernameHint: string;
    envControlled: boolean;
  } | null>(null);
  const [localAdminUser, setLocalAdminUser] = useState<UserProfile | null>(null);
  const [usernameInput, setUsernameInput] = useState('manoj');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [bootstrapStatus, setBootstrapStatus] = useState<{
    hasAdmin: boolean;
    isCurrentUserAdmin: boolean;
    hasEnvPasscode: boolean;
  } | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  const isAuthenticatedAdmin =
    Boolean(localAdminUser && getAdminBearerToken()) ||
    Boolean(firebaseUid && bootstrapStatus?.isCurrentUserAdmin);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [farmers, setFarmers] = useState<Array<UserProfile & { subscriptions: Subscription[]; payments: PaymentRecord[] }>>([]);
  const [farmerSearch, setFarmerSearch] = useState('');
  const [crops, setCrops] = useState<Crop[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [comboPlans, setComboPlans] = useState<ComboPlan[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [diseases, setDiseases] = useState<DiseasePestItem[]>([]);
  const [pdfs, setPdfs] = useState<PdfResource[]>([]);
  const [offers, setOffers] = useState<OfferBanner[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [settings, setSettings] = useState<Record<string, Record<string, unknown>>>({});
  const [auditLogs, setAuditLogs] = useState<Array<{ id: number; adminUserId: number | null; action: string; entityType: string; entityId: string | null; createdAt: string }>>([]);

  // Crop Form State (Create & Edit)
  const [editingCropId, setEditingCropId] = useState<number | null>(null);
  const [cropSlug, setCropSlug] = useState('');
  const [cropMr, setCropMr] = useState('');
  const [cropHi, setCropHi] = useState('');
  const [cropEn, setCropEn] = useState('');
  const [cropDescMr, setCropDescMr] = useState('');
  const [cropSeason, setCropSeason] = useState('Kharif');
  const [cropPrice, setCropPrice] = useState('99');
  const [cropDays, setCropDays] = useState('365');
  const [cropSortOrder, setCropSortOrder] = useState('');
  const [cropPublished, setCropPublished] = useState(true);
  const [cropFeatured, setCropFeatured] = useState(true);
  const [cropExistingImageUrl, setCropExistingImageUrl] = useState<string | null>(null);
  const [cropImageFile, setCropImageFile] = useState<File | null>(null);
  const [cropNotice, setCropNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cropSaving, setCropSaving] = useState(false);
  const [confirmDeleteCropId, setConfirmDeleteCropId] = useState<number | null>(null);

  // Course & Chapter Form State (Create & Edit)
  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [courseCropId, setCourseCropId] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDesc, setCourseDesc] = useState('');
  const [coursePrice, setCoursePrice] = useState('99');
  const [courseDays, setCourseDays] = useState('365');
  const [coursePublished, setCoursePublished] = useState(true);

  const [editingChapterId, setEditingChapterId] = useState<number | null>(null);
  const [chapterCourseId, setChapterCourseId] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');

  // Crop-Scoped Video Lesson Form State (Create, Edit, File Upload, YouTube Auto-Fill)
  const [editingLessonId, setEditingLessonId] = useState<number | null>(null);
  const [videoCropId, setVideoCropId] = useState('');
  const [videoCourseId, setVideoCourseId] = useState('');
  const [lessonChapterId, setLessonChapterId] = useState('');
  const [videoSource, setVideoSource] = useState<'youtube' | 'private_upload'>('youtube');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDescription, setLessonDescription] = useState('');
  const [lessonVideoRef, setLessonVideoRef] = useState('');
  const [lessonThumbnailUrl, setLessonThumbnailUrl] = useState('');
  const [lessonDuration, setLessonDuration] = useState('12');
  const [lessonFree, setLessonFree] = useState(false);
  const [notifyFarmers, setNotifyFarmers] = useState(true);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadedVideoLabel, setUploadedVideoLabel] = useState<string | null>(null);
  const [videoStatusMsg, setVideoStatusMsg] = useState<string | null>(null);
  const [videoErrorMsg, setVideoErrorMsg] = useState<string | null>(null);
  const [cropContentFilter, setCropContentFilter] = useState<string>('all');

  // Live Session Form State (Create & Edit)
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [sessCropId, setSessCropId] = useState('');
  const [sessTitle, setSessTitle] = useState('');
  const [sessDesc, setSessDesc] = useState('');
  const [sessAt, setSessAt] = useState('');
  const [sessProvider, setSessProvider] = useState('youtube_live');
  const [sessUrl, setSessUrl] = useState('');
  const [sessRecordingUrl, setSessRecordingUrl] = useState('');
  const [sessStatus, setSessStatus] = useState<'scheduled' | 'live' | 'ended'>('scheduled');

  // Subscription / Combo Plans & Manual Subscription Grant State
  const [editingComboId, setEditingComboId] = useState<number | null>(null);
  const [comboTitle, setComboTitle] = useState('');
  const [comboDesc, setComboDesc] = useState('');
  const [comboPrice, setComboPrice] = useState('800');
  const [comboDays, setComboDays] = useState('365');
  const [comboFeaturesText, setComboFeaturesText] = useState('');
  const [comboIncludeAllCrops, setComboIncludeAllCrops] = useState(true);
  const [comboCropIds, setComboCropIds] = useState<number[]>([]);
  const [comboActive, setComboActive] = useState(true);
  const [comboMsg, setComboMsg] = useState<string | null>(null);

  const [grantUserId, setGrantUserId] = useState('');
  const [grantPlanType, setGrantPlanType] = useState<'crop' | 'course' | 'all_crops_combo'>('crop');
  const [grantCropId, setGrantCropId] = useState('');
  const [grantCourseId, setGrantCourseId] = useState('');
  const [grantComboPlanId, setGrantComboPlanId] = useState('');
  const [grantDays, setGrantDays] = useState('365');
  const [grantMsg, setGrantMsg] = useState<string | null>(null);

  // Farmer Subscription Inline Edit State
  const [editingSubId, setEditingSubId] = useState<number | null>(null);
  const [editSubPlanType, setEditSubPlanType] = useState<'crop' | 'course' | 'all_crops_combo'>('crop');
  const [editSubCropId, setEditSubCropId] = useState('');
  const [editSubCourseId, setEditSubCourseId] = useState('');
  const [editSubComboId, setEditSubComboId] = useState('');
  const [editSubStatus, setEditSubStatus] = useState<'active' | 'expired' | 'cancelled'>('active');
  const [editSubExpiresAt, setEditSubExpiresAt] = useState('');

  // Launch Offer Control State (ON/OFF, editable limit, offer price & combo price)
  const [offerEnabled, setOfferEnabled] = useState(true);
  const [offerLimit, setOfferLimit] = useState('100');
  const [offerPriceInr, setOfferPriceInr] = useState('99');
  const [offerComboPriceInr, setOfferComboPriceInr] = useState('800');
  const [offerClaimed, setOfferClaimed] = useState(0);
  const [offerSyncCatalog, setOfferSyncCatalog] = useState(true);
  const [offerSaving, setOfferSaving] = useState(false);
  const [offerMsg, setOfferMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/admin/auth/status');
      if (resp.ok) {
        const data = (await resp.json()) as {
          configured: boolean;
          usernameHint: string;
          envControlled: boolean;
        };
        setAuthStatus(data);
        if (data.usernameHint) {
          setUsernameInput(data.usernameHint);
        }
      }
    } catch {
      // Ignore network hiccup
    }
  }, []);

  const checkBootstrap = useCallback(async () => {
    if (!firebaseUid) return;
    const resp = await authFetch('/api/admin/bootstrap-status');
    if (resp.ok) {
      const data = await resp.json();
      setBootstrapStatus(data);
    }
  }, [firebaseUid]);

  const loadAllAdminData = useCallback(async () => {
    if (!isAuthenticatedAdmin) return;
    setLoading(true);
    try {
      const [
        dashR,
        farmR,
        cropR,
        courseR,
        liveR,
        subR,
        payR,
        inqR,
        disR,
        pdfR,
        offR,
        setR,
        logR,
        launchR,
      ] = await Promise.all([
        authFetch('/api/admin/dashboard'),
        authFetch('/api/admin/farmers'),
        authFetch('/api/admin/crops'),
        authFetch('/api/admin/courses'),
        authFetch('/api/admin/live-sessions'),
        authFetch('/api/admin/subscriptions'),
        authFetch('/api/admin/payments'),
        authFetch('/api/admin/inquiries'),
        authFetch('/api/admin/diseases'),
        authFetch('/api/admin/pdfs'),
        authFetch('/api/admin/offers'),
        authFetch('/api/admin/settings'),
        authFetch('/api/admin/audit-logs'),
        authFetch('/api/admin/launch-offer'),
      ]);

      if (dashR.ok) setDashboard(await dashR.json());
      if (farmR.ok) {
        const fList = (await farmR.json()).farmers ?? [];
        setFarmers(fList);
        const firstFarmer = fList.find((u: UserProfile) => u.role === 'farmer') ?? fList[0];
        if (firstFarmer) {
          setGrantUserId((prev) => prev || String(firstFarmer.id));
        }
      }
      if (cropR.ok) {
        const d = await cropR.json();
        setCrops(d.crops ?? []);
        if (d.crops?.[0]) {
          const firstId = String(d.crops[0].id);
          setCourseCropId((prev) => prev || firstId);
          setVideoCropId((prev) => prev || firstId);
          setGrantCropId((prev) => prev || firstId);
        }
      }
      if (courseR.ok) {
        const d = await courseR.json();
        setCourses(d.courses ?? []);
        setChapters(d.chapters ?? []);
        setLessons(d.lessons ?? []);
        if (d.courses?.[0]) {
          setGrantCourseId((prev) => prev || String(d.courses[0].id));
        }
      }
      if (liveR.ok) setLiveSessions((await liveR.json()).sessions ?? []);
      if (subR.ok) {
        const d = await subR.json();
        setSubscriptions(d.subscriptions ?? []);
        setComboPlans(d.comboPlans ?? []);
        if (d.comboPlans?.[0]) {
          setGrantComboPlanId((prev) => prev || String(d.comboPlans[0].id));
        }
      }
      if (payR.ok) setPayments((await payR.json()).payments ?? []);
      if (inqR.ok) setInquiries((await inqR.json()).inquiries ?? []);
      if (disR.ok) setDiseases((await disR.json()).items ?? []);
      if (pdfR.ok) setPdfs((await pdfR.json()).pdfs ?? []);
      if (offR.ok) {
        const d = await offR.json();
        setOffers(d.offers ?? []);
        setTestimonials(d.testimonials ?? []);
      }
      if (setR.ok) setSettings((await setR.json()).settings ?? {});
      if (logR.ok) setAuditLogs((await logR.json()).logs ?? []);
      if (launchR.ok) {
        const d = await launchR.json();
        if (d.config) {
          setOfferEnabled(d.config.enabled !== false);
          setOfferLimit(String(d.config.limit ?? 100));
          setOfferPriceInr(String(d.config.priceInr ?? 99));
          setOfferComboPriceInr(String(d.config.comboPriceInr ?? 800));
        }
        setOfferClaimed(Number(d.claimed ?? 0));
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticatedAdmin]);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (authReady && firebaseUid) {
      checkBootstrap();
    }
  }, [authReady, firebaseUid, checkBootstrap]);

  useEffect(() => {
    if (isAuthenticatedAdmin) {
      loadAllAdminData();
    }
  }, [isAuthenticatedAdmin, loadAllAdminData]);

  async function handleUsernamePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setClaimError(null);

    if (authStatus && !authStatus.configured) {
      if (passwordInput.length < 8) {
        setClaimError('Password must be at least 8 characters long.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setClaimError('Passwords do not match.');
        return;
      }
    }

    setSubmittingAuth(true);
    try {
      const endpoint =
        authStatus && !authStatus.configured ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setClaimError(data.error ?? 'Invalid admin credentials.');
        return;
      }
      setAdminBearerToken(data.token);
      setLocalAdminUser(data.user);
      setPasswordInput('');
      setConfirmPasswordInput('');
      await fetchAuthStatus();
    } catch {
      setClaimError('Unable to reach server. Please try again.');
    } finally {
      setSubmittingAuth(false);
    }
  }

  async function handleAdminSignOut() {
    setAdminBearerToken(null);
    setLocalAdminUser(null);
    setDashboard(null);
    if (firebaseUid) {
      await logOut();
    }
  }

  async function handleClaimAdmin(e: FormEvent) {
    e.preventDefault();
    setClaimError(null);
    setClaiming(true);
    try {
      const resp = await authFetch('/api/admin/claim', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setClaimError(data.error ?? 'Unable to verify Admin access.');
        return;
      }
      onUserProfileChange(data.user);
      setPasscodeInput('');
      await checkBootstrap();
    } finally {
      setClaiming(false);
    }
  }

  function resetCropForm() {
    setEditingCropId(null);
    setCropSlug('');
    setCropMr('');
    setCropHi('');
    setCropEn('');
    setCropDescMr('');
    setCropSeason('Kharif');
    setCropPrice('99');
    setCropDays('365');
    setCropSortOrder('');
    setCropPublished(true);
    setCropFeatured(true);
    setCropExistingImageUrl(null);
    setCropImageFile(null);
  }

  function startEditCrop(c: Crop) {
    setCropNotice(null);
    setEditingCropId(c.id);
    setCropSlug(c.slug);
    setCropMr(c.nameMr);
    setCropHi(c.nameHi);
    setCropEn(c.nameEn);
    setCropDescMr(c.descriptionMr);
    setCropSeason(c.season);
    setCropPrice(String(c.subscriptionPriceInr));
    setCropDays(String(c.accessDurationDays));
    setCropSortOrder(String(c.sortOrder ?? 1));
    setCropPublished(c.isPublished);
    setCropFeatured(c.isFeatured);
    setCropExistingImageUrl(c.imageUrl);
    setCropImageFile(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSaveCrop(e: FormEvent) {
    e.preventDefault();
    setCropNotice(null);
    setCropSaving(true);
    try {
      let imageUrl: string | null = cropExistingImageUrl;
      if (cropImageFile) {
        const form = new FormData();
        form.append('image', cropImageFile);
        const up = await authFetch('/api/admin/upload-image', { method: 'POST', body: form });
        if (!up.ok) {
          const err = await up.json().catch(() => ({}));
          setCropNotice({ type: 'err', text: err.error ?? 'Image upload failed.' });
          return;
        }
        imageUrl = (await up.json()).url;
      }
      const existing = editingCropId ? crops.find((x) => x.id === editingCropId) : null;
      const normalizedSlug = cropSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const resp = await authFetch(
        editingCropId ? `/api/admin/crops/${editingCropId}` : '/api/admin/crops',
        {
          method: editingCropId ? 'PUT' : 'POST',
          body: JSON.stringify({
            slug: normalizedSlug,
            nameMr: cropMr.trim(),
            nameHi: cropHi.trim() || cropMr.trim(),
            nameEn: cropEn.trim(),
            descriptionMr: cropDescMr.trim(),
            descriptionHi: existing?.descriptionHi || cropDescMr.trim(),
            descriptionEn: existing?.descriptionEn || cropDescMr.trim(),
            season: cropSeason,
            imageUrl,
            subscriptionPriceInr: Number(cropPrice),
            accessDurationDays: Number(cropDays),
            isPublished: cropPublished,
            isFeatured: cropFeatured,
            sortOrder:
              cropSortOrder.trim() !== '' && Number.isFinite(Number(cropSortOrder))
                ? Number(cropSortOrder)
                : existing?.sortOrder ?? (crops.reduce((m, r) => Math.max(m, r.sortOrder ?? 0), 0) + 1),
            ...(existing?.guidanceJson ? { guidanceJson: existing.guidanceJson } : {}),
          }),
        },
      );
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        setCropNotice({ type: 'err', text: err.error ?? 'Failed to save crop.' });
        return;
      }
      setCropNotice({
        type: 'ok',
        text: editingCropId ? 'पीक माहिती यशस्वीरीत्या अपडेट झाली!' : 'नवीन पीक सिक्वेन्समध्ये जोडले!',
      });
      resetCropForm();
      await loadAllAdminData();
    } catch {
      setCropNotice({ type: 'err', text: 'Network error while saving crop.' });
    } finally {
      setCropSaving(false);
    }
  }

  async function moveCrop(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= crops.length) return;
    const reordered = [...crops];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setCrops(reordered.map((c, idx) => ({ ...c, sortOrder: idx + 1 })));
    const resp = await authFetch('/api/admin/crops/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds: reordered.map((c) => c.id) }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data.crops) setCrops(data.crops);
      setCropNotice({ type: 'ok', text: 'पिकांचा क्रम (Sequence) अपडेट झाला!' });
    } else {
      await loadAllAdminData();
    }
  }

  async function handleDeleteCrop(id: number) {
    setCropNotice(null);
    const resp = await authFetch(`/api/admin/crops/${id}`, { method: 'DELETE' });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      setCropNotice({ type: 'err', text: err.error ?? 'Failed to delete crop.' });
      return;
    }
    if (editingCropId === id) {
      resetCropForm();
    }
    setConfirmDeleteCropId(null);
    setCropNotice({ type: 'ok', text: 'पीक यशस्वीरीत्या काढून टाकले!' });
    await loadAllAdminData();
  }

  function resetCourseForm() {
    setEditingCourseId(null);
    setCourseTitle('');
    setCourseDesc('');
    setCoursePrice('99');
    setCourseDays('365');
    setCoursePublished(true);
  }

  async function handleSaveLaunchOffer(overrideEnabled?: boolean) {
    setOfferSaving(true);
    setOfferMsg(null);
    const nextEnabled = typeof overrideEnabled === 'boolean' ? overrideEnabled : offerEnabled;
    try {
      const resp = await authFetch('/api/admin/launch-offer', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: nextEnabled,
          limit: Number(offerLimit),
          priceInr: Number(offerPriceInr),
          comboPriceInr: Number(offerComboPriceInr),
          syncCatalogPrices: offerSyncCatalog,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setOfferMsg({ type: 'err', text: data.error || 'Failed to save offer settings.' });
        return;
      }
      setOfferEnabled(data.config.enabled);
      setOfferLimit(String(data.config.limit));
      setOfferPriceInr(String(data.config.priceInr));
      setOfferComboPriceInr(String(data.config.comboPriceInr));
      setOfferClaimed(Number(data.claimed ?? 0));
      setOfferMsg({
        type: 'ok',
        text: data.config.enabled
          ? `ऑफर सुरू आहे · ₹${data.config.priceInr} (कॉम्बो ₹${data.config.comboPriceInr}) · मर्यादा ${data.config.limit}`
          : 'ऑफर बंद केली आहे (शेतकरी ॲपवरून लपवली आहे).',
      });
      await loadAllAdminData();
    } catch {
      setOfferMsg({ type: 'err', text: 'Network error while saving offer settings.' });
    } finally {
      setOfferSaving(false);
    }
  }

  function startEditCourse(c: Course) {
    setEditingCourseId(c.id);
    setCourseCropId(String(c.cropId));
    setCourseTitle(c.title);
    setCourseDesc(c.description);
    setCoursePrice(String(c.priceInr));
    setCourseDays(String(c.accessDurationDays));
    setCoursePublished(c.isPublished);
  }

  async function handleSaveCourse(e: FormEvent) {
    e.preventDefault();
    const existing = editingCourseId ? courses.find((x) => x.id === editingCourseId) : null;
    const resp = await authFetch(
      editingCourseId ? `/api/admin/courses/${editingCourseId}` : '/api/admin/courses',
      {
        method: editingCourseId ? 'PUT' : 'POST',
        body: JSON.stringify({
          cropId: Number(courseCropId || crops[0]?.id),
          title: courseTitle,
          description: courseDesc,
          language: existing?.language ?? 'mr',
          thumbnailUrl: existing?.thumbnailUrl ?? null,
          priceInr: Number(coursePrice),
          accessDurationDays: Number(courseDays),
          isPublished: coursePublished,
          isPopular: existing?.isPopular ?? true,
        }),
      },
    );
    if (resp.ok) {
      resetCourseForm();
      await loadAllAdminData();
    }
  }

  function resetChapterForm() {
    setEditingChapterId(null);
    setChapterTitle('');
  }

  function startEditChapter(ch: Chapter) {
    setEditingChapterId(ch.id);
    setChapterCourseId(String(ch.courseId));
    setChapterTitle(ch.title);
  }

  async function handleSaveChapter(e: FormEvent) {
    e.preventDefault();
    const resp = await authFetch(
      editingChapterId ? `/api/admin/chapters/${editingChapterId}` : '/api/admin/chapters',
      {
        method: editingChapterId ? 'PUT' : 'POST',
        body: JSON.stringify({
          courseId: Number(chapterCourseId || courses[0]?.id),
          title: chapterTitle,
          sortOrder: chapters.length + 1,
        }),
      },
    );
    if (resp.ok) {
      resetChapterForm();
      await loadAllAdminData();
    }
  }

  function resetLessonForm() {
    setEditingLessonId(null);
    setLessonTitle('');
    setLessonDescription('');
    setLessonVideoRef('');
    setLessonThumbnailUrl('');
    setLessonDuration('12');
    setLessonFree(false);
    setNotifyFarmers(true);
    setUploadedVideoLabel(null);
    setVideoErrorMsg(null);
  }

  function startEditLesson(l: Lesson) {
    const course = courses.find((c) => c.id === l.courseId);
    setEditingLessonId(l.id);
    if (course) setVideoCropId(String(course.cropId));
    setVideoCourseId(String(l.courseId));
    setLessonChapterId(String(l.chapterId));
    setVideoSource(l.videoSource === 'private_upload' ? 'private_upload' : 'youtube');
    setLessonTitle(l.title);
    setLessonDescription(l.description ?? '');
    setLessonVideoRef(l.videoRef ?? '');
    setLessonThumbnailUrl('');
    setLessonDuration(String(l.durationMinutes));
    setLessonFree(l.isFreePreview);
    setUploadedVideoLabel(l.videoSource === 'private_upload' ? l.videoRef : null);
    setVideoStatusMsg(null);
    setVideoErrorMsg(null);
  }

  async function autoFillYouTubeMetadata(rawUrl: string) {
    const clean = rawUrl.trim();
    if (!clean) return;
    setFetchingMeta(true);
    setVideoErrorMsg(null);
    try {
      const resp = await authFetch('/api/admin/video-metadata', {
        method: 'POST',
        body: JSON.stringify({ url: clean }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setVideoErrorMsg(data.error ?? 'Could not fetch YouTube details.');
        return;
      }
      if (data.thumbnailUrl) setLessonThumbnailUrl(data.thumbnailUrl);
      if (data.title && !lessonTitle.trim()) {
        setLessonTitle(data.title);
      }
      if (data.suggestedCropId && !editingLessonId) {
        setVideoCropId(String(data.suggestedCropId));
        setVideoCourseId('');
        setLessonChapterId('');
      }
      setVideoStatusMsg(
        data.suggestedCropId
          ? 'YouTube माहिती व संबंधित पीक ऑटो-फिल झाले!'
          : 'YouTube व्हिडिओ प्रीव्ह्यू आणि माहिती लोड झाली.',
      );
    } catch {
      setVideoErrorMsg('YouTube metadata fetch failed.');
    } finally {
      setFetchingMeta(false);
    }
  }

  async function handleVideoFileUpload(file: File | null) {
    if (!file) return;
    setUploadingVideo(true);
    setVideoErrorMsg(null);
    setVideoStatusMsg(null);
    try {
      const form = new FormData();
      form.append('video', file);
      const resp = await authFetch('/api/admin/upload-video', { method: 'POST', body: form });
      const data = await resp.json();
      if (!resp.ok) {
        setVideoErrorMsg(data.error ?? 'Video upload failed.');
        return;
      }
      setVideoSource('private_upload');
      setLessonVideoRef(data.filename);
      setUploadedVideoLabel(data.originalName ?? data.filename);
      setVideoStatusMsg(`व्हिडिओ फाईल अपलोड झाली: ${data.originalName ?? data.filename}`);
    } catch {
      setVideoErrorMsg('Video upload failed.');
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleSaveLesson(e: FormEvent) {
    e.preventDefault();
    setVideoErrorMsg(null);
    setVideoStatusMsg(null);
    if (!lessonVideoRef.trim()) {
      setVideoErrorMsg(
        videoSource === 'youtube'
          ? 'कृपया YouTube लिंक किंवा Video ID टाका.'
          : 'कृपया व्हिडिओ फाईल निवडा आणि अपलोड होऊ द्या.',
      );
      return;
    }

    if (editingLessonId) {
      const resp = await authFetch(`/api/admin/lessons/${editingLessonId}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: lessonTitle.trim(),
          description: lessonDescription.trim() || null,
          videoSource,
          videoRef: lessonVideoRef.trim(),
          durationMinutes: Number(lessonDuration) || 10,
          isFreePreview: lessonFree,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setVideoErrorMsg(data.error ?? 'Failed to update video.');
        return;
      }
      resetLessonForm();
      setVideoStatusMsg('व्हिडिओ माहिती अपडेट झाली.');
      await loadAllAdminData();
      return;
    }

    const resp = await authFetch('/api/admin/lessons', {
      method: 'POST',
      body: JSON.stringify({
        cropId: Number(videoCropId || crops[0]?.id),
        courseId: videoCourseId ? Number(videoCourseId) : null,
        chapterId: lessonChapterId ? Number(lessonChapterId) : null,
        title: lessonTitle.trim(),
        description: lessonDescription.trim() || null,
        lessonType: 'video',
        videoSource,
        videoRef: lessonVideoRef.trim(),
        thumbnailUrl: lessonThumbnailUrl || null,
        durationMinutes: Number(lessonDuration) || 10,
        isFreePreview: lessonFree,
        notifyFarmers,
        sortOrder: lessons.length + 1,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setVideoErrorMsg(data.error ?? 'Failed to publish video.');
      return;
    }
    resetLessonForm();
    setVideoStatusMsg('नवीन व्हिडिओ त्या पिकात सेव्ह झाला आणि फार्मर्सना नोटिफिकेशन पाठवले!');
    await loadAllAdminData();
  }

  async function handleVerifyPayment(id: number, status: 'verified' | 'failed' | 'refunded') {
    await authFetch(`/api/admin/payments/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadAllAdminData();
  }

  async function handleDownloadPaymentsCsv() {
    const resp = await authFetch('/api/admin/reports/payments.csv');
    if (!resp.ok) return;
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'payments-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // Separate Admin Login / Verification Screen
  if (!authReady && !localAdminUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-slate-600">
        Loading Admin Panel...
      </div>
    );
  }

  if (!isAuthenticatedAdmin) {
    const isInitialSetup = authStatus !== null && !authStatus.configured;
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#061c10] via-[#0b3b22] to-[#04120a] p-4">
        <div className="w-full max-w-md rounded-3xl border border-amber-400/25 bg-[#082415]/95 p-7 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-md">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#134e2e] to-[#061c10] text-amber-300 ring-2 ring-amber-400/80 shadow-md">
              <Sprout className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold tracking-tight text-white">
                {isInitialSetup ? 'Set Up Admin Password' : 'शेतकरी महाराष्ट्राचा — ॲडमिन'}
              </h1>
              <p className="text-xs font-medium text-amber-300/90">Admin Panel · Executive Portal</p>
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-300">
            {isInitialSetup
              ? `Create an accurate, strong Admin password for username "${usernameInput || 'manoj'}" to protect your Admin Panel.`
              : 'Sign in with your Admin username and password to manage crops, courses, subscriptions, payments, and farmer inquiries.'}
          </p>

          {claimError && (
            <div className="mt-4 rounded-xl bg-red-950/70 p-3 text-xs text-red-200">{claimError}</div>
          )}

          <form onSubmit={handleUsernamePasswordSubmit} className="mt-5 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Admin Username</label>
              <input
                required
                minLength={3}
                autoComplete="username"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                readOnly={Boolean(authStatus?.envControlled)}
                placeholder="manoj"
                className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {isInitialSetup ? 'Create Password (min 8 chars)' : 'Password'}
              </label>
              <div className="relative">
                <input
                  required
                  minLength={isInitialSetup ? 8 : 1}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isInitialSetup ? 'new-password' : 'current-password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter Admin password"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isInitialSetup && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Confirm Password
                </label>
                <input
                  required
                  minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter Admin password"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submittingAuth || authStatus === null}
              className="btn-3d-gold min-h-[46px] w-full rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-[#071f12] hover:bg-amber-300 disabled:opacity-60"
            >
              {submittingAuth
                ? 'Please wait...'
                : isInitialSetup
                  ? `Save Password & Open Admin (${usernameInput || 'manoj'})`
                  : 'लॉगिन करा'}
            </button>
          </form>

          {firebaseUid && !bootstrapStatus?.isCurrentUserAdmin && (
            <form onSubmit={handleClaimAdmin} className="mt-5 space-y-2.5 border-t border-slate-800 pt-4">
              <p className="text-xs text-slate-400">
                Google account <strong>{userProfile?.email}</strong> passcode verification:
              </p>
              <div className="flex gap-2">
                <input
                  required
                  minLength={6}
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Admin Passcode"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={claiming}
                  className="rounded-xl bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-600"
                >
                  {claiming ? '...' : 'Verify'}
                </button>
              </div>
            </form>
          )}

          {!firebaseUid && (
            <div className="mt-4 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={async () => {
                  setClaimError(null);
                  const result = await signInWithGoogle();
                  if (!result.ok) {
                    setClaimError(result.message);
                  }
                }}
                className="w-full rounded-xl border border-slate-700 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Or Sign In with Google Admin Account
              </button>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4 text-xs">
            <button
              type="button"
              onClick={onBackToFarmer}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Farmer App
            </button>
            <a
              href="/admin"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
            >
              Open in New Tab <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'farmers', label: 'Farmers / Users', icon: Users },
    { id: 'crops', label: 'Crops (50+)', icon: Sprout },
    { id: 'courses', label: 'Courses & Videos', icon: BookOpen },
    { id: 'live_sessions', label: 'Live Sessions', icon: Video },
    { id: 'subscriptions', label: 'Subscriptions & Combo', icon: Award },
    { id: 'payments', label: 'Payments & Reports', icon: CreditCard },
    { id: 'inquiries', label: 'Farmer Inquiries', icon: MessageSquare },
    { id: 'diseases', label: 'Disease & Pest Library', icon: ShieldAlert },
    { id: 'pdfs_calendar', label: 'PDFs & Calendar', icon: FileText },
    { id: 'notifications_offers', label: 'Notifications & Offers', icon: Bell },
    { id: 'settings', label: 'Settings & Play Store', icon: Settings },
    { id: 'audit_logs', label: 'Admin Activity Logs', icon: Activity },
  ];

  const filteredFarmers = farmers.filter((f) => {
    const q = farmerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (f.fullName ?? '').toLowerCase().includes(q) ||
      f.email.toLowerCase().includes(q) ||
      (f.mobileNumber ?? '').includes(q) ||
      (f.district ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex min-h-screen bg-[#F4F6F1] text-[#112018]">
      {/* Executive Deep Krishi Green Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-[#0B3B22] bg-gradient-to-b from-[#071f12] via-[#0a2d1a] to-[#05160c] text-emerald-50 shadow-xl transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-[#071f12] shadow-sm">
              <Sprout className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block font-display text-sm font-extrabold text-white">शेतकरी Admin</span>
              <span className="block text-[10px] font-semibold text-amber-300/90">महाराष्ट्राचा</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="text-emerald-200 hover:text-white lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-all duration-150 ${
                  tab === item.id
                    ? 'bg-amber-400 text-[#071f12] shadow-sm'
                    : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#DCE3D6] bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-[#0B3B22] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-sm font-extrabold text-[#0B3B22]">
              {navItems.find((n) => n.id === tab)?.label}
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onBackToFarmer}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3D6] bg-[#F4F6F1] px-3 py-1.5 text-xs font-bold text-[#0B3B22] hover:bg-emerald-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Farmer App
            </button>
            <span className="hidden text-xs font-medium text-slate-500 sm:inline">
              {localAdminUser ? `Admin: ${authStatus?.usernameHint || 'manoj'}` : userProfile?.email}
            </span>
            <button
              type="button"
              onClick={handleAdminSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3B22] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#061c10]"
            >
              <LogOut className="h-3.5 w-3.5 text-amber-300" /> Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {loading && !dashboard ? (
            <div className="rounded-2xl border border-[#DCE3D6] bg-white p-10 text-center text-sm text-slate-500">
              Loading database metrics...
            </div>
          ) : (
            <>
              {/* 1. Dashboard (strictly real DB values) */}
              {tab === 'dashboard' && dashboard && (
                <div className="space-y-6">
                  {/* Launch Offer Live Control Card (ON/OFF, Limit, Offer & Combo Price) */}
                  <div className="surface-3d-dark rounded-2xl p-5 text-white shadow-lg">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl icon-3d-gold text-[#071f12]">
                            <Sparkles className="h-4 w-4" />
                          </span>
                          <h2 className="text-base font-extrabold tracking-tight text-white">
                            Launch Offer Control · ₹{offerPriceInr || 99}
                          </h2>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              offerEnabled
                                ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/40'
                                : 'bg-rose-400/20 text-rose-200 ring-1 ring-rose-300/40'
                            }`}
                          >
                            {offerEnabled ? 'ऑफर सुरू (ON)' : 'ऑफर बंद (OFF)'}
                          </span>
                        </div>
                        <p className="text-xs text-emerald-100/85">
                          Claimed:{' '}
                          <span className="font-mono-num font-bold text-amber-300">
                            {offerClaimed} / {Math.max(1, Number(offerLimit) || 100)}
                          </span>{' '}
                          · Remaining:{' '}
                          <span className="font-mono-num font-bold text-white">
                            {Math.max(0, (Math.max(1, Number(offerLimit) || 100)) - offerClaimed)}
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={offerSaving}
                        onClick={() => handleSaveLaunchOffer(!offerEnabled)}
                        className={`min-h-[42px] shrink-0 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors disabled:opacity-60 ${
                          offerEnabled
                            ? 'border border-rose-300/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                            : 'btn-3d-gold text-[#071f12]'
                        }`}
                      >
                        {offerEnabled ? 'ऑफर बंद करा (Turn OFF)' : 'ऑफर सुरू करा (Turn ON)'}
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-emerald-100/90">
                          शेतकरी मर्यादा (Offer Limit)
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          value={offerLimit}
                          onChange={(e) => setOfferLimit(e.target.value)}
                          className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 font-mono-num text-sm font-bold text-white placeholder-emerald-200/50 focus:border-amber-300 focus:outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-emerald-100/90">
                          पीक / कोर्स किंमत (₹)
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          value={offerPriceInr}
                          onChange={(e) => setOfferPriceInr(e.target.value)}
                          className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 font-mono-num text-sm font-bold text-amber-300 placeholder-emerald-200/50 focus:border-amber-300 focus:outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-emerald-100/90">
                          कॉम्बो किंमत (₹)
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          value={offerComboPriceInr}
                          onChange={(e) => setOfferComboPriceInr(e.target.value)}
                          className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 font-mono-num text-sm font-bold text-white placeholder-emerald-200/50 focus:border-amber-300 focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-emerald-100">
                        <input
                          type="checkbox"
                          checked={offerSyncCatalog}
                          onChange={(e) => setOfferSyncCatalog(e.target.checked)}
                          className="h-4 w-4 rounded accent-amber-400"
                        />
                        <span>सर्व पिके व कोर्सेसची किंमत अपडेट करा (Sync all crops & courses)</span>
                      </label>
                      <button
                        type="button"
                        disabled={offerSaving}
                        onClick={() => handleSaveLaunchOffer()}
                        className="btn-3d-gold min-h-[42px] shrink-0 rounded-xl px-5 py-2 text-xs font-extrabold text-[#071f12] disabled:opacity-60"
                      >
                        {offerSaving ? 'सेव्ह होत आहे...' : 'Save Offer Settings'}
                      </button>
                    </div>

                    {offerMsg && (
                      <p
                        className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${
                          offerMsg.type === 'ok'
                            ? 'bg-emerald-400/20 text-emerald-100'
                            : 'bg-rose-500/25 text-rose-100'
                        }`}
                      >
                        {offerMsg.text}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                    {[
                      { label: 'Total Farmers', val: dashboard.kpis.totalRegisteredFarmers },
                      { label: 'Verified Mobiles', val: dashboard.kpis.verifiedMobileRegistrations },
                      { label: 'Active Subscriptions', val: dashboard.kpis.activeSubscriptions },
                      { label: 'Expired Subscriptions', val: dashboard.kpis.expiredSubscriptions },
                      { label: 'Actual Revenue', val: `₹${dashboard.kpis.actualRevenueInr}` },
                      { label: 'Crop Subscriptions', val: dashboard.kpis.individualCropSubscriptions },
                      { label: 'Combo Subscriptions', val: dashboard.kpis.allCropsComboSubscriptions },
                      { label: 'Verified Payments', val: dashboard.kpis.verifiedPaymentsCount },
                      { label: 'Pending Inquiries', val: dashboard.kpis.pendingInquiries },
                      { label: 'Upcoming Live', val: dashboard.kpis.upcomingLiveSessions },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className="rounded-2xl border border-[#DCE3D6] bg-white p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                        <p className="font-price mt-1 text-2xl font-extrabold text-[#0B3B22]">
                          {kpi.val}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="surface-3d rounded-2xl p-5">
                      <h2 className="mb-3 text-sm font-bold text-slate-900">
                        Active Subscribers by Crop (Actual DB)
                      </h2>
                      <div className="space-y-2.5">
                        {dashboard.popularCrops.map((c) => {
                          const max = Math.max(
                            1,
                            ...dashboard.popularCrops.map((x) => x.activeSubscribers),
                          );
                          const pct = Math.round((c.activeSubscribers / max) * 100);
                          return (
                            <div key={c.id} className="text-xs">
                              <div className="flex justify-between">
                                <span className="font-medium text-slate-800">
                                  {c.name} ({c.nameMr})
                                </span>
                                <span className="font-mono-num text-slate-600">
                                  {c.activeSubscribers}
                                </span>
                              </div>
                              <div className="mt-1 h-2 w-full rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-emerald-800"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="surface-3d rounded-2xl p-5">
                      <h2 className="mb-3 text-sm font-bold text-slate-900">Recent Payments</h2>
                      {dashboard.recentPayments.length === 0 ? (
                        <p className="text-xs text-slate-500">No transactions recorded yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {dashboard.recentPayments.map((p) => (
                            <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                              <span>
                                #{p.id} · {p.planType} ({p.transactionId})
                              </span>
                              <span className="font-mono-num font-semibold">
                                ₹{p.amountInr} · {p.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Farmers */}
              {tab === 'farmers' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-slate-900">
                      Registered Farmers ({farmers.length})
                    </h2>
                    <input
                      value={farmerSearch}
                      onChange={(e) => setFarmerSearch(e.target.value)}
                      placeholder="Search name, email, mobile, district..."
                      className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs"
                    />
                  </div>
                  {filteredFarmers.length === 0 ? (
                    <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-500">
                      No registered farmers yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto surface-3d rounded-2xl">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-4 py-3">Name</th>
                            <th className="px-4 py-3">Mobile</th>
                            <th className="px-4 py-3">District / Village</th>
                            <th className="px-4 py-3">Subscriptions</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredFarmers.map((f) => (
                            <tr key={f.id}>
                              <td className="px-4 py-3">
                                <p className="font-semibold text-slate-900">{f.fullName || '—'}</p>
                                <p className="text-slate-500">{f.email}</p>
                              </td>
                              <td className="font-mono-num px-4 py-3">
                                {f.mobileNumber || '—'} {f.mobileVerified ? '(Verified)' : ''}
                              </td>
                              <td className="px-4 py-3">
                                {[f.village, f.district].filter(Boolean).join(', ') || '—'}
                              </td>
                              <td className="font-mono-num px-4 py-3">{f.subscriptions.length}</td>
                              <td className="px-4 py-3">
                                {f.isActive ? 'Active' : 'Disabled'}
                                {f.deletionRequestedAt ? ' (Deletion Requested)' : ''}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await authFetch(`/api/admin/farmers/${f.id}/status`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ isActive: !f.isActive }),
                                    });
                                    await loadAllAdminData();
                                  }}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                                >
                                  {f.isActive ? 'Disable' : 'Enable'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* 3. Crops Management */}
              {tab === 'crops' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleSaveCrop}
                    className="space-y-3 surface-3d rounded-2xl p-5 lg:col-span-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        {editingCropId ? 'Edit Crop Details' : 'Add New Crop (50+ Scalable)'}
                      </h2>
                      {editingCropId && (
                        <button
                          type="button"
                          onClick={resetCropForm}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                    <input
                      required
                      value={cropSlug}
                      onChange={(e) => setCropSlug(e.target.value)}
                      placeholder="Slug (e.g. sugarcane)"
                      className="font-mono-num w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        required
                        value={cropMr}
                        onChange={(e) => setCropMr(e.target.value)}
                        placeholder="मराठी नाव"
                        className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <input
                        value={cropHi}
                        onChange={(e) => setCropHi(e.target.value)}
                        placeholder="हिन्दी नाम"
                        className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <input
                        required
                        value={cropEn}
                        onChange={(e) => setCropEn(e.target.value)}
                        placeholder="English Name"
                        className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <textarea
                      required
                      rows={2}
                      value={cropDescMr}
                      onChange={(e) => setCropDescMr(e.target.value)}
                      placeholder="Crop description"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={cropSeason}
                        onChange={(e) => setCropSeason(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="Kharif">Kharif</option>
                        <option value="Rabi">Rabi</option>
                        <option value="Perennial">Perennial</option>
                      </select>
                      <input
                        required
                        type="number"
                        value={cropPrice}
                        onChange={(e) => setCropPrice(e.target.value)}
                        placeholder="Price ₹"
                        className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <input
                        required
                        type="number"
                        value={cropDays}
                        onChange={(e) => setCropDays(e.target.value)}
                        placeholder="Days"
                        className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Sequence Order / क्रम (रिकामे ठेवल्यास आपोआप शेवटी जोडले जाईल)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={cropSortOrder}
                        onChange={(e) => setCropSortOrder(e.target.value)}
                        placeholder={`Auto (${crops.reduce((m, r) => Math.max(m, r.sortOrder ?? 0), 0) + 1})`}
                        className="font-mono-num w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={cropPublished}
                          onChange={(e) => setCropPublished(e.target.checked)}
                        />
                        Published
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={cropFeatured}
                          onChange={(e) => setCropFeatured(e.target.checked)}
                        />
                        Featured
                      </label>
                    </div>
                    {cropNotice && (
                      <div
                        className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                          cropNotice.type === 'ok'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-red-200 bg-red-50 text-red-800'
                        }`}
                      >
                        {cropNotice.text}
                      </div>
                    )}
                    {cropExistingImageUrl && !cropImageFile && (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2">
                        <img
                          src={cropExistingImageUrl}
                          alt={cropMr || cropEn || 'Crop'}
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 rounded-lg object-cover"
                        />
                        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600">
                          Current image
                        </span>
                        <button
                          type="button"
                          onClick={() => setCropExistingImageUrl(null)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setCropImageFile(e.target.files?.[0] ?? null)}
                      className="w-full text-xs"
                    />
                    <button
                      type="submit"
                      disabled={cropSaving}
                      className="w-full rounded-xl bg-emerald-900 py-2.5 text-xs font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
                    >
                      {cropSaving
                        ? 'Saving...'
                        : editingCropId
                          ? 'Save Crop Changes'
                          : 'Add & Publish Crop'}
                    </button>
                  </form>

                  <div className="space-y-2 lg:col-span-7">
                    <h2 className="text-base font-bold text-slate-900">Managed Crops ({crops.length})</h2>
                    {crops.length === 0 ? (
                      <div className="surface-3d rounded-2xl p-6 text-center text-xs text-slate-500">
                        No crops yet. Add a crop using the form on the left.
                      </div>
                    ) : (
                      crops.map((c, idx) => (
                        <div
                          key={c.id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4 text-xs shadow-xs ${
                            editingCropId === c.id ? 'border-[#0B3B22] ring-1 ring-[#0B3B22]/25' : 'border-[#DCE3D6]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B3B22] text-[11px] font-extrabold text-amber-300">
                              {idx + 1}
                            </span>
                            {c.imageUrl ? (
                              <img
                                src={c.imageUrl}
                                alt={c.nameMr}
                                referrerPolicy="no-referrer"
                                className="h-11 w-11 shrink-0 rounded-xl object-cover"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#0B3B22]">
                                <Sprout className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-bold text-[#112018]">
                                {c.nameMr} · {c.nameEn}
                              </p>
                              <p className="text-slate-500">
                                {c.season} · <strong className="font-price text-[#0B3B22]">₹{c.subscriptionPriceInr}</strong> / {c.accessDurationDays} days
                                {c.isFeatured ? ' · Featured' : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveCrop(idx, -1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-30"
                              aria-label="Move up"
                              title="Move Up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === crops.length - 1}
                              onClick={() => moveCrop(idx, 1)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-30"
                              aria-label="Move down"
                              title="Move Down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditCrop(c)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#0B3B22]/30 bg-emerald-50 px-3 py-1.5 font-semibold text-[#0B3B22] hover:bg-emerald-100"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch(`/api/admin/crops/${c.id}`, {
                                  method: 'PUT',
                                  body: JSON.stringify({
                                    slug: c.slug,
                                    nameMr: c.nameMr,
                                    nameHi: c.nameHi,
                                    nameEn: c.nameEn,
                                    descriptionMr: c.descriptionMr,
                                    descriptionHi: c.descriptionHi,
                                    descriptionEn: c.descriptionEn,
                                    season: c.season,
                                    imageUrl: c.imageUrl,
                                    subscriptionPriceInr: c.subscriptionPriceInr,
                                    accessDurationDays: c.accessDurationDays,
                                    isPublished: !c.isPublished,
                                    isFeatured: c.isFeatured,
                                    sortOrder: c.sortOrder,
                                    ...(c.guidanceJson ? { guidanceJson: c.guidanceJson } : {}),
                                  }),
                                });
                                await loadAllAdminData();
                              }}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50"
                            >
                              {c.isPublished ? 'Published' : 'Unpublished'}
                            </button>
                            {confirmDeleteCropId === c.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCrop(c.id)}
                                  className="rounded-lg bg-red-600 px-2.5 py-1.5 font-semibold text-white hover:bg-red-700"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCropId(null)}
                                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-slate-600 hover:bg-slate-50"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCropId(c.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 font-medium text-red-700 hover:bg-red-50"
                                aria-label={`Delete ${c.nameEn}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* 4. Courses, Chapters & Videos (Strictly Per-Crop Isolated + YouTube Auto-Fill + File Upload) */}
              {tab === 'courses' && (() => {
                const selectedVideoCropId = Number(videoCropId || crops[0]?.id || 0);
                const cropCourses = courses.filter((c) => c.cropId === selectedVideoCropId);
                const selectedVideoCourseId = Number(videoCourseId || 0);
                const filteredVideoChapters = selectedVideoCourseId
                  ? chapters.filter((ch) => ch.courseId === selectedVideoCourseId)
                  : chapters.filter((ch) => cropCourses.some((cc) => cc.id === ch.courseId));

                const activeCropFilterNum = cropContentFilter === 'all' ? null : Number(cropContentFilter);
                const visibleCourses = activeCropFilterNum
                  ? courses.filter((c) => c.cropId === activeCropFilterNum)
                  : courses;
                const visibleCourseIds = new Set(visibleCourses.map((c) => c.id));
                const visibleChapters = chapters.filter((ch) => visibleCourseIds.has(ch.courseId));
                const visibleLessons = lessons.filter((l) => visibleCourseIds.has(l.courseId));

                return (
                  <div className="space-y-6">
                    {/* Top Smart Crop-Scoped Video Uploader */}
                    <form
                      onSubmit={handleSaveLesson}
                      className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-slate-900">
                            {editingLessonId
                              ? 'Edit Video / Lesson'
                              : 'Crop-Wise Video Upload & YouTube Auto-Publish'}
                          </h2>
                          <p className="text-xs text-slate-500">
                            प्रत्येक पिकाचा (कापूस, तूर, सोयाबीन इ.) डेटा वेगळा राहील. अपलोड केलेले व्हिडिओ लगेच शेतकऱ्यांना दिसतील व नवीन नोटिफिकेशन जाईल.
                          </p>
                        </div>
                        {editingLessonId && (
                          <button
                            type="button"
                            onClick={resetLessonForm}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                          >
                            <X className="h-3.5 w-3.5" /> Cancel Edit
                          </button>
                        )}
                      </div>

                      {videoStatusMsg && (
                        <div className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
                          {videoStatusMsg}
                        </div>
                      )}
                      {videoErrorMsg && (
                        <div className="rounded-xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800">
                          {videoErrorMsg}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                        <div className="space-y-3 lg:col-span-7">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                1. पीक निवडा (Required)
                              </label>
                              <select
                                required
                                disabled={Boolean(editingLessonId)}
                                value={videoCropId || String(crops[0]?.id ?? '')}
                                onChange={(e) => {
                                  setVideoCropId(e.target.value);
                                  setVideoCourseId('');
                                  setLessonChapterId('');
                                }}
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium disabled:bg-slate-100"
                              >
                                {crops.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.nameMr} ({c.nameEn})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                2. कोर्स (याच पिकाचे)
                              </label>
                              <select
                                disabled={Boolean(editingLessonId)}
                                value={videoCourseId}
                                onChange={(e) => {
                                  setVideoCourseId(e.target.value);
                                  setLessonChapterId('');
                                }}
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                              >
                                <option value="">Auto (Dedicated Crop Course)</option>
                                {cropCourses.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.title}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                3. चॅप्टर (Optional)
                              </label>
                              <select
                                disabled={Boolean(editingLessonId)}
                                value={lessonChapterId}
                                onChange={(e) => setLessonChapterId(e.target.value)}
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                              >
                                <option value="">Auto (Default Chapter)</option>
                                {filteredVideoChapters.map((ch) => (
                                  <option key={ch.id} value={ch.id}>
                                    {ch.title}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* Video Source Toggle */}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setVideoSource('youtube')}
                              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                                videoSource === 'youtube'
                                  ? 'border-red-600 bg-red-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <Youtube className="h-4 w-4" /> YouTube लिंक (Auto-Fill)
                            </button>
                            <button
                              type="button"
                              onClick={() => setVideoSource('private_upload')}
                              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                                videoSource === 'private_upload'
                                  ? 'border-emerald-900 bg-emerald-900 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <Upload className="h-4 w-4" /> व्हिडिओ फाईल अपलोड (MP4/WebM)
                            </button>
                          </div>

                          {videoSource === 'youtube' ? (
                            <div className="flex gap-2">
                              <input
                                value={lessonVideoRef}
                                onChange={(e) => {
                                  const next = e.target.value;
                                  setLessonVideoRef(next);
                                  if (extractYouTubeId(next)) {
                                    void autoFillYouTubeMetadata(next);
                                  }
                                }}
                                placeholder="YouTube लिंक पेस्ट करा (उदा. https://youtu.be/... किंवा Video ID)"
                                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                              />
                              <button
                                type="button"
                                disabled={fetchingMeta || !lessonVideoRef.trim()}
                                onClick={() => autoFillYouTubeMetadata(lessonVideoRef)}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                              >
                                <Sparkles className="h-3.5 w-3.5" />
                                {fetchingMeta ? 'Fetching...' : 'Auto-Fill'}
                              </button>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs">
                              <label className="mb-1.5 block font-semibold text-slate-700">
                                व्हिडिओ फाईल निवडा (MP4, WebM, MOV · Max 150MB)
                              </label>
                              <input
                                type="file"
                                accept="video/mp4,video/webm,video/quicktime,video/x-m4v"
                                disabled={uploadingVideo}
                                onChange={(e) => handleVideoFileUpload(e.target.files?.[0] ?? null)}
                                className="w-full text-xs"
                              />
                              {uploadingVideo && (
                                <p className="mt-1.5 font-medium text-emerald-800">Uploading video to server...</p>
                              )}
                              {uploadedVideoLabel && !uploadingVideo && (
                                <p className="mt-1.5 font-medium text-emerald-900">
                                  Ready: {uploadedVideoLabel}
                                </p>
                              )}
                            </div>
                          )}

                          <input
                            value={lessonTitle}
                            onChange={(e) => setLessonTitle(e.target.value)}
                            placeholder="कॅप्शन / शीर्षक (Optional — रिकामे ठेवल्यास पिकाचे नाव वापरले जाईल)"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                          />
                          <textarea
                            rows={2}
                            value={lessonDescription}
                            onChange={(e) => setLessonDescription(e.target.value)}
                            placeholder="पिकाबद्दल माहिती / About Video (Optional)"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                          />

                          <div className="flex flex-wrap items-center gap-4 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-600">Duration (min):</span>
                              <input
                                required
                                type="number"
                                min={1}
                                value={lessonDuration}
                                onChange={(e) => setLessonDuration(e.target.value)}
                                className="font-mono-num w-20 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <label className="flex items-center gap-1.5 text-slate-700">
                              <input
                                type="checkbox"
                                checked={lessonFree}
                                onChange={(e) => setLessonFree(e.target.checked)}
                              />
                              Free Preview (सर्व फार्मर्ससाठी मोफत)
                            </label>
                            {!editingLessonId && (
                              <label className="flex items-center gap-1.5 font-medium text-emerald-900">
                                <input
                                  type="checkbox"
                                  checked={notifyFarmers}
                                  onChange={(e) => setNotifyFarmers(e.target.checked)}
                                />
                                फार्मर्सना नवीन व्हिडिओ नोटिफिकेशन पाठवा
                              </label>
                            )}
                          </div>

                          <button
                            type="submit"
                            disabled={uploadingVideo}
                            className="w-full rounded-xl bg-emerald-900 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            {editingLessonId ? 'Save Video Changes' : 'Publish Video to Selected Crop'}
                          </button>
                        </div>

                        {/* Live Preview Box */}
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 lg:col-span-5">
                          <p className="text-xs font-semibold text-slate-700">Live Preview (YouTube / Video)</p>
                          {videoSource === 'youtube' && extractYouTubeId(lessonVideoRef) ? (
                            <VideoEmbed
                              videoSource="youtube"
                              videoRef={lessonVideoRef}
                              title={lessonTitle || 'YouTube Video Preview'}
                            />
                          ) : videoSource === 'private_upload' && lessonVideoRef ? (
                            <div className="flex aspect-video flex-col items-center justify-center rounded-xl bg-slate-900 p-4 text-center text-xs text-slate-200">
                              <Video className="mb-2 h-8 w-8 text-emerald-400" />
                              <p className="font-semibold">Uploaded Private Video Ready</p>
                              <p className="mt-1 text-slate-400">{uploadedVideoLabel || lessonVideoRef}</p>
                            </div>
                          ) : (
                            <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-400">
                              YouTube लिंक टाकल्यावर इथे व्हिडिओ लगेच दिसेल आणि थेट YouTube वर उघडण्याचे बटण येईल.
                            </div>
                          )}
                        </div>
                      </div>
                    </form>

                    {/* Course & Chapter Create / Edit */}
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                      <form
                        onSubmit={handleSaveCourse}
                        className="space-y-3 surface-3d rounded-2xl p-5"
                      >
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-bold text-slate-900">
                            {editingCourseId ? 'Edit Course' : 'Create Crop Course'}
                          </h2>
                          {editingCourseId && (
                            <button
                              type="button"
                              onClick={resetCourseForm}
                              className="text-xs text-slate-600 underline"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                        <select
                          value={courseCropId || String(crops[0]?.id ?? '')}
                          onChange={(e) => setCourseCropId(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          {crops.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nameMr} ({c.nameEn})
                            </option>
                          ))}
                        </select>
                        <input
                          required
                          value={courseTitle}
                          onChange={(e) => setCourseTitle(e.target.value)}
                          placeholder="Course Title"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                        <textarea
                          required
                          rows={2}
                          value={courseDesc}
                          onChange={(e) => setCourseDesc(e.target.value)}
                          placeholder="Description"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            required
                            type="number"
                            value={coursePrice}
                            onChange={(e) => setCoursePrice(e.target.value)}
                            placeholder="Price ₹"
                            className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
                          />
                          <input
                            required
                            type="number"
                            value={courseDays}
                            onChange={(e) => setCourseDays(e.target.value)}
                            placeholder="Days"
                            className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={coursePublished}
                            onChange={(e) => setCoursePublished(e.target.checked)}
                          />
                          Publish Immediately
                        </label>
                        <button type="submit" className="w-full rounded-xl bg-emerald-900 py-2 text-xs font-semibold text-white">
                          {editingCourseId ? 'Save Course Changes' : 'Create Course'}
                        </button>
                      </form>

                      <form
                        onSubmit={handleSaveChapter}
                        className="space-y-3 surface-3d rounded-2xl p-5"
                      >
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-bold text-slate-900">
                            {editingChapterId ? 'Edit Chapter' : 'Add Chapter'}
                          </h2>
                          {editingChapterId && (
                            <button
                              type="button"
                              onClick={resetChapterForm}
                              className="text-xs text-slate-600 underline"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                        <select
                          disabled={Boolean(editingChapterId)}
                          value={chapterCourseId || String(courses[0]?.id ?? '')}
                          onChange={(e) => setChapterCourseId(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                        >
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                        <input
                          required
                          value={chapterTitle}
                          onChange={(e) => setChapterTitle(e.target.value)}
                          placeholder="Chapter Title"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                        <button type="submit" className="w-full rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white">
                          {editingChapterId ? 'Save Chapter Changes' : 'Add Chapter'}
                        </button>
                      </form>
                    </div>

                    {/* Crop-Filtered Courses, Chapters & Videos Library */}
                    <div className="space-y-4 surface-3d rounded-2xl p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="text-sm font-bold text-slate-900">
                          Courses ({visibleCourses.length}) · Chapters ({visibleChapters.length}) · Videos ({visibleLessons.length})
                        </h3>
                        <select
                          value={cropContentFilter}
                          onChange={(e) => setCropContentFilter(e.target.value)}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                        >
                          <option value="all">सर्व पिके (All Crops)</option>
                          {crops.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nameMr} ({c.nameEn})
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Courses */}
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Courses</p>
                        {visibleCourses.length === 0 ? (
                          <p className="text-xs text-slate-500">No courses for this selection yet.</p>
                        ) : (
                          <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 px-3">
                            {visibleCourses.map((c) => {
                              const crop = crops.find((cr) => cr.id === c.cropId);
                              return (
                                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                                  <div>
                                    <p className="font-semibold text-slate-900">
                                      {c.title}{' '}
                                      {crop && (
                                        <span className="ml-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                                          {crop.nameMr}
                                        </span>
                                      )}
                                    </p>
                                    <p className="text-slate-500">
                                      ₹{c.priceInr} · {c.accessDurationDays} days · {c.isPublished ? 'Published' : 'Draft'}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => startEditCourse(c)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                                    >
                                      <Pencil className="h-3 w-3" /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await authFetch(`/api/admin/courses/${c.id}`, { method: 'DELETE' });
                                        await loadAllAdminData();
                                      }}
                                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                                      aria-label="Delete course"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Chapters */}
                      {visibleChapters.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chapters</p>
                          <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 px-3">
                            {visibleChapters.map((ch) => {
                              const cr = courses.find((c) => c.id === ch.courseId);
                              return (
                                <div key={ch.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                                  <span>
                                    <strong className="text-slate-900">{ch.title}</strong>
                                    {cr && <span className="ml-2 text-slate-500">({cr.title})</span>}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => startEditChapter(ch)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                                    >
                                      <Pencil className="h-3 w-3" /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await authFetch(`/api/admin/chapters/${ch.id}`, { method: 'DELETE' });
                                        await loadAllAdminData();
                                      }}
                                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                                      aria-label="Delete chapter"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Videos / Lessons */}
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Uploaded & YouTube Videos ({visibleLessons.length})
                        </p>
                        {visibleLessons.length === 0 ? (
                          <p className="text-xs text-slate-500">No videos added for this selection yet.</p>
                        ) : (
                          <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 px-3">
                            {visibleLessons.map((l) => {
                              const cr = courses.find((c) => c.id === l.courseId);
                              const crop = cr ? crops.find((cp) => cp.id === cr.cropId) : undefined;
                              const ytId = l.videoRef ? extractYouTubeId(l.videoRef) : null;
                              return (
                                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-slate-900">{l.title}</span>
                                      {crop && (
                                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                                          {crop.nameMr}
                                        </span>
                                      )}
                                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                                        {l.videoSource === 'private_upload' ? 'Uploaded File' : 'YouTube'}
                                      </span>
                                      {l.isFreePreview && (
                                        <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                          Free Preview
                                        </span>
                                      )}
                                    </div>
                                    {l.description && (
                                      <p className="mt-0.5 truncate text-slate-500">{l.description}</p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {ytId && (
                                      <a
                                        href={`https://www.youtube.com/watch?v=${ytId}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-700 hover:bg-red-100"
                                      >
                                        YouTube <ExternalLink className="h-3 w-3" />
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => startEditLesson(l)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                                    >
                                      <Pencil className="h-3 w-3" /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await authFetch(`/api/admin/lessons/${l.id}`, { method: 'DELETE' });
                                        await loadAllAdminData();
                                      }}
                                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                                      aria-label="Delete lesson"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 5. Live Sessions */}
              {tab === 'live_sessions' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const payload = {
                        cropId: sessCropId ? Number(sessCropId) : null,
                        title: sessTitle,
                        description: sessDesc,
                        scheduledAt: sessAt,
                        provider: sessProvider,
                        streamUrl: sessUrl || null,
                        recordingUrl: sessRecordingUrl || null,
                        status: sessStatus,
                        requiresSubscription: true,
                      };
                      const resp = await authFetch(
                        editingSessionId
                          ? `/api/admin/live-sessions/${editingSessionId}`
                          : '/api/admin/live-sessions',
                        {
                          method: editingSessionId ? 'PATCH' : 'POST',
                          body: JSON.stringify(payload),
                        },
                      );
                      if (resp.ok) {
                        setEditingSessionId(null);
                        setSessTitle('');
                        setSessDesc('');
                        setSessUrl('');
                        setSessRecordingUrl('');
                        setSessAt('');
                        setSessStatus('scheduled');
                        await loadAllAdminData();
                      }
                    }}
                    className="space-y-3 surface-3d rounded-2xl p-5 lg:col-span-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        {editingSessionId ? 'Edit Live Session' : 'Schedule Live Session'}
                      </h2>
                      {editingSessionId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSessionId(null);
                            setSessTitle('');
                            setSessDesc('');
                            setSessUrl('');
                            setSessRecordingUrl('');
                          }}
                          className="text-xs text-slate-600 underline"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <select
                      value={sessCropId}
                      onChange={(e) => setSessCropId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">General</option>
                      {crops.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameMr} ({c.nameEn})
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      value={sessTitle}
                      onChange={(e) => setSessTitle(e.target.value)}
                      placeholder="Session Title"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <textarea
                      required
                      rows={2}
                      value={sessDesc}
                      onChange={(e) => setSessDesc(e.target.value)}
                      placeholder="Description"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      required
                      type="datetime-local"
                      value={sessAt}
                      onChange={(e) => setSessAt(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <select
                      value={sessProvider}
                      onChange={(e) => setSessProvider(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="youtube_live">YouTube Live</option>
                      <option value="zoom">Zoom</option>
                      <option value="agora">Agora</option>
                      <option value="custom_hls">Custom HLS</option>
                    </select>
                    <input
                      value={sessUrl}
                      onChange={(e) => setSessUrl(e.target.value)}
                      placeholder="Stream URL"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    {editingSessionId && (
                      <input
                        value={sessRecordingUrl}
                        onChange={(e) => setSessRecordingUrl(e.target.value)}
                        placeholder="Recording URL (optional)"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    )}
                    <button type="submit" className="w-full rounded-xl bg-emerald-900 py-2.5 text-xs font-semibold text-white">
                      {editingSessionId ? 'Save Session Changes' : 'Schedule Session'}
                    </button>
                  </form>

                  <div className="space-y-3 lg:col-span-7">
                    <h2 className="text-base font-bold text-slate-900">Live Sessions ({liveSessions.length})</h2>
                    {liveSessions.map((s) => (
                      <div key={s.id} className="surface-3d rounded-2xl p-4 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{s.title}</span>
                          <span className="uppercase font-semibold text-emerald-800">{s.status}</span>
                        </div>
                        <p className="mt-1 text-slate-500">
                          {new Date(s.scheduledAt).toLocaleString()} · {s.provider}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSessionId(s.id);
                              setSessCropId(s.cropId ? String(s.cropId) : '');
                              setSessTitle(s.title);
                              setSessDesc(s.description);
                              setSessAt(new Date(s.scheduledAt).toISOString().slice(0, 16));
                              setSessProvider(s.provider);
                              setSessUrl(s.streamUrl ?? '');
                              setSessRecordingUrl(s.recordingUrl ?? '');
                              setSessStatus(s.status);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          {(['scheduled', 'live', 'ended'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={async () => {
                                await authFetch(`/api/admin/live-sessions/${s.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: st }),
                                });
                                await loadAllAdminData();
                              }}
                              className="rounded-lg border border-slate-300 px-3 py-1 font-medium"
                            >
                              Set {st}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. Subscriptions & All Crops Combo */}
              {tab === 'subscriptions' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setComboMsg(null);
                        const features = comboFeaturesText
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        const payload = {
                          title: comboTitle.trim(),
                          description: comboDesc.trim(),
                          priceInr: Number(comboPrice) || 0,
                          accessDurationDays: Number(comboDays) || 365,
                          includedFeatures: features,
                          includeAllCrops: comboIncludeAllCrops,
                          includedCropIds: comboIncludeAllCrops ? [] : comboCropIds,
                          isActive: comboActive,
                        };
                        const resp = await authFetch(
                          editingComboId ? `/api/admin/combo-plans/${editingComboId}` : '/api/admin/combo-plans',
                          {
                            method: editingComboId ? 'PUT' : 'POST',
                            body: JSON.stringify(payload),
                          },
                        );
                        if (resp.ok) {
                          setComboMsg(
                            editingComboId
                              ? 'सबस्क्रिप्शन पॅकेज अपडेट झाले!'
                              : 'नवीन सबस्क्रिप्शन पॅकेज जोडले गेले!',
                          );
                          setEditingComboId(null);
                          setComboTitle('');
                          setComboDesc('');
                          setComboPrice('999');
                          setComboDays('365');
                          setComboFeaturesText('');
                          setComboIncludeAllCrops(true);
                          setComboCropIds([]);
                          setComboActive(true);
                          await loadAllAdminData();
                        } else {
                          const err = await resp.json().catch(() => ({}));
                          setComboMsg(err.error ?? 'Failed to save subscription plan.');
                        }
                      }}
                      className="space-y-3 surface-3d rounded-2xl p-5 lg:col-span-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-slate-900">
                          {editingComboId ? 'Edit Subscription / Combo Plan' : 'Add New Subscription / Combo Plan'}
                        </h2>
                        {editingComboId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingComboId(null);
                              setComboTitle('');
                              setComboDesc('');
                              setComboPrice('999');
                              setComboDays('365');
                              setComboFeaturesText('');
                              setComboIncludeAllCrops(true);
                              setComboCropIds([]);
                              setComboActive(true);
                              setComboMsg(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
                          >
                            <X className="h-3.5 w-3.5" /> Cancel
                          </button>
                        )}
                      </div>
                      {comboMsg && (
                        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                          {comboMsg}
                        </p>
                      )}
                      <input
                        required
                        minLength={2}
                        value={comboTitle}
                        onChange={(e) => setComboTitle(e.target.value)}
                        placeholder="Plan Title (e.g. सर्व पिके कॉम्बो / Cotton + Tur Pack)"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Price (₹ INR)
                          </label>
                          <input
                            required
                            type="number"
                            min={0}
                            value={comboPrice}
                            onChange={(e) => setComboPrice(e.target.value)}
                            className="font-mono-num w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Duration (Days)
                          </label>
                          <input
                            required
                            type="number"
                            min={1}
                            value={comboDays}
                            onChange={(e) => setComboDays(e.target.value)}
                            className="font-mono-num w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>
                      </div>
                      <textarea
                        required
                        minLength={5}
                        rows={2}
                        value={comboDesc}
                        onChange={(e) => setComboDesc(e.target.value)}
                        placeholder="Plan description for farmers..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <textarea
                        rows={2}
                        value={comboFeaturesText}
                        onChange={(e) => setComboFeaturesText(e.target.value)}
                        placeholder="Included features (one per line, optional)"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                      <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={comboIncludeAllCrops}
                            onChange={(e) => setComboIncludeAllCrops(e.target.checked)}
                          />
                          Include All Crops
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={comboActive}
                            onChange={(e) => setComboActive(e.target.checked)}
                          />
                          Active Plan
                        </label>
                      </div>
                      {!comboIncludeAllCrops && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                          <p className="mb-1.5 text-[11px] font-semibold text-slate-700">
                            Select Crops Included in This Plan:
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {crops.map((c) => {
                              const checked = comboCropIds.includes(c.id);
                              return (
                                <label
                                  key={c.id}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      setComboCropIds((prev) =>
                                        e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                                      )
                                    }
                                  />
                                  {c.nameMr} ({c.nameEn})
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <button
                        type="submit"
                        className="w-full rounded-xl bg-emerald-900 px-5 py-2.5 text-xs font-semibold text-white"
                      >
                        {editingComboId ? 'Save Subscription Plan Changes' : 'Add Subscription Plan'}
                      </button>
                    </form>

                    <div className="surface-3d rounded-2xl p-5 lg:col-span-7">
                      <h2 className="mb-3 text-base font-bold text-slate-900">
                        Subscription & Combo Plans ({comboPlans.length})
                      </h2>
                      {comboPlans.length === 0 ? (
                        <p className="text-xs text-slate-500">No subscription plans configured yet.</p>
                      ) : (
                        <div className="divide-y divide-slate-100 text-xs">
                          {comboPlans.map((p) => (
                            <div key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-bold text-slate-900">{p.title}</p>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      p.isActive ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {p.isActive ? 'Active' : 'Inactive'}
                                  </span>
                                </div>
                                <p className="font-mono-num mt-0.5 text-emerald-800">
                                  ₹{p.priceInr} · {p.accessDurationDays} Days ·{' '}
                                  {p.includeAllCrops
                                    ? 'All Crops'
                                    : `${p.includedCropIds.length} Selected Crops`}
                                </p>
                                <p className="mt-1 text-slate-600">{p.description}</p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingComboId(p.id);
                                    setComboTitle(p.title);
                                    setComboDesc(p.description);
                                    setComboPrice(String(p.priceInr));
                                    setComboDays(String(p.accessDurationDays));
                                    setComboFeaturesText((p.includedFeatures ?? []).join('\n'));
                                    setComboIncludeAllCrops(p.includeAllCrops);
                                    setComboCropIds(p.includedCropIds ?? []);
                                    setComboActive(p.isActive);
                                    setComboMsg(null);
                                  }}
                                  className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"
                                  aria-label="Edit subscription plan"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await authFetch(`/api/admin/combo-plans/${p.id}`, { method: 'DELETE' });
                                    if (editingComboId === p.id) setEditingComboId(null);
                                    await loadAllAdminData();
                                  }}
                                  className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                                  aria-label="Delete subscription plan"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Grant Manual Subscription to Farmer */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setGrantMsg(null);
                      if (!grantUserId) return;
                      const resp = await authFetch('/api/admin/subscriptions', {
                        method: 'POST',
                        body: JSON.stringify({
                          userId: Number(grantUserId),
                          planType: grantPlanType,
                          cropId: grantPlanType === 'crop' && grantCropId ? Number(grantCropId) : null,
                          courseId: grantPlanType === 'course' && grantCourseId ? Number(grantCourseId) : null,
                          comboPlanId:
                            grantPlanType === 'all_crops_combo'
                              ? Number(grantComboPlanId || comboPlans[0]?.id || 0) || null
                              : null,
                          durationDays: Number(grantDays) || 365,
                        }),
                      });
                      if (resp.ok) {
                        setGrantMsg('सबस्क्रिप्शन सक्रिय झाले आणि शेतकऱ्याला नोटिफिकेशन पाठवले!');
                        await loadAllAdminData();
                      }
                    }}
                    className="space-y-3 surface-3d rounded-2xl p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900">Grant Subscription to Farmer</h2>
                      {grantMsg && <span className="text-xs font-semibold text-emerald-800">{grantMsg}</span>}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <select
                        required
                        value={grantUserId}
                        onChange={(e) => setGrantUserId(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="">Select Farmer...</option>
                        {farmers.map((f) => (
                          <option key={f.id} value={f.id}>
                            #{f.id} · {f.fullName || f.email}
                          </option>
                        ))}
                      </select>
                      <select
                        value={grantPlanType}
                        onChange={(e) =>
                          setGrantPlanType(e.target.value as 'crop' | 'course' | 'all_crops_combo')
                        }
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="crop">Single Crop Subscription</option>
                        <option value="course">Single Course Subscription</option>
                        <option value="all_crops_combo">Combo / Multi-Crop Subscription</option>
                      </select>
                      {grantPlanType === 'crop' && (
                        <select
                          value={grantCropId || String(crops[0]?.id ?? '')}
                          onChange={(e) => setGrantCropId(e.target.value)}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          {crops.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nameMr} ({c.nameEn})
                            </option>
                          ))}
                        </select>
                      )}
                      {grantPlanType === 'course' && (
                        <select
                          value={grantCourseId || String(courses[0]?.id ?? '')}
                          onChange={(e) => setGrantCourseId(e.target.value)}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      )}
                      {grantPlanType === 'all_crops_combo' && (
                        <select
                          value={grantComboPlanId || String(comboPlans[0]?.id ?? '')}
                          onChange={(e) => setGrantComboPlanId(e.target.value)}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          {comboPlans.length === 0 ? (
                            <option value="">All Crops Combo Included</option>
                          ) : (
                            comboPlans.map((cp) => (
                              <option key={cp.id} value={cp.id}>
                                {cp.title} (₹{cp.priceInr})
                              </option>
                            ))
                          )}
                        </select>
                      )}
                      <input
                        required
                        type="number"
                        min={1}
                        value={grantDays}
                        onChange={(e) => setGrantDays(e.target.value)}
                        placeholder="Duration Days"
                        className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!grantUserId}
                      className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Grant & Activate Subscription
                    </button>
                  </form>

                  {/* Quick Edit Crop & Course Subscription Names & Pricing */}
                  <AdminCropCoursePricingModule
                    crops={crops}
                    courses={courses}
                    onRefresh={loadAllAdminData}
                  />

                  {/* Payment Collection Method & Settlement Account */}
                  <AdminPaymentConfigModule
                    settings={settings}
                    integrations={dashboard?.integrations}
                    onRefresh={loadAllAdminData}
                  />

                  <div className="surface-3d rounded-2xl p-5">
                    <h2 className="mb-3 text-base font-bold text-slate-900">
                      Farmer Subscriptions ({subscriptions.length})
                    </h2>
                    {subscriptions.length === 0 ? (
                      <p className="text-xs text-slate-500">No subscriptions activated yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {subscriptions.map((s) => {
                          const farmer = farmers.find((f) => f.id === s.userId);
                          const crop = s.cropId ? crops.find((c) => c.id === s.cropId) : null;
                          const course = s.courseId ? courses.find((c) => c.id === s.courseId) : null;
                          const combo = s.comboPlanId
                            ? comboPlans.find((cp) => cp.id === s.comboPlanId)
                            : null;
                          const isEditingThis = editingSubId === s.id;
                          return (
                            <div key={s.id} className="space-y-2 py-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    {farmer ? `${farmer.fullName || farmer.email} (#${farmer.id})` : `User #${s.userId}`}{' '}
                                    · {s.planType}
                                    {crop ? ` · ${crop.nameMr}` : ''}
                                    {course ? ` · ${course.title}` : ''}
                                    {combo ? ` · ${combo.title}` : ''}
                                  </p>
                                  <p className="font-mono-num text-slate-500">
                                    Status: <strong className="uppercase text-emerald-900">{s.status}</strong> · Exp:{' '}
                                    {new Date(s.expiresAt).toLocaleDateString()}
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isEditingThis) {
                                        setEditingSubId(null);
                                        return;
                                      }
                                      setEditingSubId(s.id);
                                      setEditSubPlanType(s.planType);
                                      setEditSubCropId(s.cropId ? String(s.cropId) : String(crops[0]?.id ?? ''));
                                      setEditSubCourseId(
                                        s.courseId ? String(s.courseId) : String(courses[0]?.id ?? ''),
                                      );
                                      setEditSubComboId(
                                        s.comboPlanId ? String(s.comboPlanId) : String(comboPlans[0]?.id ?? ''),
                                      );
                                      setEditSubStatus(s.status);
                                      setEditSubExpiresAt(new Date(s.expiresAt).toISOString().slice(0, 10));
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-50"
                                  >
                                    <Pencil className="h-3 w-3" /> {isEditingThis ? 'Close' : 'Edit'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await authFetch(`/api/admin/subscriptions/${s.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ extendDays: 30, status: 'active' }),
                                      });
                                      await loadAllAdminData();
                                    }}
                                    className="rounded-lg border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-50"
                                  >
                                    +30d
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await authFetch(`/api/admin/subscriptions/${s.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ extendDays: 365, status: 'active' }),
                                      });
                                      await loadAllAdminData();
                                    }}
                                    className="rounded-lg border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-50"
                                  >
                                    +365d
                                  </button>
                                  {s.status !== 'active' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await authFetch(`/api/admin/subscriptions/${s.id}`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({ status: 'active' }),
                                        });
                                        await loadAllAdminData();
                                      }}
                                      className="rounded-lg bg-emerald-900 px-2.5 py-1 font-semibold text-white"
                                    >
                                      Activate
                                    </button>
                                  )}
                                  {s.status === 'active' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await authFetch(`/api/admin/subscriptions/${s.id}`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({ status: 'cancelled' }),
                                        });
                                        await loadAllAdminData();
                                      }}
                                      className="rounded-lg border border-red-300 px-2.5 py-1 font-medium text-red-700 hover:bg-red-50"
                                    >
                                      Cancel
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isEditingThis && (
                                <form
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const resp = await authFetch(`/api/admin/subscriptions/${s.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({
                                        planType: editSubPlanType,
                                        status: editSubStatus,
                                        expiresAt: editSubExpiresAt,
                                        cropId:
                                          editSubPlanType === 'crop' && editSubCropId
                                            ? Number(editSubCropId)
                                            : null,
                                        courseId:
                                          editSubPlanType === 'course' && editSubCourseId
                                            ? Number(editSubCourseId)
                                            : null,
                                        comboPlanId:
                                          editSubPlanType === 'all_crops_combo' && editSubComboId
                                            ? Number(editSubComboId)
                                            : null,
                                      }),
                                    });
                                    if (resp.ok) {
                                      setEditingSubId(null);
                                      await loadAllAdminData();
                                    }
                                  }}
                                  className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5"
                                >
                                  <select
                                    value={editSubPlanType}
                                    onChange={(e) =>
                                      setEditSubPlanType(
                                        e.target.value as 'crop' | 'course' | 'all_crops_combo',
                                      )
                                    }
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="crop">Single Crop</option>
                                    <option value="course">Single Course</option>
                                    <option value="all_crops_combo">Combo Plan</option>
                                  </select>
                                  {editSubPlanType === 'crop' && (
                                    <select
                                      value={editSubCropId}
                                      onChange={(e) => setEditSubCropId(e.target.value)}
                                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                    >
                                      {crops.map((c) => (
                                        <option key={c.id} value={c.id}>
                                          {c.nameMr} ({c.nameEn})
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  {editSubPlanType === 'course' && (
                                    <select
                                      value={editSubCourseId}
                                      onChange={(e) => setEditSubCourseId(e.target.value)}
                                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                    >
                                      {courses.map((c) => (
                                        <option key={c.id} value={c.id}>
                                          {c.title}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  {editSubPlanType === 'all_crops_combo' && (
                                    <select
                                      value={editSubComboId}
                                      onChange={(e) => setEditSubComboId(e.target.value)}
                                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                    >
                                      {comboPlans.map((cp) => (
                                        <option key={cp.id} value={cp.id}>
                                          {cp.title}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <select
                                    value={editSubStatus}
                                    onChange={(e) =>
                                      setEditSubStatus(e.target.value as 'active' | 'expired' | 'cancelled')
                                    }
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="active">Active</option>
                                    <option value="expired">Expired</option>
                                    <option value="cancelled">Cancelled</option>
                                  </select>
                                  <input
                                    type="date"
                                    required
                                    value={editSubExpiresAt}
                                    onChange={(e) => setEditSubExpiresAt(e.target.value)}
                                    className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  />
                                  <button
                                    type="submit"
                                    className="rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white"
                                  >
                                    Save Changes
                                  </button>
                                </form>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 7. Payments & CSV Reports */}
              {tab === 'payments' && (
                <div className="space-y-6">
                  <AdminPaymentConfigModule
                    settings={settings}
                    integrations={dashboard?.integrations}
                    onRefresh={loadAllAdminData}
                  />
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">
                      Payments & Server Verification ({payments.length})
                    </h2>
                    <button
                      type="button"
                      onClick={handleDownloadPaymentsCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800"
                    >
                      <Download className="h-4 w-4" /> Export CSV
                    </button>
                  </div>
                  {payments.length === 0 ? (
                    <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-500">
                      No payment records yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-3 surface-3d rounded-2xl p-4 text-xs"
                        >
                          <div>
                            <p className="font-bold text-slate-900">
                              Payment #{p.id} · User #{p.userId} · {p.planType}
                            </p>
                            <p className="font-mono-num text-slate-600">
                              ₹{p.amountInr} · {p.paymentChannel} · Ref: {p.transactionId}{' '}
                              {p.receiptNumber ? `· Receipt: ${p.receiptNumber}` : ''}
                            </p>
                            <p className="mt-0.5 uppercase font-semibold text-emerald-900">{p.status}</p>
                          </div>
                          <div className="flex gap-2">
                            {p.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPayment(p.id, 'verified')}
                                  className="rounded-lg bg-emerald-900 px-3 py-1.5 font-semibold text-white"
                                >
                                  Verify & Unlock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPayment(p.id, 'failed')}
                                  className="rounded-lg border border-red-300 px-3 py-1.5 font-semibold text-red-700"
                                >
                                  Mark Failed
                                </button>
                              </>
                            )}
                            {p.status === 'verified' && (
                              <button
                                type="button"
                                onClick={() => handleVerifyPayment(p.id, 'refunded')}
                                className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700"
                              >
                                Record Refund
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'inquiries' && (
                <AdminInquiriesModule
                  inquiries={inquiries}
                  crops={crops}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'diseases' && (
                <AdminDiseasesModule
                  crops={crops}
                  diseases={diseases}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'pdfs_calendar' && (
                <AdminPdfsAndCalendarModule
                  crops={crops}
                  pdfs={pdfs}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'notifications_offers' && (
                <AdminNotificationsAndOffersModule
                  crops={crops}
                  offers={offers}
                  testimonials={testimonials}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'settings' && dashboard && (
                <AdminSettingsAndPlayStoreModule
                  settings={settings}
                  integrations={dashboard.integrations}
                  adminUsername={authStatus?.usernameHint || 'manoj'}
                  envControlledAuth={Boolean(authStatus?.envControlled)}
                  onRefresh={async () => {
                    await fetchAuthStatus();
                    await loadAllAdminData();
                  }}
                />
              )}

              {tab === 'audit_logs' && (
                <div className="surface-3d rounded-2xl p-5">
                  <h2 className="mb-3 text-base font-bold text-slate-900">Admin Activity Logs</h2>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-slate-500">No activity logged yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {auditLogs.map((l) => (
                        <div key={l.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                          <span className="font-mono-num font-medium text-slate-900">
                            {l.action} · {l.entityType} #{l.entityId ?? '—'}
                          </span>
                          <span className="font-mono-num text-slate-500">
                            Admin #{l.adminUserId} · {new Date(l.createdAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
