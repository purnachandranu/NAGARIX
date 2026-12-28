import { useMemo, useState } from 'react';
import {
  ArrowRight,
  MapPin,
  ThumbsUp,
} from 'lucide-react';
import type { ActiveTab, Grievance, PrioritizationWeights } from '../types/grievance';

const HERO_CITY_IMAGE = '/src/assets/images/hero_smart_city_1798469735203.jpg';
import {
  calculatePriorityScore,
  getSlaRemainingLabel,
  isSlaBreached,
} from '../utils/grievanceLogic';
import { CityMap, SEVERITY_HEX } from './CityMap';

interface OverviewViewProps {
  grievances: Grievance[];
  weights: PrioritizationWeights;
  quotaExceeded: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onSelectGrievance: (g: Grievance) => void;
  onUpvote: (id: string) => void;
}

export function OverviewView({
  grievances,
  weights,
  quotaExceeded,
  onNavigate,
  onSelectGrievance,
  onUpvote,
}: OverviewViewProps) {
  const [heroError, setHeroError] = useState(false);

  const stats = useMemo(() => {
    const total = grievances.length;
    const open = grievances.filter((g) => g.status !== 'Resolved' && g.status !== 'Rejected').length;
    const critical = grievances.filter(
      (g) => g.severity === 'Critical' && g.status !== 'Resolved' && g.status !== 'Rejected',
    ).length;
    const resolved = grievances.filter((g) => g.status === 'Resolved').length;
    const breached = grievances.filter((g) => isSlaBreached(g)).length;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    const activeWards = new Set(grievances.map((g) => g.ward).filter(Boolean)).size;
    return { total, open, critical, resolved, breached, resolutionRate, activeWards };
  }, [grievances]);

  const prioritizedQueue = useMemo(
    () =>
      [...grievances]
        .filter((g) => g.status !== 'Resolved' && g.status !== 'Rejected')
        .sort(
          (a, b) =>
            calculatePriorityScore(b, weights) - calculatePriorityScore(a, weights),
        )
        .slice(0, 6),
    [grievances, weights],
  );

  return (
    <div className="space-y-6">
      {/* Compact vibrant city hero banner */}
      <section className="relative rounded-2xl overflow-hidden border border-slate-200 min-h-[210px] flex items-end bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#0284C7]">
        {!heroError && (
          <img
            src={HERO_CITY_IMAGE}
            alt="Sunlit modern city district with parks and transit boulevards"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/88 via-[#0F172A]/68 to-[#0F172A]/28"
          aria-hidden="true"
        />
        <div className="relative z-10 w-full p-6 md:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight leading-tight">
              Neighborhood issues, triaged and tracked in real time
            </h1>
            <p className="mt-2 text-sm md:text-[15px] text-slate-200 leading-relaxed max-w-xl">
              Report street hazards with pin-accurate maps, follow live crew progress by tracking ID, and prioritize high-impact civic requests across every ward.
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/95 hover:bg-white text-slate-900 text-sm font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-[#2563EB]" />
              Explore Live Map
            </button>
          </div>
        </div>
      </section>

      {/* Full-width 4-KPI strip */}
      <section aria-label="City summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total reports</p>
          <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.activeWards > 0
              ? `Across ${stats.activeWards} municipal ${stats.activeWards === 1 ? 'ward' : 'wards'}`
              : 'No reports submitted yet'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Active open</p>
          <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#2563EB]">
            {stats.open}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.breached} past target SLA
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Critical priority</p>
          <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#E11D48]">
            {stats.critical}
          </p>
          <p className="mt-1 text-xs text-slate-500">Immediate dispatch queue</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Resolved rate</p>
          <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#059669]">
            {stats.resolutionRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.resolved} closed reports
          </p>
        </div>
      </section>

      {/* Main balanced split: Interactive Map + Prioritized Queue */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">City incident map</h2>
              <p className="text-xs text-slate-500">
                Color-coded by severity: Critical, High, Medium, Low
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open full map
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 min-h-[380px]">
            <CityMap
              grievances={grievances}
              onSelectGrievance={onSelectGrievance}
              heightClass="h-full min-h-[380px]"
              quotaExceeded={quotaExceeded}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E11D48]" aria-hidden="true" />
              Critical
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" aria-hidden="true" />
              High
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" aria-hidden="true" />
              Medium
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#059669]" aria-hidden="true" />
              Low / Resolved
            </span>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Priority queue</h2>
              <p className="text-xs text-slate-500 whitespace-nowrap">
                Ranked by severity, upvotes, and SLA urgency
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C3AED] hover:text-[#6D28D9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Adjust weights
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {prioritizedQueue.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <MapPin className="w-8 h-8 text-slate-300 mb-3" />
              <p className="text-sm font-semibold text-slate-800">No open reports</p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                Submitted grievances will be ranked here by severity, citizen support, and SLA urgency.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="mt-4 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Report an issue
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 flex-1">
              {prioritizedQueue.map((item) => {
                const score = calculatePriorityScore(item, weights);
                const breached = isSlaBreached(item);
                return (
                  <li key={item.id} className="py-3.5 flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectGrievance(item)}
                      className="text-left min-w-0 flex-1 group cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-mono text-slate-700">{item.trackingId}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          style={{ color: SEVERITY_HEX[item.severity] }}
                          className="font-semibold"
                        >
                          {item.severity}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900 group-hover:text-[#2563EB] transition-colors truncate">
                        {item.title}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <span className="truncate">{item.address}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono tabular-nums whitespace-nowrap ${
                            breached ? 'text-[#E11D48] font-medium' : ''
                          }`}
                        >
                          {getSlaRemainingLabel(item)}
                        </span>
                      </div>
                    </button>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className="font-mono text-sm font-bold tabular-nums text-slate-900"
                        title="Calculated priority score out of 100"
                      >
                        P{score}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpvote(item.id)}
                        disabled={item.upvotedByMe}
                        aria-label={`Support ${item.trackingId}, current count ${item.upvoteCount}`}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                          item.upvotedByMe
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-[#2563EB]'
                        }`}
                      >
                        <ThumbsUp className="w-3 h-3" />
                        {item.upvoteCount}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
