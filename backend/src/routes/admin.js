import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { authenticate, requireRoles } from '../middleware/auth.js';
import { parse, phoneSchema } from '../utils/validation.js';
const router = Router(); router.use(authenticate, requireRoles('ADMIN', 'MODERATOR'));
router.get('/analytics/overview', async (req, res, next) => {
  try {
    const [users, activeAlerts, activeTrips, pendingReports, approvedReports, rejectedReports, mergedReports, deliveries] = await Promise.all([
      prisma.user.count(), prisma.alertSession.count({ where: { status: 'ACTIVE', expiresAt: { gt: new Date() } } }),
      prisma.trip.count({ where: { status: { in: ['ACTIVE', 'CHECK_IN_REQUIRED'] } } }),
      prisma.report.count({ where: { status: 'PENDING' } }), prisma.report.count({ where: { status: 'APPROVED' } }),
      prisma.report.count({ where: { status: 'REJECTED' } }), prisma.report.count({ where: { status: 'MERGED' } }),
      prisma.alertDelivery.groupBy({ by: ['status'], _count: { _all: true } })
    ]);
    res.json({ generatedAt: new Date(), users, activeAlerts, activeTrips, reports: { pending: pendingReports, approved: approvedReports, rejected: rejectedReports, merged: mergedReports }, alertDeliveries: Object.fromEntries(deliveries.map((d) => [d.status.toLowerCase(), d._count._all])) });
  } catch (e) { next(e); }
});
router.get('/analytics/reports', async (req, res, next) => {
  try {
    const days = Math.min(365, Math.max(1, Number(req.query.days || 30)));
    const from = new Date(Date.now() - days * 86400_000);
    const reports = await prisma.report.groupBy({ by: ['category', 'status'], where: { createdAt: { gte: from } }, _count: { _all: true } });
    const daily = await prisma.$queryRaw`SELECT DATE_TRUNC('day', "createdAt") AS day, status, COUNT(*)::int AS count FROM "Report" WHERE "createdAt" >= ${from} GROUP BY 1, 2 ORDER BY 1 ASC`;
    res.json({ days, byCategoryAndStatus: reports.map((r) => ({ category: r.category, status: r.status, count: r._count._all })), daily });
  } catch (e) { next(e); }
});
router.get('/analytics/heatmap', async (req, res, next) => {
  try {
    const { getHeatmap } = await import('../services/heatmap.js');
    res.json({ points: await getHeatmap({ sinceDays: Math.min(365, Math.max(1, Number(req.query.days || 180))) }) });
  } catch (e) { next(e); }
});
router.patch('/users/:id/role', requireRoles('ADMIN'), async (req, res, next) => {
  try {
    const body = parse(z.object({ role: z.enum(['USER', 'MODERATOR', 'ADMIN']) }), req.body);
    const user = await prisma.user.update({ where: { id: req.params.id }, data: { role: body.role }, select: { id: true, phone: true, role: true } });
    res.json({ user });
  } catch (e) { next(e); }
});
router.get('/users/:id/support', async (req, res, next) => {
  try {
    // Deliberately excludes location pings and trip routes/history.
    const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, phone: true, role: true, createdAt: true, alerts: { select: { id: true, status: true, startedAt: true, endedAt: true }, orderBy: { startedAt: 'desc' }, take: 20 } } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (e) { next(e); }
});
export default router;
