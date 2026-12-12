const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const VALID_BUCKETS = new Set(['day', 'evening', 'night']);
const IST_OFFSET_MS = 330 * 60_000;

export function timeBucket(dateOrBucket = new Date()) {
  if (typeof dateOrBucket === 'string' && VALID_BUCKETS.has(dateOrBucket)) {
    return dateOrBucket;
  }
  const date = dateOrBucket instanceof Date ? dateOrBucket : new Date(dateOrBucket);
  // Asia/Kolkata is fixed UTC+05:30 (no DST), so shifting by +330m and reading UTC hours is timezone-independent.
  const hour = new Date(date.getTime() + IST_OFFSET_MS).getUTCHours();
  return hour >= 6 && hour < 17 ? 'day' : hour >= 17 && hour < 21 ? 'evening' : 'night';
}

/** Interpretable weighted score: 100 means lower estimated area risk. */
export function scoreRoadSegment(input, now = new Date()) {
  const bucket = timeBucket(now);
  const incidents = Math.max(0, Number(input.incidentCount || 0));
  const reports = Math.max(0, Number(input.communityReports || 0));
  const lighting = clamp(Number(input.lighting || 0), 0, 1); // OSM lit/streetlight evidence, normalized
  const footfall = clamp(Number(input.footfall || 0), 0, 1); // nearby shops/transit/POI proxy
  const incidentRisk = clamp(incidents / 10, 0, 1);
  const reportRisk = clamp(reports / 10, 0, 1);
  const nightPenalty = bucket === 'night' ? 0.18 : bucket === 'evening' ? 0.08 : 0;
  const contributions = {
    incidentRisk: -Math.round(35 * incidentRisk),
    communityReports: -Math.round(20 * reportRisk),
    streetLighting: Math.round(20 * lighting),
    nearbyActivity: Math.round(15 * footfall),
    timeOfDay: -Math.round(10 * nightPenalty / 0.18)
  };
  const score = clamp(Math.round(75 + Object.values(contributions).reduce((a, b) => a + b, 0)), 0, 100);
  const reasons = [];
  reasons.push(incidents === 0 ? 'no seeded/public incidents recorded in this sample' : `${incidents} area-level incident records considered`);
  reasons.push(lighting >= 0.6 ? 'street-lighting evidence is relatively good' : 'street-lighting evidence is limited');
  reasons.push(footfall >= 0.6 ? 'nearby shops, transit or POIs suggest higher activity' : 'nearby activity proxy is low');
  if (reports) reasons.push(`${reports} community reports considered`);
  reasons.push(`time bucket: ${bucket}`);
  return { score, timeBucket: bucket, contributions, explanation: reasons.join('; '), advisoryOnly: true,
    confidence: input.dataSource === 'synthetic' ? 'low (synthetic demonstration data)' : 'indicative (depends on source coverage)' };
}
