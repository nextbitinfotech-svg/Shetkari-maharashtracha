import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FileText,
  Home,
  Languages,
  Lock,
  LogOut,
  MessageSquare,
  Play,
  ShieldCheck,
  Sprout,
  User as UserIcon,
  Video,
  Wallet,
} from 'lucide-react';
import {
  AskAdminView,
  DiseaseLibraryView,
  ExpenseDiaryView,
  FarmCalendarView,
  LiveSessionsView,
  PdfLibraryView,
} from '../components/FarmerToolsViews.tsx';
import { Card3D } from '../components/Card3D.tsx';
import { CheckoutModal, type CheckoutTarget } from '../components/CheckoutModal.tsx';
import { CropVisual } from '../components/CropVisual.tsx';
import { FarmerRegistrationModal } from '../components/FarmerRegistrationModal.tsx';
import { LoginView } from '../components/LoginView.tsx';
import { VideoEmbed, extractYouTubeId } from '../components/VideoEmbed.tsx';
import { getCropLocalizedDesc, getCropLocalizedName, getT } from '../i18n/translations.ts';
import { authFetch, logOut, optionalAuthFetch } from '../lib/firebase.ts';
import type {
  AppNotification,
  Chapter,
  ComboPlan,
  Course,
  Crop,
  CropGuidanceStages,
  DiseasePestItem,
  FarmCalendarEvent,
  FarmExpense,
  Inquiry,
  IntegrationStatus,
  LanguageCode,
  Lesson,
  LiveSession,
  OfferBanner,
  PaymentRecord,
  PdfResource,
  PublicPaymentConfig,
  Subscription,
  Testimonial,
  UserProfile,
} from '../types/platform.ts';

type FarmerView =
  | 'home'
  | 'crops'
  | 'crop_detail'
  | 'courses'
  | 'course_detail'
  | 'my_learning'
  | 'diseases'
  | 'live'
  | 'ask_admin'
  | 'expenses'
  | 'calendar'
  | 'pdfs'
  | 'notifications'
  | 'profile'
  | 'legal'
  | 'login';

interface FarmerAppProps {
  authReady: boolean;
  profileSyncing?: boolean;
  firebaseUid: string | null;
  userProfile: UserProfile | null;
  onUserProfileChange: (profile: UserProfile | null) => void;
  onOpenAdmin: () => void;
}

const DEFAULT_INTEGRATIONS: IntegrationStatus = {
  otp: { configured: false, provider: null },
  payments: {
    googlePlayVerificationConfigured: false,
    webGatewayConfigured: false,
    webGatewayProvider: null,
  },
  notifications: { fcmConfigured: false, inAppEnabled: true },
};

const DEFAULT_PUBLIC_PAYMENT_CONFIG: PublicPaymentConfig = {
  activeMode: 'razorpay',
  merchantName: 'शेतकरी महाराष्ट्राचा',
  upiId: null,
  qrImageUrl: null,
  enabledUpiApps: ['gpay', 'phonepe', 'paytm', 'any_upi'],
  razorpayDisplayLabel: 'Razorpay (UPI / Card / NetBanking / Wallet)',
  razorpayPaymentLink: null,
  instructionsMr: null,
};

const GUIDANCE_KEYS: Array<{ key: keyof CropGuidanceStages; labelMr: string; labelEn: string }> = [
  { key: 'introduction', labelMr: 'पीक परिचय', labelEn: 'Crop Introduction' },
  { key: 'landPreparation', labelMr: 'जमीन तयारी', labelEn: 'Land Preparation' },
  { key: 'seedSelection', labelMr: 'बियाणे निवड व बीजप्रक्रिया', labelEn: 'Seed Selection' },
  { key: 'sowing', labelMr: 'पेरणी / लागवड', labelEn: 'Sowing' },
  { key: 'fertilizerManagement', labelMr: 'खत व्यवस्थापन', labelEn: 'Fertilizer Management' },
  { key: 'irrigation', labelMr: 'सिंचन व्यवस्थापन', labelEn: 'Irrigation' },
  { key: 'diseaseIdentification', labelMr: 'रोग ओळख', labelEn: 'Disease Identification' },
  { key: 'pestManagement', labelMr: 'कीड व्यवस्थापन', labelEn: 'Pest Management' },
  { key: 'cropProtection', labelMr: 'पीक संरक्षण व काळजी', labelEn: 'Crop Protection' },
  { key: 'harvesting', labelMr: 'काढणी', labelEn: 'Harvesting' },
  { key: 'postHarvestGuidance', labelMr: 'काढणी पश्चात मार्गदर्शन', labelEn: 'Post-Harvest Guidance' },
  { key: 'advancedTechniques', labelMr: 'प्रगत शेती तंत्रज्ञान', labelEn: 'Advanced Techniques' },
];

export function FarmerApp({
  authReady,
  profileSyncing = false,
  firebaseUid,
  userProfile,
  onUserProfileChange,
  onOpenAdmin,
}: FarmerAppProps) {
  const adminTapRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });
  const handleCopyrightTap = () => {
    const now = Date.now();
    if (now - adminTapRef.current.lastTap > 2000) {
      adminTapRef.current.count = 1;
    } else {
      adminTapRef.current.count += 1;
    }
    adminTapRef.current.lastTap = now;
    if (adminTapRef.current.count >= 5) {
      adminTapRef.current.count = 0;
      onOpenAdmin();
    }
  };
  const [lang, setLang] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('sm_lang');
    if (saved === 'mr' || saved === 'hi' || saved === 'en') return saved;
    return 'mr';
  });
  const [showFirstLaunchLang, setShowFirstLaunchLang] = useState<boolean>(
    () => !localStorage.getItem('sm_lang'),
  );
  const t = getT(lang);

  const [view, setView] = useState<FarmerView>('home');
  const [returnView, setReturnView] = useState<FarmerView>('home');
  const [authLegalOpen, setAuthLegalOpen] = useState(false);
  const [syncRetrying, setSyncRetrying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [comboPlans, setComboPlans] = useState<ComboPlan[]>([]);
  const [offers, setOffers] = useState<OfferBanner[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [recentVideos, setRecentVideos] = useState<
    Array<{
      id: number;
      courseId: number;
      cropId?: number;
      cropSlug?: string | null;
      cropNameMr?: string | null;
      cropNameEn?: string | null;
      title: string;
      description?: string | null;
      durationMinutes: number;
      isFreePreview: boolean;
      videoSource?: string | null;
      videoRef?: string | null;
      unlocked?: boolean;
    }>
  >([]);
  const [homeVideoCropFilter, setHomeVideoCropFilter] = useState<number | 'all'>('all');
  const [launchOffer, setLaunchOffer] = useState<{
    enabled: boolean;
    limit: number;
    claimed: number;
    remaining: number;
    priceInr: number;
    comboPriceInr: number;
  } | null>(null);
  const [legalDocs, setLegalDocs] = useState<Record<string, string>>({});
  const [integrations, setIntegrations] = useState<IntegrationStatus>(DEFAULT_INTEGRATIONS);
  const [paymentConfig, setPaymentConfig] = useState<PublicPaymentConfig>(DEFAULT_PUBLIC_PAYMENT_CONFIG);

  // Farmer authenticated datasets
  const [myCourses, setMyCourses] = useState<Course[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [expenses, setExpenses] = useState<FarmExpense[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<FarmCalendarEvent[]>([]);
  const [diseases, setDiseases] = useState<DiseasePestItem[]>([]);
  const [pdfs, setPdfs] = useState<PdfResource[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Detail state
  const [selectedCropSlug, setSelectedCropSlug] = useState<string | null>(null);
  const [cropDetail, setCropDetail] = useState<{
    crop: Crop;
    hasAccess: boolean;
    courses: Course[];
    videos?: Lesson[];
    diseasesAndPests: DiseasePestItem[];
    pdfs: PdfResource[];
    recommendedCalendar: FarmCalendarEvent[];
  } | null>(null);
  const [activeCropVideo, setActiveCropVideo] = useState<Lesson | null>(null);
  const [activeStageKey, setActiveStageKey] = useState<keyof CropGuidanceStages>('introduction');

  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [courseDetail, setCourseDetail] = useState<{
    course: Course;
    crop: Crop | null;
    hasAccess: boolean;
    chapters: Chapter[];
    lessons: Lesson[];
  } | null>(null);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<number>>(new Set());

  const [cropSearch, setCropSearch] = useState('');
  const [seasonFilter, setSeasonFilter] = useState('all');
  const [diseaseCropFilter, setDiseaseCropFilter] = useState<number | null>(null);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deletionReason, setDeletionReason] = useState('');
  const [deletionDone, setDeletionDone] = useState(false);

  const loadPublicData = useCallback(async () => {
    try {
      const [bootResp, disResp, pdfResp] = await Promise.all([
        optionalAuthFetch('/api/bootstrap'),
        optionalAuthFetch('/api/diseases'),
        optionalAuthFetch('/api/pdfs'),
      ]);
      if (bootResp.ok) {
        const data = await bootResp.json();
        setCrops(data.crops ?? []);
        setCourses(data.courses ?? []);
        setComboPlans(data.comboPlans ?? []);
        setOffers(data.offersAndBanners ?? []);
        setLiveSessions(data.liveSessions ?? []);
        setTestimonials(data.testimonials ?? []);
        setRecentVideos(data.recentVideos ?? []);
        if (data.launchOffer) setLaunchOffer(data.launchOffer);
        setLegalDocs((data.settings?.legal as Record<string, string>) ?? {});
        if (data.integrations) setIntegrations(data.integrations);
        if (data.paymentConfig) setPaymentConfig(data.paymentConfig);
      }
      if (disResp.ok) {
        const d = await disResp.json();
        setDiseases(d.items ?? []);
      }
      if (pdfResp.ok) {
        const p = await pdfResp.json();
        setPdfs(p.pdfs ?? []);
      }
    } catch (err) {
      console.error('Failed loading public data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFarmerData = useCallback(async () => {
    if (!firebaseUid) {
      setMyCourses([]);
      setSubscriptions([]);
      setPayments([]);
      setInquiries([]);
      setExpenses([]);
      setCalendarEvents([]);
      setNotifications([]);
      setCompletedLessonIds(new Set());
      return;
    }
    try {
      const [mcResp, subResp, inqResp, expResp, calResp, notResp] = await Promise.all([
        authFetch('/api/learning/my-courses'),
        authFetch('/api/subscriptions'),
        authFetch('/api/inquiries'),
        authFetch('/api/expenses'),
        authFetch('/api/calendar'),
        authFetch('/api/notifications'),
      ]);
      if (mcResp.ok) {
        const d = await mcResp.json();
        setMyCourses(d.courses ?? []);
        const done = new Set<number>();
        for (const p of d.progress ?? []) {
          if (p.completed) done.add(p.lessonId);
        }
        setCompletedLessonIds(done);
      }
      if (subResp.ok) {
        const d = await subResp.json();
        setSubscriptions(d.subscriptions ?? []);
        setPayments(d.payments ?? []);
      }
      if (inqResp.ok) {
        const d = await inqResp.json();
        setInquiries(d.inquiries ?? []);
      }
      if (expResp.ok) {
        const d = await expResp.json();
        setExpenses(d.expenses ?? []);
      }
      if (calResp.ok) {
        const d = await calResp.json();
        setCalendarEvents(d.events ?? []);
      }
      if (notResp.ok) {
        const d = await notResp.json();
        setNotifications(d.notifications ?? []);
      }
    } catch (err) {
      console.error('Failed loading farmer records:', err);
    }
  }, [firebaseUid]);

  useEffect(() => {
    if (!authReady) return;
    loadPublicData();
    loadFarmerData();
  }, [authReady, firebaseUid, loadPublicData, loadFarmerData]);

  useEffect(() => {
    if (userProfile?.preferredLanguage && !localStorage.getItem('sm_lang_manual')) {
      setLang(userProfile.preferredLanguage);
    }
  }, [userProfile]);

  async function handleSelectLanguage(next: LanguageCode) {
    setLang(next);
    localStorage.setItem('sm_lang', next);
    localStorage.setItem('sm_lang_manual', '1');
    setShowFirstLaunchLang(false);
    if (firebaseUid) {
      try {
        const resp = await authFetch('/api/farmer/language', {
          method: 'PUT',
          body: JSON.stringify({ preferredLanguage: next }),
        });
        if (resp.ok) {
          const data = await resp.json();
          onUserProfileChange(data.user);
        }
      } catch {
        // Non-blocking
      }
    }
  }

  function handleSignIn() {
    setAuthError(null);
    if (view !== 'login') {
      setReturnView(view);
    }
    setView('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  useEffect(() => {
    if (firebaseUid && view === 'login') {
      setView(returnView === 'login' ? 'home' : returnView);
    }
  }, [firebaseUid, view, returnView]);

  async function openCropDetail(slug: string) {
    setSelectedCropSlug(slug);
    setActiveCropVideo(null);
    setView('crop_detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const resp = await optionalAuthFetch(`/api/crops/${slug}`);
    if (resp.ok) {
      const data = await resp.json();
      setCropDetail(data);
      const firstPlayable =
        data.videos?.find((v: Lesson) => v.unlocked) ?? data.videos?.[0] ?? null;
      setActiveCropVideo(firstPlayable);
    }
  }

  async function openCourseDetail(courseId: number) {
    setSelectedCourseId(courseId);
    setView('course_detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const resp = await optionalAuthFetch(`/api/courses/${courseId}`);
    if (resp.ok) {
      const data = await resp.json();
      setCourseDetail(data);
      const firstPlayable =
        data.lessons?.find((l: Lesson) => l.unlocked) ?? data.lessons?.[0] ?? null;
      setActiveLesson(firstPlayable);
    }
  }

  async function toggleLessonComplete(lesson: Lesson) {
    if (!firebaseUid) {
      handleSignIn();
      return;
    }
    const nextState = !completedLessonIds.has(lesson.id);
    const resp = await authFetch('/api/learning/progress', {
      method: 'POST',
      body: JSON.stringify({
        lessonId: lesson.id,
        courseId: lesson.courseId,
        completed: nextState,
      }),
    });
    if (resp.ok) {
      setCompletedLessonIds((prev) => {
        const copy = new Set(prev);
        if (nextState) copy.add(lesson.id);
        else copy.delete(lesson.id);
        return copy;
      });
      await loadFarmerData();
    }
  }

  async function markNotificationRead(id: number) {
    await authFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  }

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;
  const activeHeroBanner = offers.find((o) => o.placement === 'hero');
  const activePromoBanner = offers.find((o) => o.placement === 'promo_banner');
  const primaryCombo = comboPlans[0] ?? null;
  const hasActiveSubscription =
    userProfile?.role === 'admin' ||
    subscriptions.some((s) => s.status === 'active' && new Date(s.expiresAt).getTime() > Date.now());

  const filteredCrops = crops.filter((c) => {
    const q = cropSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.nameEn.toLowerCase().includes(q) ||
      c.nameMr.toLowerCase().includes(q) ||
      c.nameHi.toLowerCase().includes(q);
    const matchesSeason =
      seasonFilter === 'all' || c.season.toLowerCase() === seasonFilter.toLowerCase();
    return matchesSearch && matchesSeason;
  });

  function navigateTo(nextView: FarmerView) {
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function retryProfileSync() {
    setSyncRetrying(true);
    try {
      const resp = await authFetch('/api/auth/sync', { method: 'POST' });
      if (resp.ok) {
        const data = await resp.json();
        onUserProfileChange(data.user ?? null);
      }
    } finally {
      setSyncRetrying(false);
    }
  }

  // 1. Wait for Firebase Auth initialization (or active session sync) before choosing Login vs Home
  if (!authReady || (firebaseUid && profileSyncing && !userProfile)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-[#d2e2ed] via-[#eef3f5] to-[#f8faf9] px-6">
        <div className="flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-b from-[#134e2e] via-[#0B3B22] to-[#061c10] p-3 text-center shadow-[0_18px_40px_rgba(11,59,34,0.25)] ring-[5px] ring-amber-400">
          <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-amber-300/35 px-2">
            <Sprout className="h-10 w-10 text-amber-300" strokeWidth={2.2} />
            <span className="mt-1 font-display text-xs font-extrabold text-amber-300">शेतकरी</span>
            <span className="font-display text-[10px] font-bold text-white">महाराष्ट्राचा</span>
          </div>
        </div>
      </div>
    );
  }

  // 2. Entry Gate: Signed-out visitors ALWAYS land directly on Login / Registration screen
  if (!firebaseUid) {
    if (authLegalOpen) {
      return (
        <div className="min-h-screen bg-[#F4F6F1] px-4 py-8 text-[#112018] sm:px-6">
          <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-[#DCE3D6] bg-white p-6 shadow-xs">
            <button
              type="button"
              onClick={() => setAuthLegalOpen(false)}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-bold text-[#0B3B22]"
            >
              <ArrowLeft className="h-4 w-4" /> {t.back}
            </button>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#0B3B22]">{t.privacyPolicy}</h1>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {legalDocs.privacyPolicy || t.loading}
              </p>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <h2 className="font-display text-xl font-extrabold text-[#0B3B22]">{t.termsConditions}</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {legalDocs.termsAndConditions || t.loading}
              </p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <LoginView
        lang={lang}
        brandName={t.brandName}
        hideBack
        onOpenLegal={() => setAuthLegalOpen(true)}
        onAdminTap={handleCopyrightTap}
        onSuccess={() => {
          setAuthLegalOpen(false);
          setView('home');
        }}
      />
    );
  }

  // 3. Authenticated but profile sync still pending / retriable
  if (!userProfile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-[#d2e2ed] via-[#eef3f5] to-[#f8faf9] px-6 text-center">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#0B3B22] text-amber-300 ring-4 ring-amber-400/80">
            <Sprout className="h-8 w-8" />
          </div>
          <h2 className="font-display text-lg font-extrabold text-[#0B3B22]">{t.brandName}</h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {syncRetrying
              ? t.loading
              : 'खात्याची माहिती लोड करताना अडचण आली. कृपया पुन्हा प्रयत्न करा.'}
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={syncRetrying}
              onClick={retryProfileSync}
              className="min-h-[44px] w-full rounded-xl bg-[#0B3B22] px-4 py-2 text-sm font-bold text-white hover:bg-[#061c10] disabled:opacity-60"
            >
              {syncRetrying ? t.loading : 'पुन्हा प्रयत्न करा'}
            </button>
            <button
              type="button"
              onClick={() => logOut()}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. First-time Farmer Registration Gate: Home Page stays hidden until registration completes
  if (!userProfile.profileCompleted) {
    return (
      <FarmerRegistrationModal
        open
        fullScreen
        onClose={() => {}}
        user={userProfile}
        lang={lang}
        integrations={integrations}
        onSignOut={() => logOut()}
        onSaved={(updated) => {
          onUserProfileChange(updated);
          if (updated.preferredLanguage) {
            setLang(updated.preferredLanguage);
            localStorage.setItem('sm_lang', updated.preferredLanguage);
            setShowFirstLaunchLang(false);
          }
          setView('home');
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  return (
    <div className="app-canvas-3d min-h-screen pb-20 text-[#0e1d15] md:pb-10">
      {/* Desktop Top Bar (3-zone contract: Brand — 5 single-line nav links — 1 Primary Action) */}
      <header className="nav-3d-top sticky top-0 z-30 hidden md:block">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-[#0B3B22] whitespace-nowrap shrink-0"
          >
            <span className="icon-3d-green flex h-9 w-9 items-center justify-center rounded-xl text-amber-300">
              <Sprout className="h-4.5 w-4.5" />
            </span>
            <span>{t.brandName}</span>
          </button>

          <nav className="flex items-center gap-6 text-sm font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0B3B22] ${
                view === 'home' ? 'text-[#0B3B22] underline decoration-amber-500 decoration-2 underline-offset-8' : ''
              }`}
            >
              {t.navHome}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('crops')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0B3B22] ${
                view === 'crops' || view === 'crop_detail'
                  ? 'text-[#0B3B22] underline decoration-amber-500 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              {t.navCrops}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('courses')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0B3B22] ${
                view === 'courses' || view === 'course_detail' || view === 'my_learning'
                  ? 'text-[#0B3B22] underline decoration-amber-500 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              {t.navCourses}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('expenses')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0B3B22] ${
                view === 'expenses' || view === 'calendar' || view === 'diseases' || view === 'pdfs'
                  ? 'text-[#0B3B22] underline decoration-amber-500 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              {t.navTools}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('live')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0B3B22] ${
                view === 'live' ? 'text-[#0B3B22] underline decoration-amber-500 decoration-2 underline-offset-8' : ''
              }`}
            >
              {t.navLive}
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('profile')}
              className="btn-3d-green inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0"
            >
              <UserIcon className="h-3.5 w-3.5 text-amber-300" />
              <span>{userProfile.fullName?.split(' ')[0] || t.navProfile}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Top Header (compact 48px to obey <= 15% mobile sticky cap alongside 56px bottom nav) */}
      <header className="nav-3d-top sticky top-0 z-30 flex h-12 items-center justify-between px-4 md:hidden">
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className="flex min-w-0 items-center gap-2 font-display text-[15px] font-extrabold text-[#0B3B22]"
        >
          <span className="icon-3d-green flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-amber-300">
            <Sprout className="h-3.5 w-3.5" />
          </span>
          <span className="truncate">{t.brandName}</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const order: LanguageCode[] = ['mr', 'hi', 'en'];
              const next = order[(order.indexOf(lang) + 1) % order.length];
              handleSelectLanguage(next);
            }}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2 text-xs font-semibold text-slate-700"
            aria-label="Switch Language"
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={() => navigateTo('notifications')}
            className="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-700"
            aria-label={t.notifications}
          >
            <Bell className="h-4 w-4" />
            {unreadNotifications > 0 && (
              <span className="font-mono-num ml-0.5 text-[10px] font-bold text-emerald-800">
                {unreadNotifications}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:py-8">
        {/* Non-blocking first-launch language bar */}
        {showFirstLaunchLang && (
          <section className="mb-5 rounded-2xl border border-emerald-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Languages className="h-4 w-4 text-emerald-800" />
                <span>तुमची भाषा निवडा / अपनी भाषा चुनें / Select Language</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(['mr', 'hi', 'en'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleSelectLanguage(code)}
                    className={`min-h-[40px] rounded-xl border px-4 py-1.5 text-xs font-semibold transition-colors ${
                      lang === code
                        ? 'border-emerald-900 bg-emerald-900 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {code === 'mr' ? 'मराठी' : code === 'hi' ? 'हिन्दी' : 'English'}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Complete profile gentle inline prompt if signed in without completed registration */}
        {firebaseUid && userProfile && !userProfile.profileCompleted && (
          <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4">
            <div>
              <p className="text-sm font-semibold text-emerald-950">{t.registerProfileTitle}</p>
              <p className="text-xs text-emerald-900">
                Complete your district, taluka, village, and mobile details for personalized crop updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="min-h-[44px] rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Complete Registration
            </button>
          </section>
        )}

        {authError && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {authError}
          </div>
        )}

        {loading ? (
          <div className="space-y-6">
            <div className="h-64 w-full animate-pulse rounded-3xl bg-slate-200" />
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-52 animate-pulse rounded-2xl bg-slate-200" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {view === 'home' && (
              <div className="animate-3d-enter space-y-4 sm:space-y-6">
                {/* 1. Compact Hero Banner */}
                <section className="relative overflow-hidden rounded-3xl bg-[#071f12] text-white shadow-[0_14px_30px_rgba(7,31,18,0.18)]">
                  <img
                    src={
                      activeHeroBanner?.imageUrl ||
                      '/src/assets/images/hero_maharashtra_farm_1797480376063.jpg'
                    }
                    alt={t.brandName}
                    referrerPolicy="no-referrer"
                    className="h-[225px] w-full object-cover sm:h-[265px]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#061c10]/95 via-[#061c10]/55 to-[#061c10]/20" />
                  <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-7">
                    <p className="text-[11px] font-semibold tracking-wide text-amber-300 sm:text-xs">
                      {t.brandName} · {t.brandTagline}
                    </p>
                    <h1
                      className="mt-1 max-w-2xl font-display text-xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl"
                      style={{ textWrap: 'balance' }}
                    >
                      {activeHeroBanner?.title || t.heroTitle}
                    </h1>
                    <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => navigateTo('crops')}
                        className="btn-3d-gold min-h-[40px] rounded-xl bg-amber-400 px-5 py-2 text-xs font-extrabold text-[#071f12] hover:bg-amber-300 sm:text-sm"
                      >
                        {activeHeroBanner?.ctaLabel || t.exploreCrops}
                      </button>
                      {primaryCombo && (
                        <button
                          type="button"
                          onClick={() =>
                            setCheckoutTarget({
                              planType: 'all_crops_combo',
                              comboPlanId: primaryCombo.id,
                              title: primaryCombo.title,
                              priceInr: primaryCombo.priceInr,
                              durationDays: primaryCombo.accessDurationDays,
                              benefits: primaryCombo.includedFeatures ?? [],
                            })
                          }
                          className="min-h-[40px] rounded-xl border border-white/35 bg-[#071f12]/55 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm transition-colors hover:bg-[#071f12]/75 sm:text-sm"
                        >
                          {t.viewCombo}
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                {/* Compact 3D Quick-Hub — All tools in minimal space */}
                <section aria-label="Quick Farm Tools" className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-extrabold tracking-tight text-[#0B3B22] sm:text-base">
                      {lang === 'en'
                        ? 'All Farm Tools'
                        : lang === 'hi'
                          ? 'सभी कृषि सुविधाएँ'
                          : 'सर्व शेती सुविधा'}
                    </h2>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigateTo('pdfs')}
                        className="tile-3d inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#0B3B22]"
                      >
                        <FileText className="h-3.5 w-3.5 text-amber-600" />
                        <span>PDF ({pdfs.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo('live')}
                        className="tile-3d inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#0B3B22]"
                      >
                        <Video className="h-3.5 w-3.5 text-emerald-700" />
                        <span>
                          {lang === 'en' ? 'Live' : lang === 'hi' ? 'लाइव' : 'लाईव्ह'} (
                          {liveSessions.length})
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-2.5">
                    {[
                      {
                        key: 'crops' as const,
                        label: lang === 'en' ? 'Crops' : lang === 'hi' ? 'फसलें' : 'पिके',
                        count: crops.length,
                        icon: Sprout,
                        gold: false,
                      },
                      {
                        key: 'courses' as const,
                        label: lang === 'en' ? 'Courses' : lang === 'hi' ? 'कोर्स' : 'कोर्सेस',
                        count: courses.length,
                        icon: BookOpen,
                        gold: true,
                      },
                      {
                        key: 'diseases' as const,
                        label: lang === 'en' ? 'Pests' : lang === 'hi' ? 'रोग-कीट' : 'रोग-कीड',
                        count: diseases.length,
                        icon: ShieldCheck,
                        gold: false,
                      },
                      {
                        key: 'expenses' as const,
                        label: lang === 'en' ? 'Expenses' : lang === 'hi' ? 'खर्च डायरी' : 'खर्च डायरी',
                        count: expenses.length,
                        icon: Wallet,
                        gold: true,
                      },
                      {
                        key: 'calendar' as const,
                        label: lang === 'en' ? 'Calendar' : lang === 'hi' ? 'कैलेंडर' : 'कॅलेंडर',
                        count: calendarEvents.length,
                        icon: Calendar,
                        gold: false,
                      },
                      {
                        key: 'ask_admin' as const,
                        label: lang === 'en' ? 'Expert' : lang === 'hi' ? 'विशेषज्ञ' : 'तज्ज्ञ सल्ला',
                        count: inquiries.length,
                        icon: MessageSquare,
                        gold: true,
                      },
                    ].map((tile) => {
                      const Icon = tile.icon;
                      const isLockedTile = tile.key === 'ask_admin' && !hasActiveSubscription;
                      return (
                        <Card3D key={tile.key} maxTilt={7} className="rounded-2xl">
                          <button
                            type="button"
                            onClick={() => navigateTo(tile.key)}
                            className="tile-3d relative flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-2.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:py-3"
                          >
                            {isLockedTile && (
                              <span
                                aria-label="Locked"
                                className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-amber-400 text-[#071f12] shadow-sm"
                              >
                                <Lock className="h-3 w-3" />
                              </span>
                            )}
                            <span
                              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                                tile.gold
                                  ? 'icon-3d-gold text-[#071f12]'
                                  : 'icon-3d-green text-amber-300'
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="max-w-full truncate text-[11px] font-bold leading-tight text-[#0B3B22] sm:text-xs">
                              {tile.label}
                            </span>
                            <span className="font-mono-num text-[10px] font-semibold leading-none text-slate-500">
                              {isLockedTile
                                ? launchOffer?.enabled
                                  ? `₹${launchOffer.priceInr}+`
                                  : lang === 'en'
                                    ? 'Locked'
                                    : 'लॉक'
                                : tile.count}
                            </span>
                          </button>
                        </Card3D>
                      );
                    })}
                  </div>
                </section>

                {/* Genuine Admin-managed active promotional offer banner (if any) */}
                {activePromoBanner && (
                  <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold text-emerald-800">
                          {activePromoBanner.validUntil
                            ? `Valid until ${activePromoBanner.validUntil}`
                            : 'Official Announcement'}
                        </p>
                        <h2 className="mt-0.5 text-base font-bold text-slate-900">
                          {activePromoBanner.title}
                        </h2>
                        {activePromoBanner.subtitle && (
                          <p className="mt-0.5 text-sm text-slate-700">{activePromoBanner.subtitle}</p>
                        )}
                        {activePromoBanner.terms && (
                          <p className="mt-1 text-xs text-slate-500">{activePromoBanner.terms}</p>
                        )}
                      </div>
                      {primaryCombo && (
                        <button
                          type="button"
                          onClick={() =>
                            setCheckoutTarget({
                              planType: 'all_crops_combo',
                              comboPlanId: primaryCombo.id,
                              title: primaryCombo.title,
                              priceInr: primaryCombo.priceInr,
                              durationDays: primaryCombo.accessDurationDays,
                              benefits: primaryCombo.includedFeatures ?? [],
                            })
                          }
                          className="min-h-[44px] rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white"
                        >
                          {activePromoBanner.ctaLabel || t.viewCombo}
                        </button>
                      )}
                    </div>
                  </section>
                )}

                {/* Real DB-backed Launch Offer Banner with ON/OFF toggle and TWO Clear Options */}
                {launchOffer && launchOffer.enabled && launchOffer.remaining > 0 && (
                  <Card3D maxTilt={4} className="rounded-2xl sm:rounded-3xl">
                    <section className="surface-3d-dark shimmer-3d rounded-2xl p-4 text-white sm:rounded-3xl sm:p-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                        <div className="w-full sm:min-w-0 sm:flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold tracking-wide text-amber-300">
                              {lang === 'en'
                                ? `First ${launchOffer.limit} Farmers Launch Offer`
                                : lang === 'hi'
                                  ? `पहले ${launchOffer.limit} किसानों के लिए विशेष ऑफर`
                                  : `पहिले ${launchOffer.limit} शेतकरी विशेष ऑफर`}
                            </p>
                            <span className="font-mono-num text-[11px] font-bold text-amber-300 sm:hidden">
                              {launchOffer.claimed}/{launchOffer.limit}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="font-price text-2xl font-extrabold leading-none text-amber-300 sm:text-3xl">
                              ₹{launchOffer.priceInr}
                            </span>
                            <span className="text-xs font-semibold text-emerald-100 sm:text-sm">
                              / {lang === 'en' ? 'year per crop' : lang === 'hi' ? 'वर्ष प्रति फसल' : 'वर्ष प्रत्येक पीक'}
                            </span>
                            <span className="text-[11px] font-medium text-emerald-200/90 sm:text-xs">
                              ·{' '}
                              {lang === 'en'
                                ? `Combo ₹${launchOffer.comboPriceInr}`
                                : `कॉम्बो फक्त ₹${launchOffer.comboPriceInr}`}
                            </span>
                          </div>
                          <div className="mt-2.5 w-full sm:max-w-sm">
                            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-emerald-100/90">
                              <span>
                                {lang === 'en'
                                  ? `${launchOffer.remaining} of ${launchOffer.limit} spots left`
                                  : lang === 'hi'
                                    ? `${launchOffer.remaining} / ${launchOffer.limit} स्थान शेष`
                                    : `फक्त ${launchOffer.remaining} / ${launchOffer.limit} जागा शिल्लक`}
                              </span>
                              <span className="hidden font-mono-num text-amber-300 sm:inline">
                                {launchOffer.claimed}/{launchOffer.limit}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                              <div
                                className="h-full rounded-full bg-amber-400 transition-all duration-500"
                                style={{
                                  width: `${Math.min(100, Math.max(4, Math.round((launchOffer.claimed / launchOffer.limit) * 100)))}%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-2.5">
                          <button
                            type="button"
                            onClick={() => navigateTo('crops')}
                            className="btn-3d-gold glow-3d-gold min-h-[42px] whitespace-nowrap rounded-xl px-3 py-2 text-xs font-extrabold text-[#071f12] sm:min-h-[46px] sm:px-4 sm:text-sm"
                          >
                            {lang === 'en'
                              ? `Any Crop ₹${launchOffer.priceInr}`
                              : `कोणतेही पीक ₹${launchOffer.priceInr}`}
                          </button>
                          {primaryCombo && (
                            <button
                              type="button"
                              onClick={() =>
                                setCheckoutTarget({
                                  planType: 'all_crops_combo',
                                  comboPlanId: primaryCombo.id,
                                  title: primaryCombo.title,
                                  priceInr: primaryCombo.priceInr,
                                  durationDays: primaryCombo.accessDurationDays,
                                  benefits: primaryCombo.includedFeatures ?? [],
                                })
                              }
                              className="min-h-[42px] whitespace-nowrap rounded-xl border border-amber-300/60 bg-white/10 px-3 py-2 text-xs font-bold text-amber-200 transition-colors hover:bg-white/20 sm:min-h-[46px] sm:px-4 sm:text-sm"
                            >
                              {lang === 'en'
                                ? `Combo ₹${primaryCombo.priceInr}`
                                : `कॉम्बो ₹${primaryCombo.priceInr}`}
                            </button>
                          )}
                        </div>
                      </div>
                    </section>
                  </Card3D>
                )}

                {/* 2. All Crops — 3-Across Interactive 3D Square Cube Cards (Sequence Order, No Slice) */}
                <section>
                  <div className="mb-4 flex items-end justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-extrabold tracking-tight text-[#0B3B22] sm:text-2xl">
                        {t.featuredCrops} ({crops.length})
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">{t.allCropsSubtitle}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 sm:gap-4 lg:gap-5">
                    {crops.map((crop) => (
                      <Card3D key={crop.id} maxTilt={8} className="rounded-2xl sm:rounded-3xl">
                        <button
                          type="button"
                          onClick={() => openCropDetail(crop.slug)}
                          className="group relative aspect-square w-full overflow-hidden rounded-2xl bg-[#0B3B22] text-left shadow-[0_10px_24px_rgba(11,59,34,0.16)] ring-1 ring-[#0B3B22]/15 transition-shadow duration-200 hover:shadow-[0_18px_36px_rgba(11,59,34,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:rounded-3xl"
                        >
                          <CropVisual
                            imageUrl={crop.imageUrl}
                            slug={crop.slug}
                            alt={getCropLocalizedName(crop, lang)}
                            className="h-full w-full"
                            hideBadge
                          />

                          {/* Deep emerald scrim for WCAG AA contrast on photography & fallback artwork */}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#061c10]/95 via-[#061c10]/30 to-[#061c10]/15 transition-opacity duration-200 group-hover:from-[#061c10]" />

                          {/* High-visibility Harvest Gold 3D price medallion */}
                          <div className="badge-3d-gold absolute right-2 top-2 rounded-lg px-1.5 py-0.5 sm:right-3 sm:top-3 sm:rounded-xl sm:px-2.5 sm:py-1">
                            <span className="font-price block text-[11px] font-extrabold leading-none text-[#071f12] sm:text-sm">
                              ₹{crop.subscriptionPriceInr}
                            </span>
                          </div>

                          {/* Crop Title & quiet metadata anchored at bottom of cube */}
                          <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-4 lg:p-5">
                            <h3 className="truncate font-display text-[13px] font-extrabold leading-tight tracking-tight text-white sm:text-lg lg:text-xl">
                              {getCropLocalizedName(crop, lang)}
                            </h3>
                            <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] font-medium text-emerald-100/90 sm:mt-1 sm:text-xs">
                              <span className="truncate">
                                {crop.season}
                                <span className="hidden sm:inline"> · {crop.accessDurationDays}d</span>
                              </span>
                              <ChevronRight
                                className="hidden h-4 w-4 shrink-0 text-amber-300 transition-transform duration-200 group-hover:translate-x-0.5 sm:block"
                                aria-hidden="true"
                              />
                            </div>
                          </div>
                        </button>
                      </Card3D>
                    ))}
                  </div>
                </section>

                {/* 3. Continue Learning (only if farmer has active unlocked courses) */}
                {firebaseUid && myCourses.length > 0 && (
                  <section>
                    <h2 className="mb-4 text-xl font-bold text-slate-900">{t.continueLearning}</h2>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                      {myCourses.map((course) => {
                        const pct = course.totalLessons
                          ? Math.round(((course.completedLessons ?? 0) / course.totalLessons) * 100)
                          : 0;
                        return (
                          <button
                            key={course.id}
                            type="button"
                            onClick={() => openCourseDetail(course.id)}
                            className="surface-3d rounded-2xl p-4 text-left hover:shadow-sm"
                          >
                            <p className="text-xs font-medium text-emerald-800">
                              {course.completedLessons ?? 0} / {course.totalLessons ?? 0} lessons
                            </p>
                            <h3 className="mt-1 font-semibold text-slate-900">{course.title}</h3>
                            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full bg-emerald-800"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Continue Learning (when active) above */}

                {/* 5. Popular Courses & New Video Lessons */}
                <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <div className="mb-4 flex items-center justify-between">
                      <h2 className="font-display text-xl font-extrabold tracking-tight text-[#0B3B22]">
                        {t.popularCourses}
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigateTo('courses')}
                        className="text-xs font-bold text-[#0B3B22] hover:underline"
                      >
                        View All
                      </button>
                    </div>
                    {courses.length === 0 ? (
                      <div className="rounded-2xl border border-[#DCE3D6] bg-white p-8 text-center text-sm text-slate-600">
                        {t.noCoursesYet}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {courses.slice(0, 4).map((course) => {
                          const crop = crops.find((c) => c.id === course.cropId);
                          return (
                            <button
                              key={course.id}
                              type="button"
                              onClick={() => openCourseDetail(course.id)}
                              className="surface-3d-hover group flex flex-col overflow-hidden rounded-2xl text-left"
                            >
                              <div className="relative w-full overflow-hidden">
                                <CropVisual
                                  imageUrl={course.thumbnailUrl || crop?.imageUrl || null}
                                  slug={crop?.slug || 'course'}
                                  alt={course.title}
                                  className="h-40 w-full"
                                  hideBadge
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-[#061c10]/65 via-transparent to-transparent" />
                                <span className="badge-3d-gold absolute right-3 top-3 rounded-xl px-2.5 py-1 font-price text-sm font-extrabold leading-none text-[#071f12]">
                                  ₹{course.priceInr}
                                </span>
                              </div>
                              <div className="flex flex-1 flex-col p-4">
                                <p className="text-xs font-semibold text-emerald-800">
                                  {crop ? getCropLocalizedName(crop, lang) : t.navCourses}
                                </p>
                                <h3 className="mt-1 font-display text-base font-bold leading-snug text-[#112018] group-hover:text-[#0B3B22]">
                                  {course.title}
                                </h3>
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                                  {course.description}
                                </p>
                                <div className="mt-auto flex items-center justify-between border-t border-[#ECEFE7] pt-3">
                                  <span className="font-price text-lg font-extrabold text-[#0B3B22]">
                                    ₹{course.priceInr}
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#0B3B22] px-3 py-1.5 text-xs font-bold text-white transition-colors group-hover:bg-[#061c10]">
                                    {t.buyCropPlan} <ChevronRight className="h-3.5 w-3.5 text-amber-300" />
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-6 lg:col-span-5">
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-xl font-bold text-slate-900">{t.newVideos}</h2>
                        {crops.length > 0 && recentVideos.length > 0 && (
                          <select
                            value={homeVideoCropFilter === 'all' ? 'all' : String(homeVideoCropFilter)}
                            onChange={(e) =>
                              setHomeVideoCropFilter(
                                e.target.value === 'all' ? 'all' : Number(e.target.value),
                              )
                            }
                            aria-label={t.selectCrop}
                            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                          >
                            <option value="all">सर्व पिके / All Crops</option>
                            {crops.map((c) => (
                              <option key={c.id} value={c.id}>
                                {getCropLocalizedName(c, lang)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      {(() => {
                        const filteredHomeVideos = recentVideos.filter(
                          (v) => homeVideoCropFilter === 'all' || v.cropId === homeVideoCropFilter,
                        );
                        if (filteredHomeVideos.length === 0) {
                          return (
                            <div className="surface-3d rounded-2xl p-6 text-center text-sm text-slate-600">
                              {t.noVideosYet}
                            </div>
                          );
                        }
                        return (
                          <div className="divide-y divide-slate-200 surface-3d rounded-2xl">
                            {filteredHomeVideos.slice(0, 5).map((v) => {
                              const ytId = v.unlocked && v.videoRef ? extractYouTubeId(v.videoRef) : null;
                              return (
                                <div
                                  key={v.id}
                                  className="flex items-center justify-between gap-2 p-3.5 hover:bg-slate-50"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      v.cropSlug ? openCropDetail(v.cropSlug) : openCourseDetail(v.courseId)
                                    }
                                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                  >
                                    <Play className="h-4 w-4 shrink-0 text-emerald-800" />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {v.cropNameMr && (
                                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                                            {lang === 'en' ? v.cropNameEn || v.cropNameMr : v.cropNameMr}
                                          </span>
                                        )}
                                        <p className="truncate text-sm font-medium text-slate-900">{v.title}</p>
                                      </div>
                                      {v.description && (
                                        <p className="truncate text-xs text-slate-600">{v.description}</p>
                                      )}
                                      <p className="text-[11px] text-slate-500">
                                        {v.durationMinutes} min · {v.isFreePreview ? t.freePreview : 'Course Video'}
                                      </p>
                                    </div>
                                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                                  </button>
                                  {ytId && (
                                    <a
                                      href={`https://www.youtube.com/watch?v=${ytId}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-500"
                                    >
                                      YouTube <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-xl font-bold text-slate-900">{t.upcomingLive}</h2>
                        <button
                          type="button"
                          onClick={() => navigateTo('live')}
                          className="text-xs font-semibold text-emerald-900 hover:underline"
                        >
                          All
                        </button>
                      </div>
                      {liveSessions.length === 0 ? (
                        <div className="surface-3d rounded-2xl p-6 text-center text-sm text-slate-600">
                          {t.noLiveYet}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {liveSessions.slice(0, 2).map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => navigateTo('live')}
                              className="w-full surface-3d rounded-2xl p-4 text-left hover:border-emerald-300"
                            >
                              <div className="flex items-center justify-between text-xs text-slate-500">
                                <span className="font-semibold text-emerald-800">{s.status.toUpperCase()}</span>
                                <span className="font-mono-num">
                                  {new Date(s.scheduledAt).toLocaleDateString()}
                                </span>
                              </div>
                              <p className="mt-1 font-semibold text-slate-900">{s.title}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* 6. All Crops Combo Promotional Section */}
                {primaryCombo && (
                  <Card3D maxTilt={3} className="rounded-3xl">
                    <section className="surface-3d-dark overflow-hidden rounded-3xl text-white">
                      <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
                        <div className="relative lg:col-span-5">
                          <img
                            src="/src/assets/images/combo_all_crops_banner_1797480375965.jpg"
                            alt={primaryCombo.title}
                            referrerPolicy="no-referrer"
                            className="h-56 w-full object-cover lg:h-full"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#061c10]/60 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#0B3B22]/40" />
                        </div>
                        <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-10">
                          <p className="text-xs font-bold tracking-wide text-amber-300">
                            {t.comboSectionTitle}
                          </p>
                          <h2 className="mt-1.5 font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                            {primaryCombo.title}
                          </h2>
                          <p className="mt-2.5 text-sm leading-relaxed text-emerald-100/90">
                            {primaryCombo.description}
                          </p>
                          <ul className="mt-5 grid grid-cols-1 gap-2.5 text-xs text-emerald-50 sm:grid-cols-2">
                            {(primaryCombo.includedFeatures ?? []).map((f, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-7 flex flex-wrap items-center gap-5">
                            <div>
                              <span className="font-price text-3xl font-extrabold text-amber-300 sm:text-4xl">
                                ₹{primaryCombo.priceInr}
                              </span>
                              <span className="ml-2 text-xs font-medium text-emerald-100/80">
                                / {primaryCombo.accessDurationDays} {t.daysAccess}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setCheckoutTarget({
                                  planType: 'all_crops_combo',
                                  comboPlanId: primaryCombo.id,
                                  title: primaryCombo.title,
                                  priceInr: primaryCombo.priceInr,
                                  durationDays: primaryCombo.accessDurationDays,
                                  benefits: primaryCombo.includedFeatures ?? [],
                                })
                              }
                              className="btn-3d-gold min-h-[46px] rounded-xl px-6 py-2.5 text-sm font-extrabold text-[#071f12]"
                            >
                              {t.buyComboPlan}
                            </button>
                          </div>
                        </div>
                      </div>
                    </section>
                  </Card3D>
                )}

                {comboPlans.length > 1 && (
                  <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {comboPlans.slice(1).map((plan) => (
                      <div
                        key={plan.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#DCE3D6] bg-white p-5 shadow-xs transition-all duration-200 hover:border-[#0B3B22]/35 hover:shadow-md"
                      >
                        <div>
                          <p className="text-xs font-bold text-amber-700">
                            {t.comboSectionTitle}
                          </p>
                          <h3 className="mt-1 font-display text-lg font-extrabold text-[#0B3B22]">
                            {plan.title}
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">{plan.description}</p>
                        </div>
                        <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#ECEFE7] pt-3.5">
                          <div>
                            <span className="font-price text-2xl font-extrabold text-[#0B3B22]">
                              ₹{plan.priceInr}
                            </span>
                            <span className="ml-1.5 text-xs text-slate-500">
                              / {plan.accessDurationDays} {t.daysAccess}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setCheckoutTarget({
                                planType: 'all_crops_combo',
                                comboPlanId: plan.id,
                                title: plan.title,
                                priceInr: plan.priceInr,
                                durationDays: plan.accessDurationDays,
                                benefits: plan.includedFeatures ?? [],
                              })
                            }
                            className="min-h-[42px] rounded-xl bg-[#0B3B22] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#061c10]"
                          >
                            {t.buyComboPlan}
                          </button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {/* 7. Genuine Farmer Testimonials (ONLY rendered when real published DB rows exist) */}
                {testimonials.length > 0 && (
                  <section>
                    <h2 className="mb-4 text-xl font-bold text-slate-900">{t.testimonialsTitle}</h2>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      {testimonials.map((rev) => (
                        <blockquote
                          key={rev.id}
                          className="surface-3d rounded-2xl p-5"
                        >
                          <p className="text-sm leading-relaxed text-slate-700">“{rev.quote}”</p>
                          <footer className="mt-3 text-xs text-slate-500">
                            <strong className="text-slate-900">{rev.farmerName}</strong> ·{' '}
                            {rev.villageDistrict} · {rev.cropName}
                          </footer>
                        </blockquote>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* Crops Directory (Supports 50+ dynamic crops) */}
            {view === 'crops' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900">{t.navCrops}</h1>
                    <p className="mt-1 text-sm text-slate-600">{t.allCropsSubtitle}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={cropSearch}
                      onChange={(e) => setCropSearch(e.target.value)}
                      placeholder="Search crop..."
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
                    />
                    <select
                      value={seasonFilter}
                      onChange={(e) => setSeasonFilter(e.target.value)}
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="all">All Seasons</option>
                      <option value="Kharif">Kharif</option>
                      <option value="Rabi">Rabi</option>
                      <option value="Perennial">Perennial</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 sm:gap-5">
                  {filteredCrops.map((crop) => (
                    <Card3D key={crop.id} maxTilt={8} className="rounded-2xl sm:rounded-3xl">
                      <button
                        type="button"
                        onClick={() => openCropDetail(crop.slug)}
                        className="group relative aspect-square w-full overflow-hidden rounded-2xl bg-[#0B3B22] text-left shadow-[0_10px_24px_rgba(11,59,34,0.16)] ring-1 ring-[#0B3B22]/15 transition-shadow duration-200 hover:shadow-[0_18px_36px_rgba(11,59,34,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:rounded-3xl"
                      >
                        <CropVisual
                          imageUrl={crop.imageUrl}
                          slug={crop.slug}
                          alt={getCropLocalizedName(crop, lang)}
                          className="h-full w-full"
                          hideBadge
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#061c10]/95 via-[#061c10]/35 to-[#061c10]/15" />
                        <div className="badge-3d-gold absolute right-2 top-2 rounded-lg px-1.5 py-0.5 sm:right-3 sm:top-3 sm:rounded-xl sm:px-2.5 sm:py-1">
                          <span className="font-price block text-[11px] font-extrabold leading-none text-[#071f12] sm:text-sm">
                            ₹{crop.subscriptionPriceInr}
                          </span>
                        </div>
                        <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-4 lg:p-5">
                          <h3 className="truncate font-display text-[13px] font-extrabold leading-tight text-white sm:text-xl">
                            {getCropLocalizedName(crop, lang)}
                          </h3>
                          <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] font-medium text-emerald-100/90 sm:mt-1 sm:text-xs">
                            <span className="truncate">
                              {crop.season}
                              <span className="hidden sm:inline"> · {crop.accessDurationDays}d</span>
                            </span>
                            <ChevronRight className="hidden h-4 w-4 shrink-0 text-amber-300 transition-transform duration-200 group-hover:translate-x-0.5 sm:block" />
                          </div>
                        </div>
                      </button>
                    </Card3D>
                  ))}
                </div>
              </div>
            )}

            {/* Dedicated Crop Page with 12-stage guidance + courses + diseases + PDFs */}
            {view === 'crop_detail' && cropDetail && (
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={() => navigateTo('crops')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-emerald-900"
                >
                  <ArrowLeft className="h-4 w-4" /> {t.back}
                </button>

                <div className="surface-3d overflow-hidden rounded-3xl">
                  <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
                    <div className="lg:col-span-5">
                      <CropVisual
                        imageUrl={cropDetail.crop.imageUrl}
                        slug={cropDetail.crop.slug}
                        alt={getCropLocalizedName(cropDetail.crop, lang)}
                        className="h-56 w-full lg:h-full"
                      />
                    </div>
                    <div className="flex flex-col justify-between p-6 lg:col-span-7">
                      <div>
                        <p className="text-xs font-medium text-emerald-800">
                          {cropDetail.crop.season} · {cropDetail.crop.accessDurationDays} {t.daysAccess}
                        </p>
                        <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
                          {getCropLocalizedName(cropDetail.crop, lang)}
                        </h1>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">
                          {getCropLocalizedDesc(cropDetail.crop, lang)}
                        </p>
                      </div>
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#ECEFE7] pt-4">
                        <div>
                          <span className="font-price text-3xl font-extrabold text-[#0B3B22]">
                            ₹{cropDetail.crop.subscriptionPriceInr}
                          </span>
                          <span className="ml-1.5 text-xs font-medium text-slate-500">
                            / {cropDetail.crop.accessDurationDays} {t.daysAccess}
                          </span>
                        </div>
                        {cropDetail.hasAccess ? (
                          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B3B22]">
                            <CheckCircle2 className="h-4 w-4" /> {t.unlocked}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setCheckoutTarget({
                                planType: 'crop',
                                cropId: cropDetail.crop.id,
                                title: `${getCropLocalizedName(cropDetail.crop, lang)} Subscription`,
                                priceInr: cropDetail.crop.subscriptionPriceInr,
                                durationDays: cropDetail.crop.accessDurationDays,
                                benefits: [
                                  `Unlocks ${getCropLocalizedName(cropDetail.crop, lang)} courses & videos`,
                                  'Crop-specific premium PDF guides',
                                  'Crop disease & pest protection resources',
                                ],
                              })
                            }
                            className="btn-3d-gold glow-3d-gold min-h-[46px] rounded-xl px-6 py-2.5 text-sm font-extrabold text-[#071f12]"
                          >
                            {t.buyCropPlan} · ₹{cropDetail.crop.subscriptionPriceInr}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 12-stage structured crop learning guide */}
                {cropDetail.crop.guidanceJson && (
                  <section className="surface-3d rounded-2xl p-5">
                    <h2 className="mb-4 text-lg font-bold text-slate-900">
                      Structured 12-Stage Crop Guidance
                    </h2>
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                      <div className="flex flex-wrap gap-1.5 lg:col-span-4 lg:flex-col">
                        {GUIDANCE_KEYS.map((stage, i) => (
                          <button
                            key={stage.key}
                            type="button"
                            onClick={() => setActiveStageKey(stage.key)}
                            className={`rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
                              activeStageKey === stage.key
                                ? 'bg-emerald-900 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {i + 1}. {lang === 'en' ? stage.labelEn : stage.labelMr}
                          </button>
                        ))}
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-[#F8FAF8] p-5 lg:col-span-8">
                        <h3 className="text-base font-bold text-slate-900">
                          {
                            GUIDANCE_KEYS.find((g) => g.key === activeStageKey)?.[
                              lang === 'en' ? 'labelEn' : 'labelMr'
                            ]
                          }
                        </h3>
                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {cropDetail.crop.guidanceJson[activeStageKey]}
                        </p>
                      </div>
                    </div>
                  </section>
                )}

                {/* Dedicated Crop Videos (Strictly isolated per crop) */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">
                      {getCropLocalizedName(cropDetail.crop, lang)} — {t.newVideos}
                    </h2>
                    <span className="text-xs font-medium text-emerald-800">
                      {cropDetail.videos?.length ?? 0} व्हिडिओ
                    </span>
                  </div>
                  {!cropDetail.videos || cropDetail.videos.length === 0 ? (
                    <div className="surface-3d rounded-2xl p-6 text-sm text-slate-600">
                      {t.noVideosYet}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                      <div className="surface-3d rounded-2xl p-4 lg:col-span-7">
                        {activeCropVideo ? (
                          activeCropVideo.unlocked ? (
                            <div className="space-y-3">
                              <VideoEmbed
                                videoSource={activeCropVideo.videoSource}
                                videoRef={activeCropVideo.videoRef}
                                title={activeCropVideo.title}
                              />
                              <div>
                                <h3 className="text-base font-bold text-slate-900">
                                  {activeCropVideo.title}
                                </h3>
                                {activeCropVideo.description && (
                                  <p className="mt-1 whitespace-pre-line text-sm text-slate-600">
                                    {activeCropVideo.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="flex aspect-video flex-col items-center justify-center rounded-xl bg-slate-900 p-6 text-center text-white">
                              <Lock className="mb-2 h-8 w-8 text-amber-400" />
                              <p className="font-semibold">{activeCropVideo.title}</p>
                              <p className="mt-1 text-xs text-slate-300">
                                हे पीक अनलॉक करून संपूर्ण व्हिडिओ पहा.
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setCheckoutTarget({
                                    planType: 'crop',
                                    cropId: cropDetail.crop.id,
                                    title: `${getCropLocalizedName(cropDetail.crop, lang)} Subscription`,
                                    priceInr: cropDetail.crop.subscriptionPriceInr,
                                    durationDays: cropDetail.crop.accessDurationDays,
                                    benefits: [
                                      `Unlocks ${getCropLocalizedName(cropDetail.crop, lang)} courses & videos`,
                                      'Crop-specific premium PDF guides',
                                    ],
                                  })
                                }
                                className="mt-4 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white"
                              >
                                {t.buyCropPlan} (₹{cropDetail.crop.subscriptionPriceInr})
                              </button>
                            </div>
                          )
                        ) : null}
                      </div>

                      <div className="divide-y divide-slate-100 surface-3d rounded-2xl lg:col-span-5">
                        {cropDetail.videos.map((vid) => (
                          <button
                            key={vid.id}
                            type="button"
                            onClick={() => setActiveCropVideo(vid)}
                            className={`flex w-full items-start gap-3 p-3.5 text-left transition-colors ${
                              activeCropVideo?.id === vid.id ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            {vid.unlocked ? (
                              <Play className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                            ) : (
                              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-900">{vid.title}</p>
                              {vid.description && (
                                <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                                  {vid.description}
                                </p>
                              )}
                              <p className="mt-1 text-[11px] text-slate-500">
                                {vid.durationMinutes} min · {vid.isFreePreview ? t.freePreview : 'Premium'}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* Crop Courses */}
                <section>
                  <h2 className="mb-3 text-lg font-bold text-slate-900">{t.navCourses}</h2>
                  {cropDetail.courses.length === 0 ? (
                    <div className="surface-3d rounded-2xl p-6 text-sm text-slate-600">
                      {t.noCoursesYet}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {cropDetail.courses.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => openCourseDetail(c.id)}
                          className="surface-3d rounded-2xl p-4 text-left hover:shadow-md"
                        >
                          <h3 className="font-semibold text-slate-900">{c.title}</h3>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-600">{c.description}</p>
                          <p className="font-mono-num mt-3 text-sm font-bold text-emerald-900">
                            ₹{c.priceInr}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Courses Catalog */}
            {view === 'courses' && (
              <div className="space-y-6">
                <h1 className="text-2xl font-bold text-slate-900">{t.popularCourses}</h1>
                {courses.length === 0 ? (
                  <div className="surface-3d rounded-2xl p-10 text-center text-sm text-slate-600">
                    {t.noCoursesYet}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {courses.map((course) => {
                      const crop = crops.find((c) => c.id === course.cropId);
                      return (
                        <button
                          key={course.id}
                          type="button"
                          onClick={() => openCourseDetail(course.id)}
                          className="group flex flex-col overflow-hidden rounded-2xl border border-[#DCE3D6] bg-white text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0B3B22]/35 hover:shadow-lg"
                        >
                          <div className="relative w-full overflow-hidden">
                            <CropVisual
                              imageUrl={course.thumbnailUrl || crop?.imageUrl || null}
                              slug={crop?.slug || 'course'}
                              alt={course.title}
                              className="h-44 w-full"
                              hideBadge
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#061c10]/65 via-transparent to-transparent" />
                            <span className="absolute right-3 top-3 rounded-xl bg-amber-400 px-2.5 py-1 font-price text-sm font-extrabold leading-none text-[#071f12] shadow-md">
                              ₹{course.priceInr}
                            </span>
                          </div>
                          <div className="flex flex-1 flex-col p-4">
                            <p className="text-xs font-semibold text-emerald-800">
                              {crop ? getCropLocalizedName(crop, lang) : t.navCourses}
                            </p>
                            <h3 className="mt-1 font-display text-base font-bold leading-snug text-[#112018] group-hover:text-[#0B3B22]">
                              {course.title}
                            </h3>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                              {course.description}
                            </p>
                            <div className="mt-auto flex items-center justify-between border-t border-[#ECEFE7] pt-3">
                              <span className="font-price text-xl font-extrabold text-[#0B3B22]">
                                ₹{course.priceInr}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-lg bg-[#0B3B22] px-3 py-1.5 text-xs font-bold text-white transition-colors group-hover:bg-[#061c10]">
                                {t.buyCropPlan} <ChevronRight className="h-3.5 w-3.5 text-amber-300" />
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Course Details & Player */}
            {view === 'course_detail' && courseDetail && (
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={() => navigateTo('courses')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-emerald-900"
                >
                  <ArrowLeft className="h-4 w-4" /> {t.back}
                </button>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="space-y-5 lg:col-span-8">
                    {activeLesson && activeLesson.unlocked ? (
                      <div className="surface-3d rounded-2xl p-4">
                        <VideoEmbed
                          videoSource={activeLesson.videoSource}
                          videoRef={activeLesson.videoRef}
                          title={activeLesson.title}
                        />
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h2 className="text-lg font-bold text-slate-900">{activeLesson.title}</h2>
                            {activeLesson.description && (
                              <p className="mt-1 text-sm text-slate-600">{activeLesson.description}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleLessonComplete(activeLesson)}
                            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
                              completedLessonIds.has(activeLesson.id)
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-emerald-900 text-white'
                            }`}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {completedLessonIds.has(activeLesson.id) ? t.completed : t.markCompleted}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="overflow-hidden surface-3d rounded-2xl">
                        <CropVisual
                          imageUrl={
                            courseDetail.course.thumbnailUrl || courseDetail.crop?.imageUrl || null
                          }
                          slug={courseDetail.crop?.slug || 'course'}
                          alt={courseDetail.course.title}
                          className="h-64 w-full"
                        />
                      </div>
                    )}

                    <div className="surface-3d rounded-2xl p-5">
                      <h1 className="text-2xl font-bold text-slate-900">
                        {courseDetail.course.title}
                      </h1>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        {courseDetail.course.description}
                      </p>

                      {courseDetail.course.learningObjectives?.length > 0 && (
                        <div className="mt-5 border-t border-slate-100 pt-4">
                          <h2 className="text-sm font-bold text-slate-900">{t.whatYouWillLearn}</h2>
                          <ul className="mt-2 grid grid-cols-1 gap-2 text-sm text-slate-700 sm:grid-cols-2">
                            {courseDetail.course.learningObjectives.map((obj, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                                <span>{obj}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="surface-3d rounded-2xl p-5">
                      <h2 className="mb-3 text-base font-bold text-slate-900">{t.curriculum}</h2>
                      {courseDetail.chapters.length === 0 ? (
                        <p className="text-sm text-slate-600">No chapters published yet.</p>
                      ) : (
                        <div className="space-y-4">
                          {courseDetail.chapters.map((ch) => {
                            const chLessons = courseDetail.lessons.filter(
                              (l) => l.chapterId === ch.id,
                            );
                            return (
                              <div key={ch.id} className="border-b border-slate-100 pb-3 last:border-0">
                                <h3 className="text-sm font-semibold text-slate-900">{ch.title}</h3>
                                <div className="mt-2 space-y-1.5">
                                  {chLessons.map((l) => (
                                    <button
                                      key={l.id}
                                      type="button"
                                      onClick={() => {
                                        if (l.unlocked) setActiveLesson(l);
                                      }}
                                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm ${
                                        activeLesson?.id === l.id
                                          ? 'bg-emerald-50 font-medium text-emerald-950'
                                          : 'hover:bg-slate-50'
                                      }`}
                                    >
                                      <span className="flex items-center gap-2.5">
                                        {l.unlocked ? (
                                          <Play className="h-4 w-4 text-emerald-700" />
                                        ) : (
                                          <Lock className="h-4 w-4 text-slate-400" />
                                        )}
                                        <span>{l.title}</span>
                                      </span>
                                      <span className="text-xs text-slate-500">
                                        {l.isFreePreview ? t.freePreview : `${l.durationMinutes}m`}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <aside className="space-y-4 lg:col-span-4">
                    <div className="surface-3d rounded-2xl p-5">
                      <p className="text-xs text-slate-500">
                        Validity: {courseDetail.course.accessDurationDays} {t.daysAccess}
                      </p>
                      <p className="font-mono-num mt-1 text-3xl font-bold text-slate-900">
                        ₹{courseDetail.course.priceInr}
                      </p>
                      {courseDetail.hasAccess ? (
                        <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
                          <CheckCircle2 className="h-4 w-4" /> {t.unlocked}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setCheckoutTarget({
                              planType: 'course',
                              courseId: courseDetail.course.id,
                              title: courseDetail.course.title,
                              priceInr: courseDetail.course.priceInr,
                              durationDays: courseDetail.course.accessDurationDays,
                              benefits: courseDetail.course.learningObjectives ?? [],
                            })
                          }
                          className="mt-4 min-h-[48px] w-full rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-950"
                        >
                          {t.buyCourse}
                        </button>
                      )}
                    </div>
                  </aside>
                </div>
              </div>
            )}

            {/* My Learning */}
            {view === 'my_learning' && (
              <div className="space-y-6">
                <h1 className="text-2xl font-bold text-slate-900">{t.navMyLearning}</h1>
                {!firebaseUid ? (
                  <div className="surface-3d rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-600">
                      Sign in to view your purchased courses, learning progress, and PDFs.
                    </p>
                    <button
                      type="button"
                      onClick={handleSignIn}
                      className="mt-4 min-h-[44px] rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      {t.signIn}
                    </button>
                  </div>
                ) : myCourses.length === 0 ? (
                  <div className="surface-3d rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-600">
                      You do not have an active course subscription yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateTo('crops')}
                      className="mt-4 min-h-[44px] rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      {t.exploreCrops}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {myCourses.map((course) => {
                      const pct = course.totalLessons
                        ? Math.round(((course.completedLessons ?? 0) / course.totalLessons) * 100)
                        : 0;
                      return (
                        <button
                          key={course.id}
                          type="button"
                          onClick={() => openCourseDetail(course.id)}
                          className="surface-3d rounded-2xl p-5 text-left hover:shadow-md"
                        >
                          <p className="text-xs font-semibold text-emerald-800">
                            {pct}% completed
                          </p>
                          <h3 className="mt-1 font-bold text-slate-900">{course.title}</h3>
                          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full bg-emerald-800" style={{ width: `${pct}%` }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {view === 'diseases' && (
              <DiseaseLibraryView
                crops={crops}
                diseases={diseases}
                lang={lang}
                selectedCropId={diseaseCropFilter}
                onSelectCropId={setDiseaseCropFilter}
              />
            )}

            {view === 'live' && (
              <LiveSessionsView
                crops={crops}
                sessions={liveSessions}
                lang={lang}
                isSignedIn={Boolean(firebaseUid)}
                onRequireSignIn={handleSignIn}
              />
            )}

            {view === 'ask_admin' && (
              <AskAdminView
                crops={crops}
                inquiries={inquiries}
                lang={lang}
                isSignedIn={Boolean(firebaseUid)}
                hasActiveSubscription={hasActiveSubscription}
                onRequireSignIn={handleSignIn}
                onBrowseCrops={() => navigateTo('crops')}
                offerPriceInr={launchOffer?.priceInr ?? crops[0]?.subscriptionPriceInr ?? 99}
                comboPriceInr={primaryCombo?.priceInr}
                onBuyCombo={
                  primaryCombo
                    ? () =>
                        setCheckoutTarget({
                          planType: 'all_crops_combo',
                          comboPlanId: primaryCombo.id,
                          title: primaryCombo.title,
                          priceInr: primaryCombo.priceInr,
                          durationDays: primaryCombo.accessDurationDays,
                          benefits: primaryCombo.includedFeatures ?? [],
                        })
                    : undefined
                }
                onRefresh={loadFarmerData}
              />
            )}

            {view === 'expenses' && (
              <ExpenseDiaryView
                crops={crops}
                expenses={expenses}
                lang={lang}
                isSignedIn={Boolean(firebaseUid)}
                onRequireSignIn={handleSignIn}
                onRefresh={loadFarmerData}
              />
            )}

            {view === 'calendar' && (
              <FarmCalendarView
                crops={crops}
                events={calendarEvents}
                lang={lang}
                isSignedIn={Boolean(firebaseUid)}
                onRequireSignIn={handleSignIn}
                onRefresh={loadFarmerData}
              />
            )}

            {view === 'pdfs' && (
              <PdfLibraryView
                crops={crops}
                pdfs={pdfs}
                lang={lang}
                isSignedIn={Boolean(firebaseUid)}
                onRequireSignIn={handleSignIn}
              />
            )}

            {view === 'notifications' && (
              <div className="space-y-4">
                <h1 className="text-2xl font-bold text-slate-900">{t.notifications}</h1>
                {!firebaseUid ? (
                  <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-600">
                    Sign in to view your notifications.
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-600">
                    {t.noNotificationsYet}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-2xl border p-4 ${
                          n.isRead ? 'border-slate-200 bg-white' : 'border-emerald-300 bg-emerald-50/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="uppercase">{n.type.replace('_', ' ')}</span>
                          <span className="font-mono-num">
                            {new Date(n.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <h3 className="mt-1 font-semibold text-slate-900">{n.title}</h3>
                        <p className="mt-1 text-sm text-slate-700">{n.body}</p>
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(n.id)}
                            className="mt-2 text-xs font-semibold text-emerald-900 hover:underline"
                          >
                            Mark as read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {view === 'profile' && (
              <div className="space-y-6">
                <h1 className="text-2xl font-bold text-slate-900">{t.navProfile}</h1>

                {!firebaseUid ? (
                  <div className="surface-3d rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-600">
                      Sign in with your phone number, email, or Google to manage your farmer profile, subscriptions, and farm diary.
                    </p>
                    <button
                      type="button"
                      onClick={handleSignIn}
                      className="mt-4 min-h-[44px] rounded-xl bg-emerald-900 px-6 py-2.5 text-sm font-semibold text-white"
                    >
                      {t.signIn}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="space-y-4 surface-3d rounded-2xl p-5 lg:col-span-5">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-lg font-bold text-slate-900">
                            {userProfile?.fullName || 'Farmer Account'}
                          </h2>
                          <p className="text-xs text-slate-500">{userProfile?.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProfileModalOpen(true)}
                          className="min-h-[40px] rounded-xl border border-slate-300 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          Edit Profile
                        </button>
                      </div>

                      <dl className="space-y-2 border-t border-slate-100 pt-3 text-sm">
                        <div className="flex justify-between">
                          <dt className="text-slate-500">{t.mobileNumber}</dt>
                          <dd className="font-mono-num text-slate-900">
                            {userProfile?.mobileNumber || '—'}{' '}
                            {userProfile?.mobileVerified ? '(Verified)' : ''}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Location</dt>
                          <dd className="text-right text-slate-900">
                            {[userProfile?.village, userProfile?.taluka, userProfile?.district]
                              .filter(Boolean)
                              .join(', ') || '—'}
                          </dd>
                        </div>
                      </dl>

                      <div className="border-t border-slate-100 pt-3">
                        <label className="mb-1.5 block text-xs font-medium text-slate-700">
                          {t.preferredLanguage}
                        </label>
                        <div className="flex gap-2">
                          {(['mr', 'hi', 'en'] as const).map((code) => (
                            <button
                              key={code}
                              type="button"
                              onClick={() => handleSelectLanguage(code)}
                              className={`min-h-[40px] flex-1 rounded-xl border text-xs font-semibold ${
                                lang === code
                                  ? 'border-emerald-900 bg-emerald-900 text-white'
                                  : 'border-slate-300 text-slate-700'
                              }`}
                            >
                              {code === 'mr' ? 'मराठी' : code === 'hi' ? 'हिन्दी' : 'English'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() => navigateTo('notifications')}
                          className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs font-medium text-slate-700"
                        >
                          {t.notifications} ({unreadNotifications})
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateTo('legal')}
                          className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs font-medium text-slate-700"
                        >
                          {t.privacyPolicy} & {t.termsConditions}
                        </button>
                        <button
                          type="button"
                          onClick={() => logOut()}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <LogOut className="h-3.5 w-3.5" /> {t.signOut}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4 lg:col-span-7">
                      <div className="surface-3d rounded-2xl p-5">
                        <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
                          <CreditCard className="h-4 w-4 text-emerald-800" /> {t.subscriptions}
                        </h2>
                        {subscriptions.length === 0 && payments.length === 0 ? (
                          <p className="text-sm text-slate-600">No subscriptions or payments yet.</p>
                        ) : (
                          <div className="space-y-3">
                            {subscriptions.map((s) => (
                              <div
                                key={s.id}
                                className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-sm"
                              >
                                <div>
                                  <p className="font-semibold text-slate-900 uppercase">
                                    {s.planType.replace(/_/g, ' ')}
                                  </p>
                                  <p className="font-mono-num text-xs text-slate-600">
                                    Expires: {new Date(s.expiresAt).toLocaleDateString()}
                                  </p>
                                </div>
                                <span className="text-xs font-semibold uppercase text-emerald-900">
                                  {s.status}
                                </span>
                              </div>
                            ))}
                            {payments.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
                              >
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    {p.planType.replace(/_/g, ' ')} · Ref: {p.transactionId}
                                  </p>
                                  <p className="text-slate-500">
                                    {p.receiptNumber ? `Receipt: ${p.receiptNumber} · ` : ''}
                                    {new Date(p.createdAt).toLocaleDateString()}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p className="font-mono-num font-bold text-slate-900">₹{p.amountInr}</p>
                                  <p className="uppercase text-slate-600">{p.status}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-red-200 bg-white p-5">
                        <h3 className="text-sm font-bold text-red-900">{t.accountDeletion}</h3>
                        <p className="mt-1 text-xs text-slate-600">
                          Request permanent deletion of your farmer profile and personal data.
                        </p>
                        {userProfile?.deletionRequestedAt || deletionDone ? (
                          <p className="mt-2 text-xs font-semibold text-amber-800">
                            Account deletion request recorded.
                          </p>
                        ) : (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <input
                              value={deletionReason}
                              onChange={(e) => setDeletionReason(e.target.value)}
                              placeholder="Reason (optional)"
                              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const resp = await authFetch('/api/farmer/request-deletion', {
                                  method: 'POST',
                                  body: JSON.stringify({ reason: deletionReason }),
                                });
                                if (resp.ok) setDeletionDone(true);
                              }}
                              className="min-h-[40px] rounded-xl bg-red-700 px-4 text-xs font-semibold text-white"
                            >
                              {t.accountDeletion}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                <p
                  onClick={handleCopyrightTap}
                  className="select-none pt-2 text-center text-xs text-slate-400 md:hidden"
                >
                  © {new Date().getFullYear()} शेतकरी महाराष्ट्राचा · Powered by Manoj Garkhade (मनोज गारखडे पावर्ड)
                </p>
              </div>
            )}

            {view === 'legal' && (
              <div className="space-y-6 surface-3d rounded-2xl p-6">
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-900"
                >
                  <ArrowLeft className="h-4 w-4" /> {t.back}
                </button>
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">{t.privacyPolicy}</h1>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">
                    {legalDocs.privacyPolicy}
                  </p>
                </div>
                <div className="border-t border-slate-100 pt-4">
                  <h2 className="text-xl font-bold text-slate-900">{t.termsConditions}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">
                    {legalDocs.termsAndConditions}
                  </p>
                </div>
                <div className="border-t border-slate-100 pt-4">
                  <h2 className="text-xl font-bold text-slate-900">Data Safety Summary</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">
                    {legalDocs.dataSafetySummary}
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Clean Footer (no admin links in Farmer navigation) */}
      <footer className="mt-10 hidden border-t border-slate-200 bg-white py-6 md:block">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span onClick={handleCopyrightTap} className="select-none">
              © {new Date().getFullYear()} शेतकरी महाराष्ट्राचा (Shetkari Maharashtracha)
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-600">
              Powered by Manoj Garkhade (मनोज गारखडे पावर्ड)
            </span>
          </div>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => navigateTo('legal')} className="hover:text-slate-900">
              {t.privacyPolicy}
            </button>
            <button type="button" onClick={() => navigateTo('legal')} className="hover:text-slate-900">
              {t.termsConditions}
            </button>
            <button type="button" onClick={() => navigateTo('ask_admin')} className="hover:text-slate-900">
              {t.navAskAdmin}
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar (4 destinations: Home, My Learning, Ask Admin, Profile) */}
      <nav className="nav-3d-bottom fixed bottom-0 left-0 right-0 z-40 grid h-14 grid-cols-4 md:hidden">
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className={`flex flex-col items-center justify-center text-[11px] font-semibold ${
            view === 'home' || view === 'crops' || view === 'crop_detail'
              ? 'text-[#0B3B22]'
              : 'text-slate-500'
          }`}
        >
          <Home className="h-5 w-5" />
          <span className="mt-0.5 truncate max-w-[74px]">{t.navHome}</span>
        </button>
        <button
          type="button"
          onClick={() => navigateTo('my_learning')}
          className={`flex flex-col items-center justify-center text-[11px] font-semibold ${
            view === 'my_learning' || view === 'courses' || view === 'course_detail'
              ? 'text-[#0B3B22]'
              : 'text-slate-500'
          }`}
        >
          <BookOpen className="h-5 w-5" />
          <span className="mt-0.5 truncate max-w-[74px]">{t.navMyLearning}</span>
        </button>
        <button
          type="button"
          onClick={() => navigateTo('ask_admin')}
          className={`flex flex-col items-center justify-center text-[11px] font-semibold ${
            view === 'ask_admin' ? 'text-[#0B3B22]' : 'text-slate-500'
          }`}
        >
          <MessageSquare className="h-5 w-5" />
          <span className="mt-0.5 truncate max-w-[74px]">{t.navAskAdmin}</span>
        </button>
        <button
          type="button"
          onClick={() => navigateTo('profile')}
          className={`flex flex-col items-center justify-center text-[11px] font-semibold ${
            view === 'profile' ? 'text-[#0B3B22]' : 'text-slate-500'
          }`}
        >
          <UserIcon className="h-5 w-5" />
          <span className="mt-0.5 truncate max-w-[74px]">{t.navProfile}</span>
        </button>
      </nav>

      {/* Modals */}
      {userProfile && (
        <FarmerRegistrationModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          user={userProfile}
          lang={lang}
          integrations={integrations}
          onSaved={(updated) => onUserProfileChange(updated)}
        />
      )}

      <CheckoutModal
        target={checkoutTarget}
        onClose={() => setCheckoutTarget(null)}
        integrations={integrations}
        paymentConfig={paymentConfig}
        isSignedIn={Boolean(firebaseUid)}
        onRequireSignIn={handleSignIn}
        onSubmitted={() => {
          loadFarmerData();
        }}
      />
    </div>
  );
}

// Keep unused selectedCropSlug/selectedCourseId state cleanly tracked if needed
void Video;
