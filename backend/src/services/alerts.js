import { prisma } from '../db.js';
import { config } from '../config.js';
import { randomToken, sha256 } from '../utils/crypto.js';
import { notifyAlertContacts } from './notifications.js';

export async function createAlert(user, { lat = null, lon = null, battery = null, triggerType = 'manual' } = {}) {
  const token = randomToken(32);
  const alert = await prisma.alertSession.create({ data: {
    userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + config.trackingTtlHours * 3600_000),
    lastLat: lat, lastLon: lon, lastBattery: battery, triggerType,
    ...(lat != null && lon != null ? { pings: { create: { lat, lon, battery } } } : {})
  } });
  const delivery = await notifyAlertContacts(alert, user, token);
  return { alert, trackingToken: token, ...delivery };
}

export async function closeAlert(alertId, userId, status = 'RESOLVED') {
  const alert = await prisma.alertSession.findFirst({ where: { id: alertId, userId, status: 'ACTIVE' } });
  if (!alert) { const e = new Error('Active alert not found'); e.status = 404; throw e; }
  return prisma.alertSession.update({ where: { id: alertId }, data: { status, endedAt: new Date() } });
}
