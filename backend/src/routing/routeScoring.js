const MAX_WORST_PENALTY = 20;

export function segmentColour(score) {
  if (score < 40) return 'red';
  if (score < 70) return 'amber';
  return 'green';
}

/**
 * Computes length-weighted route safety score minus a capped worst-segment penalty,
 * colours each segment, and aggregates top feature contributions.
 */
export function scoreRoute(scoredSegments) {
  if (!Array.isArray(scoredSegments) || scoredSegments.length === 0) {
    return { score: 0, segments: [], topFactors: [], contributions: {} };
  }

  let totalLength = 0;
  let weightedScoreSum = 0;
  let minScore = Infinity;
  const contribSums = {};

  for (const seg of scoredSegments) {
    const w = Math.max(1, Number(seg.lengthM || 1));
    totalLength += w;
    weightedScoreSum += seg.score * w;
    if (seg.score < minScore) minScore = seg.score;

    if (seg.contributions) {
      for (const [feature, val] of Object.entries(seg.contributions)) {
        contribSums[feature] = (contribSums[feature] || 0) + Number(val) * w;
      }
    }
  }

  const avg = weightedScoreSum / totalLength;
  const penalty = Math.min(MAX_WORST_PENALTY, Math.max(0, 0.25 * (avg - minScore)));
  const score = Math.round(Math.max(0, Math.min(100, avg - penalty)));

  const contributions = {};
  for (const [feature, sum] of Object.entries(contribSums)) {
    contributions[feature] = Math.round(sum / totalLength);
  }

  const topFactors = Object.entries(contributions)
    .map(([feature, contribution]) => ({ feature, contribution }))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

  const segments = scoredSegments.map((seg) => ({
    segmentId: seg.segmentId,
    from: seg.from,
    to: seg.to,
    lengthM: seg.lengthM,
    score: seg.score,
    colour: segmentColour(seg.score)
  }));

  return { score, segments, topFactors, contributions };
}
