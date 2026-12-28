import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  LocateFixed,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  CATEGORIES,
  SEVERITIES,
  WARDS,
  type AITriageResult,
  type Grievance,
  type GrievanceCategory,
  type GrievanceSeverity,
} from '../types/grievance';
import {
  findPotentialDuplicate,
  getDefaultSlaHours,
  routeDepartment,
  validateGrievanceForm,
} from '../utils/grievanceLogic';
import type { CreateGrievancePayload } from '../hooks/useCivicStore';
import { CityMap, DEFAULT_CITY_CENTER } from './CityMap';

interface ReportIssueViewProps {
  existingGrievances: Grievance[];
  quotaExceeded: boolean;
  initialCoords?: { lat: number; lng: number; address?: string } | null;
  onConsumeInitialCoords: () => void;
  onSubmitReport: (payload: CreateGrievancePayload) => Promise<Grievance>;
  onTrackTicket: (trackingId: string) => void;
}

export function ReportIssueView({
  existingGrievances,
  quotaExceeded,
  initialCoords,
  onConsumeInitialCoords,
  onSubmitReport,
  onTrackTicket,
}: ReportIssueViewProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GrievanceCategory>('Roads & Potholes');
  const [severity, setSeverity] = useState<GrievanceSeverity>('Medium');
  const [ward, setWard] = useState<string>(WARDS[0]);
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(DEFAULT_CITY_CENTER);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState<AITriageResult | null>(null);
  const [aiError, setAiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdTicket, setCreatedTicket] = useState<Grievance | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (initialCoords) {
      setCoords({ lat: initialCoords.lat, lng: initialCoords.lng });
      if (initialCoords.address) {
        setAddress(initialCoords.address);
      } else if (!address) {
        setAddress(`Pinned location (${initialCoords.lat.toFixed(4)}, ${initialCoords.lng.toFixed(4)})`);
      }
      onConsumeInitialCoords();
    }
  }, [address, initialCoords, onConsumeInitialCoords]);

  const localDuplicate = useMemo(
    () =>
      title.trim().length >= 6 && description.trim().length >= 12
        ? findPotentialDuplicate(title, description, existingGrievances)
        : null,
    [description, existingGrievances, title],
  );

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setErrors((prev) => ({ ...prev, location: 'Geolocation is not supported in this browser.' }));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setCoords({ lat, lng });
        setAddress(`GPS pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        setLocating(false);
      },
      () => {
        setErrors((prev) => ({
          ...prev,
          location: 'Location access denied. Click the map or enter a street address instead.',
        }));
        setLocating(false);
      },
      { timeout: 8000 },
    );
  };

  const handleAnalyzeWithAI = async () => {
    setAiError('');
    if (title.trim().length < 4 || description.trim().length < 10) {
      setAiError('Enter a title (4+ chars) and description (10+ chars) before running smart triage.');
      return;
    }
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze-grievance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          existingReports: existingGrievances.slice(0, 12).map((g) => ({
            trackingId: g.trackingId,
            title: g.title,
            category: g.category,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Smart triage is unavailable right now.');
        return;
      }
      setAiResult(data as AITriageResult);
      setCategory(data.category);
      setSeverity(data.severity);
    } catch {
      setAiError('Unable to reach the triage service. You can still select category and submit manually.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const fieldErrors = validateGrievanceForm({
      title,
      description,
      address,
      lat: coords.lat,
      lng: coords.lng,
    });
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      const created = await onSubmitReport({
        title,
        description,
        category,
        severity,
        ward,
        address,
        lat: coords.lat,
        lng: coords.lng,
        department: aiResult?.department || routeDepartment(category),
        slaHours: aiResult?.slaHours || getDefaultSlaHours(severity),
        flaggedSuspicious: aiResult?.flaggedSuspicious ?? false,
        suspiciousReason:
          aiResult?.suspiciousReason ||
          (localDuplicate ? `Possible duplicate of ${localDuplicate.trackingId}` : ''),
        aiSummary: aiResult?.summary,
      });
      setCreatedTicket(created);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdTicket) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <div className="mx-auto w-14 h-14 rounded-full bg-emerald-50 text-[#059669] flex items-center justify-center mb-4">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Report submitted</h2>
        <p className="mt-2 text-sm text-slate-600">
          Your grievance has been logged, mapped, and routed to{' '}
          <span className="font-semibold text-slate-900">{createdTicket.department}</span>.
        </p>

        <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-5 inline-block min-w-[260px]">
          <p className="text-xs text-slate-500">Tracking ID</p>
          <p className="mt-1 text-2xl font-extrabold font-mono text-[#2563EB] tracking-tight">
            {createdTicket.trackingId}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {createdTicket.severity} · Target SLA {createdTicket.slaHours}h · Priority P
            {createdTicket.priorityScore}
          </p>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onTrackTicket(createdTicket.trackingId)}
            className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Track this ticket
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatedTicket(null);
              setTitle('');
              setDescription('');
              setAddress('');
              setAiResult(null);
              setAiError('');
            }}
            className="px-5 py-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors cursor-pointer"
          >
            Submit another issue
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Report a municipal issue</h2>
            <p className="mt-1 text-sm text-slate-500">
              Share clear details and pin the exact street spot so city crews can respond quickly.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAnalyzeWithAI}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAnalyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isAnalyzing ? 'Analyzing...' : 'Auto-triage with AI'}
          </button>
        </div>

        {aiError && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            {aiError}
          </div>
        )}

        {aiResult && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              aiResult.flaggedSuspicious
                ? 'border-amber-200 bg-amber-50 text-amber-950'
                : 'border-violet-200 bg-violet-50 text-violet-950'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <span>AI triage recommendation:</span>
              <span>{aiResult.category}</span>
              <span aria-hidden="true">·</span>
              <span>{aiResult.severity} severity</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{aiResult.slaHours}h SLA</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed opacity-90">{aiResult.summary}</p>
            {aiResult.flaggedSuspicious && (
              <p className="mt-2 text-xs font-medium text-amber-900">
                Review flag: {aiResult.suspiciousReason}
              </p>
            )}
            {aiResult.duplicateOfTrackingId && (
              <p className="mt-1 text-xs font-medium">
                Possible match to existing ticket {aiResult.duplicateOfTrackingId}.
              </p>
            )}
          </div>
        )}

        {localDuplicate && !aiResult && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <span className="font-semibold">Similar active report detected: </span>
              <span>
                {localDuplicate.trackingId} ({Math.round(localDuplicate.similarity * 100)}% text overlap). Consider upvoting it instead of filing a duplicate.
              </span>
            </div>
          </div>
        )}

        <label className="block">
          <span className="text-sm font-medium text-slate-800">Issue title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errors.title) setErrors((p) => ({ ...p, title: '' }));
            }}
            placeholder="Brief summary of the issue"
            maxLength={140}
            className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
          />
          {errors.title && <span className="mt-1 block text-xs text-[#E11D48]">{errors.title}</span>}
        </label>

        <label className="block">
          <span className="text-sm font-medium text-slate-800">Description</span>
          <textarea
            rows={4}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (errors.description) setErrors((p) => ({ ...p, description: '' }));
            }}
            placeholder="Describe what happened, safety risks, and nearby landmarks..."
            maxLength={2000}
            className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
          />
          {errors.description && (
            <span className="mt-1 block text-xs text-[#E11D48]">{errors.description}</span>
          )}
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="block">
            <span className="text-sm font-medium text-slate-800">Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as GrievanceCategory)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Severity</span>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as GrievanceSeverity)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
            >
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Ward</span>
            <select
              value={ward}
              onChange={(e) => setWard(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
            >
              {WARDS.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-800">Street address or landmark</span>
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {locating ? 'Locating...' : 'Use my location'}
            </button>
          </div>
          <input
            type="text"
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              if (errors.address) setErrors((p) => ({ ...p, address: '' }));
            }}
            placeholder="Street address or nearby landmark"
            maxLength={240}
            className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
          />
          {errors.address && (
            <span className="mt-1 block text-xs text-[#E11D48]">{errors.address}</span>
          )}
        </label>

        {submitError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {submitError}
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100">
          <p className="text-xs text-slate-500">
            Routed to <span className="font-medium text-slate-800">{routeDepartment(category)}</span> · SLA{' '}
            <span className="font-mono">{getDefaultSlaHours(severity)}h</span>
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            {submitting ? 'Submitting...' : 'Submit report'}
          </button>
        </div>
      </div>

      {/* Right column: Location Pin Picker Map */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Pin exact location</h3>
            <p className="text-xs text-slate-500">
              Search an address or click anywhere on the map
            </p>
          </div>
        </div>
        <CityMap
          grievances={existingGrievances.slice(0, 12)}
          pickerMode
          pickedCoords={coords}
          showSearch
          heightClass="h-[380px]"
          centerOverride={coords}
          quotaExceeded={quotaExceeded}
          onPickLocation={(loc) => {
            setCoords({ lat: loc.lat, lng: loc.lng });
            if (loc.address) {
              setAddress(loc.address);
              setErrors((p) => ({ ...p, address: '', location: '' }));
            } else if (!address.trim()) {
              setAddress(`Pinned location (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)})`);
              setErrors((p) => ({ ...p, address: '', location: '' }));
            }
          }}
        />
        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span>Selected coordinates</span>
          <span className="font-mono tabular-nums text-slate-800">
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
          </span>
        </div>
        {errors.location && <p className="text-xs text-[#E11D48]">{errors.location}</p>}
      </div>
    </form>
  );
}
