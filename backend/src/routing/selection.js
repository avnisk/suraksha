function routeFingerprint(route) {
  const coords = route.coordinates || [];
  if (coords.length === 0) return `${route.distanceM}:${route.durationSec}`;
  // Sample start, quarter, mid, three-quarter, end + rounded distance to detect identical geometry
  const idxs = [0, Math.floor(coords.length * 0.25), Math.floor(coords.length * 0.5), Math.floor(coords.length * 0.75), coords.length - 1];
  const pts = idxs.map((i) => `${coords[i].lat.toFixed(4)},${coords[i].lon.toFixed(4)}`).join('|');
  return `${Math.round(route.distanceM / 10)}:${pts}`;
}

export function deduplicateRoutes(routes) {
  const seen = new Set();
  const unique = [];
  for (const r of routes) {
    const fp = routeFingerprint(r);
    if (!seen.has(fp)) {
      seen.add(fp);
      unique.push(r);
    }
  }
  return unique;
}

/**
 * Selects up to 3 distinct routes: FASTEST, SAFEST, BALANCED.
 * Never fabricates duplicates if fewer than 3 distinct routes exist.
 */
export function selectRoutes(scoredRoutes) {
  const unique = deduplicateRoutes(scoredRoutes);
  if (unique.length === 0) {
    return { selected: [], note: 'No candidate routes available.' };
  }

  const minDur = Math.min(...unique.map((r) => r.durationSec));
  const maxDur = Math.max(...unique.map((r) => r.durationSec));
  const minScore = Math.min(...unique.map((r) => r.score));
  const maxScore = Math.max(...unique.map((r) => r.score));

  const withBalanced = unique.map((r) => {
    const normSafety = maxScore === minScore ? 1 : (r.score - minScore) / (maxScore - minScore);
    const normSpeed = maxDur === minDur ? 1 : (maxDur - r.durationSec) / (maxDur - minDur);
    return { ...r, balancedMetric: 0.5 * normSafety + 0.5 * normSpeed };
  });

  const used = new Set();
  const selected = [];

  // 1. FASTEST: min duration (tie-break higher safety score)
  const fastest = [...withBalanced].sort((a, b) => a.durationSec - b.durationSec || b.score - a.score)[0];
  used.add(fastest.id);
  selected.push({ ...fastest, label: 'FASTEST' });

  // 2. SAFEST: max score (tie-break shorter distance)
  const remainingForSafest = withBalanced.filter((r) => !used.has(r.id));
  if (remainingForSafest.length > 0) {
    const bestOverallSafest = [...withBalanced].sort((a, b) => b.score - a.score || a.distanceM - b.distanceM)[0];
    const safest = !used.has(bestOverallSafest.id)
      ? bestOverallSafest
      : [...remainingForSafest].sort((a, b) => b.score - a.score || a.distanceM - b.distanceM)[0];
    used.add(safest.id);
    selected.push({ ...safest, label: 'SAFEST' });
  }

  // 3. BALANCED: max 0.5*normSafety + 0.5*normSpeed
  const remainingForBalanced = withBalanced.filter((r) => !used.has(r.id));
  if (remainingForBalanced.length > 0) {
    const balanced = [...remainingForBalanced].sort((a, b) => b.balancedMetric - a.balancedMetric || b.score - a.score)[0];
    used.add(balanced.id);
    selected.push({ ...balanced, label: 'BALANCED' });
  }

  const note =
    selected.length < 3
      ? `Only ${selected.length} distinct route${selected.length === 1 ? '' : 's'} available; fewer than 3 returned.`
      : null;

  return { selected, note };
}
