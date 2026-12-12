import { distanceMeters, geohash } from '../utils/geo.js';

const TARGET_SEGMENT_M = 200;
const MAX_SEGMENT_M = 300;

/**
 * Splits a coordinate polyline into ~100-300 m segments with stable grid-based segmentIds.
 */
export function buildSegmentsFromCoordinates(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return [];
  const segments = [];

  for (let i = 0; i < coordinates.length - 1; i++) {
    const a = coordinates[i];
    const b = coordinates[i + 1];
    const edgeDist = distanceMeters(a.lat, a.lon, b.lat, b.lon);
    if (edgeDist <= 0.5) continue;

    const steps = edgeDist > MAX_SEGMENT_M ? Math.ceil(edgeDist / TARGET_SEGMENT_M) : 1;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const from = {
        lat: Number((a.lat + (b.lat - a.lat) * t0).toFixed(6)),
        lon: Number((a.lon + (b.lon - a.lon) * t0).toFixed(6))
      };
      const to = {
        lat: Number((a.lat + (b.lat - a.lat) * t1).toFixed(6)),
        lon: Number((a.lon + (b.lon - a.lon) * t1).toFixed(6))
      };
      const lengthM = Math.round(distanceMeters(from.lat, from.lon, to.lat, to.lon));
      if (lengthM < 1) continue;
      const midLat = (from.lat + to.lat) / 2;
      const midLon = (from.lon + to.lon) / 2;
      segments.push({
        segmentId: `seg-${geohash(midLat, midLon, 7)}`,
        from,
        to,
        lengthM
      });
    }
  }
  return segments;
}

export function polylineLengthMeters(coordinates) {
  let total = 0;
  for (let i = 0; i < coordinates.length - 1; i++) {
    total += distanceMeters(
      coordinates[i].lat,
      coordinates[i].lon,
      coordinates[i + 1].lat,
      coordinates[i + 1].lon
    );
  }
  return Math.round(total);
}
