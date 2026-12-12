import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { parse, coordinateSchema } from '../utils/validation.js';
import { geohash } from '../utils/geo.js';
import { getHeatmap } from '../services/heatmap.js';
import { authenticate, requireRoles } from '../middleware/auth.js';
const router = Router();
const profanity = /\b(fuck|shit|bitch|asshole)\b/i;
function coarseIp(ip = '') {
  if (ip.includes('.')) return `${ip.split('.').slice(0, 3).join('.')}.0/24`;
  return `${ip.split(':').slice(0, 4).join(':')}::/56`;
}
router.post('/', async (req, res, next) => {
  try {
    const body = parse(z.object({ category: z.enum(['HARASSMENT', 'POOR_LIGHTING', 'ISOLATED_AREA', 'STALKING', 'OTHER']), ...coordinateSchema.shape, occurredAt: z.coerce.date().optional(), description: z.string().max(500).optional() }).refine((v) => !v.occurredAt || (v.occurredAt <= new Date() && v.occurredAt >= new Date(Date.now() - 365 * 86400_000)), { message: 'occurredAt must be within the past year' }), req.body);
    const ipKey = crypto.createHash('sha256').update(coarseIp(req.ip)).digest('hex');
    const now = new Date(), windowStart = new Date(now.getTime() - 60 * 60_000);
    const prior = await prisma.rateLimitBucket.findUnique({ where: { key: ipKey } });
    if (prior && prior.windowAt > windowStart && prior.count >= 5) return res.status(429).json({ error: 'Report rate limit reached. Try again later.' });
    await prisma.rateLimitBucket.upsert({ where: { key: ipKey }, create: { key: ipKey, count: 1, windowAt: now }, update: prior && prior.windowAt > windowStart ? { count: { increment: 1 } } : { count: 1, windowAt: now } });
    const description = body.description?.trim() || null;
    const hash = geohash(body.lat, body.lon);
    const duplicate = await prisma.report.findFirst({ where: { category: body.category, geohash: hash, createdAt: { gte: new Date(now.getTime() - 24 * 3600_000) }, status: { in: ['PENDING', 'APPROVED'] } }, select: { id: true } });
    const flagged = Boolean(description && profanity.test(description));
    const report = await prisma.report.create({ data: {
      category: body.category, lat: body.lat, lon: body.lon, geohash: hash,
      occurredAt: body.occurredAt || now, description: description && !flagged ? description : null, spamFlag: flagged, duplicateCandidateId: duplicate?.id || null
    }, select: { id: true, category: true, status: true, spamFlag: true, duplicateCandidateId: true, createdAt: true } });
    res.status(201).json({ report, message: 'Report received anonymously and queued for moderation.' });
  } catch (e) { next(e); }
});
router.get('/heatmap', async (req, res, next) => {
  try {
    const sinceDays = Math.min(365, Math.max(1, Number(req.query.sinceDays || 180)));
    const category = req.query.category ? String(req.query.category).toUpperCase() : undefined;
    if (category && !['HARASSMENT', 'POOR_LIGHTING', 'ISOLATED_AREA', 'STALKING', 'OTHER'].includes(category)) return res.status(400).json({ error: 'Invalid category' });
    res.json({ points: await getHeatmap({ sinceDays, category }), disclaimer: 'Aggregated advisory information; not a guarantee of safety.' });
  } catch (e) { next(e); }
});
router.get('/admin/queue', authenticate, requireRoles('ADMIN', 'MODERATOR'), async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status).toUpperCase() : 'PENDING';
    if (!['PENDING', 'APPROVED', 'REJECTED', 'MERGED', 'ALL'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const where = status === 'ALL' ? {} : { status };
    const reports = await prisma.report.findMany({ where, orderBy: { createdAt: 'asc' }, take: Math.min(100, Number(req.query.limit || 50)), select: { id: true, category: true, lat: true, lon: true, geohash: true, occurredAt: true, description: true, status: true, spamFlag: true, duplicateCandidateId: true, mergedIntoId: true, moderationNote: true, moderatedAt: true, createdAt: true } });
    res.json({ reports });
  } catch (e) { next(e); }
});
router.post('/admin/:id/moderate', authenticate, requireRoles('ADMIN', 'MODERATOR'), async (req, res, next) => {
  try {
    const body = parse(z.object({ action: z.enum(['APPROVE', 'REJECT', 'MERGE']), duplicateOf: z.string().optional(), note: z.string().max(500).optional() }), req.body);
    const report = await prisma.report.findUnique({ where: { id: req.params.id } });
    if (!report) return res.status(404).json({ error: 'Report not found' });
    if (report.status !== 'PENDING') return res.status(409).json({ error: 'Only pending reports can be moderated' });
    if (body.action === 'MERGE') {
      if (!body.duplicateOf || body.duplicateOf === report.id) return res.status(400).json({ error: 'duplicateOf must identify another report' });
      const target = await prisma.report.findUnique({ where: { id: body.duplicateOf } });
      if (!target || target.status !== 'APPROVED') return res.status(400).json({ error: 'Merge target must be an approved report' });
    }
    const status = body.action === 'APPROVE' ? 'APPROVED' : body.action === 'MERGE' ? 'MERGED' : 'REJECTED';
    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.report.update({ where: { id: report.id }, data: { status, moderationNote: body.note, moderatedAt: new Date(), ...(body.action === 'MERGE' ? { mergedIntoId: body.duplicateOf } : {}) } });
      await tx.moderationAction.create({ data: { reportId: report.id, adminId: req.user.id, action: body.action, note: body.note } });
      return item;
    });
    res.json({ report: updated });
  } catch (e) { next(e); }
});
export default router;
