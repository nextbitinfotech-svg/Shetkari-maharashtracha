import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  FileText,
  IndianRupee,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Trash2,
  Video,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { getCropLocalizedName, getT } from '../i18n/translations.ts';
import type {
  Crop,
  DiseasePestItem,
  FarmCalendarEvent,
  FarmExpense,
  Inquiry,
  LanguageCode,
  LiveSession,
  PdfResource,
} from '../types/platform.ts';

export const EXPENSE_CATEGORIES = [
  'Seeds',
  'Fertilizers',
  'Crop protection',
  'Spraying',
  'Labour',
  'Irrigation',
  'Machinery',
  'Transport',
  'Other expenses',
] as const;

export function DiseaseLibraryView({
  crops,
  diseases,
  lang,
  selectedCropId,
  onSelectCropId,
}: {
  crops: Crop[];
  diseases: DiseasePestItem[];
  lang: LanguageCode;
  selectedCropId: number | null;
  onSelectCropId: (id: number | null) => void;
}) {
  const t = getT(lang);
  const filtered = selectedCropId ? diseases.filter((d) => d.cropId === selectedCropId) : diseases;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.toolDiseases}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.toolDiseasesDesc}</p>
        </div>
        <select
          value={selectedCropId ?? ''}
          onChange={(e) => onSelectCropId(e.target.value ? Number(e.target.value) : null)}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800"
        >
          <option value="">All Crops</option>
          {crops.map((c) => (
            <option key={c.id} value={c.id}>
              {getCropLocalizedName(c, lang)}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-950">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">{t.safetyNoticeTitle}</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900">{t.safetyNoticeBody}</p>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-3d rounded-2xl p-10 text-center text-sm text-slate-600">
          {t.noDiseasesYet}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filtered.map((item) => {
            const crop = crops.find((c) => c.id === item.cropId);
            return (
              <article
                key={item.id}
                className="overflow-hidden surface-3d rounded-2xl p-5"
              >
                <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium uppercase text-emerald-800">{item.category}</span>
                  {crop && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{getCropLocalizedName(crop, lang)}</span>
                    </>
                  )}
                </div>
                <h3 className="text-lg font-semibold text-slate-900">{item.name}</h3>
                {item.imageUrl && (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="mt-3 h-44 w-full rounded-xl object-cover"
                  />
                )}
                <dl className="mt-4 space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Symptoms</dt>
                    <dd className="mt-0.5 text-slate-800">{item.symptoms}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Prevention</dt>
                    <dd className="mt-0.5 text-slate-800">{item.prevention}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Management</dt>
                    <dd className="mt-0.5 text-slate-800">{item.management}</dd>
                  </div>
                  {item.irrigationFertilizerGuidance && (
                    <div>
                      <dt className="text-xs font-semibold text-slate-500">
                        Irrigation & Fertilizer Guidance
                      </dt>
                      <dd className="mt-0.5 text-slate-800">{item.irrigationFertilizerGuidance}</dd>
                    </div>
                  )}
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                    <dt className="text-xs font-semibold text-amber-900">
                      Protective Precautions & Waiting Period
                    </dt>
                    <dd className="mt-1 text-xs text-amber-950">{item.safetyPrecautions}</dd>
                    {item.waitingPeriodGuidance && (
                      <dd className="mt-1 text-xs text-amber-900">{item.waitingPeriodGuidance}</dd>
                    )}
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AskAdminView({
  crops,
  inquiries,
  lang,
  isSignedIn,
  hasActiveSubscription,
  onRequireSignIn,
  onBrowseCrops,
  onBuyCombo,
  offerPriceInr,
  comboPriceInr,
  onRefresh,
}: {
  crops: Crop[];
  inquiries: Inquiry[];
  lang: LanguageCode;
  isSignedIn: boolean;
  hasActiveSubscription: boolean;
  onRequireSignIn: () => void;
  onBrowseCrops: () => void;
  onBuyCombo?: () => void;
  offerPriceInr?: number;
  comboPriceInr?: number;
  onRefresh: () => Promise<void>;
}) {
  const effectiveOfferPrice = offerPriceInr ?? 99;
  const t = getT(lang);
  const [cropId, setCropId] = useState<string>('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [supportingDetails, setSupportingDetails] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!hasActiveSubscription) {
    return (
      <div className="animate-3d-enter mx-auto max-w-xl space-y-6 py-4">
        <div className="surface-3d-dark shimmer-3d rounded-3xl p-7 text-center text-white sm:p-9">
          <div className="animate-3d-float mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl icon-3d-gold text-[#071f12]">
            <Lock className="h-8 w-8" />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {lang === 'en'
              ? 'Expert Advice is Locked'
              : lang === 'hi'
                ? 'विशेषज्ञ सलाह लॉक है'
                : 'तज्ज्ञांचा सल्ला लॉक आहे'}
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-emerald-100/90">
            {lang === 'en'
              ? `Direct expert consultation is exclusively available to active subscribers. Unlock any crop plan for ₹${effectiveOfferPrice}/year or get the All Crops Combo.`
              : lang === 'hi'
                ? `विशेषज्ञों से सीधी सलाह केवल सक्रिय सब्सक्रिप्शन वाले किसानों के लिए है। ₹${effectiveOfferPrice}/वर्ष में कोई भी फसल अनलॉक करें या ऑल क्रॉप्स कॉम्बो लें।`
                : `तज्ज्ञांशी थेट चर्चा फक्त सबस्क्राईब केलेल्या शेतकऱ्यांसाठी खुली आहे. कोणतेही एक पीक फक्त ₹${effectiveOfferPrice} मध्ये अनलॉक करा किंवा सर्व पिकांचा कॉम्बो घ्या.`}
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={onBrowseCrops}
              className="btn-3d-gold glow-3d-gold min-h-[48px] rounded-xl px-6 py-3 text-sm font-extrabold text-[#071f12]"
            >
              {lang === 'en'
                ? `Choose Crop · ₹${effectiveOfferPrice}`
                : lang === 'hi'
                  ? `फसल चुनें · ₹${effectiveOfferPrice}`
                  : `पीक निवडा · ₹${effectiveOfferPrice}`}
            </button>
            {onBuyCombo && (
              <button
                type="button"
                onClick={onBuyCombo}
                className="min-h-[48px] rounded-xl border border-amber-300/60 bg-white/10 px-6 py-3 text-sm font-bold text-amber-200 transition-colors hover:bg-white/20"
              >
                {lang === 'en'
                  ? `All Crops Combo · ₹${comboPriceInr ?? 800}`
                  : `सर्व पिके कॉम्बो · ₹${comboPriceInr ?? 800}`}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      if (cropId) form.append('cropId', cropId);
      form.append('subject', subject);
      form.append('description', description);
      if (supportingDetails) form.append('supportingDetails', supportingDetails);
      if (photo) form.append('photo', photo);

      const resp = await authFetch('/api/inquiries', {
        method: 'POST',
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? 'Failed to submit inquiry.');
        return;
      }
      setSubject('');
      setDescription('');
      setSupportingDetails('');
      setPhoto(null);
      setSuccess('Your question has been sent to Admin.');
      await onRefresh();
    } catch {
      setError('Network error submitting inquiry.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.askAdminTitle}</h1>
        <p className="mt-1 text-sm text-slate-600">{t.askAdminSubtitle}</p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
        {t.safetyNoticeBody}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 surface-3d rounded-2xl p-5 lg:col-span-5"
        >
          <h2 className="text-base font-semibold text-slate-900">{t.submitInquiry}</h2>
          {error && <div className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</div>}
          {success && (
            <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">{success}</div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">{t.selectCrop}</label>
            <select
              value={cropId}
              onChange={(e) => setCropId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="">General / All Crops</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCropLocalizedName(c, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">{t.subject} *</label>
            <input
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              placeholder="उदा. पानांवरील पिवळे डाग"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.questionDesc} *
            </label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t.supportingDetails}
            </label>
            <input
              value={supportingDetails}
              onChange={(e) => setSupportingDetails(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">{t.uploadPhoto}</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
              className="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-xs file:font-medium file:text-emerald-900"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 btn-3d-green rounded-xl px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {isSignedIn ? (submitting ? t.loading : t.submitInquiry) : t.signIn}
          </button>
        </form>

        <div className="space-y-3 lg:col-span-7">
          <h2 className="text-base font-semibold text-slate-900">Submission History</h2>
          {!isSignedIn ? (
            <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-600">
              Sign in to consult with our crop expert.
            </div>
          ) : inquiries.length === 0 ? (
            <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-600">
              {t.noInquiriesYet}
            </div>
          ) : (
            inquiries.map((inq) => {
              const crop = crops.find((c) => c.id === inq.cropId);
              return (
                <div key={inq.id} className="surface-3d rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {crop ? getCropLocalizedName(crop, lang) : 'General'} ·{' '}
                      {new Date(inq.createdAt).toLocaleDateString()}
                    </span>
                    <span className="font-semibold text-emerald-900">{inq.status}</span>
                  </div>
                  <h3 className="mt-1 font-semibold text-slate-900">{inq.subject}</h3>
                  <p className="mt-1 text-sm text-slate-700">{inq.description}</p>
                  {inq.adminReply && (
                    <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-sm text-emerald-950">
                      <p className="text-xs font-semibold text-emerald-800">तज्ज्ञ सल्ला / Expert Reply</p>
                      <p className="mt-1">{inq.adminReply}</p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function ExpenseDiaryView({
  crops,
  expenses,
  lang,
  isSignedIn,
  onRequireSignIn,
  onRefresh,
}: {
  crops: Crop[];
  expenses: FarmExpense[];
  lang: LanguageCode;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onRefresh: () => Promise<void>;
}) {
  const t = getT(lang);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [cropId, setCropId] = useState<string>('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amountInr, setAmountInr] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const [filterCrop, setFilterCrop] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = expenses.filter((e) => {
    if (filterCrop !== 'all' && String(e.cropId ?? 'other') !== filterCrop) return false;
    if (filterMonth !== 'all' && !e.expenseDate.startsWith(filterMonth)) return false;
    return true;
  });

  const totalAmount = filtered.reduce((acc, e) => acc + e.amountInr, 0);
  const months = Array.from(new Set(expenses.map((e) => e.expenseDate.slice(0, 7)))).sort().reverse();

  // Crop-wise totals
  const cropTotals = new Map<string, number>();
  for (const e of filtered) {
    const c = crops.find((cr) => cr.id === e.cropId);
    const label = c ? getCropLocalizedName(c, lang) : e.cropNameCustom || 'General';
    cropTotals.set(label, (cropTotals.get(label) ?? 0) + e.amountInr);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (editingId) {
        const resp = await authFetch(`/api/expenses/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            cropId: cropId ? Number(cropId) : null,
            category,
            amountInr: Number(amountInr),
            expenseDate,
            notes: notes || null,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setError(data.error ?? 'Unable to update expense.');
          return;
        }
      } else {
        const form = new FormData();
        if (cropId) form.append('cropId', cropId);
        form.append('category', category);
        form.append('amountInr', amountInr);
        form.append('expenseDate', expenseDate);
        if (notes) form.append('notes', notes);
        if (receipt) form.append('receipt', receipt);

        const resp = await authFetch('/api/expenses', { method: 'POST', body: form });
        const data = await resp.json();
        if (!resp.ok) {
          setError(data.error ?? 'Unable to save expense.');
          return;
        }
      }
      setEditingId(null);
      setAmountInr('');
      setNotes('');
      setReceipt(null);
      await onRefresh();
    } catch {
      setError('Network error saving expense.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    await authFetch(`/api/expenses/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  async function handleDownloadCsv() {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    const resp = await authFetch('/api/expenses/export.csv');
    if (!resp.ok) return;
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'farm-expenses.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.expenseDiaryTitle}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.toolExpensesDesc}</p>
        </div>
        <button
          type="button"
          onClick={handleDownloadCsv}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" />
          {t.exportCsv}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-3d rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.totalCost}</p>
          <p className="font-mono-num mt-1 text-2xl font-bold text-slate-900">₹{totalAmount}</p>
        </div>
        <div className="surface-3d rounded-2xl p-4 sm:col-span-2">
          <p className="text-xs text-slate-500">Crop-wise Summary</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {cropTotals.size === 0 ? (
              <span className="text-slate-500">—</span>
            ) : (
              Array.from(cropTotals.entries()).map(([name, amt]) => (
                <span key={name} className="text-slate-800">
                  {name}: <strong className="font-mono-num">₹{amt}</strong>
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 surface-3d rounded-2xl p-5 lg:col-span-5"
        >
          <h2 className="text-base font-semibold text-slate-900">
            {editingId ? 'Edit Expense' : t.addExpense}
          </h2>
          {error && <div className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{error}</div>}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">{t.selectCrop}</label>
            <select
              value={cropId}
              onChange={(e) => setCropId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="">General Farm Expense</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCropLocalizedName(c, lang)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Amount (₹) *</label>
              <input
                required
                type="number"
                min={1}
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Date *</label>
            <input
              required
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          {!editingId && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Receipt Photo (Optional)
              </label>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-xs file:font-medium file:text-emerald-900"
              />
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 btn-3d-green rounded-xl px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-950"
            >
              <Plus className="h-4 w-4" />
              {isSignedIn ? (saving ? t.loading : t.save) : t.signIn}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setAmountInr('');
                  setNotes('');
                }}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm text-slate-700"
              >
                {t.cancel}
              </button>
            )}
          </div>
        </form>

        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap gap-2">
            <select
              value={filterCrop}
              onChange={(e) => setFilterCrop(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="all">All Crops</option>
              {crops.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {getCropLocalizedName(c, lang)}
                </option>
              ))}
            </select>
            <select
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="all">All Months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {!isSignedIn ? (
            <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-600">
              Sign in to maintain your private Farm Expense Diary.
            </div>
          ) : filtered.length === 0 ? (
            <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-600">
              {t.noExpensesYet}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 surface-3d rounded-2xl">
              {filtered.map((exp) => {
                const c = crops.find((cr) => cr.id === exp.cropId);
                return (
                  <div key={exp.id} className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-num">{exp.expenseDate}</span>
                        <span>·</span>
                        <span>{c ? getCropLocalizedName(c, lang) : 'General'}</span>
                      </div>
                      <p className="mt-0.5 font-medium text-slate-900">{exp.category}</p>
                      {exp.notes && <p className="truncate text-xs text-slate-600">{exp.notes}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num text-base font-bold text-slate-900">
                        ₹{exp.amountInr}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(exp.id);
                          setCropId(exp.cropId ? String(exp.cropId) : '');
                          setCategory(exp.category);
                          setAmountInr(String(exp.amountInr));
                          setExpenseDate(exp.expenseDate);
                          setNotes(exp.notes ?? '');
                        }}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                        aria-label="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(exp.id)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                        aria-label="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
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
}

export function FarmCalendarView({
  crops,
  events,
  lang,
  isSignedIn,
  onRequireSignIn,
  onRefresh,
}: {
  crops: Crop[];
  events: FarmCalendarEvent[];
  lang: LanguageCode;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onRefresh: () => Promise<void>;
}) {
  const t = getT(lang);
  const [cropId, setCropId] = useState('');
  const [activityType, setActivityType] = useState('Sowing');
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setSaving(true);
    try {
      const resp = await authFetch('/api/calendar', {
        method: 'POST',
        body: JSON.stringify({
          cropId: cropId ? Number(cropId) : null,
          activityType,
          title,
          eventDate,
          notes: notes || null,
          reminderEnabled: true,
        }),
      });
      if (resp.ok) {
        setTitle('');
        setNotes('');
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    await authFetch(`/api/calendar/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.toolCalendar}</h1>
        <p className="mt-1 text-sm text-slate-600">{t.toolCalendarDesc}</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAdd}
          className="space-y-4 surface-3d rounded-2xl p-5 lg:col-span-5"
        >
          <h2 className="text-base font-semibold text-slate-900">Record Farm Activity</h2>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">{t.selectCrop}</label>
            <select
              value={cropId}
              onChange={(e) => setCropId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="">General</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCropLocalizedName(c, lang)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Activity *</label>
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="Sowing">Sowing</option>
                <option value="Fertilizer">Fertilizer</option>
                <option value="Irrigation">Irrigation</option>
                <option value="Crop protection">Crop protection</option>
                <option value="Harvesting">Harvesting</option>
                <option value="Note">Personal Note</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Date *</label>
              <input
                required
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              placeholder="उदा. पहिला खत हप्ता"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] w-full btn-3d-green rounded-xl px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-950"
          >
            {isSignedIn ? (saving ? t.loading : t.save) : t.signIn}
          </button>
        </form>

        <div className="space-y-3 lg:col-span-7">
          {events.length === 0 ? (
            <div className="surface-3d rounded-2xl p-8 text-center text-sm text-slate-600">
              {t.noCalendarYet}
            </div>
          ) : (
            events.map((ev) => {
              const crop = crops.find((c) => c.id === ev.cropId);
              return (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-3 surface-3d rounded-2xl p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Calendar className="h-3.5 w-3.5 text-emerald-700" />
                      <span className="font-mono-num">{ev.eventDate}</span>
                      <span>·</span>
                      <span>{ev.activityType}</span>
                      {crop && (
                        <>
                          <span>·</span>
                          <span>{getCropLocalizedName(crop, lang)}</span>
                        </>
                      )}
                      {ev.isAdminRecommended && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-emerald-800">Admin Recommended</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 font-semibold text-slate-900">{ev.title}</h3>
                    {ev.notes && <p className="mt-0.5 text-xs text-slate-600">{ev.notes}</p>}
                  </div>
                  {!ev.isAdminRecommended && isSignedIn && (
                    <button
                      type="button"
                      onClick={() => handleDelete(ev.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                      aria-label="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function PdfLibraryView({
  crops,
  pdfs,
  lang,
  isSignedIn,
  onRequireSignIn,
}: {
  crops: Crop[];
  pdfs: PdfResource[];
  lang: LanguageCode;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}) {
  const t = getT(lang);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDownload(pdf: PdfResource) {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setDownloadingId(pdf.id);
    try {
      const resp = await authFetch(`/api/pdfs/${pdf.id}/download`);
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setError(data.error ?? 'Subscription required to access this PDF.');
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${pdf.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.toolPdfs}</h1>
        <p className="mt-1 text-sm text-slate-600">{t.toolPdfsDesc}</p>
      </div>
      {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {pdfs.length === 0 ? (
        <div className="surface-3d rounded-2xl p-10 text-center text-sm text-slate-600">
          {t.noPdfsYet}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {pdfs.map((pdf) => {
            const crop = crops.find((c) => c.id === pdf.cropId);
            return (
              <div key={pdf.id} className="flex flex-col justify-between surface-3d rounded-2xl p-5">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <FileText className="h-4 w-4 text-emerald-800" />
                    <span>{pdf.category}</span>
                    {crop && (
                      <>
                        <span>·</span>
                        <span>{getCropLocalizedName(crop, lang)}</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-2 font-semibold text-slate-900">{pdf.title}</h3>
                  {pdf.description && <p className="mt-1 text-xs text-slate-600">{pdf.description}</p>}
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-medium text-emerald-800">
                    {pdf.isFree ? t.freePreview : pdf.unlocked ? t.unlocked : 'Premium'}
                  </span>
                  <button
                    type="button"
                    disabled={downloadingId === pdf.id}
                    onClick={() => handleDownload(pdf)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 btn-3d-green rounded-xl px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
                  >
                    {pdf.unlocked || pdf.isFree ? <Download className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    {downloadingId === pdf.id ? t.loading : t.download}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LiveSessionsView({
  crops,
  sessions,
  lang,
  isSignedIn,
  onRequireSignIn,
}: {
  crops: Crop[];
  sessions: LiveSession[];
  lang: LanguageCode;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}) {
  const t = getT(lang);
  const [questionMap, setQuestionMap] = useState<Record<number, string>>({});
  const [statusMap, setStatusMap] = useState<Record<number, string>>({});

  async function submitQuestion(sessionId: number) {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    const q = (questionMap[sessionId] ?? '').trim();
    if (q.length < 5) return;
    const resp = await authFetch(`/api/live-sessions/${sessionId}/questions`, {
      method: 'POST',
      body: JSON.stringify({ question: q }),
    });
    if (resp.ok) {
      setQuestionMap((prev) => ({ ...prev, [sessionId]: '' }));
      setStatusMap((prev) => ({ ...prev, [sessionId]: 'Question submitted to Admin.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.upcomingLive}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Scheduled live farming workshops and recorded sessions.
        </p>
      </div>
      {sessions.length === 0 ? (
        <div className="surface-3d rounded-2xl p-10 text-center text-sm text-slate-600">
          {t.noLiveYet}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {sessions.map((s) => {
            const crop = crops.find((c) => c.id === s.cropId);
            return (
              <div key={s.id} className="surface-3d rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                    <Video className="h-3.5 w-3.5" /> {s.status.toUpperCase()}
                  </span>
                  <span className="font-mono-num">{new Date(s.scheduledAt).toLocaleString()}</span>
                </div>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">{s.title}</h3>
                {crop && (
                  <p className="mt-0.5 text-xs text-emerald-800">{getCropLocalizedName(crop, lang)}</p>
                )}
                <p className="mt-2 text-sm text-slate-600">{s.description}</p>

                <div className="mt-4">
                  {s.hasAccess && (s.streamUrl || s.recordingUrl) ? (
                    <a
                      href={(s.status === 'ended' ? s.recordingUrl : s.streamUrl) ?? '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-2 btn-3d-green rounded-xl px-4 py-2 text-xs font-semibold text-white"
                    >
                      {s.status === 'ended' ? 'Watch Recording' : 'Join Live Session'}
                    </a>
                  ) : !s.hasAccess ? (
                    <p className="text-xs font-medium text-amber-800">
                      Active crop or All Crops Combo subscription required to join.
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Streaming link will appear once Admin configures provider URL ({s.provider}).
                    </p>
                  )}
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <MessageSquare className="h-3.5 w-3.5" /> Submit question for this session
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={questionMap[s.id] ?? ''}
                      onChange={(e) => setQuestionMap((p) => ({ ...p, [s.id]: e.target.value }))}
                      placeholder="Your question..."
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => submitQuestion(s.id)}
                      className="min-h-[40px] rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white"
                    >
                      Send
                    </button>
                  </div>
                  {statusMap[s.id] && (
                    <p className="mt-1 text-xs text-emerald-800">{statusMap[s.id]}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Re-export IndianRupee to ensure icon import stays utilized cleanly
void IndianRupee;
