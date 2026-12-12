import { distanceMeters } from '../../utils/geo.js';
import { buildSegmentsFromCoordinates, polylineLengthMeters } from '../segments.js';

function interpolateArc(origin, destination, offsetRatio, numPoints = 10) {
  const dLat = destination.lat - origin.lat;
  const dLon = destination.lon - origin.lon;
  const cosLat = Math.cos(((origin.lat + destination.lat) / 2) * (Math.PI / 180)) || 1;
  // Perpendicular vector in approximate local meter-scaled space
  const perpLat = -dLon * cosLat;
  const perpLon = dLat / cosLat;

  const coords = [];
  for (let i = 0; i <= numPoints; i++) {
    const t = i / numPoints;
    const arch = Math.sin(Math.PI * t) * offsetRatio;
    coords.push({
      lat: Number((origin.lat + dLat * t + perpLat * arch).toFixed(6)),
      lon: Number((origin.lon + dLon * t + perpLon * arch).toFixed(6))
    });
  }
  return coords;
}

/**
 * Deterministic synthetic route generator (default ROUTING_PROVIDER=stub).
 * Produces up to 3 distinct alternatives: direct, via a "main road", and a longer quiet route.
 */
export async function getCandidateRoutes(origin, destination) {
  const chord = distanceMeters(origin.lat, origin.lon, destination.lat, destination.lon);
  if (chord < 1) {
    return [];
  }

  const specs = [
    { id: 'stub-direct', offsetRatio: 0, speedMps: 4.5 },
    { id: 'stub-main-road', offsetRatio: 0.16, speedMps: 4.0 },
    { id: 'stub-quiet', offsetRatio: -0.24, speedMps: 3.4 }
  ];

  return specs.map((spec) => {
    const coordinates = interpolateArc(origin, destination, spec.offsetRatio, 10);
    const distanceM = polylineLengthMeters(coordinates);
    const durationSec = Math.max(1, Math.round(distanceM / spec.speedMps));
    const segments = buildSegmentsFromCoordinates(coordinates);
    return {
      id: spec.id,
      durationSec,
      distanceM,
      coordinates,
      segments,
      synthetic: true
    };
  });
}
