import { buildSegmentsFromCoordinates } from '../segments.js';
import { getCandidateRoutes as getStubRoutes } from './stub.js';

/**
 * Pure parser for OSRM /route/v1/driving JSON responses.
 * Converts GeoJSON [lon, lat] coordinates to { lat, lon } and splits into segments.
 */
export function parseOsrmResponse(data) {
  if (!data || data.code !== 'Ok' || !Array.isArray(data.routes)) {
    throw new Error('Invalid OSRM response');
  }
  return data.routes.slice(0, 3).map((route, idx) => {
    const rawCoords = route?.geometry?.coordinates || [];
    const coordinates = rawCoords.map(([lon, lat]) => ({
      lat: Number(lat),
      lon: Number(lon)
    }));
    const segments = buildSegmentsFromCoordinates(coordinates);
    return {
      id: `osrm-${idx + 1}`,
      durationSec: Math.round(Number(route.duration || 0)),
      distanceM: Math.round(Number(route.distance || 0)),
      coordinates,
      segments,
      synthetic: false
    };
  });
}

export async function getCandidateRoutes(origin, destination, { osrmUrl = process.env.OSRM_URL, fetchImpl = fetch } = {}) {
  const baseUrl = (osrmUrl || 'http://localhost:5000').replace(/\/+$/, '');
  const url = `${baseUrl}/route/v1/driving/${origin.lon},${origin.lat};${destination.lon},${destination.lat}?alternatives=3&geometries=geojson&overview=full&steps=true`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetchImpl(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const data = await res.json();
    const routes = parseOsrmResponse(data);
    if (!routes.length) throw new Error('OSRM returned no routes');
    return { provider: 'osrm', syntheticData: false, warning: null, routes };
  } catch (err) {
    const routes = await getStubRoutes(origin, destination);
    return {
      provider: 'stub',
      syntheticData: true,
      warning: `OSRM unreachable (${err.message}); fell back to synthetic stub routes.`,
      routes
    };
  }
}
