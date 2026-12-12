import { prisma } from '../db.js';
import { config } from '../config.js';
import { decayedWeight } from '../utils/decay.js';
export { decayedWeight };

export async function getHeatmap({ sinceDays = 180, category } = {}) {
  const since = new Date(Date.now() - sinceDays * 86400_000);
  const reports = await prisma.report.findMany({ where: { status: 'APPROVED', occurredAt: { gte: since }, ...(category ? { category } : {}) }, select: { geohash: true, category: true, occurredAt: true, lat: true, lon: true } });
  const buckets = new Map();
  const now = Date.now();
  for (const report of reports) {
    const key = report.geohash.slice(0, 5);
    const weight = decayedWeight((now - report.occurredAt.getTime()) / 86400_000);
    const entry = buckets.get(key) || { geohash: key, count: 0, weight: 0, latSum: 0, lonSum: 0, categories: {} };
    entry.count++; entry.weight += weight; entry.latSum += report.lat; entry.lonSum += report.lon;
    entry.categories[report.category] = (entry.categories[report.category] || 0) + weight;
    buckets.set(key, entry);
  }
  // Suppress sparse buckets to reduce re-identification and malicious pinpointing.
  return [...buckets.values()].filter((b) => b.count >= config.reportMinCount).map((b) => ({
    geohash: b.geohash, count: b.count, riskWeight: Number(b.weight.toFixed(3)),
    center: { lat: b.latSum / b.count, lon: b.lonSum / b.count }, categories: b.categories
  }));
}
