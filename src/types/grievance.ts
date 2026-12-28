export const CATEGORIES = [
  'Roads & Potholes',
  'Water & Drainage',
  'Street Lighting',
  'Waste & Sanitation',
  'Traffic & Signals',
  'Public Parks',
  'Noise & Safety',
  'Electricity',
] as const;

export type GrievanceCategory = (typeof CATEGORIES)[number];

export const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export type GrievanceSeverity = (typeof SEVERITIES)[number];

export const STATUSES = [
  'Submitted',
  'Triaged',
  'Assigned',
  'In Progress',
  'Resolved',
  'Rejected',
] as const;
export type GrievanceStatus = (typeof STATUSES)[number];

export const WARDS = [
  'Ward 01 · Downtown Core',
  'Ward 02 · Civic Plaza',
  'Ward 03 · Riverfront East',
  'Ward 04 · University District',
  'Ward 05 · Harbor View',
  'Ward 06 · Greenfield West',
  'Ward 07 · Tech Corridor',
  'Ward 08 · Northgate Commons',
] as const;

export const DEPARTMENTS = [
  'Public Works & Roads',
  'Water Resources & Stormwater',
  'Urban Lighting & Grid',
  'Solid Waste & Sanitation',
  'Traffic Engineering',
  'Parks & Recreation',
  'Municipal Safety & Compliance',
] as const;

export const ADMIN_EMAIL = 'purnachandranu@gmail.com';

export interface TimelineEntry {
  id: string;
  grievanceId: string;
  status: GrievanceStatus;
  note: string;
  actorName: string;
  actorUid: string;
  createdAt: string; // ISO string
}

export interface Grievance {
  id: string;
  trackingId: string;
  title: string;
  description: string;
  category: GrievanceCategory;
  severity: GrievanceSeverity;
  status: GrievanceStatus;
  ward: string;
  address: string;
  lat: number;
  lng: number;
  department: string;
  slaHours: number;
  priorityScore: number;
  upvoteCount: number;
  reporterUid: string;
  reporterName: string;
  flaggedSuspicious: boolean;
  suspiciousReason: string;
  aiSummary: string;
  photoUrl?: string;
  visibility: 'public';
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
  timeline: TimelineEntry[];
  upvotedByMe?: boolean;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  grievanceId: string;
  trackingId: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  read: boolean;
  createdAt: string; // ISO string
}

export interface PrioritizationWeights {
  severityWeight: number; // default 45
  upvoteWeight: number;   // default 20
  ageWeight: number;      // default 20
  riskWeight: number;     // default 15
}

export interface AITriageResult {
  category: GrievanceCategory;
  severity: GrievanceSeverity;
  department: string;
  slaHours: number;
  summary: string;
  flaggedSuspicious: boolean;
  suspiciousReason: string;
  duplicateOfTrackingId: string | null;
}

export type ActiveTab =
  | 'overview'
  | 'map'
  | 'report'
  | 'track'
  | 'notifications'
  | 'admin';

export interface CategoryBreakdownItem {
  category: string;
  total: number;
  open: number;
  resolved: number;
}

export interface WardHealthItem {
  ward: string;
  total: number;
  open: number;
  critical: number;
  avgPriority: number;
  slaBreached: number;
}

export interface DailyTrendItem {
  date: string;
  reported: number;
  resolved: number;
}
