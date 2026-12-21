import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export type SignInResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

export type PhoneOtpStartResult =
  | { ok: true; confirmation: ConfirmationResult }
  | { ok: false; code: string; message: string };

function mapFirebaseAuthError(err: unknown, fallback: string): { code: string; message: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : 'auth/unknown';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Sign-in window was closed before completing Google sign-in. Please try again.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Sign-in popup was blocked by the browser. Please allow popups and try again.',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `Domain ${window.location.hostname} is not listed in Firebase Authorized Domains.`,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'हा लॉगिन प्रकार Firebase Console मध्ये अद्याप सुरू केलेला नाही. कृपया खालील Google ने लॉगिन करा किंवा Firebase मध्ये Phone/Email Auth सुरू करा.',
      };
    case 'auth/invalid-email':
      return { code, message: 'कृपया योग्य ईमेल पत्ता टाका.' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { code, message: 'ईमेल किंवा पासवर्ड चुकीचा आहे.' };
    case 'auth/email-already-in-use':
      return { code, message: 'या ईमेलवर खाते आधीच आहे. कृपया लॉगिन निवडा.' };
    case 'auth/weak-password':
      return { code, message: 'पासवर्ड किमान ६ अक्षरांचा असावा.' };
    case 'auth/invalid-phone-number':
      return { code, message: 'कृपया योग्य मोबाईल नंबर टाका (उदा. 9876543210).' };
    case 'auth/too-many-requests':
      return { code, message: 'जास्त प्रयत्न झाले आहेत. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.' };
    case 'auth/quota-exceeded':
      return { code, message: 'SMS मर्यादा पूर्ण झाली आहे. कृपया Google ने लॉगिन करा.' };
    case 'auth/invalid-verification-code':
      return { code, message: 'टाकलेला OTP चुकीचा आहे. कृपया पुन्हा तपासा.' };
    case 'auth/code-expired':
      return { code, message: 'OTP ची वेळ संपली आहे. कृपया नवीन OTP मागवा.' };
    case 'auth/captcha-check-failed':
      return { code, message: 'सुरक्षा पडताळणी अपयशी ठरली. कृपया पुन्हा प्रयत्न करा.' };
    default:
      return { code, message: fallback };
  }
}

export async function signInWithGoogle(): Promise<SignInResult> {
  try {
    await signInWithPopup(auth, googleAuthProvider);
    return { ok: true };
  } catch (err: unknown) {
    const mapped = mapFirebaseAuthError(
      err,
      'Unable to complete Google sign-in right now. Please try again.',
    );
    return { ok: false, ...mapped };
  }
}

export async function signInWithEmail(email: string, password: string): Promise<SignInResult> {
  try {
    await signInWithEmailAndPassword(auth, email.trim(), password);
    return { ok: true };
  } catch (err: unknown) {
    const mapped = mapFirebaseAuthError(
      err,
      'ईमेल लॉगिन पूर्ण झाले नाही. कृपया पुन्हा प्रयत्न करा.',
    );
    return { ok: false, ...mapped };
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<SignInResult> {
  try {
    await createUserWithEmailAndPassword(auth, email.trim(), password);
    return { ok: true };
  } catch (err: unknown) {
    const mapped = mapFirebaseAuthError(
      err,
      'नवीन खाते तयार करता आले नाही. कृपया पुन्हा प्रयत्न करा.',
    );
    return { ok: false, ...mapped };
  }
}

let activeRecaptcha: RecaptchaVerifier | null = null;
let activeRecaptchaContainerId: string | null = null;

export function clearRecaptchaVerifier(): void {
  if (activeRecaptcha) {
    try {
      activeRecaptcha.clear();
    } catch {
      // Ignore cleanup errors on unmounted nodes
    }
    activeRecaptcha = null;
    activeRecaptchaContainerId = null;
  }
}

export async function sendPhoneSignInOtp(
  phoneE164: string,
  containerId: string,
): Promise<PhoneOtpStartResult> {
  try {
    if (activeRecaptcha && activeRecaptchaContainerId !== containerId) {
      clearRecaptchaVerifier();
    }
    if (!activeRecaptcha) {
      activeRecaptcha = new RecaptchaVerifier(auth, containerId, { size: 'invisible' });
      activeRecaptchaContainerId = containerId;
    }
    const confirmation = await signInWithPhoneNumber(auth, phoneE164, activeRecaptcha);
    return { ok: true, confirmation };
  } catch (err: unknown) {
    clearRecaptchaVerifier();
    const mapped = mapFirebaseAuthError(
      err,
      'OTP पाठवता आला नाही. कृपया खालील Google लॉगिन वापरा.',
    );
    return { ok: false, ...mapped };
  }
}

export async function confirmPhoneSignInOtp(
  confirmation: ConfirmationResult,
  code: string,
): Promise<SignInResult> {
  try {
    await confirmation.confirm(code.trim());
    clearRecaptchaVerifier();
    return { ok: true };
  } catch (err: unknown) {
    const mapped = mapFirebaseAuthError(
      err,
      'OTP पडताळणी अपयशी ठरली. कृपया पुन्हा प्रयत्न करा.',
    );
    return { ok: false, ...mapped };
  }
}

let adminBearerToken: string | null = null;

export function setAdminBearerToken(token: string | null): void {
  adminBearerToken = token;
}

export function getAdminBearerToken(): string | null {
  return adminBearerToken;
}

export const logOut = () => {
  adminBearerToken = null;
  return signOut(auth);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (adminBearerToken && input.startsWith('/api/admin')) {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${adminBearerToken}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(input, { ...init, headers });
  }

  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  if (!token) {
    throw new Error('User must be signed in.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function optionalAuthFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (user) {
    try {
      const token = await user.getIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // Fall back to anonymous request if optional token retrieval fails
    }
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
