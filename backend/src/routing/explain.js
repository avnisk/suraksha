function formatMinutesDiff(diffSec) {
  const mins = Math.round(Math.abs(diffSec) / 60);
  if (mins === 0) return 'about the same time';
  return diffSec > 0 ? `${mins} min longer` : `${mins} min shorter`;
}

function summarizeContributions(contrib = {}, baseline = null) {
  const parts = [];
  if (baseline) {
    if ((contrib.communityReports || 0) > (baseline.communityReports || 0)) parts.push('fewer reported incidents');
    if ((contrib.incidentRisk || 0) > (baseline.incidentRisk || 0)) parts.push('lower historical risk');
    if ((contrib.streetLighting || 0) > (baseline.streetLighting || 0)) parts.push('better lighting');
    if ((contrib.nearbyActivity || 0) > (baseline.nearbyActivity || 0)) parts.push('busier area');
  }
  if (parts.length === 0) {
    if ((contrib.streetLighting || 0) >= 12) parts.push('well-lit segments');
    if ((contrib.nearbyActivity || 0) >= 9) parts.push('active surroundings');
    if ((contrib.communityReports || 0) === 0 && (contrib.incidentRisk || 0) >= -5) {
      parts.push('few recorded incidents');
    } else if ((contrib.communityReports || 0) <= -8) {
      parts.push('elevated community reports');
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'mixed lighting and activity signals';
}

/**
 * Generates plain-language explanations comparing each selected route against the fastest baseline.
 */
export function buildRouteExplanation(route, allSelected) {
  const fastest = allSelected.find((r) => r.label === 'FASTEST') || allSelected[0];
  if (!fastest || route.id === fastest.id) {
    const summary = summarizeContributions(route.contributions);
    return `Fastest option (safety score ${route.score}/100): ${summary}.`;
  }

  const diffSec = route.durationSec - fastest.durationSec;
  const timeText = formatMinutesDiff(diffSec);
  const reasons = summarizeContributions(route.contributions, fastest.contributions);

  if (route.score > fastest.score) {
    return `${route.label} route is safer (${route.score} vs ${fastest.score}): ${reasons}. It is ${timeText}.`;
  }
  if (route.score === fastest.score) {
    return `${route.label} route has a similar safety score (${route.score}/100): ${reasons}. It is ${timeText}.`;
  }
  return `${route.label} route scores ${route.score}/100 (${reasons}) and is ${timeText}.`;
}
