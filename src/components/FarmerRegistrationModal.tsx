import { useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { getT } from '../i18n/translations.ts';
import type { IntegrationStatus, LanguageCode, UserProfile } from '../types/platform.ts';

interface FarmerRegistrationModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  lang: LanguageCode;
  integrations: IntegrationStatus;
  onSaved: (updated: UserProfile) => void;
  fullScreen?: boolean;
  onSignOut?: () => void;
}

const MAHARASHTRA_DISTRICTS = [
  'Ahmednagar', 'Akola', 'Amravati', 'Beed', 'Bhandara', 'Buldhana', 'Chandrapur',
  'Chhatrapati Sambhajinagar', 'Dharashiv', 'Dhule', 'Gadchiroli', 'Gondia', 'Hingoli',
  'Jalgaon', 'Jalna', 'Kolhapur', 'Latur', 'Mumbai', 'Nagpur', 'Nanded', 'Nandurbar',
  'Nashik', 'Palghar', 'Parbhani', 'Pune', 'Raigad', 'Ratnagiri', 'Sangli', 'Satara',
  'Sindhudurg', 'Solapur', 'Thane', 'Wardha', 'Washim', 'Yavatmal',
];

export function FarmerRegistrationModal({
  open,
  onClose,
  user,
  lang,
  integrations,
  onSaved,
  fullScreen = false,
  onSignOut,
}: FarmerRegistrationModalProps) {
  const t = getT(lang);
  const [fullName, setFullName] = useState(user.fullName ?? '');
  const [mobileNumber, setMobileNumber] = useState(user.mobileNumber ?? '');
  const [state, setState] = useState(user.state ?? 'Maharashtra');
  const [district, setDistrict] = useState(user.district ?? '');
  const [taluka, setTaluka] = useState(user.taluka ?? '');
  const [village, setVillage] = useState(user.village ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(user.preferredLanguage ?? lang);
  const [mainCrop, setMainCrop] = useState(user.mainCrop ?? '');
  const [farmingExperience, setFarmingExperience] = useState(user.farmingExperience ?? '');
  const [landArea, setLandArea] = useState(user.landArea ?? '');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSaving(true);
    try {
      const resp = await authFetch('/api/farmer/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          mobileNumber,
          state,
          district,
          taluka,
          village,
          preferredLanguage,
          mainCrop: mainCrop || null,
          farmingExperience: farmingExperience || null,
          landArea: landArea || null,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? 'Unable to save profile.');
        return;
      }
      onSaved(data.user);
      onClose();
    } catch {
      setError('Network error while saving profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSendOtp() {
    setError(null);
    setInfo(null);
    setOtpBusy(true);
    try {
      const resp = await authFetch('/api/otp/send', {
        method: 'POST',
        body: JSON.stringify({ mobileNumber }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? 'Unable to send OTP.');
        return;
      }
      setOtpSent(true);
      setInfo('OTP sent to your mobile number.');
    } catch {
      setError('Failed to request OTP.');
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleVerifyOtp() {
    setError(null);
    setInfo(null);
    setOtpBusy(true);
    try {
      const resp = await authFetch('/api/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ otp: otpCode }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? 'OTP verification failed.');
        return;
      }
      onSaved(data.user);
      setOtpSent(false);
      setOtpCode('');
      setInfo('Mobile number verified.');
    } catch {
      setError('Failed to verify OTP.');
    } finally {
      setOtpBusy(false);
    }
  }

  return (
    <div
      className={
        fullScreen
          ? 'flex min-h-screen items-center justify-center bg-gradient-to-b from-[#d2e2ed] via-[#eef3f5] to-[#f8faf9] px-4 py-8'
          : 'fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4'
      }
    >
      <div
        className={
          fullScreen
            ? 'w-full max-w-xl rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xl sm:p-7'
            : 'max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6'
        }
      >
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#0B3B22]">
              {t.registerProfileTitle}
            </h2>
            <p className="text-xs text-slate-500">
              {user.email || user.mobileNumber || t.brandName}
            </p>
          </div>
          {fullScreen ? (
            onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                {t.signOut}
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {info}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.fullName} *
              </label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                placeholder="उदा. रमेश पाटील"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.mobileNumber} *
              </label>
              <input
                required
                pattern="[0-9]{10}"
                maxLength={10}
                value={mobileNumber}
                onChange={(e) => {
                  setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                  if (otpSent) {
                    setOtpSent(false);
                    setOtpCode('');
                  }
                }}
                className="font-mono-num w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                placeholder="98XXXXXXXX"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t.preferredLanguage} *
              </label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
              >
                <option value="mr">मराठी (Marathi)</option>
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">{t.otpStatusLabel}</span>
              {user.mobileVerified ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" /> Verified
                </span>
              ) : integrations.otp.configured ? (
                <button
                  type="button"
                  disabled={otpBusy || mobileNumber.length !== 10}
                  onClick={handleSendOtp}
                  className="min-h-[40px] rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {otpBusy ? 'Sending...' : 'Send OTP'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-amber-800">
                  <ShieldAlert className="h-4 w-4 shrink-0" /> SMS provider not configured
                </span>
              )}
            </div>
            {!integrations.otp.configured && !user.mobileVerified && (
              <p className="mt-1.5 text-xs text-slate-600">
                Real SMS OTP is enabled only when MSG91 or Twilio credentials are configured on the server.
              </p>
            )}
            {otpSent && integrations.otp.configured && (
              <div className="mt-3 flex gap-2">
                <input
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="OTP Code"
                  className="font-mono-num flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={otpBusy || otpCode.length < 4}
                  onClick={handleVerifyOtp}
                  className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
                >
                  Verify
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">{t.state} *</label>
              <input
                required
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">{t.district} *</label>
              <select
                required
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
              >
                <option value="">Select District</option>
                {MAHARASHTRA_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">{t.taluka} *</label>
              <input
                required
                value={taluka}
                onChange={(e) => setTaluka(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">{t.village} *</label>
              <input
                required
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">{t.mainCrop}</label>
              <input
                value={mainCrop}
                onChange={(e) => setMainCrop(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                placeholder="कापूस / सोयाबीन"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">{t.farmingExperience}</label>
              <input
                value={farmingExperience}
                onChange={(e) => setFarmingExperience(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                placeholder="उदा. 8 वर्षे"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">{t.landArea}</label>
              <input
                value={landArea}
                onChange={(e) => setLandArea(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                placeholder="उदा. 4 एकर"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            {!fullScreen && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {t.cancel}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className={`min-h-[48px] rounded-xl bg-[#0B3B22] px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#061c10] disabled:opacity-60 ${
                fullScreen ? 'w-full' : ''
              }`}
            >
              {saving ? t.loading : t.saveProfile}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
