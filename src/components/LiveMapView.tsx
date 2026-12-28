import { useMemo, useState } from 'react';
import { Crosshair, Filter, Search, ThumbsUp } from 'lucide-react';
import {
  CATEGORIES,
  SEVERITIES,
  STATUSES,
  type Grievance,
  type PrioritizationWeights,
} from '../types/grievance';
import { calculatePriorityScore, getSlaRemainingLabel } from '../utils/grievanceLogic';
import { CityMap, SEVERITY_HEX } from './CityMap';

interface LiveMapViewProps {
  grievances: Grievance[];
  weights: PrioritizationWeights;
  quotaExceeded: boolean;
  onSelectGrievance: (g: Grievance) => void;
  onUpvote: (id: string) => void;
  onPinReportAt: (coords: { lat: number; lng: number; address?: string }) => void;
}

export function LiveMapView({
  grievances,
  weights,
  quotaExceeded,
  onSelectGrievance,
  onUpvote,
  onPinReportAt,
}: LiveMapViewProps) {
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [pinMode, setPinMode] = useState(false);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return grievances
      .filter((g) => {
        if (categoryFilter !== 'All' && g.category !== categoryFilter) return false;
        if (severityFilter !== 'All' && g.severity !== severityFilter) return false;
        if (statusFilter === 'Active' && (g.status === 'Resolved' || g.status === 'Rejected')) {
          return false;
        }
        if (
          statusFilter !== 'All' &&
          statusFilter !== 'Active' &&
          g.status !== statusFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${g.trackingId} ${g.title} ${g.address} ${g.ward} ${g.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => calculatePriorityScore(b, weights) - calculatePriorityScore(a, weights));
  }, [categoryFilter, grievances, searchText, severityFilter, statusFilter, weights]);

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Filter by ticket ID, street, ward, or issue..."
            aria-label="Filter map incidents"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 mr-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
          </div>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="All">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="All">All severities</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="Active">Active only</option>
            <option value="All">All statuses</option>
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setPinMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              pinMode
                ? 'bg-[#7C3AED] text-white'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            {pinMode ? 'Click map to report' : 'Pin new report'}
          </button>
        </div>
      </div>

      {/* Main Map + List Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8">
          <CityMap
            grievances={filtered}
            selectedId={focusedId}
            onSelectGrievance={(g) => {
              setFocusedId(g.id);
              onSelectGrievance(g);
            }}
            heightClass="h-[560px]"
            showSearch
            pickerMode={pinMode}
            onPickLocation={(coords) => {
              setPinMode(false);
              onPinReportAt(coords);
            }}
            quotaExceeded={quotaExceeded}
          />
        </div>

        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col max-h-[560px]">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Mapped reports</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {filtered.length} shown
            </span>
          </div>
          <div className="flex-1 overflow-y-auto civic-scroll divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-semibold text-slate-800">No matching incidents</p>
                <p className="mt-1 text-xs text-slate-500">
                  Adjust filters or search terms to see more municipal reports.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setCategoryFilter('All');
                    setSeverityFilter('All');
                    setStatusFilter('All');
                  }}
                  className="mt-3 text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              filtered.map((item) => {
                const score = calculatePriorityScore(item, weights);
                const active = focusedId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`p-4 transition-colors ${active ? 'bg-blue-50/60' : 'hover:bg-slate-50'}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedId(item.id);
                        onSelectGrievance(item);
                      }}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-slate-700">{item.trackingId}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            style={{ color: SEVERITY_HEX[item.severity] }}
                            className="font-semibold"
                          >
                            {item.severity}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          P{score}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900 leading-snug">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        {item.address} · {item.status}
                      </p>
                    </button>
                    <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono tabular-nums">{getSlaRemainingLabel(item)}</span>
                      <button
                        type="button"
                        onClick={() => onUpvote(item.id)}
                        disabled={item.upvotedByMe || item.status === 'Resolved' || item.status === 'Rejected'}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-[#2563EB] disabled:opacity-45 cursor-pointer"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span className="font-mono tabular-nums">{item.upvoteCount}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
