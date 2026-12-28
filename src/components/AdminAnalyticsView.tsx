import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Download,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEPARTMENTS,
  STATUSES,
  type Grievance,
  type GrievanceStatus,
  type PrioritizationWeights,
} from '../types/grievance';
import {
  buildCategoryBreakdown,
  buildDailyTrend,
  buildGrievancesCsv,
  buildWardHealth,
  calculatePriorityScore,
  DEFAULT_WEIGHTS,
  getSlaRemainingLabel,
  isSlaBreached,
} from '../utils/grievanceLogic';
import { SEVERITY_HEX } from './CityMap';

interface AdminAnalyticsViewProps {
  grievances: Grievance[];
  weights: PrioritizationWeights;
  isAdmin: boolean;
  usingCloud: boolean;
  onUpdateWeights: (next: PrioritizationWeights) => void;
  onAdminUpdate: (
    grievanceId: string,
    patch: {
      status?: GrievanceStatus;
      department?: string;
      flaggedSuspicious?: boolean;
      note?: string;
    },
  ) => void;
  onSelectGrievance: (g: Grievance) => void;
}

export function AdminAnalyticsView({
  grievances,
  weights,
  isAdmin,
  usingCloud,
  onUpdateWeights,
  onAdminUpdate,
  onSelectGrievance,
}: AdminAnalyticsViewProps) {
  const [sortBy, setSortBy] = useState<'priority' | 'upvotes' | 'newest'>('priority');
  const [showOnlyFlagged, setShowOnlyFlagged] = useState(false);

  const trendData = useMemo(() => buildDailyTrend(grievances, 7), [grievances]);
  const categoryData = useMemo(() => buildCategoryBreakdown(grievances), [grievances]);
  const wardHealth = useMemo(() => buildWardHealth(grievances, weights), [grievances, weights]);

  const severityPie = useMemo(() => {
    const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    grievances.forEach((g) => {
      if (g.status !== 'Rejected') counts[g.severity] += 1;
    });
    return (['Critical', 'High', 'Medium', 'Low'] as const)
      .map((name) => ({ name, value: counts[name], color: SEVERITY_HEX[name] }))
      .filter((d) => d.value > 0);
  }, [grievances]);

  const queue = useMemo(() => {
    const list = showOnlyFlagged
      ? grievances.filter((g) => g.flaggedSuspicious)
      : grievances;
    return [...list].sort((a, b) => {
      if (sortBy === 'upvotes') return b.upvoteCount - a.upvoteCount;
      if (sortBy === 'newest') return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      return calculatePriorityScore(b, weights) - calculatePriorityScore(a, weights);
    });
  }, [grievances, showOnlyFlagged, sortBy, weights]);

  const flaggedCount = useMemo(
    () => grievances.filter((g) => g.flaggedSuspicious).length,
    [grievances],
  );

  const slaBreachedCount = useMemo(
    () => grievances.filter((g) => isSlaBreached(g)).length,
    [grievances],
  );

  const handleExportCsv = () => {
    const csv = buildGrievancesCsv(queue, weights);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `civicpulse-grievances-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Admin analytics & prioritization</h2>
          <p className="mt-1 text-sm text-slate-500">
            {usingCloud && !isAdmin
              ? 'Read-only analytics view. Sign in with the municipal admin account to commit cloud status changes.'
              : usingCloud && isAdmin
                ? 'Synced with cloud database. Priority weights and dispatch actions update live for all residents.'
                : 'Adjust weights, triage flagged reports, and export dispatch queues.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Tracked tickets</p>
          <p className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-slate-900">
            {grievances.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Past target SLA</p>
          <p className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[#E11D48]">
            {slaBreachedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Flagged suspicious</p>
          <p className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[#D97706]">
            {flaggedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active wards</p>
          <p className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[#0284C7]">
            {wardHealth.length}
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">7-day volume & resolutions</h3>
              <p className="text-xs text-slate-500">Daily reported vs resolved tickets</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0 pt-0.5">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" aria-hidden="true" />
                Reported
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#059669]" aria-hidden="true" />
                Resolved
              </span>
            </div>
          </div>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="reportedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="resolvedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} width={28} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="reported"
                  name="Reported"
                  stroke="#2563EB"
                  strokeWidth={2}
                  fill="url(#reportedFill)"
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  name="Resolved"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#resolvedFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Reports by category</h3>
              <p className="text-xs text-slate-500">Open vs resolved breakdown</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0 pt-0.5">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" aria-hidden="true" />
                Open
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#059669]" aria-hidden="true" />
                Resolved
              </span>
            </div>
          </div>
          <div className="h-[240px]">
            {categoryData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No report data yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryData.slice(0, 6).map((c) => ({
                    ...c,
                    shortLabel: c.category
                      .replace(' & Potholes', '')
                      .replace(' & Drainage', '')
                      .replace(' & Signals', '')
                      .replace(' & Sanitation', '')
                      .replace('Noise & Safety', 'Safety')
                      .replace('Street Lighting', 'Lighting')
                      .replace('Public Parks', 'Parks'),
                  }))}
                  layout="vertical"
                  margin={{ left: 4, right: 12 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis
                    type="category"
                    dataKey="shortLabel"
                    width={76}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip />
                  <Bar dataKey="open" name="Open" stackId="a" fill="#2563EB" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="resolved" name="Resolved" stackId="a" fill="#059669" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <h3 className="text-sm font-bold text-slate-900">Severity mix</h3>
          <p className="text-xs text-slate-500 mb-2">Excluding rejected reports</p>
          <div className="h-[175px]">
            {severityPie.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No report data yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={severityPie}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={44}
                    outerRadius={70}
                    paddingAngle={2}
                  >
                    {severityPie.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs pt-2">
            {severityPie.map((s) => (
              <div key={s.name} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-slate-700">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  {s.name}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {s.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Dynamic Prioritization Weights Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#7C3AED]" />
            <h3 className="text-base font-bold text-slate-900">Dynamic prioritization weights</h3>
          </div>
          <button
            type="button"
            onClick={() => onUpdateWeights(DEFAULT_WEIGHTS)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset defaults
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {(
            [
              ['severityWeight', 'Severity impact', '#E11D48'],
              ['upvoteWeight', 'Citizen upvotes', '#2563EB'],
              ['ageWeight', 'SLA age pressure', '#D97706'],
              ['riskWeight', 'Infrastructure risk', '#7C3AED'],
            ] as const
          ).map(([key, label, color]) => (
            <label key={key} className="block space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">{label}</span>
                <span className="font-mono font-bold tabular-nums text-slate-900">
                  {weights[key]}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={weights[key]}
                aria-label={label}
                onChange={(e) =>
                  onUpdateWeights({
                    ...weights,
                    [key]: Number(e.target.value),
                  })
                }
                style={{ accentColor: color }}
                className="w-full cursor-pointer"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Prioritized Queue Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">Prioritized dispatch queue</h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOnlyFlagged((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                showOnlyFlagged
                  ? 'bg-amber-100 text-amber-900'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Suspicious only ({flaggedCount})
            </button>
            <select
              aria-label="Sort queue by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'priority' | 'upvotes' | 'newest')}
              className="text-xs font-medium border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-800 focus:border-[#2563EB] focus:outline-none"
            >
              <option value="priority">Sort: Priority score</option>
              <option value="upvotes">Sort: Most upvoted</option>
              <option value="newest">Sort: Most recent</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 text-left">
                <th className="py-2.5 px-4 whitespace-nowrap">Ticket</th>
                <th className="py-2.5 px-4">Issue</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Score</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Upvotes</th>
                <th className="py-2.5 px-4 whitespace-nowrap">SLA</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Department</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {queue.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                    {showOnlyFlagged
                      ? 'No flagged reports in the queue.'
                      : 'No reports submitted yet. New grievances will appear here automatically.'}
                  </td>
                </tr>
              )}
              {queue.map((item) => {
                const score = calculatePriorityScore(item, weights);
                const breached = isSlaBreached(item);
                const editable = !usingCloud || isAdmin;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectGrievance(item)}
                        className="text-[#2563EB] hover:underline font-medium cursor-pointer"
                      >
                        {item.trackingId}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 min-w-[220px] max-w-[320px]">
                      <div className="font-medium text-slate-900 truncate">{item.title}</div>
                      <div className="text-xs text-slate-500">
                        <span style={{ color: SEVERITY_HEX[item.severity] }} className="font-semibold">
                          {item.severity}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{item.category}</span>
                        {item.flaggedSuspicious && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-[#D97706] font-semibold">Flagged</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                      {score}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {item.upvoteCount}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap ${
                        breached ? 'text-[#E11D48] font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {getSlaRemainingLabel(item)}
                    </td>
                    <td className="py-2.5 px-4">
                      {editable ? (
                        <select
                          aria-label={`Department for ${item.trackingId}`}
                          value={item.department}
                          onChange={(e) =>
                            onAdminUpdate(item.id, {
                              department: e.target.value,
                              note: `Assigned to ${e.target.value}.`,
                            })
                          }
                          className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-800 max-w-[180px]"
                        >
                          {DEPARTMENTS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-700">{item.department}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      {editable ? (
                        <select
                          aria-label={`Status for ${item.trackingId}`}
                          value={item.status}
                          onChange={(e) =>
                            onAdminUpdate(item.id, {
                              status: e.target.value as GrievanceStatus,
                              note: `Status changed to ${e.target.value} via Admin Console.`,
                            })
                          }
                          className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-800 font-medium"
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-slate-700">{item.status}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Ward SLA Health Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">Ward SLA breakdown</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 text-left">
                <th className="py-2.5 px-4">Ward</th>
                <th className="py-2.5 px-4 text-right">Total</th>
                <th className="py-2.5 px-4 text-right">Open</th>
                <th className="py-2.5 px-4 text-right">Critical</th>
                <th className="py-2.5 px-4 text-right">Avg priority</th>
                <th className="py-2.5 px-4 text-right">SLA breached</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {wardHealth.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-slate-500">
                    No ward metrics yet.
                  </td>
                </tr>
              )}
              {wardHealth.map((w) => (
                <tr key={w.ward} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{w.ward}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{w.total}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{w.open}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#E11D48]">
                    {w.critical}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                    {w.avgPriority}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                      w.slaBreached > 0 ? 'text-[#D97706]' : 'text-[#059669]'
                    }`}
                  >
                    {w.slaBreached}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
