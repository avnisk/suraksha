import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { decayedWeight } from '../utils/decay.js';
import { distanceMeters, geohash } from '../utils/geo.js';
import { scoreRoadSegment } from '../safety/scoring.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYNTHETIC_PATH = path.join(__dirname, '../../data/synthetic_segments.json');

const syntheticDataset = JSON.parse(fs.readFileSync(SYNTHETIC_PATH, 'utf8'));
const DEFAULT_SEGMENT_FEATURES = syntheticDataset.default || {
  incidentCount: 1,
  lighting: 0.5,
  footfall: 0.5,
  dataSource: 'synthetic'
};
const SEGMENT_OVERRIDES = syntheticDataset.segments || {};

/**
 * Fetches all APPROVED community reports within the bounding box of all candidate route segments
 * using ONE database query per request.
 */
export async function fetchApprovedReportsForSegments(allSegments, { now = new Date() } = {}) {
  if (!allSegments || allSegments.length === 0) return [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const seg of allSegments) {
    for (const pt of [seg.from, seg.to]) {
      if (pt.lat < minLat) minLat = pt.lat;
      if (pt.lat > maxLat) maxLat = pt.lat;
      if (pt.lon < minLon) minLon = pt.lon;
      if (pt.lon > maxLon) maxLon = pt.lon;
    }
  }

  const margin = 0.0025; // ~250 m padding
  const since = new Date(now.getTime() - 365 * 86400_000);
  return prisma.report.findMany({
    where: {
      status: 'APPROVED',
      occurredAt: { gte: since },
      lat: { gte: minLat - margin, lte: maxLat + margin },
      lon: { gte: minLon - margin, lte: maxLon + margin }
    },
    select: { lat: true, lon: true, geohash: true, occurredAt: true }
  });
}

/**
 * Scores each segment using synthetic baseline features + decay-weighted APPROVED reports
 * within the segment's 7-char geohash cell or 150 m radius.
 */
export function scoreSegments(segments, { approvedReports = [], departAt, now = new Date() } = {}) {
  const refDate = departAt || now;
  const refMs = now.getTime();

  return segments.map((seg) => {
    const midLat = (seg.from.lat + seg.to.lat) / 2;
    const midLon = (seg.from.lon + seg.to.lon) / 2;
    const cell = geohash(midLat, midLon, 7);

    let communityReports = 0;
    for (const report of approvedReports) {
      if (report.geohash === cell || distanceMeters(midLat, midLon, report.lat, report.lon) <= 150) {
        const ageDays = (refMs - new Date(report.occurredAt).getTime()) / 86400_000;
        communityReports += decayedWeight(ageDays, config.decayHalfLifeDays);
      }
    }

    const base = SEGMENT_OVERRIDES[seg.segmentId] || DEFAULT_SEGMENT_FEATURES;
    const result = scoreRoadSegment(
      {
        incidentCount: base.incidentCount,
        communityReports: Number(communityReports.toFixed(3)),
        lighting: base.lighting,
        footfall: base.footfall,
        dataSource: base.dataSource || 'synthetic'
      },
      refDate
    );

    return {
      ...seg,
      score: result.score,
      contributions: result.contributions,
      timeBucket: result.timeBucket,
      dataSource: base.dataSource || 'synthetic'
    };
  });
}
