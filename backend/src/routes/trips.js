import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { parse, coordinateSchema } from '../utils/validation.js';
import { evaluateTripLocation } from '../services/tripEvaluator.js';
import { createAlert } from '../services/alerts.js';
const router = Router(); router.use(authenticate);
const routeSchema = z.array(coordinateSchema).min(2).max(5000);
router.post('/', async (req, res, next) => {
  try {
    const body = parse(z.object({ destination: coordinateSchema, route: routeSchema, thresholds: z.object({ deviationMeters: z.number().int().min(50).max(5000).optional(), deviationSeconds: z.number().int().min(10).max(900).optional(), stopSeconds: z.number().int().min(60).max(3600).optional(), checkInTimeoutSeconds: z.number().int().min(15).max(300).optional() }).optional(), safeZones: z.array(z.object({ ...coordinateSchema.shape, radiusM: z.number().int().min(20).max(2000) })).max(50).default([]) }), req.body);
    const trip = await prisma.trip.create({ data: {
      userId: req.user.id, destinationLat: body.destination.lat, destinationLon: body.destination.lon, route: body.route,
      deviationMeters: body.thresholds?.deviationMeters ?? config.tripDeviationMeters,
      deviationSeconds: body.thresholds?.deviationSeconds ?? config.tripDeviationSeconds,
      stopSeconds: body.thresholds?.stopSeconds ?? config.tripStopSeconds,
      checkInTimeoutSeconds: body.thresholds?.checkInTimeoutSeconds ?? config.tripCheckInTimeoutSeconds,
      safeZones: { create: body.safeZones }
    }, include: { safeZones: true } });
    res.status(201).json({ trip });
  } catch (e) { next(e); }
});
router.post('/:id/location', async (req, res, next) => {
  try {
    const point = parse(coordinateSchema, req.body);
    const result = await evaluateTripLocation(req.params.id, req.user.id, point);
    let alert = null;
    if (result.autoAlert) alert = (await createAlert(req.user, { ...point, triggerType: 'trip' })).alert;
    res.json({ ...result, ...(alert ? { alertCreated: alert.id } : {}) });
  } catch (e) { next(e); }
});
router.post('/:id/check-in', async (req, res, next) => {
  try {
    const body = parse(z.object({ safe: z.boolean() }), req.body);
    const trip = await prisma.trip.findFirst({ where: { id: req.params.id, userId: req.user.id, status: 'CHECK_IN_REQUIRED' } });
    if (!trip) return res.status(404).json({ error: 'No pending trip check-in' });
    if (!body.safe) {
      const alert = await createAlert(req.user, { lat: trip.lastLat, lon: trip.lastLon, triggerType: 'trip' });
      const updated = await prisma.trip.update({ where: { id: trip.id }, data: { status: 'ALERTED', checkInDeadline: null } });
      return res.json({ trip: updated, alertCreated: alert.alert.id });
    }
    const updated = await prisma.trip.update({ where: { id: trip.id }, data: { status: 'ACTIVE', deviationSince: null, stationarySince: null, checkInDeadline: null } });
    res.json({ trip: updated, message: 'Check-in recorded. Trip monitoring continues.' });
  } catch (e) { next(e); }
});
router.post('/:id/complete', async (req, res, next) => {
  try {
    const result = await prisma.trip.updateMany({ where: { id: req.params.id, userId: req.user.id, status: { in: ['ACTIVE', 'CHECK_IN_REQUIRED'] } }, data: { status: 'COMPLETED', checkInDeadline: null } });
    if (!result.count) return res.status(404).json({ error: 'Active trip not found' });
    res.json({ ok: true, status: 'COMPLETED' });
  } catch (e) { next(e); }
});
export default router;
