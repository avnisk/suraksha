import { prisma } from '../db.js';
import { distanceMeters, distanceToRouteMeters } from '../utils/geo.js';

export async function evaluateTripLocation(tripId, userId, point, now = new Date()) {
  const trip = await prisma.trip.findFirst({ where: { id: tripId, userId, status: { in: ['ACTIVE', 'CHECK_IN_REQUIRED'] } }, include: { safeZones: true } });
  if (!trip) { const e = new Error('Active trip not found'); e.status = 404; throw e; }
  const nearSafeZone = trip.safeZones.some((z) => distanceMeters(point.lat, point.lon, z.lat, z.lon) <= z.radiusM);
  const nearDestination = distanceMeters(point.lat, point.lon, trip.destinationLat, trip.destinationLon) <= Math.max(100, trip.deviationMeters);
  const routeDistance = distanceToRouteMeters(point, trip.route);
  const deviating = routeDistance > trip.deviationMeters && !nearSafeZone && !nearDestination;
  const moved = trip.lastLat == null || distanceMeters(point.lat, point.lon, trip.lastLat, trip.lastLon) > 20;
  let deviationSince = deviating ? (trip.deviationSince || now) : null;
  let stationarySince = null;
  if (!moved && !nearSafeZone && !nearDestination) stationarySince = trip.stationarySince || now;
  let status = trip.status;
  let reason = null;
  if (status === 'CHECK_IN_REQUIRED' && trip.checkInDeadline && now >= trip.checkInDeadline) {
    status = 'ALERTED'; reason = 'check_in_timeout';
  } else if (deviating && now.getTime() - deviationSince.getTime() >= trip.deviationSeconds * 1000) {
    status = 'CHECK_IN_REQUIRED'; reason = 'route_deviation';
  } else if (stationarySince && now.getTime() - stationarySince.getTime() >= trip.stopSeconds * 1000) {
    status = 'CHECK_IN_REQUIRED'; reason = 'long_stop';
  }
  const shouldSetDeadline = status === 'CHECK_IN_REQUIRED' && trip.status !== 'CHECK_IN_REQUIRED';
  const updated = await prisma.trip.update({ where: { id: trip.id }, data: {
    lastLat: point.lat, lastLon: point.lon,
    lastMovementAt: moved ? now : trip.lastMovementAt,
    deviationSince, stationarySince,
    status,
    ...(shouldSetDeadline ? { checkInDeadline: new Date(now.getTime() + trip.checkInTimeoutSeconds * 1000) } : {}),
    ...(status === 'ALERTED' ? { checkInDeadline: null } : {})
  } });
  return { trip: updated, routeDistanceMeters: Math.round(routeDistance), nearSafeZone, nearDestination, event: reason, checkInRequired: status === 'CHECK_IN_REQUIRED', autoAlert: status === 'ALERTED' };
}
