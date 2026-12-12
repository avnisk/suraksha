import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { prisma } from './db.js';
import authRoutes from './routes/auth.js';
import alertRoutes, { publicTrackingRouter } from './routes/alerts.js';
import tripRoutes from './routes/trips.js';
import reportRoutes from './routes/reports.js';
import hotspotRoutes from './routes/hotspots.js';
import adminRoutes from './routes/admin.js';
import safetyRoutes from './routes/safety.js';
import routeSuggestionRoutes from './routes/routes.js';
import contactRoutes, { contactConsentRouter } from './routes/contacts.js';
import { attachTrackingWebSocket } from './websocket.js';
import { createAlert } from './services/alerts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https://*.tile.openstreetmap.org'],
      connectSrc: ["'self'"]
    }
  }
}));
app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()), credentials: true }));
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, '../public')));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }));
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'suraksha-api', time: new Date() }));
app.use('/api/auth', authRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/track', publicTrackingRouter);
app.use('/api/trips', tripRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/hotspots', hotspotRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/safety', safetyRoutes);
app.use('/api/routes', routeSuggestionRoutes);
app.use('/api/contacts/consent', contactConsentRouter);
app.use('/api/contacts', contactRoutes);
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((error, _req, res, _next) => {
  const status = error.status || (error.code === 'P2025' ? 404 : 500);
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : error.message, ...(error.details ? { details: error.details } : {}) });
});

const server = http.createServer(app);
const { broadcast } = attachTrackingWebSocket(server);
app.set('broadcastLocation', (alertId, ping) => broadcast(alertId, { type: 'location.update', ping }));

// Expire tracking sessions so expired credentials cannot remain active in storage.
const alertExpiryMonitor = setInterval(async () => {
  try {
    await prisma.alertSession.updateMany({ where: { status: 'ACTIVE', expiresAt: { lte: new Date() } }, data: { status: 'RESOLVED', endedAt: new Date() } });
  } catch (error) { console.error('Alert expiry monitor error:', error.message); }
}, 60_000);
alertExpiryMonitor.unref();

// Privacy retention: purge old precise location data and expired one-time challenges.
const retentionDays = Math.max(1, Number(process.env.LOCATION_RETENTION_DAYS || 30));
const retentionMonitor = setInterval(async () => {
  try {
    const cutoff = new Date(Date.now() - retentionDays * 86400_000);
    await prisma.$transaction([
      prisma.locationPing.deleteMany({ where: { createdAt: { lt: cutoff } } }),
      prisma.alertSession.updateMany({ where: { endedAt: { lt: cutoff }, OR: [{ lastLat: { not: null } }, { lastLon: { not: null } }] }, data: { lastLat: null, lastLon: null, lastBattery: null } }),
      prisma.trip.deleteMany({ where: { status: { in: ['COMPLETED', 'ALERTED'] }, updatedAt: { lt: cutoff } } }),
      prisma.otpChallenge.deleteMany({ where: { OR: [{ expiresAt: { lt: cutoff } }, { consumedAt: { lt: cutoff } }] } }),
      prisma.contactConsentChallenge.deleteMany({ where: { OR: [{ expiresAt: { lt: cutoff } }, { usedAt: { lt: cutoff } }] } }),
      prisma.rateLimitBucket.deleteMany({ where: { windowAt: { lt: cutoff } } })
    ]);
  } catch (error) { console.error('Location retention task error:', error.message); }
}, 24 * 3600_000);
retentionMonitor.unref();

// Process timed-out trip check-ins even if the client stops sending GPS updates.
const tripMonitor = setInterval(async () => {
  try {
    const due = await prisma.trip.findMany({ where: { status: 'CHECK_IN_REQUIRED', checkInDeadline: { lte: new Date() } }, take: 50 });
    for (const trip of due) {
      const claimed = await prisma.trip.updateMany({ where: { id: trip.id, status: 'CHECK_IN_REQUIRED', checkInDeadline: { lte: new Date() } }, data: { status: 'ALERTED', checkInDeadline: null } });
      if (claimed.count) {
        const user = await prisma.user.findUnique({ where: { id: trip.userId }, select: { id: true, phone: true, role: true } });
        if (user) await createAlert(user, { lat: trip.lastLat, lon: trip.lastLon, triggerType: 'trip' });
      }
    }
  } catch (error) { console.error('Trip monitor error:', error.message); }
}, 5000);
tripMonitor.unref();

server.listen(config.port, () => console.info(`Suraksha API listening on port ${config.port}`));
async function shutdown() { clearInterval(retentionMonitor); clearInterval(alertExpiryMonitor); clearInterval(tripMonitor); server.close(); await prisma.$disconnect(); process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
