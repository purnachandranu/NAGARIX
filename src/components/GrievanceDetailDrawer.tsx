import { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Flag,
  MapPin,
  ShieldCheck,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  DEPARTMENTS,
  STATUSES,
  type Grievance,
  type GrievanceStatus,
  type PrioritizationWeights,
} from '../types/grievance';
import {
  calculatePriorityScore,
  getSlaRemainingLabel,
  getUrgencyBand,
  isSlaBreached,
} from '../utils/grievanceLogic';

interface GrievanceDetailDrawerProps {
  grievance: Grievance | null;
  onClose: () => void;
  onUpvote: (grievanceId: string) => void;
  onAdminUpdate: (
    grievanceId: string,
    patch: {
      status?: GrievanceStatus;
      department?: string;
      flaggedSuspicious?: boolean;
      note?: string;
    },
  ) => void;
  weights: PrioritizationWeights;
  canManage: boolean;
}

const SEVERITY_TEXT_COLOR: Record<string, string> = {
  Critical: 'text-[#E11D48]',
  High: 'text-[#D97706]',
  Medium: 'text-[#2563EB]',
  Low: 'text-[#059669]',
};

export function GrievanceDetailDrawer({
  grievance,
  onClose,
  onUpvote,
  onAdminUpdate,
  weights,
  canManage,
}: GrievanceDetailDrawerProps) {
  const [statusNote, setStatusNote] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  if (!grievance) return null;

  const score = calculatePriorityScore(grievance, weights);
  const band = getUrgencyBand(score);
  const breached = isSlaBreached(grievance);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Details for ${grievance.trackingId}`}
    >
      <div
        className="w-full max-w-lg h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-medium text-slate-800">{grievance.trackingId}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${SEVERITY_TEXT_COLOR[grievance.severity]}`}>
                {grievance.severity}
              </span>
              <span aria-hidden="true">·</span>
              <span>{grievance.status}</span>
            </div>
            <h2 className="mt-1 text-lg font-bold text-slate-900 leading-snug">
              {grievance.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close issue details"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto civic-scroll px-6 py-5 space-y-6">
          {grievance.photoUrl && !imgFailed ? (
            <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[16/10] bg-slate-100">
              <img
                src={grievance.photoUrl}
                alt={grievance.title}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            </div>
          ) : grievance.photoUrl ? (
            <div className="rounded-xl border border-slate-200 aspect-[16/10] bg-gradient-to-br from-blue-50 via-slate-50 to-emerald-50 flex flex-col items-center justify-center text-slate-500 text-sm p-4 text-center">
              <MapPin className="w-6 h-6 mb-2 text-[#2563EB]" />
              <span className="font-medium text-slate-700">{grievance.category}</span>
            </div>
          ) : null}

          {/* Suspicious notice */}
          {grievance.flaggedSuspicious && (
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">Flagged for moderator review</p>
                <p className="mt-0.5 text-amber-800 text-xs leading-relaxed">
                  {grievance.suspiciousReason || 'Potential duplicate or spam content detected.'}
                </p>
              </div>
            </div>
          )}

          {/* Core metrics row */}
          <div className="grid grid-cols-3 gap-4 py-4 border-y border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Priority score</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {score}
              </p>
              <p className="text-xs text-slate-600">{band} band</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">SLA window</p>
              <p
                className={`mt-1 text-base font-bold font-mono tabular-nums ${
                  breached ? 'text-[#E11D48]' : 'text-slate-900'
                }`}
              >
                {getSlaRemainingLabel(grievance)}
              </p>
              <p className="text-xs text-slate-600">{grievance.slaHours}h target</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Endorsements</p>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {grievance.upvoteCount}
                </span>
                <button
                  type="button"
                  onClick={() => onUpvote(grievance.id)}
                  disabled={grievance.upvotedByMe || grievance.status === 'Resolved' || grievance.status === 'Rejected'}
                  aria-label={`Upvote ${grievance.trackingId}`}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    grievance.upvotedByMe
                      ? 'bg-emerald-50 text-emerald-700 cursor-default'
                      : 'bg-blue-50 text-[#2563EB] hover:bg-blue-100 disabled:opacity-45'
                  }`}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  {grievance.upvotedByMe ? 'Supported' : 'Upvote'}
                </button>
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Reported details</h3>
            <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">{grievance.description}</p>
            {grievance.aiSummary && (
              <p className="mt-3 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                <span className="font-semibold text-slate-800">Triage summary: </span>
                {grievance.aiSummary}
              </p>
            )}
          </div>

          {/* Metadata list */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm pt-2 border-t border-slate-100">
            <div>
              <dt className="text-xs text-slate-500">Category</dt>
              <dd className="font-medium text-slate-900">{grievance.category}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Department</dt>
              <dd className="font-medium text-slate-900">{grievance.department}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Ward</dt>
              <dd className="font-medium text-slate-900">{grievance.ward}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Reported by</dt>
              <dd className="font-medium text-slate-900">{grievance.reporterName}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Location</dt>
              <dd className="font-medium text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                <span>{grievance.address}</span>
                <span className="text-xs font-mono text-slate-400 ml-auto tabular-nums">
                  {grievance.lat.toFixed(4)}, {grievance.lng.toFixed(4)}
                </span>
              </dd>
            </div>
          </dl>

          {/* Admin action controls */}
          {canManage && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#7C3AED]" />
                Dispatch controls
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Status</span>
                  <select
                    value={grievance.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as GrievanceStatus;
                      onAdminUpdate(grievance.id, {
                        status: nextStatus,
                        note: statusNote.trim() || `Status updated to ${nextStatus}.`,
                      });
                      setStatusNote('');
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Department</span>
                  <select
                    value={grievance.department}
                    onChange={(e) =>
                      onAdminUpdate(grievance.id, {
                        department: e.target.value,
                        note: `Reassigned to ${e.target.value}.`,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Optional dispatch note for next status update..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onAdminUpdate(grievance.id, {
                    flaggedSuspicious: !grievance.flaggedSuspicious,
                    note: grievance.flaggedSuspicious
                      ? 'Cleared suspicious flag after manual verification.'
                      : 'Flagged as suspicious by moderator.',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Flag className="w-3.5 h-3.5" />
                {grievance.flaggedSuspicious ? 'Clear review flag' : 'Flag as suspicious'}
              </button>
            </div>
          )}

          {/* Timeline */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 mb-4">
              <Clock className="w-4 h-4 text-[#0284C7]" />
              Status history
            </h3>
            <ol className="space-y-4">
              {grievance.timeline.map((entry, idx) => (
                <li key={entry.id} className="relative pl-6">
                  {idx < grievance.timeline.length - 1 && (
                    <span
                      className="absolute left-[7px] top-5 bottom-[-18px] w-px bg-slate-200"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full border-2 border-white shadow-sm ${
                      entry.status === 'Resolved'
                        ? 'bg-[#059669]'
                        : entry.status === 'In Progress'
                          ? 'bg-[#D97706]'
                          : entry.status === 'Rejected'
                            ? 'bg-slate-400'
                            : 'bg-[#2563EB]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">{entry.status}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.actorName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(entry.createdAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{entry.note}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
