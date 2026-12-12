export const HOTSPOTS_DISCLAIMER =
  'Aggregated advisory hotspot layer; no raw personal details. Not a guarantee of safety.';

function pickTopCategory(categories) {
  if (!categories || typeof categories !== 'object') return null;
  let top = null;
  let topWeight = -Infinity;
  for (const [cat, weight] of Object.entries(categories)) {
    const w = Number(weight || 0);
    if (w > topWeight) {
      topWeight = w;
      top = cat;
    }
  }
  return top;
}

/**
 * Pure conversion from getHeatmap() output to a public GeoJSON FeatureCollection.
 * Never includes raw descriptions, timestamps, or report IDs.
 */
export function heatmapToGeoJson(points = []) {
  const list = Array.isArray(points) ? points : [];
  const maxWeight = list.reduce((max, p) => Math.max(max, Number(p.riskWeight || 0)), 0);

  const features = list.map((point) => {
    const riskWeight = Number(point.riskWeight || 0);
    const intensity = maxWeight > 0 ? Number((riskWeight / maxWeight).toFixed(4)) : 0;
    return {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [Number(point.center.lon), Number(point.center.lat)]
      },
      properties: {
        geohash: String(point.geohash),
        count: Number(point.count),
        riskWeight,
        topCategory: pickTopCategory(point.categories),
        intensity
      }
    };
  });

  return {
    type: 'FeatureCollection',
    disclaimer: HOTSPOTS_DISCLAIMER,
    features
  };
}
