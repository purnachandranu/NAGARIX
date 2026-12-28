import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCategoryBreakdown,
  buildGrievancesCsv,
  buildWardHealth,
  calculatePriorityScore,
  findPotentialDuplicate,
  generateTrackingId,
  getSlaRemainingLabel,
  getUrgencyBand,
  isSlaBreached,
  isValidStatusTransition,
  routeDepartment,
  validateGrievanceForm,
} from './grievanceLogic';
import type { Grievance } from '../types/grievance';

const NOW = Date.parse('2026-12-28T12:00:00.000Z');

const baseGrievance: Grievance = {
  id: 'g-1',
  trackingId: 'CP-20261228-AB12',
  title: 'Burst water main flooding Main St intersection',
  description: 'Heavy water leaking from underground pipe covering two lanes near bus stop.',
  category: 'Water & Drainage',
  severity: 'Critical',
  status: 'Submitted',
  ward: 'Ward 01 · Downtown Core',
  address: '420 Main St',
  lat: 37.7749,
  lng: -122.4194,
  department: 'Water Resources & Stormwater',
  slaHours: 12,
  priorityScore: 90,
  upvoteCount: 25,
  reporterUid: 'user-1',
  reporterName: 'Asha R.',
  flaggedSuspicious: false,
  suspiciousReason: '',
  aiSummary: 'Urgent water main rupture affecting transit lanes.',
  visibility: 'public',
  createdAt: '2026-12-28T06:00:00.000Z', // 6 hours ago
  updatedAt: '2026-12-28T06:00:00.000Z',
  timeline: [],
};

test('generateTrackingId follows CP-YYYYMMDD-XXXX blueprint pattern', () => {
  const id = generateTrackingId(new Date('2026-12-28T00:00:00.000Z'), 'ZX89');
  assert.equal(id, 'CP-20261228-ZX89');
  const randomId = generateTrackingId(new Date('2026-12-28T00:00:00.000Z'));
  assert.match(randomId, /^CP-20261228-[A-Z0-9]{4}$/);
});

test('calculatePriorityScore ranks critical urgent issues higher than low resolved or suspicious issues', () => {
  const criticalScore = calculatePriorityScore(baseGrievance, undefined, NOW);
  const lowScore = calculatePriorityScore(
    { ...baseGrievance, severity: 'Low', category: 'Public Parks', upvoteCount: 1, slaHours: 168 },
    undefined,
    NOW,
  );
  const suspiciousScore = calculatePriorityScore(
    { ...baseGrievance, flaggedSuspicious: true },
    undefined,
    NOW,
  );
  const resolvedScore = calculatePriorityScore(
    { ...baseGrievance, status: 'Resolved' },
    undefined,
    NOW,
  );

  assert.ok(criticalScore >= 80);
  assert.ok(criticalScore > lowScore);
  assert.ok(suspiciousScore < criticalScore);
  assert.equal(resolvedScore, 0);
  assert.equal(getUrgencyBand(criticalScore), 'Critical');
});

test('calculatePriorityScore reacts dynamically to custom prioritization weights', () => {
  const highUpvoteLowSeverity: Grievance = {
    ...baseGrievance,
    severity: 'Low',
    upvoteCount: 80,
    createdAt: '2026-12-28T11:30:00.000Z',
  };
  const severityHeavy = calculatePriorityScore(
    highUpvoteLowSeverity,
    { severityWeight: 90, upvoteWeight: 5, ageWeight: 5, riskWeight: 0 },
    NOW,
  );
  const upvoteHeavy = calculatePriorityScore(
    highUpvoteLowSeverity,
    { severityWeight: 5, upvoteWeight: 90, ageWeight: 5, riskWeight: 0 },
    NOW,
  );
  assert.ok(upvoteHeavy > severityHeavy);
});

test('isSlaBreached and getSlaRemainingLabel detect overdue open tickets', () => {
  assert.equal(isSlaBreached(baseGrievance, NOW), false);
  assert.equal(getSlaRemainingLabel(baseGrievance, NOW), '6h left');

  const overdue: Grievance = {
    ...baseGrievance,
    createdAt: '2026-12-27T18:00:00.000Z', // 18h ago on 12h SLA
  };
  assert.equal(isSlaBreached(overdue, NOW), true);
  assert.equal(getSlaRemainingLabel(overdue, NOW), '6h overdue');

  assert.equal(isSlaBreached({ ...overdue, status: 'Resolved' }, NOW), false);
});

test('findPotentialDuplicate detects high token overlap and ignores rejected tickets', () => {
  const dup = findPotentialDuplicate(
    'Burst water main flooding Main St',
    'Heavy water leaking underground pipe covering two lanes near bus stop.',
    [baseGrievance],
  );
  assert.ok(dup !== null);
  assert.equal(dup.trackingId, 'CP-20261228-AB12');

  const noDup = findPotentialDuplicate(
    'Broken park bench near fountain',
    'Wooden plank snapped on the west jogging trail.',
    [baseGrievance],
  );
  assert.equal(noDup, null);
});

test('routeDepartment maps categories accurately and transitions enforce workflow', () => {
  assert.equal(routeDepartment('Traffic & Signals'), 'Traffic Engineering');
  assert.equal(routeDepartment('Electricity'), 'Urban Lighting & Grid');
  assert.equal(isValidStatusTransition('Submitted', 'Triaged'), true);
  assert.equal(isValidStatusTransition('Submitted', 'Resolved'), false);
  assert.equal(isValidStatusTransition('In Progress', 'Resolved'), true);
});

test('analytics helpers aggregate categories, wards, and escape CSV safely', () => {
  const resolved: Grievance = {
    ...baseGrievance,
    id: 'g-2',
    title: 'Streetlight out near library, south corner',
    category: 'Street Lighting',
    status: 'Resolved',
    severity: 'Medium',
  };
  const cats = buildCategoryBreakdown([baseGrievance, resolved]);
  assert.equal(cats.length, 2);
  const wards = buildWardHealth([baseGrievance, resolved], undefined, NOW);
  assert.equal(wards[0].open, 1);
  assert.equal(wards[0].critical, 1);
  const csv = buildGrievancesCsv([baseGrievance, resolved]);
  assert.ok(csv.includes('CP-20261228-AB12'));
  assert.ok(csv.includes('"Streetlight out near library, south corner"'));
});

test('validateGrievanceForm catches missing or out-of-range inputs', () => {
  const errors = validateGrievanceForm({
    title: 'Hi',
    description: 'short',
    address: '',
    lat: 120,
    lng: -200,
  });
  assert.ok(errors.title);
  assert.ok(errors.description);
  assert.ok(errors.address);
  assert.ok(errors.location);

  const ok = validateGrievanceForm({
    title: 'Damaged crosswalk signal',
    description: 'Pedestrian signal at 5th Ave stays blank during evening rush.',
    address: '5th Ave & Pine St',
    lat: 37.78,
    lng: -122.41,
  });
  assert.equal(Object.keys(ok).length, 0);
});
