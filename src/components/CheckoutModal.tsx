import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { authFetch } from '../lib/firebase.ts';
import type {
  IntegrationStatus,
  PaymentRecord,
  PublicPaymentConfig,
  UpiAppOption,
} from '../types/platform.ts';

export interface CheckoutTarget {
  planType: 'crop' | 'course' | 'all_crops_combo';
  cropId?: number;
  courseId?: number;
  comboPlanId?: number;
  title: string;
  priceInr: number;
  durationDays: number;
  benefits: string[];
}

interface CheckoutModalProps {
  target: CheckoutTarget | null;
  onClose: () => void;
  integrations: IntegrationStatus;
  paymentConfig: PublicPaymentConfig;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onSubmitted: (payment: PaymentRecord) => void;
}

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

function buildUpiQueryString(upiId: string, merchantName: string, amountInr: number, note: string): string {
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: merchantName.trim() || 'Shetkari Maharashtracha',
    am: String(Math.max(1, amountInr)),
    cu: 'INR',
    tn: note.slice(0, 60),
  });
  return params.toString();
}

function getUpiAppHref(app: UpiAppOption, queryString: string): string {
  if (app === 'gpay') return `tez://upi/pay?${queryString}`;
  if (app === 'phonepe') return `phonepe://pay?${queryString}`;
  if (app === 'paytm') return `paytmmp://pay?${queryString}`;
  return `upi://pay?${queryString}`;
}

function isSafeHttpsUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeQrSrc(src: string | null | undefined): src is string {
  if (!src) return false;
  return (
    ((src.startsWith('/uploads/public/') || src.startsWith('/api/uploads/')) && !src.includes('..')) ||
    src.startsWith('https://')
  );
}

export function CheckoutModal({
  target,
  onClose,
  integrations,
  paymentConfig = DEFAULT_PUBLIC_PAYMENT_CONFIG,
  isSignedIn,
  onRequireSignIn,
  onSubmitted,
}: CheckoutModalProps) {
  const [transactionReference, setTransactionReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedPayment, setSubmittedPayment] = useState<PaymentRecord | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string | null>(null);

  const activeConfig = paymentConfig ?? DEFAULT_PUBLIC_PAYMENT_CONFIG;
  const upiId = activeConfig.upiId?.trim() || null;

  useEffect(() => {
    let cancelled = false;
    if (!target || !upiId) {
      setGeneratedQrDataUrl(null);
      return;
    }
    const query = buildUpiQueryString(upiId, activeConfig.merchantName, target.priceInr, target.title);
    QRCode.toDataURL(`upi://pay?${query}`, { width: 240, margin: 1 })
      .then((url) => {
        if (!cancelled) setGeneratedQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setGeneratedQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [target, upiId, activeConfig.merchantName]);

  if (!target) return null;

  const isAutomatedRazorpay =
    activeConfig.activeMode === 'razorpay' && integrations.payments.webGatewayConfigured;
  const paymentChannel: 'web_gateway' | 'manual_reference' = isAutomatedRazorpay
    ? 'web_gateway'
    : 'manual_reference';

  const upiQuery = upiId
    ? buildUpiQueryString(upiId, activeConfig.merchantName, target.priceInr, target.title)
    : null;
  const uploadedQrSrc = isSafeQrSrc(activeConfig.qrImageUrl) ? activeConfig.qrImageUrl : null;
  const razorpayLink = isSafeHttpsUrl(activeConfig.razorpayPaymentLink)
    ? activeConfig.razorpayPaymentLink
    : null;

  async function copyUpi() {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const resp = await authFetch('/api/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({
          planType: target.planType,
          cropId: target.cropId ?? null,
          courseId: target.courseId ?? null,
          comboPlanId: target.comboPlanId ?? null,
          paymentChannel,
          collectionMethod: activeConfig.activeMode,
          transactionReference: transactionReference.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? 'Payment initiation failed.');
        return;
      }
      setSubmittedPayment(data.payment);
      onSubmitted(data.payment);
    } catch {
      setError('Network error during checkout.');
    } finally {
      setSubmitting(false);
    }
  }

  const appButtonLabels: Record<UpiAppOption, { label: string; badgeClass: string }> = {
    gpay: { label: 'Google Pay (GPay)', badgeClass: 'bg-blue-700 hover:bg-blue-800 text-white' },
    phonepe: { label: 'PhonePe', badgeClass: 'bg-purple-700 hover:bg-purple-800 text-white' },
    paytm: { label: 'Paytm App', badgeClass: 'bg-sky-600 hover:bg-sky-700 text-white' },
    any_upi: { label: 'ओपन UPI अ‍ॅप्स', badgeClass: 'bg-emerald-800 hover:bg-emerald-900 text-white' },
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <p className="text-xs font-medium text-emerald-800">
              {activeConfig.activeMode === 'razorpay'
                ? 'Razorpay Checkout'
                : activeConfig.activeMode === 'paytm_scanner'
                  ? 'Paytm / UPI QR Scanner Payment'
                  : 'Direct UPI App Payment (GPay / PhonePe)'}
            </p>
            <h2 className="text-lg font-semibold text-slate-900">{target.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submittedPayment ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2 text-emerald-900">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <h3 className="font-semibold">पेमेंट विनंती नोंदवली गेली (Payment Recorded)</h3>
              </div>
              <p className="mt-2 text-sm text-emerald-900/90">
                Transaction Reference:{' '}
                <span className="font-mono-num font-semibold">{submittedPayment.transactionId}</span>
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                Status: <strong className="uppercase">{submittedPayment.status}</strong> — पडताळणी
                पूर्ण होताच तुमचा कोर्स / पीक मार्गदर्शन लगेच सुरू होईल.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] w-full rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleCheckout} className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-[#F8FAF8] p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-slate-600">Subscription Price</span>
                <span className="font-mono-num text-2xl font-bold text-slate-900">
                  ₹{target.priceInr}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                वैधता: {target.durationDays} दिवस ·{' '}
                {target.planType === 'all_crops_combo'
                  ? 'कॉम्बो प्लॅन समाविष्ट पिके अनलॉक होतात'
                  : 'निवडलेले पीक / कोर्स अनलॉक होतो'}
              </p>
              {target.benefits.length > 0 && (
                <ul className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-700">
                  {target.benefits.map((b, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Active Mode 1: Razorpay */}
            {activeConfig.activeMode === 'razorpay' && (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-indigo-900">
                      Razorpay Payment Gateway
                    </p>
                    <p className="text-xs text-slate-700">{activeConfig.razorpayDisplayLabel}</p>
                  </div>
                  <span className="rounded-lg bg-indigo-900 px-2.5 py-1 text-[11px] font-bold text-white">
                    Razorpay
                  </span>
                </div>

                {razorpayLink && (
                  <a
                    href={razorpayLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"
                  >
                    Razorpay वर ₹{target.priceInr} भरा <ExternalLink className="h-4 w-4" />
                  </a>
                )}

                {upiId && !isAutomatedRazorpay && (
                  <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs">
                    <span>
                      UPI ID: <strong className="font-mono-num text-slate-900">{upiId}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={copyUpi}
                      className="inline-flex items-center gap-1 font-semibold text-indigo-700"
                    >
                      <Copy className="h-3.5 w-3.5" /> {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                {activeConfig.instructionsMr && (
                  <p className="text-xs text-slate-700">{activeConfig.instructionsMr}</p>
                )}

                {isAutomatedRazorpay && (
                  <p className="text-xs text-emerald-800">
                    खालील बटनावर क्लिक करून Razorpay द्वारे सुरक्षित पेमेंट ऑर्डर तयार करा.
                  </p>
                )}
              </div>
            )}

            {/* Active Mode 2: Paytm / UPI QR Scanner */}
            {activeConfig.activeMode === 'paytm_scanner' && (
              <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/60 p-4 text-center">
                <div className="flex items-center justify-center gap-1.5 text-sky-900">
                  <QrCode className="h-4 w-4" />
                  <p className="text-sm font-bold">Paytm / UPI QR स्कॅन करून ₹{target.priceInr} भरा</p>
                </div>
                <p className="text-xs text-slate-600">प्राप्तकर्ता: {activeConfig.merchantName}</p>

                {uploadedQrSrc ? (
                  <img
                    src={uploadedQrSrc}
                    alt="Payment QR Scanner"
                    className="mx-auto max-h-56 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                  />
                ) : generatedQrDataUrl ? (
                  <img
                    src={generatedQrDataUrl}
                    alt="UPI QR Code"
                    className="mx-auto h-48 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                  />
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    स्कॅनर किंवा UPI ID अ‍ॅडमिनकडून सेट केला जाईल. कृपया खाली व्यवहार संदर्भ क्रमांक टाका.
                  </div>
                )}

                {upiId && (
                  <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs">
                    <span className="truncate">
                      UPI ID: <strong className="font-mono-num text-slate-900">{upiId}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={copyUpi}
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-sky-800"
                    >
                      <Copy className="h-3.5 w-3.5" /> {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                {upiQuery && (
                  <a
                    href={`upi://pay?${upiQuery}`}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-800"
                  >
                    <Smartphone className="h-4 w-4" /> ओपन UPI अ‍ॅप्स
                  </a>
                )}

                {activeConfig.instructionsMr && (
                  <p className="text-xs text-slate-700">{activeConfig.instructionsMr}</p>
                )}
              </div>
            )}

            {/* Active Mode 3: Direct UPI App Open + QR Code (Google Pay / PhonePe) */}
            {activeConfig.activeMode === 'upi_direct' && (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="flex items-center gap-2 text-emerald-950">
                  <Smartphone className="h-4 w-4" />
                  <div>
                    <p className="text-sm font-bold">Google Pay / PhonePe थेट पेमेंट व QR (₹{target.priceInr})</p>
                    <p className="text-xs text-slate-600">प्राप्तकर्ता: {activeConfig.merchantName}</p>
                  </div>
                </div>

                {(uploadedQrSrc || generatedQrDataUrl) && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-3 text-center">
                    <img
                      src={uploadedQrSrc || generatedQrDataUrl || ''}
                      alt="GPay / PhonePe UPI QR Code"
                      className="mx-auto max-h-48 rounded-lg object-contain"
                    />
                    <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                      स्कॅन करा किंवा खालील बटनावरून अ‍ॅप थेट उघडा
                    </p>
                  </div>
                )}

                {upiQuery ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {activeConfig.enabledUpiApps
                      .filter((app) => app !== 'paytm')
                      .map((app) => {
                        const cfg = appButtonLabels[app];
                        return (
                          <a
                            key={app}
                            href={getUpiAppHref(app, upiQuery)}
                            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${cfg.badgeClass}`}
                          >
                            <Smartphone className="h-3.5 w-3.5" /> {cfg.label}
                          </a>
                        );
                      })}
                  </div>
                ) : !uploadedQrSrc ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    UPI ID किंवा QR कोड सेटिंग उपलब्ध नाही. खाली पेमेंट संदर्भ क्रमांक भरा.
                  </p>
                ) : null}

                {upiId && (
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs">
                    <span className="truncate">
                      UPI ID: <strong className="font-mono-num text-slate-900">{upiId}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={copyUpi}
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-900"
                    >
                      <Copy className="h-3.5 w-3.5" /> {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                {activeConfig.instructionsMr && (
                  <p className="text-xs text-slate-700">{activeConfig.instructionsMr}</p>
                )}
              </div>
            )}

            {/* Reference input whenever manual/UPI/link verification is used */}
            {!isAutomatedRazorpay && (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {activeConfig.activeMode === 'razorpay'
                      ? 'Razorpay Payment ID / UTR संदर्भ क्रमांक *'
                      : 'UPI UTR / Transaction Reference ID *'}
                  </label>
                  <input
                    required
                    minLength={4}
                    value={transactionReference}
                    onChange={(e) => setTransactionReference(e.target.value)}
                    placeholder={
                      activeConfig.activeMode === 'razorpay'
                        ? 'उदा. pay_Q12abc... किंवा UTR क्रमांक'
                        : 'उदा. UTR412345678901'
                    }
                    className="font-mono-num w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    टीप / पेमेंट अ‍ॅप (Optional)
                  </label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="उदा. Google Pay / PhonePe / Paytm / Razorpay"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                सर्व पेमेंट्सची सर्व्हरवर पडताळणी झाल्यानंतर तुमचे सबस्क्रिप्शन व सर्व व्हिडिओ/कोर्सेस सुरक्षितपणे अनलॉक केले जातात.
              </span>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {isSignedIn
                ? submitting
                  ? 'Processing...'
                  : `सबमिट व कन्फर्म करा (₹${target.priceInr})`
                : 'Sign In to Subscribe'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
