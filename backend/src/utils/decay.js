export function decayedWeight(ageDays, halfLifeDays = 30) {
  if (ageDays < 0) return 0;
  return Math.pow(0.5, ageDays / Math.max(1, halfLifeDays));
}
