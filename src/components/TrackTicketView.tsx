import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, MapPin, Search } from 'lucide-react';
import type { Grievance, GrievanceStatus, PrioritizationWeights } from '../types/grievance';
import {
  calculatePriorityScore,
  getSlaRemainingLabel,
  isSlaBreached,
} from '../utils/grievanceLogic';
import { SEVERITY_HEX } from './CityMap';

interface TrackTicketViewProps {
  grievances: Grievance[];
  weights: PrioritizationWeights;
  initialTrackingId?: string;
  onSelectGrievance: (g: Grievance) => void;
}

const PROGRESS_STEPS: GrievanceStatus[] = [
  'Submitted',
  'Triaged',
  'Assigned',
  'In Progress',
  'Resolved',
];

export function TrackTicketView({
  grievances,
  weights,
  initialTrackingId = '',
  onSelectGrievance,
}: TrackTicketViewProps) {
  const [queryText, setQueryText] = useState(initialTrackingId);

  useEffect(() => {
    if (initialTrackingId) {
      setQueryText(initialTrackingId);
    }
  }, [initialTrackingId]);

  const matched = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return grievances[0] ?? null;
    return (
      grievances.find((g) => g.trackingId.toLowerCase() === q) ??
      grievances.find(
        (g) =>
          g.trackingId.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          g.address.toLowerCase().includes(q),
      ) ??
      null
    );
  }, [grievances, queryText]);

  const stepIndex = matched
    ? matched.status === 'Rejected'
      ? -1
      : PROGRESS_STEPS.indexOf(matched.status)
    : -1;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-xl font-bold text-slate-900">Track grievance status</h2>
        <p className="mt-1 text-sm text-slate-500">
          Enter your unique tracking ID or search by street name to view live dispatch milestones.
        </p>

        <div className="mt-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Enter tracking ID or street name"
              aria-label="Enter tracking ID or keyword"
              className="w-full pl-10 pr-4 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
            />
          </div>
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              className="px-4 py-2.5 text-sm font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {grievances.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Recent tickets:</span>
            {grievances.slice(0, 4).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setQueryText(g.trackingId)}
                className="font-mono text-[#2563EB] hover:text-[#1D4ED8] hover:underline cursor-pointer"
              >
                {g.trackingId}
              </button>
            ))}
          </div>
        )}
      </div>

      {!matched ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Search className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          {queryText.trim() ? (
            <>
              <h3 className="text-base font-bold text-slate-900">
                No ticket matched &ldquo;{queryText}&rdquo;
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Double-check the tracking code or search with another street name.
              </p>
            </>
          ) : (
            <>
              <h3 className="text-base font-bold text-slate-900">No reports submitted yet</h3>
              <p className="mt-1 text-sm text-slate-500">
                Once an issue is submitted, enter its tracking ID here to follow dispatch progress.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-900">{matched.trackingId}</span>
                <span aria-hidden="true">·</span>
                <span
                  style={{ color: SEVERITY_HEX[matched.severity] }}
                  className="font-semibold"
                >
                  {matched.severity}
                </span>
                <span aria-hidden="true">·</span>
                <span>{matched.category}</span>
                <span aria-hidden="true">·</span>
                <span>{matched.department}</span>
              </div>
              <h3 className="mt-1.5 text-xl font-bold text-slate-900">{matched.title}</h3>
              <p className="mt-1 text-sm text-slate-600 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#2563EB] shrink-0" />
                {matched.address} · {matched.ward}
              </p>
            </div>
            <div className="flex items-center gap-5 shrink-0">
              <div className="text-right">
                <p className="text-xs text-slate-500">Priority</p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">
                  P{calculatePriorityScore(matched, weights)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">SLA status</p>
                <p
                  className={`text-sm font-bold font-mono tabular-nums ${
                    isSlaBreached(matched) ? 'text-[#E11D48]' : 'text-[#059669]'
                  }`}
                >
                  {getSlaRemainingLabel(matched)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectGrievance(matched)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open details
              </button>
            </div>
          </div>

          {/* Horizontal milestone stepper */}
          {matched.status === 'Rejected' ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700">
              This report was marked <span className="font-semibold">Rejected</span> after review.
            </div>
          ) : (
            <ol className="grid grid-cols-1 sm:grid-cols-5 gap-3" aria-label="Resolution progress">
              {PROGRESS_STEPS.map((step, idx) => {
                const done = idx < stepIndex || matched.status === 'Resolved';
                const current = idx === stepIndex && matched.status !== 'Resolved';
                return (
                  <li
                    key={step}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      done
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : current
                          ? 'border-blue-300 bg-blue-50/80'
                          : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          done
                            ? 'bg-[#059669] text-white'
                            : current
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                      </span>
                      <span
                        className={`text-sm font-semibold ${
                          done || current ? 'text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {step}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Event log */}
          <div className="pt-2">
            <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 mb-3">
              <Clock className="w-4 h-4 text-[#0284C7]" />
              Timeline updates
            </h4>
            <ul className="divide-y divide-slate-100">
              {matched.timeline.map((t) => (
                <li key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900">{t.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.actorName}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-700">{t.note}</p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                    {new Date(t.createdAt).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
