import type {
  CategoryBreakdownItem,
  DailyTrendItem,
  Grievance,
  GrievanceCategory,
  GrievanceSeverity,
  GrievanceStatus,
  PrioritizationWeights,
  WardHealthItem,
} from '../types/grievance';

export const DEFAULT_WEIGHTS: PrioritizationWeights = {
  severityWeight: 45,
  upvoteWeight: 20,
  ageWeight: 20,
  riskWeight: 15,
};

export const SEVERITY_BASE_SCORE: Record<GrievanceSeverity, number> = {
  Low: 25,
  Medium: 52,
  High: 78,
  Critical: 100,
};

export const CATEGORY_RISK_SCORE: Record<GrievanceCategory, number> = {
  'Electricity': 95,
  'Traffic & Signals': 90,
  'Water & Drainage': 85,
  'Roads & Potholes': 78,
  'Noise & Safety': 72,
  'Street Lighting': 65,
  'Waste & Sanitation': 60,
  'Public Parks': 40,
};

export const CATEGORY_DEPARTMENT_MAP: Record<GrievanceCategory, string> = {
  'Roads & Potholes': 'Public Works & Roads',
  'Water & Drainage': 'Water Resources & Stormwater',
  'Street Lighting': 'Urban Lighting & Grid',
  'Waste & Sanitation': 'Solid Waste & Sanitation',
  'Traffic & Signals': 'Traffic Engineering',
  'Public Parks': 'Parks & Recreation',
  'Noise & Safety': 'Municipal Safety & Compliance',
  'Electricity': 'Urban Lighting & Grid',
};

export const DEFAULT_SLA_HOURS: Record<GrievanceSeverity, number> = {
  Critical: 12,
  High: 24,
  Medium: 72,
  Low: 168,
};

export function routeDepartment(category: GrievanceCategory): string {
  return CATEGORY_DEPARTMENT_MAP[category] ?? 'Public Works & Roads';
}

export function getDefaultSlaHours(severity: GrievanceSeverity): number {
  return DEFAULT_SLA_HOURS[severity] ?? 72;
}

export function generateTrackingId(date = new Date(), seedSuffix?: string): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  if (seedSuffix && /^[A-Z0-9]{4}$/.test(seedSuffix)) {
    suffix = seedSuffix;
  } else {
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `CP-${yyyy}${mm}${dd}-${suffix}`;
}

export function computeHoursOpen(createdAtIso: string, nowMs = Date.now()): number {
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return 0;
  return Math.max(0, (nowMs - createdMs) / 3_600_000);
}

export function isSlaBreached(grievance: Pick<Grievance, 'createdAt' | 'slaHours' | 'status'>, nowMs = Date.now()): boolean {
  if (grievance.status === 'Resolved' || grievance.status === 'Rejected') return false;
  return computeHoursOpen(grievance.createdAt, nowMs) > grievance.slaHours;
}

export function getSlaRemainingLabel(
  grievance: Pick<Grievance, 'createdAt' | 'slaHours' | 'status'>,
  nowMs = Date.now(),
): string {
  if (grievance.status === 'Resolved') return 'Closed';
  if (grievance.status === 'Rejected') return 'Dismissed';
  const remaining = grievance.slaHours - computeHoursOpen(grievance.createdAt, nowMs);
  if (remaining < 0) {
    const overdue = Math.abs(Math.round(remaining));
    return overdue >= 48 ? `${Math.round(overdue / 24)}d overdue` : `${overdue}h overdue`;
  }
  const hrs = Math.round(remaining);
  return hrs >= 48 ? `${Math.round(hrs / 24)}d left` : `${hrs}h left`;
}

/**
 * Computes a normalized 0–100 priority score from weighted municipal signals.
 */
export function calculatePriorityScore(
  input: Pick<
    Grievance,
    'severity' | 'upvoteCount' | 'createdAt' | 'slaHours' | 'category' | 'status' | 'flaggedSuspicious'
  >,
  weights: PrioritizationWeights = DEFAULT_WEIGHTS,
  nowMs = Date.now(),
): number {
  if (input.status === 'Resolved' || input.status === 'Rejected') {
    return 0;
  }

  const totalWeight =
    Math.max(0, weights.severityWeight) +
    Math.max(0, weights.upvoteWeight) +
    Math.max(0, weights.ageWeight) +
    Math.max(0, weights.riskWeight);

  if (totalWeight <= 0) {
    return SEVERITY_BASE_SCORE[input.severity];
  }

  const severityNorm = SEVERITY_BASE_SCORE[input.severity];
  // Saturates smoothly around 50+ upvotes
  const upvoteNorm = Math.min(100, Math.round((Math.log1p(Math.max(0, input.upvoteCount)) / Math.log1p(60)) * 100));
  const hoursOpen = computeHoursOpen(input.createdAt, nowMs);
  const slaRatio = input.slaHours > 0 ? hoursOpen / input.slaHours : 1;
  const ageNorm = Math.min(100, Math.round(slaRatio * 80));
  const riskNorm = CATEGORY_RISK_SCORE[input.category] ?? 60;

  let weighted =
    (severityNorm * Math.max(0, weights.severityWeight) +
      upvoteNorm * Math.max(0, weights.upvoteWeight) +
      ageNorm * Math.max(0, weights.ageWeight) +
      riskNorm * Math.max(0, weights.riskWeight)) /
    totalWeight;

  if (input.flaggedSuspicious) {
    weighted *= 0.65;
  }

  return Math.max(1, Math.min(100, Math.round(weighted)));
}

export function getUrgencyBand(score: number): 'Critical' | 'High' | 'Moderate' | 'Low' {
  if (score >= 80) return 'Critical';
  if (score >= 62) return 'High';
  if (score >= 40) return 'Moderate';
  return 'Low';
}

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

/**
 * Checks whether a new grievance closely duplicates an existing active grievance
 * using Jaccard similarity over normalized tokens.
 */
export function findPotentialDuplicate(
  title: string,
  description: string,
  existing: Pick<Grievance, 'trackingId' | 'title' | 'description' | 'status'>[],
  threshold = 0.52,
): { trackingId: string; similarity: number } | null {
  const newSet = new Set(tokenizeText(`${title} ${description}`));
  if (newSet.size < 3) return null;

  let best: { trackingId: string; similarity: number } | null = null;
  for (const item of existing) {
    if (item.status === 'Rejected') continue;
    const itemSet = new Set(tokenizeText(`${item.title} ${item.description}`));
    if (itemSet.size === 0) continue;
    let intersection = 0;
    for (const token of newSet) {
      if (itemSet.has(token)) intersection++;
    }
    const union = newSet.size + itemSet.size - intersection;
    const similarity = union > 0 ? intersection / union : 0;
    if (similarity >= threshold && (!best || similarity > best.similarity)) {
      best = { trackingId: item.trackingId, similarity: Math.round(similarity * 100) / 100 };
    }
  }
  return best;
}

export function isValidStatusTransition(current: GrievanceStatus, next: GrievanceStatus): boolean {
  if (current === next) return true;
  const order: Record<GrievanceStatus, GrievanceStatus[]> = {
    Submitted: ['Triaged', 'Assigned', 'In Progress', 'Rejected'],
    Triaged: ['Assigned', 'In Progress', 'Resolved', 'Rejected'],
    Assigned: ['In Progress', 'Resolved', 'Rejected'],
    'In Progress': ['Resolved', 'Assigned', 'Rejected'],
    Resolved: ['In Progress'], // Admin reopen
    Rejected: ['Submitted', 'Triaged'], // Admin restore
  };
  return order[current]?.includes(next) ?? false;
}

export function buildCategoryBreakdown(grievances: Grievance[]): CategoryBreakdownItem[] {
  const buckets: Record<string, CategoryBreakdownItem> = {};
  for (const g of grievances) {
    if (!buckets[g.category]) {
      buckets[g.category] = { category: g.category, total: 0, open: 0, resolved: 0 };
    }
    buckets[g.category].total += 1;
    if (g.status === 'Resolved') {
      buckets[g.category].resolved += 1;
    } else if (g.status !== 'Rejected') {
      buckets[g.category].open += 1;
    }
  }
  return Object.values(buckets).sort((a, b) => b.total - a.total);
}

export function buildWardHealth(
  grievances: Grievance[],
  weights: PrioritizationWeights = DEFAULT_WEIGHTS,
  nowMs = Date.now(),
): WardHealthItem[] {
  const buckets: Record<string, { total: number; open: number; critical: number; prioritySum: number; activeCount: number; slaBreached: number }> = {};
  for (const g of grievances) {
    if (!buckets[g.ward]) {
      buckets[g.ward] = { total: 0, open: 0, critical: 0, prioritySum: 0, activeCount: 0, slaBreached: 0 };
    }
    const b = buckets[g.ward];
    b.total += 1;
    if (g.status !== 'Resolved' && g.status !== 'Rejected') {
      b.open += 1;
      b.activeCount += 1;
      b.prioritySum += calculatePriorityScore(g, weights, nowMs);
      if (g.severity === 'Critical') b.critical += 1;
      if (isSlaBreached(g, nowMs)) b.slaBreached += 1;
    }
  }
  return Object.entries(buckets)
    .map(([ward, b]) => ({
      ward,
      total: b.total,
      open: b.open,
      critical: b.critical,
      avgPriority: b.activeCount > 0 ? Math.round(b.prioritySum / b.activeCount) : 0,
      slaBreached: b.slaBreached,
    }))
    .sort((a, b) => b.critical - a.critical || b.avgPriority - a.avgPriority);
}

export function buildDailyTrend(grievances: Grievance[], days = 7, nowMs = Date.now()): DailyTrendItem[] {
  const result: DailyTrendItem[] = [];
  const dayMs = 86_400_000;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * dayMs);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const reported = grievances.filter((g) => g.createdAt.slice(0, 10) === key).length;
    const resolved = grievances.filter(
      (g) => g.status === 'Resolved' && g.updatedAt.slice(0, 10) === key,
    ).length;
    result.push({ date: label, reported, resolved });
  }
  return result;
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildGrievancesCsv(grievances: Grievance[], weights: PrioritizationWeights = DEFAULT_WEIGHTS): string {
  const headers = [
    'Tracking ID',
    'Title',
    'Category',
    'Severity',
    'Status',
    'Priority Score',
    'Upvotes',
    'Ward',
    'Address',
    'Department',
    'SLA Hours',
    'Suspicious Flag',
    'Created At',
  ];
  const rows = grievances.map((g) => [
    g.trackingId,
    g.title,
    g.category,
    g.severity,
    g.status,
    calculatePriorityScore(g, weights),
    g.upvoteCount,
    g.ward,
    g.address,
    g.department,
    g.slaHours,
    g.flaggedSuspicious ? 'Yes' : 'No',
    g.createdAt,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function validateGrievanceForm(input: {
  title: string;
  description: string;
  address: string;
  lat: number;
  lng: number;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.title.trim().length < 4) {
    errors.title = 'Enter a short title of at least 4 characters.';
  } else if (input.title.trim().length > 140) {
    errors.title = 'Title must be 140 characters or fewer.';
  }
  if (input.description.trim().length < 10) {
    errors.description = 'Describe the issue in at least 10 characters.';
  } else if (input.description.trim().length > 2000) {
    errors.description = 'Description must be 2,000 characters or fewer.';
  }
  if (input.address.trim().length < 3) {
    errors.address = 'Provide a street address, landmark, or pick a pin on the map.';
  }
  if (Number.isNaN(input.lat) || input.lat < -90 || input.lat > 90) {
    errors.location = 'Latitude must be between -90 and 90.';
  }
  if (Number.isNaN(input.lng) || input.lng < -180 || input.lng > 180) {
    errors.location = 'Longitude must be between -180 and 180.';
  }
  return errors;
}
