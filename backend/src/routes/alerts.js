import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { prisma } from '../db.js';
import { parse, coordinateSchema } from '../utils/validation.js';
import { createAlert, closeAlert } from '../services/alerts.js';
import { sha256 } from '../utils/crypto.js';
const router = Router();
router.use(authenticate);

router.post('/', async (req, res, next) => {
  try {
    const body = parse(z.object({ ...coordinateSchema.shape, battery: z.number().int().min(0).max(100).optional(), triggerType: z.enum(['manual', 'shake', 'silent', 'trip']).default('manual') }).partial({ lat: true, lon: true }), req.body);
    if ((body.lat == null) !== (body.lon == null)) return res.status(400).json({ error: 'lat and lon must be supplied together' });
    const result = await createAlert(req.user, body);
    res.status(201).json({ ok: true, alert: result.alert, trackingUrl: result.trackingUrl, trackingToken: result.trackingToken, contactsNotified: result.contactsNotified });
  } catch (e) { next(e); }
});
router.post('/:id/location', async (req, res, next) => {
  try {
    const body = parse(z.object({ ...coordinateSchema.shape, accuracy: z.number().nonnegative().optional(), battery: z.number().int().min(0).max(100).optional() }), req.body);
    const alert = await prisma.alertSession.findFirst({ where: { id: req.params.id, userId: req.user.id, status: 'ACTIVE', expiresAt: { gt: new Date() } } });
    if (!alert) return res.status(404).json({ error: 'Active alert not found' });
    const [ping] = await prisma.$transaction([
      prisma.locationPing.create({ data: { alertId: alert.id, ...body } }),
      prisma.alertSession.update({ where: { id: alert.id }, data: { lastLat: body.lat, lastLon: body.lon, lastBattery: body.battery } })
    ]);
    req.app.get('broadcastLocation')?.(alert.id, ping);
    res.status(201).json({ ok: true, ping });
  } catch (e) { next(e); }
});
router.post('/:id/cancel', async (req, res, next) => {
  try { const alert = await closeAlert(req.params.id, req.user.id, 'CANCELLED'); res.json({ ok: true, alert }); }
  catch (e) { next(e); }
});
router.get('/:id/deliveries', async (req, res, next) => {
  try {
    const alert = await prisma.alertSession.findFirst({ where: { id: req.params.id, userId: req.user.id }, select: { id: true } });
    if (!alert) return res.status(404).json({ error: 'Alert not found' });
    const deliveries = await prisma.alertDelivery.findMany({ where: { alertId: alert.id }, orderBy: { createdAt: 'asc' } });
    res.json({ deliveries });
  } catch (e) { next(e); }
});

// Public read-only tracking endpoint: raw token is never stored in the database.
export const publicTrackingRouter = Router();
publicTrackingRouter.get('/:token', async (req, res, next) => {
  try {
    const alert = await prisma.alertSession.findUnique({ where: { tokenHash: sha256(req.params.token) }, include: { pings: { orderBy: { createdAt: 'desc' }, take: 1 } } });
    if (!alert || alert.expiresAt < new Date() || alert.status !== 'ACTIVE') return res.status(404).json({ error: 'Tracking link is expired or inactive' });
    res.set('Cache-Control', 'no-store');
    res.json({ status: alert.status, location: alert.pings[0] || null, battery: alert.lastBattery, lastUpdatedAt: alert.pings[0]?.createdAt || null, expiresAt: alert.expiresAt });
  } catch (e) { next(e); }
});
export default router;
