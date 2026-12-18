import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Pencil,
  QrCode,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { authFetch, setAdminBearerToken } from '../lib/firebase.ts';
import type {
  AdminPaymentConfig,
  Course,
  Crop,
  DiseasePestItem,
  FarmCalendarEvent,
  Inquiry,
  IntegrationStatus,
  OfferBanner,
  PaymentCollectionMode,
  PdfResource,
  SettlementDestinationType,
  Testimonial,
  UpiAppOption,
} from '../types/platform.ts';

export function AdminInquiriesModule({
  inquiries,
  crops,
  onRefresh,
}: {
  inquiries: Inquiry[];
  crops: Crop[];
  onRefresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<string>('all');
  const [replyMap, setReplyMap] = useState<Record<number, string>>({});
  const [statusMap, setStatusMap] = useState<Record<number, string>>({});

  const visible = inquiries.filter((i) => filter === 'all' || i.status === filter);

  async function saveReply(inq: Inquiry) {
    const resp = await authFetch(`/api/admin/inquiries/${inq.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: statusMap[inq.id] ?? (replyMap[inq.id] ? 'Answered' : inq.status),
        adminReply: replyMap[inq.id] ?? inq.adminReply ?? '',
      }),
    });
    if (resp.ok) await onRefresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">Farmer Inquiries (तज्ज्ञाला चर्चा करा)</h2>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="In Review">In Review</option>
          <option value="Answered">Answered</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No farmer inquiries yet.
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((inq) => {
            const crop = crops.find((c) => c.id === inq.cropId);
            return (
              <div key={inq.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    Farmer #{inq.userId} · {crop ? crop.nameEn : 'General'} ·{' '}
                    {new Date(inq.createdAt).toLocaleString()}
                  </span>
                  <span className="font-semibold text-emerald-900">{inq.status}</span>
                </div>
                <h3 className="mt-1 font-semibold text-slate-900">{inq.subject}</h3>
                <p className="mt-1 text-sm text-slate-700">{inq.description}</p>
                {inq.supportingDetails && (
                  <p className="mt-1 text-xs text-slate-500">Details: {inq.supportingDetails}</p>
                )}
                {inq.photoUrl && (
                  <p className="mt-1 text-xs text-emerald-800">
                    Photo attached ({inq.photoUrl.split('/').pop()})
                  </p>
                )}

                <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-12">
                  <select
                    value={statusMap[inq.id] ?? inq.status}
                    onChange={(e) => setStatusMap((p) => ({ ...p, [inq.id]: e.target.value }))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-3"
                  >
                    <option value="Pending">Pending</option>
                    <option value="In Review">In Review</option>
                    <option value="Answered">Answered</option>
                    <option value="Closed">Closed</option>
                  </select>
                  <input
                    value={replyMap[inq.id] ?? inq.adminReply ?? ''}
                    onChange={(e) => setReplyMap((p) => ({ ...p, [inq.id]: e.target.value }))}
                    placeholder="Write Admin guidance reply..."
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:col-span-7"
                  />
                  <button
                    type="button"
                    onClick={() => saveReply(inq)}
                    className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white sm:col-span-2"
                  >
                    Save Reply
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

export function AdminDiseasesModule({
  crops,
  diseases,
  onRefresh,
}: {
  crops: Crop[];
  diseases: DiseasePestItem[];
  onRefresh: () => Promise<void>;
}) {
  const [editingDiseaseId, setEditingDiseaseId] = useState<number | null>(null);
  const [cropId, setCropId] = useState(String(crops[0]?.id ?? ''));
  const [category, setCategory] = useState<'disease' | 'pest'>('disease');
  const [name, setName] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [prevention, setPrevention] = useState('');
  const [management, setManagement] = useState('');
  const [safetyPrecautions, setSafetyPrecautions] = useState('');
  const [waitingPeriodGuidance, setWaitingPeriodGuidance] = useState('');

  function resetForm() {
    setEditingDiseaseId(null);
    setName('');
    setSymptoms('');
    setPrevention('');
    setManagement('');
    setSafetyPrecautions('');
    setWaitingPeriodGuidance('');
  }

  function startEdit(d: DiseasePestItem) {
    setEditingDiseaseId(d.id);
    setCropId(String(d.cropId));
    setCategory(d.category);
    setName(d.name);
    setSymptoms(d.symptoms);
    setPrevention(d.prevention);
    setManagement(d.management);
    setSafetyPrecautions(d.safetyPrecautions);
    setWaitingPeriodGuidance(d.waitingPeriodGuidance ?? '');
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const payload = {
      cropId: Number(cropId || crops[0]?.id),
      category,
      name,
      symptoms,
      prevention,
      management,
      safetyPrecautions,
      waitingPeriodGuidance: waitingPeriodGuidance || null,
      isPublished: true,
    };
    const resp = await authFetch(
      editingDiseaseId ? `/api/admin/diseases/${editingDiseaseId}` : '/api/admin/diseases',
      {
        method: editingDiseaseId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (resp.ok) {
      resetForm();
      await onRefresh();
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            {editingDiseaseId ? 'Edit Disease / Pest Guide' : 'Add Disease / Pest Guide'}
          </h2>
          {editingDiseaseId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={cropId || String(crops[0]?.id ?? '')}
            onChange={(e) => setCropId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            {crops.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameEn} ({c.nameMr})
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as 'disease' | 'pest')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="disease">Disease</option>
            <option value="pest">Pest</option>
          </select>
        </div>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Disease / Pest Name"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <textarea
          required
          rows={2}
          value={symptoms}
          onChange={(e) => setSymptoms(e.target.value)}
          placeholder="Symptoms"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <textarea
          required
          rows={2}
          value={prevention}
          onChange={(e) => setPrevention(e.target.value)}
          placeholder="Prevention"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <textarea
          required
          rows={2}
          value={management}
          onChange={(e) => setManagement(e.target.value)}
          placeholder="Management"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <textarea
          required
          rows={2}
          value={safetyPrecautions}
          onChange={(e) => setSafetyPrecautions(e.target.value)}
          placeholder="Safety precautions & label compliance"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <input
          value={waitingPeriodGuidance}
          onChange={(e) => setWaitingPeriodGuidance(e.target.value)}
          placeholder="Pre-harvest waiting period guidance"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <button
          type="submit"
          className="w-full rounded-xl bg-emerald-900 py-2.5 text-xs font-semibold text-white"
        >
          {editingDiseaseId ? 'Save Guide Changes' : 'Publish Guide'}
        </button>
      </form>

      <div className="space-y-3 lg:col-span-7">
        <h2 className="text-base font-bold text-slate-900">Published Guides ({diseases.length})</h2>
        {diseases.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No disease or pest guides added yet.
          </div>
        ) : (
          diseases.map((d) => {
            const crop = crops.find((c) => c.id === d.cropId);
            return (
              <div
                key={d.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <p className="text-xs uppercase text-emerald-800">
                    {d.category} {crop ? `· ${crop.nameMr} (${crop.nameEn})` : ''}
                  </p>
                  <h3 className="font-semibold text-slate-900">{d.name}</h3>
                  <p className="mt-1 text-xs text-slate-600">{d.symptoms}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEdit(d)}
                    className="rounded-lg p-2 text-slate-700 hover:bg-slate-100"
                    aria-label="Edit guide"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await authFetch(`/api/admin/diseases/${d.id}`, { method: 'DELETE' });
                      await onRefresh();
                    }}
                    className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                    aria-label="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function AdminPdfsAndCalendarModule({
  crops,
  pdfs,
  onRefresh,
}: {
  crops: Crop[];
  pdfs: PdfResource[];
  onRefresh: () => Promise<void>;
}) {
  const [editingPdfId, setEditingPdfId] = useState<number | null>(null);
  const [pdfCropId, setPdfCropId] = useState('');
  const [pdfCat, setPdfCat] = useState('Crop guide');
  const [pdfTitle, setPdfTitle] = useState('');
  const [pdfDesc, setPdfDesc] = useState('');
  const [pdfFree, setPdfFree] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [recommendedEvents, setRecommendedEvents] = useState<FarmCalendarEvent[]>([]);
  const [editingCalId, setEditingCalId] = useState<number | null>(null);
  const [calCropId, setCalCropId] = useState(String(crops[0]?.id ?? ''));
  const [calDistrict, setCalDistrict] = useState('');
  const [calActivity, setCalActivity] = useState('Fertilizer');
  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState(new Date().toISOString().slice(0, 10));

  const loadRecommendedSchedules = useCallback(async () => {
    const resp = await authFetch('/api/admin/calendar/recommended');
    if (resp.ok) {
      const data = await resp.json();
      setRecommendedEvents(data.events ?? []);
    }
  }, []);

  useEffect(() => {
    loadRecommendedSchedules();
  }, [loadRecommendedSchedules]);

  function resetPdfForm() {
    setEditingPdfId(null);
    setPdfCropId('');
    setPdfCat('Crop guide');
    setPdfTitle('');
    setPdfDesc('');
    setPdfFree(false);
    setPdfFile(null);
  }

  function resetCalForm() {
    setEditingCalId(null);
    setCalDistrict('');
    setCalActivity('Fertilizer');
    setCalTitle('');
    setCalDate(new Date().toISOString().slice(0, 10));
  }

  async function savePdf(e: FormEvent) {
    e.preventDefault();
    if (editingPdfId) {
      const resp = await authFetch(`/api/admin/pdfs/${editingPdfId}`, {
        method: 'PUT',
        body: JSON.stringify({
          cropId: pdfCropId ? Number(pdfCropId) : null,
          category: pdfCat,
          title: pdfTitle,
          description: pdfDesc || null,
          isFree: pdfFree,
          isPublished: true,
        }),
      });
      if (resp.ok) {
        resetPdfForm();
        await onRefresh();
      }
      return;
    }

    if (!pdfFile) return;
    const form = new FormData();
    if (pdfCropId) form.append('cropId', pdfCropId);
    form.append('category', pdfCat);
    form.append('title', pdfTitle);
    if (pdfDesc) form.append('description', pdfDesc);
    form.append('isFree', String(pdfFree));
    form.append('isPublished', 'true');
    form.append('file', pdfFile);

    const resp = await authFetch('/api/admin/pdfs', { method: 'POST', body: form });
    if (resp.ok) {
      resetPdfForm();
      await onRefresh();
    }
  }

  async function saveRecommendedSchedule(e: FormEvent) {
    e.preventDefault();
    const payload = {
      cropId: Number(calCropId || crops[0]?.id),
      regionDistrict: calDistrict || null,
      activityType: calActivity,
      title: calTitle,
      eventDate: calDate,
    };
    const resp = await authFetch(
      editingCalId ? `/api/admin/calendar/recommended/${editingCalId}` : '/api/admin/calendar/recommended',
      {
        method: editingCalId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (resp.ok) {
      resetCalForm();
      await Promise.all([onRefresh(), loadRecommendedSchedules()]);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={savePdf} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {editingPdfId ? 'Edit PDF Resource' : 'Upload Farm PDF Resource'}
            </h2>
            {editingPdfId && (
              <button
                type="button"
                onClick={resetPdfForm}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={pdfCropId}
              onChange={(e) => setPdfCropId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">All Crops</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameMr} ({c.nameEn})
                </option>
              ))}
            </select>
            <select
              value={pdfCat}
              onChange={(e) => setPdfCat(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="Crop guide">Crop guide</option>
              <option value="Farming calendar">Farming calendar</option>
              <option value="Disease guide">Disease guide</option>
              <option value="Fertilizer guidance">Fertilizer guidance</option>
              <option value="Training material">Training material</option>
            </select>
          </div>
          <input
            required
            value={pdfTitle}
            onChange={(e) => setPdfTitle(e.target.value)}
            placeholder="PDF Title"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            value={pdfDesc}
            onChange={(e) => setPdfDesc(e.target.value)}
            placeholder="Description"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={pdfFree} onChange={(e) => setPdfFree(e.target.checked)} />
            Free Access (unchecked = requires active subscription)
          </label>
          {!editingPdfId && (
            <input
              required
              type="file"
              accept="application/pdf"
              onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs"
            />
          )}
          <button type="submit" className="w-full rounded-xl bg-emerald-900 py-2.5 text-xs font-semibold text-white">
            {editingPdfId ? 'Save PDF Changes' : 'Upload PDF'}
          </button>
        </form>

        <form
          onSubmit={saveRecommendedSchedule}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {editingCalId ? 'Edit Recommended Crop Schedule' : 'Publish Recommended Crop Schedule'}
            </h2>
            {editingCalId && (
              <button
                type="button"
                onClick={resetCalForm}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={calCropId || String(crops[0]?.id ?? '')}
              onChange={(e) => setCalCropId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameMr} ({c.nameEn})
                </option>
              ))}
            </select>
            <input
              value={calDistrict}
              onChange={(e) => setCalDistrict(e.target.value)}
              placeholder="District (optional)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={calActivity}
              onChange={(e) => setCalActivity(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="Sowing">Sowing</option>
              <option value="Fertilizer">Fertilizer</option>
              <option value="Irrigation">Irrigation</option>
              <option value="Crop protection">Crop protection</option>
              <option value="Harvesting">Harvesting</option>
            </select>
            <input
              required
              type="date"
              value={calDate}
              onChange={(e) => setCalDate(e.target.value)}
              className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <input
            required
            value={calTitle}
            onChange={(e) => setCalTitle(e.target.value)}
            placeholder="Activity Title"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <button type="submit" className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white">
            {editingCalId ? 'Save Schedule Changes' : 'Publish Recommended Schedule'}
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-slate-900">Uploaded PDFs ({pdfs.length})</h3>
          {pdfs.length === 0 ? (
            <p className="text-xs text-slate-500">No PDFs uploaded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pdfs.map((p) => {
                const crop = crops.find((c) => c.id === p.cropId);
                return (
                  <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{p.title}</p>
                      <p className="text-slate-500">
                        {p.category} · {crop ? `${crop.nameMr} · ` : ''}
                        {p.isFree ? 'Free' : 'Premium'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPdfId(p.id);
                          setPdfCropId(p.cropId ? String(p.cropId) : '');
                          setPdfCat(p.category);
                          setPdfTitle(p.title);
                          setPdfDesc(p.description ?? '');
                          setPdfFree(p.isFree);
                        }}
                        className="rounded-lg p-2 text-slate-700 hover:bg-slate-100"
                        aria-label="Edit PDF"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/pdfs/${p.id}`, { method: 'DELETE' });
                          if (editingPdfId === p.id) resetPdfForm();
                          await onRefresh();
                        }}
                        className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                        aria-label="Delete PDF"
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

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Recommended Crop Schedules ({recommendedEvents.length})
          </h3>
          {recommendedEvents.length === 0 ? (
            <p className="text-xs text-slate-500">No recommended crop schedules published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recommendedEvents.map((ev) => {
                const crop = crops.find((c) => c.id === ev.cropId);
                return (
                  <div key={ev.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{ev.title}</p>
                      <p className="text-slate-500">
                        {crop ? `${crop.nameMr} · ` : ''}
                        {ev.activityType} · {ev.eventDate}
                        {ev.regionDistrict ? ` · ${ev.regionDistrict}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCalId(ev.id);
                          setCalCropId(ev.cropId ? String(ev.cropId) : String(crops[0]?.id ?? ''));
                          setCalDistrict(ev.regionDistrict ?? '');
                          setCalActivity(ev.activityType);
                          setCalTitle(ev.title);
                          setCalDate(ev.eventDate);
                        }}
                        className="rounded-lg p-2 text-slate-700 hover:bg-slate-100"
                        aria-label="Edit schedule"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/admin/calendar/recommended/${ev.id}`, {
                            method: 'DELETE',
                          });
                          if (editingCalId === ev.id) resetCalForm();
                          await loadRecommendedSchedules();
                        }}
                        className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                        aria-label="Delete schedule"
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

export function AdminNotificationsAndOffersModule({
  crops,
  offers,
  testimonials,
  onRefresh,
}: {
  crops: Crop[];
  offers: OfferBanner[];
  testimonials: Testimonial[];
  onRefresh: () => Promise<void>;
}) {
  const [nTitle, setNTitle] = useState('');
  const [nBody, setNBody] = useState('');
  const [nType, setNType] = useState('crop_update');
  const [nDistrict, setNDistrict] = useState('');
  const [nSubType, setNSubType] = useState('all');
  const [nCropId, setNCropId] = useState('');
  const [nSent, setNSent] = useState(false);

  const [editingOfferId, setEditingOfferId] = useState<number | null>(null);
  const [oPlace, setOPlace] = useState<'hero' | 'promo_banner'>('hero');
  const [oTitle, setOTitle] = useState('');
  const [oSub, setOSub] = useState('');
  const [oValidUntil, setOValidUntil] = useState('');
  const [oTerms, setOTerms] = useState('');

  const [editingTestimonialId, setEditingTestimonialId] = useState<number | null>(null);
  const [tName, setTName] = useState('');
  const [tVillage, setTVillage] = useState('');
  const [tCrop, setTCrop] = useState('');
  const [tQuote, setTQuote] = useState('');

  function resetOfferForm() {
    setEditingOfferId(null);
    setOPlace('hero');
    setOTitle('');
    setOSub('');
    setOValidUntil('');
    setOTerms('');
  }

  function resetTestimonialForm() {
    setEditingTestimonialId(null);
    setTName('');
    setTVillage('');
    setTCrop('');
    setTQuote('');
  }

  async function sendNotification(e: FormEvent) {
    e.preventDefault();
    const resp = await authFetch('/api/admin/notifications', {
      method: 'POST',
      body: JSON.stringify({
        title: nTitle,
        body: nBody,
        type: nType,
        targetCropId: nCropId ? Number(nCropId) : null,
        targetDistrict: nDistrict || null,
        targetSubscriptionType: nSubType,
      }),
    });
    if (resp.ok) {
      setNTitle('');
      setNBody('');
      setNSent(true);
    }
  }

  async function saveOffer(e: FormEvent) {
    e.preventDefault();
    const resp = await authFetch(
      editingOfferId ? `/api/admin/offers/${editingOfferId}` : '/api/admin/offers',
      {
        method: editingOfferId ? 'PUT' : 'POST',
        body: JSON.stringify({
          placement: oPlace,
          title: oTitle,
          subtitle: oSub || null,
          validUntil: oValidUntil || null,
          terms: oTerms || null,
          isActive: true,
        }),
      },
    );
    if (resp.ok) {
      resetOfferForm();
      await onRefresh();
    }
  }

  async function saveTestimonial(e: FormEvent) {
    e.preventDefault();
    const resp = await authFetch(
      editingTestimonialId ? `/api/admin/testimonials/${editingTestimonialId}` : '/api/admin/testimonials',
      {
        method: editingTestimonialId ? 'PUT' : 'POST',
        body: JSON.stringify({
          farmerName: tName,
          villageDistrict: tVillage,
          cropName: tCrop,
          quote: tQuote,
          isPublished: true,
        }),
      },
    );
    if (resp.ok) {
      resetTestimonialForm();
      await onRefresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={sendNotification} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Send Targeted Notification</h2>
          {nSent && <p className="text-xs font-semibold text-emerald-800">Notification dispatched.</p>}
          <input
            required
            value={nTitle}
            onChange={(e) => setNTitle(e.target.value)}
            placeholder="Notification Title"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <textarea
            required
            rows={3}
            value={nBody}
            onChange={(e) => setNBody(e.target.value)}
            placeholder="Message Body"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={nType}
              onChange={(e) => setNType(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="crop_update">Crop Update</option>
              <option value="course">New Course</option>
              <option value="video">New Video</option>
              <option value="live_session">Live Session</option>
              <option value="subscription_expiry">Subscription Expiry</option>
              <option value="offer">Genuine Offer</option>
            </select>
            <select
              value={nSubType}
              onChange={(e) => setNSubType(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="all">All Users</option>
              <option value="subscribed">Active Subscribers</option>
              <option value="combo">All Crops Combo Users</option>
              <option value="free">Free Users</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={nCropId}
              onChange={(e) => setNCropId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">All Crops</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameMr} ({c.nameEn})
                </option>
              ))}
            </select>
            <input
              value={nDistrict}
              onChange={(e) => setNDistrict(e.target.value)}
              placeholder="Target District (optional)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <button type="submit" className="w-full rounded-xl bg-emerald-900 py-2.5 text-xs font-semibold text-white">
            Send Notification
          </button>
        </form>

        <form onSubmit={saveOffer} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {editingOfferId ? 'Edit Banner / Genuine Offer' : 'Create Banner / Genuine Offer'}
            </h2>
            {editingOfferId && (
              <button
                type="button"
                onClick={resetOfferForm}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
            )}
          </div>
          <select
            value={oPlace}
            onChange={(e) => setOPlace(e.target.value as 'hero' | 'promo_banner')}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="hero">Home Hero Banner</option>
            <option value="promo_banner">Genuine Promotional Offer Banner</option>
          </select>
          <input
            required
            value={oTitle}
            onChange={(e) => setOTitle(e.target.value)}
            placeholder="Banner Title"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            value={oSub}
            onChange={(e) => setOSub(e.target.value)}
            placeholder="Subtitle"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={oValidUntil}
              onChange={(e) => setOValidUntil(e.target.value)}
              className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={oTerms}
              onChange={(e) => setOTerms(e.target.value)}
              placeholder="Offer conditions"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <button type="submit" className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white">
            {editingOfferId ? 'Save Banner Changes' : 'Publish Banner'}
          </button>

          {offers.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              {offers.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate">
                    [{o.placement}] {o.title}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOfferId(o.id);
                        setOPlace(o.placement);
                        setOTitle(o.title);
                        setOSub(o.subtitle ?? '');
                        setOValidUntil(o.validUntil ?? '');
                        setOTerms(o.terms ?? '');
                      }}
                      className="rounded p-1 text-slate-700 hover:bg-slate-100"
                      aria-label="Edit banner"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/offers/${o.id}`, { method: 'DELETE' });
                        if (editingOfferId === o.id) resetOfferForm();
                        await onRefresh();
                      }}
                      className="rounded p-1 text-red-600 hover:bg-red-50"
                      aria-label="Delete banner"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>

      <form onSubmit={saveTestimonial} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            {editingTestimonialId
              ? 'Edit Verified Farmer Testimonial'
              : `Verified Farmer Testimonials (${testimonials.length})`}
          </h2>
          {editingTestimonialId && (
            <button
              type="button"
              onClick={resetTestimonialForm}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            required
            value={tName}
            onChange={(e) => setTName(e.target.value)}
            placeholder="Farmer Full Name"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            required
            value={tVillage}
            onChange={(e) => setTVillage(e.target.value)}
            placeholder="Village, District"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            required
            value={tCrop}
            onChange={(e) => setTCrop(e.target.value)}
            placeholder="Crop Name"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <textarea
          required
          rows={2}
          value={tQuote}
          onChange={(e) => setTQuote(e.target.value)}
          placeholder="Verified genuine farmer feedback..."
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        <button type="submit" className="rounded-xl bg-emerald-900 px-5 py-2 text-xs font-semibold text-white">
          {editingTestimonialId ? 'Save Testimonial Changes' : 'Publish Genuine Testimonial'}
        </button>

        {testimonials.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-3">
            {testimonials.map((tItem) => (
              <div key={tItem.id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">
                    {tItem.farmerName} · {tItem.villageDistrict} ({tItem.cropName})
                  </p>
                  <p className="mt-0.5 text-slate-600">{tItem.quote}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTestimonialId(tItem.id);
                      setTName(tItem.farmerName);
                      setTVillage(tItem.villageDistrict);
                      setTCrop(tItem.cropName);
                      setTQuote(tItem.quote);
                    }}
                    className="rounded p-1.5 text-slate-700 hover:bg-slate-100"
                    aria-label="Edit testimonial"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await authFetch(`/api/admin/testimonials/${tItem.id}`, { method: 'DELETE' });
                      if (editingTestimonialId === tItem.id) resetTestimonialForm();
                      await onRefresh();
                    }}
                    className="rounded p-1.5 text-red-600 hover:bg-red-50"
                    aria-label="Delete testimonial"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}

export function AdminSettingsAndPlayStoreModule({
  settings,
  integrations,
  adminUsername = 'manoj',
  envControlledAuth = false,
  onRefresh,
}: {
  settings: Record<string, Record<string, unknown>>;
  integrations: IntegrationStatus;
  adminUsername?: string;
  envControlledAuth?: boolean;
  onRefresh: () => Promise<void>;
}) {
  const general = settings.general ?? {};
  const legal = settings.legal ?? {};
  const langCfg = settings.language ?? {};

  const [supportEmail, setSupportEmail] = useState(String(general.supportEmail ?? ''));
  const [supportPhone, setSupportPhone] = useState(String(general.supportPhone ?? ''));
  const [packageId, setPackageId] = useState(
    String(general.androidPackageId ?? 'com.shetkarimaharashtracha.app'),
  );
  const [defaultLang, setDefaultLang] = useState(String(langCfg.defaultLanguage ?? 'mr'));
  const [privacyPolicy, setPrivacyPolicy] = useState(String(legal.privacyPolicy ?? ''));
  const [terms, setTerms] = useState(String(legal.termsAndConditions ?? ''));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [credUsername, setCredUsername] = useState(adminUsername);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [credMsg, setCredMsg] = useState<string | null>(null);
  const [credErr, setCredErr] = useState<string | null>(null);

  async function saveCredentials(e: FormEvent) {
    e.preventDefault();
    setCredMsg(null);
    setCredErr(null);
    const resp = await authFetch('/api/admin/change-password', {
      method: 'POST',
      body: JSON.stringify({
        username: credUsername.trim(),
        currentPassword: currentPwd,
        newPassword: newPwd,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setCredErr(data.error ?? 'Failed to update admin password.');
      return;
    }
    if (data.token) {
      setAdminBearerToken(data.token);
    }
    setCurrentPwd('');
    setNewPwd('');
    setCredMsg(`Admin login updated for user "${data.username}".`);
    await onRefresh();
  }

  async function saveAll(e: FormEvent) {
    e.preventDefault();
    await Promise.all([
      authFetch('/api/admin/settings/general', {
        method: 'PUT',
        body: JSON.stringify({
          ...general,
          supportEmail,
          supportPhone,
          androidPackageId: packageId,
        }),
      }),
      authFetch('/api/admin/settings/language', {
        method: 'PUT',
        body: JSON.stringify({ ...langCfg, defaultLanguage: defaultLang }),
      }),
      authFetch('/api/admin/settings/legal', {
        method: 'PUT',
        body: JSON.stringify({ ...legal, privacyPolicy, termsAndConditions: terms }),
      }),
    ]);
    setSavedMsg('Settings saved to PostgreSQL.');
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <form onSubmit={saveCredentials} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Admin Login Credentials</h2>
            <p className="text-xs text-slate-500">
              Manage the dedicated Admin username ({adminUsername}) and password stored with scrypt hashing.
            </p>
          </div>
          {credMsg && <span className="text-xs font-semibold text-emerald-800">{credMsg}</span>}
          {credErr && <span className="text-xs font-semibold text-red-700">{credErr}</span>}
        </div>
        {envControlledAuth ? (
          <p className="text-xs text-amber-800">
            Admin password is currently managed via the server <code>ADMIN_PASSWORD</code> environment secret.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              required
              minLength={3}
              value={credUsername}
              onChange={(e) => setCredUsername(e.target.value)}
              placeholder="Admin Username (manoj)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              placeholder="Current Password"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              minLength={8}
              type="password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="New Password (min 8 chars)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="sm:col-span-3">
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white"
              >
                Update Admin Username & Password
              </button>
            </div>
          </div>
        )}
      </form>

      <form onSubmit={saveAll} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">General, Language & Legal Settings</h2>
          {savedMsg && <span className="text-xs font-semibold text-emerald-800">{savedMsg}</span>}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Support Email</label>
            <input
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Support Phone</label>
            <input
              value={supportPhone}
              onChange={(e) => setSupportPhone(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Android Package ID</label>
            <input
              value={packageId}
              onChange={(e) => setPackageId(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Default App Language</label>
            <select
              value={defaultLang}
              onChange={(e) => setDefaultLang(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="mr">Marathi (मराठी)</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Privacy Policy</label>
          <textarea
            rows={3}
            value={privacyPolicy}
            onChange={(e) => setPrivacyPolicy(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Terms & Conditions</label>
          <textarea
            rows={3}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <button type="submit" className="rounded-xl bg-emerald-900 px-5 py-2.5 text-xs font-semibold text-white">
          Save Settings
        </button>
      </form>

      {/* Server Credentials & Play Store Release Readiness */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-bold text-slate-900">Server Integration Readiness</h3>
          <ul className="mt-3 space-y-2 text-xs text-slate-700">
            <li className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span>SMS OTP Verification (MSG91 / Twilio)</span>
              <span className="font-semibold">
                {integrations.otp.configured
                  ? `Configured (${integrations.otp.provider}${integrations.otp.senderMode ? ` · ${integrations.otp.senderMode}` : ''})`
                  : 'Not Configured'}
              </span>
            </li>
            <li className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span>Google Play Developer Billing Verifier</span>
              <span className="font-semibold">
                {integrations.payments.googlePlayVerificationConfigured ? 'Configured' : 'Not Configured'}
              </span>
            </li>
            <li className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span>Web Payment Gateway (Razorpay)</span>
              <span className="font-semibold">
                {integrations.payments.webGatewayConfigured ? 'Configured' : 'Not Configured'}
              </span>
            </li>
            <li className="flex items-center justify-between">
              <span>Firebase Cloud Messaging (FCM)</span>
              <span className="font-semibold">
                {integrations.notifications.fcmConfigured ? 'Configured' : 'In-App Only (FCM optional)'}
              </span>
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-bold text-slate-900">Google Play Store Release Checklist</h3>
          <ul className="mt-3 space-y-2 text-xs text-slate-700">
            {[
              `Package ID: ${packageId} · Target API Level 35 (Android 15)`,
              'App Icon (512x512 PNG) & Splash Screen configured in Android wrapper',
              'Signed Android App Bundle (.aab) via Play App Signing',
              'Google Play Billing Library enabled for digital courses & subscriptions',
              'Privacy Policy, Terms, Data Safety form, & In-App Account Deletion active',
              'Play Console Content Rating questionnaire & store screenshots (360–430px)',
              'Reviewer Demo Instructions provided in Play Console (no bypass of Play Billing)',
            ].map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

const DEFAULT_ADMIN_PAYMENT_UI: AdminPaymentConfig = {
  activeMode: 'razorpay',
  merchantName: 'शेतकरी महाराष्ट्राचा',
  upiId: null,
  qrImageUrl: null,
  enabledUpiApps: ['gpay', 'phonepe', 'paytm', 'any_upi'],
  razorpayDisplayLabel: 'Razorpay (UPI / Card / NetBanking / Wallet)',
  razorpayPaymentLink: null,
  instructionsMr: null,
  settlementType: 'razorpay_settlement',
  settlementAccountTitle: 'Manoj Garkhade',
  settlementBankName: '',
  settlementAccountNumber: '',
  settlementIfsc: '',
  settlementUpiId: '',
  settlementNotes: '',
};

export function AdminPaymentConfigModule({
  settings,
  integrations,
  onRefresh,
}: {
  settings: Record<string, Record<string, unknown>>;
  integrations?: IntegrationStatus;
  onRefresh: () => Promise<void>;
}) {
  const raw = settings.payment_config as Partial<AdminPaymentConfig> | undefined;
  const [activeMode, setActiveMode] = useState<PaymentCollectionMode>(
    raw?.activeMode ?? DEFAULT_ADMIN_PAYMENT_UI.activeMode,
  );
  const [merchantName, setMerchantName] = useState(
    raw?.merchantName ?? DEFAULT_ADMIN_PAYMENT_UI.merchantName,
  );
  const [upiId, setUpiId] = useState(raw?.upiId ?? '');
  const [qrImageUrl, setQrImageUrl] = useState(raw?.qrImageUrl ?? '');
  const [enabledUpiApps, setEnabledUpiApps] = useState<UpiAppOption[]>(
    raw?.enabledUpiApps ?? DEFAULT_ADMIN_PAYMENT_UI.enabledUpiApps,
  );
  const [razorpayDisplayLabel, setRazorpayDisplayLabel] = useState(
    raw?.razorpayDisplayLabel ?? DEFAULT_ADMIN_PAYMENT_UI.razorpayDisplayLabel,
  );
  const [razorpayPaymentLink, setRazorpayPaymentLink] = useState(raw?.razorpayPaymentLink ?? '');
  const [instructionsMr, setInstructionsMr] = useState(raw?.instructionsMr ?? '');

  const [settlementType, setSettlementType] = useState<SettlementDestinationType>(
    raw?.settlementType ?? DEFAULT_ADMIN_PAYMENT_UI.settlementType,
  );
  const [settlementAccountTitle, setSettlementAccountTitle] = useState(
    raw?.settlementAccountTitle ?? DEFAULT_ADMIN_PAYMENT_UI.settlementAccountTitle,
  );
  const [settlementBankName, setSettlementBankName] = useState(raw?.settlementBankName ?? '');
  const [settlementAccountNumber, setSettlementAccountNumber] = useState(
    raw?.settlementAccountNumber ?? '',
  );
  const [settlementIfsc, setSettlementIfsc] = useState(raw?.settlementIfsc ?? '');
  const [settlementUpiId, setSettlementUpiId] = useState(raw?.settlementUpiId ?? '');
  const [settlementNotes, setSettlementNotes] = useState(raw?.settlementNotes ?? '');

  const [uploadingQr, setUploadingQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const cfg = settings.payment_config as Partial<AdminPaymentConfig> | undefined;
    if (!cfg) return;
    setActiveMode(cfg.activeMode ?? 'razorpay');
    setMerchantName(cfg.merchantName ?? 'शेतकरी महाराष्ट्राचा');
    setUpiId(cfg.upiId ?? '');
    setQrImageUrl(cfg.qrImageUrl ?? '');
    setEnabledUpiApps(cfg.enabledUpiApps ?? ['gpay', 'phonepe', 'paytm', 'any_upi']);
    setRazorpayDisplayLabel(cfg.razorpayDisplayLabel ?? 'Razorpay (UPI / Card / NetBanking / Wallet)');
    setRazorpayPaymentLink(cfg.razorpayPaymentLink ?? '');
    setInstructionsMr(cfg.instructionsMr ?? '');
    setSettlementType(cfg.settlementType ?? 'razorpay_settlement');
    setSettlementAccountTitle(cfg.settlementAccountTitle ?? 'Manoj Garkhade');
    setSettlementBankName(cfg.settlementBankName ?? '');
    setSettlementAccountNumber(cfg.settlementAccountNumber ?? '');
    setSettlementIfsc(cfg.settlementIfsc ?? '');
    setSettlementUpiId(cfg.settlementUpiId ?? '');
    setSettlementNotes(cfg.settlementNotes ?? '');
  }, [settings.payment_config]);

  async function handleQrUpload(file: File | null) {
    if (!file) return;
    setUploadingQr(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append('image', file);
      const resp = await authFetch('/api/admin/upload-payment-qr', {
        method: 'POST',
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error ?? 'QR image upload failed.');
        return;
      }
      setQrImageUrl(data.url);
      setStatusMsg('QR स्कॅनर अपलोड झाला! खाली Save बटण दाबा.');
    } catch {
      setErrorMsg('Network error uploading QR image.');
    } finally {
      setUploadingQr(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const payload: AdminPaymentConfig = {
        activeMode,
        merchantName: merchantName.trim() || 'शेतकरी महाराष्ट्राचा',
        upiId: upiId.trim() || null,
        qrImageUrl: qrImageUrl.trim() || null,
        enabledUpiApps: enabledUpiApps.length > 0 ? enabledUpiApps : ['gpay', 'phonepe', 'paytm', 'any_upi'],
        razorpayDisplayLabel: razorpayDisplayLabel.trim() || 'Razorpay (UPI / Card / NetBanking / Wallet)',
        razorpayPaymentLink: razorpayPaymentLink.trim() || null,
        instructionsMr: instructionsMr.trim() || null,
        settlementType,
        settlementAccountTitle: settlementAccountTitle.trim(),
        settlementBankName: settlementBankName.trim(),
        settlementAccountNumber: settlementAccountNumber.trim(),
        settlementIfsc: settlementIfsc.trim().toUpperCase(),
        settlementUpiId: settlementUpiId.trim(),
        settlementNotes: settlementNotes.trim(),
      };
      const resp = await authFetch('/api/admin/settings/payment_config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error ?? 'Failed to save payment settings.');
        return;
      }
      setStatusMsg('पेमेंट पद्धत आणि जमा खाते अपडेट झाले! शेतकऱ्यांना आता फक्त निवडलेला पर्याय दिसेल.');
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving payment settings.');
    } finally {
      setSaving(false);
    }
  }

  function toggleUpiApp(app: UpiAppOption) {
    setEnabledUpiApps((prev) =>
      prev.includes(app) ? prev.filter((a) => a !== app) : [...prev, app],
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Payment Method & Settlement Account (पेमेंट कशावर घ्यायचं आणि जमा कशावर करायचं)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            बाय-डिफॉल्ट Razorpay चालू आहे. येथून तुम्ही बदल करू शकता — शेतकऱ्यांना फक्त तुम्ही निवडलेला १ पर्याय दिसेल.
          </p>
        </div>
        <span className="rounded-lg bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
          Active:{' '}
          {activeMode === 'razorpay'
            ? 'Razorpay (Default)'
            : activeMode === 'paytm_scanner'
              ? 'Paytm / UPI QR Scanner'
              : 'Direct UPI App (GPay / PhonePe)'}
        </span>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Single Active Payment Mode Selection */}
      <div>
        <label className="mb-2 block text-xs font-bold text-slate-800">
          1. शेतकऱ्यांना पेमेंटसाठी कोणती पद्धत दिसावी? (Active Checkout Method)
        </label>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveMode('razorpay')}
            className={`rounded-2xl border p-4 text-left transition-all ${
              activeMode === 'razorpay'
                ? 'border-indigo-700 bg-indigo-50/70 ring-1 ring-indigo-700'
                : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <CreditCard className="h-5 w-5 text-indigo-700" />
              <span className="rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-900">
                DEFAULT
              </span>
            </div>
            <p className="mt-2 text-sm font-bold text-slate-900">Razorpay (Continuous)</p>
            <p className="mt-0.5 text-xs text-slate-600">
              नेहमीप्रमाणे Razorpay गेटवे / लिंकद्वारे पेमेंट स्वीकारले जाईल.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('paytm_scanner')}
            className={`rounded-2xl border p-4 text-left transition-all ${
              activeMode === 'paytm_scanner'
                ? 'border-sky-700 bg-sky-50/70 ring-1 ring-sky-700'
                : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <QrCode className="h-5 w-5 text-sky-700" />
            <p className="mt-2 text-sm font-bold text-slate-900">Paytm / UPI QR Scanner</p>
            <p className="mt-0.5 text-xs text-slate-600">
              Paytm / UPI QR स्कॅनर थेट स्क्रीनवर दिसेल (स्कॅन करून पेमेंट).
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('upi_direct')}
            className={`rounded-2xl border p-4 text-left transition-all ${
              activeMode === 'upi_direct'
                ? 'border-emerald-800 bg-emerald-50/70 ring-1 ring-emerald-800'
                : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Smartphone className="h-5 w-5 text-emerald-800" />
            <p className="mt-2 text-sm font-bold text-slate-900">Google Pay / PhonePe Direct</p>
            <p className="mt-0.5 text-xs text-slate-600">
              थेट GPay, PhonePe किंवा Paytm अ‍ॅप उघडून पेमेंट करता येईल.
            </p>
          </button>
        </div>
      </div>

      {/* Mode-specific configuration */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Checkout Display Details
          </h3>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Merchant / Receiver Name
              </label>
              <input
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                placeholder="शेतकरी महाराष्ट्राचा"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                UPI ID (Paytm / GPay / PhonePe साठी)
              </label>
              <input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="उदा. manoj@paytm किंवा 98...@ybl"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          {activeMode === 'razorpay' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Razorpay Display Label
                </label>
                <input
                  value={razorpayDisplayLabel}
                  onChange={(e) => setRazorpayDisplayLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Razorpay Payment Page Link (Optional, https://...)
                </label>
                <input
                  type="url"
                  value={razorpayPaymentLink}
                  onChange={(e) => setRazorpayPaymentLink(e.target.value)}
                  placeholder="https://rzp.io/l/..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Server Gateway Key Status:{' '}
                  <strong>
                    {integrations?.payments.webGatewayConfigured
                      ? 'Configured (Auto Order Verification Active)'
                      : 'Not Configured in .env (Uses Link / Payment Reference Verification)'}
                  </strong>
                </p>
              </div>
            </>
          )}

          {(activeMode === 'paytm_scanner' || activeMode === 'upi_direct') && (
            <div className="space-y-2 rounded-xl border border-dashed border-slate-300 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-slate-700">
                  {activeMode === 'upi_direct'
                    ? 'Google Pay / PhonePe QR कोड अपलोड (Optional)'
                    : 'Paytm / UPI QR स्कॅनर अपलोड (Optional)'}
                </label>
                {qrImageUrl && (
                  <button
                    type="button"
                    onClick={() => setQrImageUrl('')}
                    className="text-[11px] font-semibold text-red-600 hover:underline"
                  >
                    Remove QR Image
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingQr ? 'Uploading...' : 'Upload QR Code'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleQrUpload(e.target.files?.[0] ?? null)}
                  />
                </label>
                <span className="text-[11px] text-slate-500">
                  फोटो अपलोड न केल्यास वरच्या UPI ID वरून अचूक रकमेचा QR आपोआप तयार होईल.
                </span>
              </div>
              {qrImageUrl && (
                <img
                  src={qrImageUrl}
                  alt="Uploaded QR Scanner"
                  className="mt-2 h-28 rounded-xl border border-slate-200 object-contain p-1"
                />
              )}
            </div>
          )}

          {activeMode === 'paytm_scanner' && (
            <p className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
              शेतकऱ्यांच्या स्क्रीनवर QR स्कॅनरसोबत एकच <strong>&ldquo;ओपन UPI अ‍ॅप्स&rdquo;</strong> बटण आपोआप दिसेल (जास्त बटणे नाहीत).
            </p>
          )}

          {activeMode === 'upi_direct' && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-semibold text-slate-700">
                शेतकऱ्यांच्या फोनवर कोणते बटणे दाखवायची:
              </p>
              <div className="flex flex-wrap gap-3 text-xs">
                {(
                  [
                    { id: 'gpay', label: 'Google Pay' },
                    { id: 'phonepe', label: 'PhonePe' },
                    { id: 'any_upi', label: 'ओपन UPI अ‍ॅप्स' },
                  ] as const
                ).map((item) => (
                  <label key={item.id} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={enabledUpiApps.includes(item.id)}
                      onChange={() => toggleUpiApp(item.id)}
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              शेतकऱ्यांसाठी पेमेंट सूचना (Optional Message)
            </label>
            <input
              value={instructionsMr}
              onChange={(e) => setInstructionsMr(e.target.value)}
              placeholder="उदा. पेमेंट केल्यानंतर UTR नंबर नक्की टाका."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>
        </div>

        {/* Settlement / Payout Destination ("जमा कशावर करायचं?") */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-slate-900">
            <Building2 className="h-4 w-4 text-emerald-800" />
            <h3 className="text-xs font-bold uppercase tracking-wide">
              2. पेमेंट जमा कशावर करायचं? (Settlement / Payout Account)
            </h3>
          </div>
          <p className="text-[11px] text-slate-500">
            ही माहिती फक्त अ‍ॅडमिनला दिसते (शेतकऱ्यांना बँक खाते क्रमांक दिसणार नाही).
          </p>

          <select
            value={settlementType}
            onChange={(e) => setSettlementType(e.target.value as SettlementDestinationType)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
          >
            <option value="razorpay_settlement">Razorpay Settlement Account</option>
            <option value="bank_account">Bank Account (NEFT / IMPS)</option>
            <option value="upi_id">Direct UPI ID Settlement</option>
            <option value="paytm_merchant">Paytm Business Merchant Wallet / Account</option>
          </select>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={settlementAccountTitle}
              onChange={(e) => setSettlementAccountTitle(e.target.value)}
              placeholder="Account Holder / Business Name"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={settlementBankName}
              onChange={(e) => setSettlementBankName(e.target.value)}
              placeholder="Bank / Wallet Name (e.g. SBI / HDFC / Paytm)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={settlementAccountNumber}
              onChange={(e) => setSettlementAccountNumber(e.target.value)}
              placeholder="Account Number"
              className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={settlementIfsc}
              onChange={(e) => setSettlementIfsc(e.target.value)}
              placeholder="IFSC Code"
              className="font-mono-num rounded-xl border border-slate-300 px-3 py-2 text-xs uppercase"
            />
          </div>
          <input
            value={settlementUpiId}
            onChange={(e) => setSettlementUpiId(e.target.value)}
            placeholder="Settlement UPI ID (Optional)"
            className="font-mono-num w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            value={settlementNotes}
            onChange={(e) => setSettlementNotes(e.target.value)}
            placeholder="Settlement Notes (e.g. Auto T+1 Bank Transfer)"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="rounded-xl bg-emerald-900 px-6 py-2.5 text-xs font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
      >
        {saving ? 'Saving...' : 'Save Payment Method & Settlement Settings'}
      </button>
    </form>
  );
}

export function AdminCropCoursePricingModule({
  crops,
  courses,
  onRefresh,
}: {
  crops: Crop[];
  courses: Course[];
  onRefresh: () => Promise<void>;
}) {
  const [cropDrafts, setCropDrafts] = useState<
    Record<number, { nameMr: string; nameEn: string; price: string; days: string }>
  >({});
  const [courseDrafts, setCourseDrafts] = useState<
    Record<number, { title: string; price: string; days: string }>
  >({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  async function saveCropPricing(crop: Crop) {
    const draft = cropDrafts[crop.id] ?? {
      nameMr: crop.nameMr,
      nameEn: crop.nameEn,
      price: String(crop.subscriptionPriceInr),
      days: String(crop.accessDurationDays),
    };
    setSavedNotice(null);
    const resp = await authFetch(`/api/admin/crops/${crop.id}/pricing`, {
      method: 'PATCH',
      body: JSON.stringify({
        nameMr: draft.nameMr,
        nameEn: draft.nameEn,
        subscriptionPriceInr: Number(draft.price) || 0,
        accessDurationDays: Number(draft.days) || 365,
      }),
    });
    if (resp.ok) {
      setSavedNotice(`${draft.nameMr} ची किंमत व नाव अपडेट झाले!`);
      await onRefresh();
    }
  }

  async function saveCoursePricing(course: Course) {
    const draft = courseDrafts[course.id] ?? {
      title: course.title,
      price: String(course.priceInr),
      days: String(course.accessDurationDays),
    };
    setSavedNotice(null);
    const resp = await authFetch(`/api/admin/courses/${course.id}/pricing`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: draft.title,
        priceInr: Number(draft.price) || 0,
        accessDurationDays: Number(draft.days) || 365,
      }),
    });
    if (resp.ok) {
      setSavedNotice(`${draft.title} कोर्सची किंमत व नाव अपडेट झाले!`);
      await onRefresh();
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Crop & Course Subscription Name & Price Editor (नावे व किंमत एडिट करा)
          </h2>
          <p className="text-xs text-slate-500">
            प्रत्येक पिकाचे किंवा कोर्सचे सबस्क्रिप्शन नाव, प्राईस (₹) आणि वैधता दिवस थेट येथून बदला.
          </p>
        </div>
        {savedNotice && (
          <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
            {savedNotice}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Crops Subscription Pricing ({crops.length})
          </h3>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {crops.map((c) => {
              const d = cropDrafts[c.id] ?? {
                nameMr: c.nameMr,
                nameEn: c.nameEn,
                price: String(c.subscriptionPriceInr),
                days: String(c.accessDurationDays),
              };
              return (
                <div key={c.id} className="grid grid-cols-12 items-center gap-2 p-2.5 text-xs">
                  <input
                    value={d.nameMr}
                    onChange={(e) =>
                      setCropDrafts((prev) => ({ ...prev, [c.id]: { ...d, nameMr: e.target.value } }))
                    }
                    placeholder="मराठी नाव"
                    className="col-span-4 rounded-lg border border-slate-300 px-2 py-1.5"
                  />
                  <input
                    value={d.nameEn}
                    onChange={(e) =>
                      setCropDrafts((prev) => ({ ...prev, [c.id]: { ...d, nameEn: e.target.value } }))
                    }
                    placeholder="English Name"
                    className="col-span-3 rounded-lg border border-slate-300 px-2 py-1.5"
                  />
                  <input
                    type="number"
                    min={0}
                    value={d.price}
                    onChange={(e) =>
                      setCropDrafts((prev) => ({ ...prev, [c.id]: { ...d, price: e.target.value } }))
                    }
                    placeholder="₹"
                    className="font-mono-num col-span-2 rounded-lg border border-slate-300 px-2 py-1.5"
                  />
                  <input
                    type="number"
                    min={1}
                    value={d.days}
                    onChange={(e) =>
                      setCropDrafts((prev) => ({ ...prev, [c.id]: { ...d, days: e.target.value } }))
                    }
                    placeholder="Days"
                    className="font-mono-num col-span-1 rounded-lg border border-slate-300 px-1.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => saveCropPricing(c)}
                    className="col-span-2 rounded-lg bg-emerald-900 px-2 py-1.5 font-semibold text-white hover:bg-emerald-950"
                  >
                    Save
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Courses Subscription Pricing ({courses.length})
          </h3>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {courses.map((co) => {
              const d = courseDrafts[co.id] ?? {
                title: co.title,
                price: String(co.priceInr),
                days: String(co.accessDurationDays),
              };
              return (
                <div key={co.id} className="grid grid-cols-12 items-center gap-2 p-2.5 text-xs">
                  <input
                    value={d.title}
                    onChange={(e) =>
                      setCourseDrafts((prev) => ({ ...prev, [co.id]: { ...d, title: e.target.value } }))
                    }
                    placeholder="Course Title"
                    className="col-span-6 rounded-lg border border-slate-300 px-2 py-1.5"
                  />
                  <input
                    type="number"
                    min={0}
                    value={d.price}
                    onChange={(e) =>
                      setCourseDrafts((prev) => ({ ...prev, [co.id]: { ...d, price: e.target.value } }))
                    }
                    placeholder="₹"
                    className="font-mono-num col-span-2 rounded-lg border border-slate-300 px-2 py-1.5"
                  />
                  <input
                    type="number"
                    min={1}
                    value={d.days}
                    onChange={(e) =>
                      setCourseDrafts((prev) => ({ ...prev, [co.id]: { ...d, days: e.target.value } }))
                    }
                    placeholder="Days"
                    className="font-mono-num col-span-2 rounded-lg border border-slate-300 px-2 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => saveCoursePricing(co)}
                    className="col-span-2 rounded-lg bg-slate-900 px-2 py-1.5 font-semibold text-white hover:bg-slate-800"
                  >
                    Save
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
