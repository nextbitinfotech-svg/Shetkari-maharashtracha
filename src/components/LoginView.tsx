import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Sprout, User } from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import {
  clearRecaptchaVerifier,
  confirmPhoneSignInOtp,
  sendPhoneSignInOtp,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase.ts';
import type { LanguageCode } from '../types/platform.ts';

interface LoginViewProps {
  lang: LanguageCode;
  brandName: string;
  hideBack?: boolean;
  onBack?: () => void;
  onOpenLegal: () => void;
  onSuccess: () => void;
  onAdminTap?: () => void;
}

const LOGIN_COPY = {
  mr: {
    tabLogin: 'लॉगिन',
    tabRegister: 'नवीन नोंदणी',
    label: 'PHONE / EMAIL',
    placeholder: 'मोबाईल नंबर किंवा ईमेल टाका',
    helper: 'भारताबाहेरील वापरकर्त्यांनी कृपया कंट्री कोड जोडावा (उदा. +91)',
    passwordLabel: 'पासवर्ड',
    passwordPlaceholder: 'किमान ६ अक्षरांचा पासवर्ड टाका',
    otpLabel: 'OTP कोड टाका',
    otpPlaceholder: '६ अंकी OTP टाका',
    otpSentTo: 'या नंबरवर OTP पाठवला आहे:',
    signIn: 'लॉगिन करा',
    registerSubmit: 'नोंदणी करा व पुढे जा',
    verifyOtp: 'पडताळणी करा व लॉगिन करा',
    resendOtp: 'पुन्हा OTP पाठवा',
    changeNumber: 'नंबर बदला',
    orLabel: 'किंवा',
    googleBtn: 'Google ने लॉगिन / नोंदणी करा',
    agreePrefix: 'लॉगिन करून, तुम्ही आमच्या',
    terms: 'नियम व अटी',
    andWord: 'आणि',
    privacy: 'गोपनीयता धोरण',
    agreeSuffix: 'यांना सहमती देता.',
    emptyError: 'कृपया मोबाईल नंबर किंवा ईमेल टाका.',
    invalidPhone: 'कृपया १० अंकी मोबाईल नंबर किंवा कंट्री कोडसह नंबर टाका.',
    invalidPassword: 'कृपया किमान ६ अक्षरांचा पासवर्ड टाका.',
    invalidOtp: 'कृपया ६ अंकी OTP कोड टाका.',
    back: 'मागे',
    sending: 'पाठवत आहे...',
    verifying: 'प्रक्रिया सुरू...',
  },
  hi: {
    tabLogin: 'लॉगिन',
    tabRegister: 'नया पंजीकरण',
    label: 'PHONE / EMAIL',
    placeholder: 'मोबाइल नंबर या ईमेल दर्ज करें',
    helper: 'भारत से बाहर के उपयोगकर्ता कृपया कंट्री कोड जोड़ें (उदा. +91)',
    passwordLabel: 'पासवर्ड',
    passwordPlaceholder: 'कम से कम 6 अक्षरों का पासवर्ड दर्ज करें',
    otpLabel: 'OTP कोड दर्ज करें',
    otpPlaceholder: '6 अंकों का OTP दर्ज करें',
    otpSentTo: 'इस नंबर पर OTP भेजा गया है:',
    signIn: 'लॉगिन करें',
    registerSubmit: 'पंजीकरण करें व आगे बढ़ें',
    verifyOtp: 'सत्यापित करें व लॉगिन करें',
    resendOtp: 'OTP फिर से भेजें',
    changeNumber: 'नंबर बदलें',
    orLabel: 'या',
    googleBtn: 'Google से लॉगिन / पंजीकरण करें',
    agreePrefix: 'लॉगिन करके, आप हमारी',
    terms: 'नियम व शर्तें',
    andWord: 'और',
    privacy: 'गोपनीयता नीति',
    agreeSuffix: 'से सहमत होते हैं।',
    emptyError: 'कृपया मोबाइल नंबर या ईमेल दर्ज करें।',
    invalidPhone: 'कृपया 10 अंकों का मोबाइल नंबर या कंट्री कोड सहित नंबर दर्ज करें।',
    invalidPassword: 'कृपया कम से कम 6 अक्षरों का पासवर्ड दर्ज करें।',
    invalidOtp: 'कृपया 6 अंकों का OTP कोड दर्ज करें।',
    back: 'वापस',
    sending: 'भेजा जा रहा है...',
    verifying: 'प्रक्रिया जारी...',
  },
  en: {
    tabLogin: 'Sign In',
    tabRegister: 'Register',
    label: 'PHONE / EMAIL',
    placeholder: 'Enter phone number',
    helper: 'Please add country code if you are a user outside of India',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter password (min 6 characters)',
    otpLabel: 'Verification Code (OTP)',
    otpPlaceholder: 'Enter 6-digit OTP',
    otpSentTo: 'We sent a 6-digit OTP to',
    signIn: 'Sign In',
    registerSubmit: 'Register & Continue',
    verifyOtp: 'Verify & Sign In',
    resendOtp: 'Resend OTP',
    changeNumber: 'Change number',
    orLabel: 'or',
    googleBtn: 'Continue with Google',
    agreePrefix: 'By signing in, you agree to our',
    terms: 'Terms & Conditions',
    andWord: '&',
    privacy: 'Privacy Policy',
    agreeSuffix: '',
    emptyError: 'Please enter your phone number or email address.',
    invalidPhone: 'Please enter a valid 10-digit mobile number or include country code.',
    invalidPassword: 'Please enter a password of at least 6 characters.',
    invalidOtp: 'Please enter the 6-digit OTP code.',
    back: 'Back',
    sending: 'Sending...',
    verifying: 'Processing...',
  },
} as const;

function normalizePhoneInput(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (/^\+[1-9][0-9]{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^[6-9][0-9]{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9][0-9]{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return null;
}

export function LoginView({
  lang,
  brandName,
  hideBack = false,
  onBack,
  onOpenLegal,
  onSuccess,
  onAdminTap,
}: LoginViewProps) {
  const copy = LOGIN_COPY[lang] ?? LOGIN_COPY.mr;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [sentPhone, setSentPhone] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEmailInput = identifier.includes('@');
  const inOtpStep = Boolean(confirmation && sentPhone);
  const isRegister = mode === 'register';

  useEffect(() => {
    return () => {
      clearRecaptchaVerifier();
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (inOtpStep && confirmation) {
      const digits = otpCode.replace(/\D/g, '');
      if (digits.length !== 6) {
        setError(copy.invalidOtp);
        return;
      }
      setSubmitting(true);
      const res = await confirmPhoneSignInOtp(confirmation, digits);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onSuccess();
      return;
    }

    const trimmed = identifier.trim();
    if (!trimmed) {
      setError(copy.emptyError);
      return;
    }

    if (isEmailInput) {
      if (password.length < 6) {
        setError(copy.invalidPassword);
        return;
      }
      setSubmitting(true);
      const res = isRegister
        ? await signUpWithEmail(trimmed, password)
        : await signInWithEmail(trimmed, password);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onSuccess();
      return;
    }

    const phoneE164 = normalizePhoneInput(trimmed);
    if (!phoneE164) {
      setError(copy.invalidPhone);
      return;
    }
    setSubmitting(true);
    const otpRes = await sendPhoneSignInOtp(phoneE164, 'firebase-recaptcha-container');
    setSubmitting(false);
    if (!otpRes.ok) {
      setError(otpRes.message);
      return;
    }
    setConfirmation(otpRes.confirmation);
    setSentPhone(phoneE164);
    setOtpCode('');
  }

  async function handleResendOtp() {
    if (!sentPhone) return;
    setError(null);
    setSubmitting(true);
    clearRecaptchaVerifier();
    const otpRes = await sendPhoneSignInOtp(sentPhone, 'firebase-recaptcha-container');
    setSubmitting(false);
    if (!otpRes.ok) {
      setError(otpRes.message);
      return;
    }
    setConfirmation(otpRes.confirmation);
    setOtpCode('');
  }

  async function handleGoogleLogin() {
    setError(null);
    setGoogleLoading(true);
    const res = await signInWithGoogle();
    setGoogleLoading(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onSuccess();
  }

  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-gradient-to-b from-[#d2e2ed] via-[#eef3f5] to-[#f8faf9] px-6 py-8 text-[#112018]">
      {/* Top bar — only shows Back when explicitly opened from inside the app */}
      <div className="mx-auto flex min-h-[44px] w-full max-w-md items-center justify-between">
        {!hideBack && onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[#0B3B22] transition-colors hover:bg-white/60"
            aria-label={copy.back}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{copy.back}</span>
          </button>
        ) : (
          <div />
        )}
      </div>

      {/* Centered main login & registration canvas mirroring the clean reference photo */}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-6">
        {/* Circular brand emblem with golden ring */}
        <div className="mb-8 flex flex-col items-center">
          <div className="relative flex h-36 w-36 items-center justify-center rounded-full bg-gradient-to-b from-[#134e2e] via-[#0B3B22] to-[#061c10] p-3 text-center shadow-[0_18px_40px_rgba(11,59,34,0.28)] ring-[5px] ring-amber-400">
            <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-amber-300/35 px-2">
              <Sprout className="h-11 w-11 text-amber-300" strokeWidth={2.2} />
              <span className="mt-1.5 font-display text-[13px] font-extrabold leading-tight tracking-tight text-amber-300">
                शेतकरी
              </span>
              <span className="font-display text-[11px] font-bold leading-tight text-white">
                महाराष्ट्राचा
              </span>
            </div>
          </div>
          <span className="sr-only">{brandName}</span>
        </div>

        {/* Clean segmented switch for Returning Sign In vs New Registration */}
        {!inOtpStep && (
          <div className="mb-6 grid grid-cols-2 rounded-full bg-white/75 p-1 shadow-xs ring-1 ring-slate-300/60 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[42px] rounded-full text-sm font-bold transition-all duration-200 ${
                mode === 'login'
                  ? 'bg-[#0B3B22] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0B3B22]'
              }`}
            >
              {copy.tabLogin}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`min-h-[42px] rounded-full text-sm font-bold transition-all duration-200 ${
                mode === 'register'
                  ? 'bg-[#0B3B22] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0B3B22]'
              }`}
            >
              {copy.tabRegister}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {!inOtpStep ? (
            <>
              <div>
                <label
                  htmlFor="login-identifier"
                  className="mb-2.5 block text-xs font-extrabold uppercase tracking-[0.08em] text-[#1e293b]"
                >
                  {copy.label}
                </label>
                <div className="flex min-h-[54px] items-center gap-3 rounded-full border border-slate-300/90 bg-white/95 px-2.5 shadow-sm transition-all focus-within:border-[#0B3B22] focus-within:ring-2 focus-within:ring-[#0B3B22]/15">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                    <User className="h-4 w-4" />
                  </span>
                  <input
                    id="login-identifier"
                    type="text"
                    inputMode={isEmailInput ? 'email' : 'tel'}
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={copy.placeholder}
                    className="w-full bg-transparent pr-3 text-[15px] font-medium text-[#112018] placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <p className="mt-2.5 px-1 text-[12.5px] leading-snug text-slate-500">
                  {copy.helper}
                </p>
              </div>

              {isEmailInput && (
                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-2 block text-xs font-extrabold uppercase tracking-[0.08em] text-[#1e293b]"
                  >
                    {copy.passwordLabel}
                  </label>
                  <div className="flex min-h-[54px] items-center gap-3 rounded-full border border-slate-300/90 bg-white/95 px-2.5 shadow-sm transition-all focus-within:border-[#0B3B22] focus-within:ring-2 focus-within:ring-[#0B3B22]/15">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                      <Lock className="h-4 w-4" />
                    </span>
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder={copy.passwordPlaceholder}
                      className="w-full bg-transparent text-[15px] font-medium text-[#112018] placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div>
              <p className="mb-3 text-sm text-slate-600">
                {copy.otpSentTo}{' '}
                <strong className="font-mono-num text-[#112018]">{sentPhone}</strong>
              </p>
              <label
                htmlFor="login-otp"
                className="mb-2.5 block text-xs font-extrabold uppercase tracking-[0.08em] text-[#1e293b]"
              >
                {copy.otpLabel}
              </label>
              <div className="flex min-h-[54px] items-center gap-3 rounded-full border border-slate-300/90 bg-white/95 px-2.5 shadow-sm transition-all focus-within:border-[#0B3B22] focus-within:ring-2 focus-within:ring-[#0B3B22]/15">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                  <Lock className="h-4 w-4" />
                </span>
                <input
                  id="login-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (error) setError(null);
                  }}
                  placeholder={copy.otpPlaceholder}
                  className="font-mono-num w-full bg-transparent pr-3 text-lg font-bold tracking-[0.25em] text-[#112018] placeholder:text-sm placeholder:font-medium placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <div className="mt-3 flex items-center justify-between px-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    clearRecaptchaVerifier();
                    setConfirmation(null);
                    setSentPhone(null);
                    setOtpCode('');
                    setError(null);
                  }}
                  className="text-slate-600 hover:text-[#112018]"
                >
                  {copy.changeNumber}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleResendOtp}
                  className="text-[#0B3B22] hover:underline disabled:opacity-50"
                >
                  {copy.resendOtp}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-red-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || googleLoading}
            className="mt-2 min-h-[52px] w-full rounded-xl bg-gradient-to-r from-[#0B3B22] via-[#124d2e] to-[#0B3B22] px-6 py-3 font-display text-base font-bold tracking-wide text-white shadow-[0_10px_24px_rgba(11,59,34,0.28)] transition-all duration-200 hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
          >
            {submitting
              ? inOtpStep
                ? copy.verifying
                : copy.sending
              : inOtpStep
                ? copy.verifyOtp
                : isRegister
                  ? copy.registerSubmit
                  : copy.signIn}
          </button>
        </form>

        {/* Quiet Google sign-in / registration button */}
        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-300/80" />
          <span className="text-xs font-semibold text-slate-500">{copy.orLabel}</span>
          <div className="h-px flex-1 bg-slate-300/80" />
        </div>

        <button
          type="button"
          disabled={googleLoading || submitting}
          onClick={handleGoogleLogin}
          className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full border border-slate-300 bg-white/95 px-5 text-sm font-bold text-[#112018] shadow-xs transition-colors hover:bg-white active:scale-[0.99] disabled:opacity-60"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          <span>{googleLoading ? copy.verifying : copy.googleBtn}</span>
        </button>

        {/* Invisible reCAPTCHA mount node for Firebase Phone Auth */}
        <div id="firebase-recaptcha-container" />
      </main>

      {/* Bottom legal consent notice matching the reference photo */}
      <footer className="mx-auto w-full max-w-md pt-6 text-center text-[13px] leading-relaxed text-slate-600">
        <div>
          {copy.agreePrefix}{' '}
          <button
            type="button"
            onClick={onOpenLegal}
            className="font-semibold text-[#1d4ed8] underline decoration-[#1d4ed8]/60 underline-offset-2 hover:text-[#1e3a8a]"
          >
            {copy.terms}
          </button>{' '}
          {copy.andWord}{' '}
          <button
            type="button"
            onClick={onOpenLegal}
            className="font-semibold text-[#1d4ed8] underline decoration-[#1d4ed8]/60 underline-offset-2 hover:text-[#1e3a8a]"
          >
            {copy.privacy}
          </button>
          {copy.agreeSuffix ? ` ${copy.agreeSuffix}` : ''}
        </div>
        <p
          onClick={onAdminTap}
          className="mt-3 select-none text-xs font-medium text-slate-400"
        >
          © 2027 पावर्ड बाय मनोज गारखडे
        </p>
      </footer>
    </div>
  );
}
