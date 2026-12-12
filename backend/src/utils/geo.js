export function distanceMeters(aLat, aLon, bLat, bLon) {
  const r = 6371000, rad = (v) => v * Math.PI / 180;
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(x));
}

// Minimum point-to-segment distance, using a local equirectangular projection.
export function distanceToRouteMeters(point, route) {
  if (!Array.isArray(route) || route.length === 0) return Infinity;
  if (route.length === 1) return distanceMeters(point.lat, point.lon, route[0].lat, route[0].lon);
  const lat0 = point.lat * Math.PI / 180;
  const project = (p) => ({ x: (p.lon - point.lon) * Math.PI / 180 * 6371000 * Math.cos(lat0), y: (p.lat - point.lat) * Math.PI / 180 * 6371000 });
  let min = Infinity;
  for (let i = 0; i < route.length - 1; i++) {
    const a = project(route[i]), b = project(route[i + 1]);
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / (dx * dx + dy * dy || 1)));
    min = Math.min(min, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return min;
}

export function geohash(lat, lon, precision = 7) {
  const alphabet = '0123456789bcdefghjkmnpqrstuvwxyz';
  let latRange = [-90, 90], lonRange = [-180, 180], even = true, bit = 0, ch = 0, out = '';
  while (out.length < precision) {
    const range = even ? lonRange : latRange;
    const value = even ? lon : lat;
    const mid = (range[0] + range[1]) / 2;
    if (value >= mid) { ch |= 1 << (4 - bit); range[0] = mid; } else range[1] = mid;
    even = !even;
    if (bit < 4) bit++; else { out += alphabet[ch]; bit = 0; ch = 0; }
  }
  return out;
}
