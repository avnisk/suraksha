import { prisma } from '../db.js';
import { sendSms } from './sms.js';
import { sendPush } from './push.js';

export async function notifyAlertContacts(alert, user, token) {
  const contacts = await prisma.emergencyContact.findMany({ where: { userId: user.id, consentedAt: { not: null } }, orderBy: { priority: 'asc' } });
  const contactUsers = contacts.length ? await prisma.user.findMany({ where: { phone: { in: contacts.map((c) => c.phone) } }, include: { deviceTokens: { select: { token: true } } } }) : [];
  const devices = contactUsers.flatMap((u) => u.deviceTokens.map((d) => d.token));
  const trackingUrl = `${process.env.TRACKING_BASE_URL || 'http://localhost:8080/track'}/${token}`;
  const message = `SOS alert from ${user.phone}. Live location: ${alert.lastLat ?? 'unknown'}, ${alert.lastLon ?? 'unknown'}. Track: ${trackingUrl}`;
  const jobs = [];
  for (const contact of contacts) {
    const delivery = await prisma.alertDelivery.create({ data: { alertId: alert.id, channel: 'sms', recipient: contact.phone, status: 'QUEUED' } });
    jobs.push((async () => {
      try { const result = await sendSms(contact.phone, message); await prisma.alertDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', providerId: result.providerId } }); }
      catch (error) { await prisma.alertDelivery.update({ where: { id: delivery.id }, data: { status: 'FAILED', error: error.message.slice(0, 250) } }); }
    })());
  }
  if (devices.length) {
    try { await sendPush(devices, 'Emergency alert', `${user.phone} has triggered an SOS.`, { alertId: alert.id, trackingUrl }); }
    catch (error) { console.error('Push delivery failed:', error.message); }
  }
  await Promise.all(jobs);
  return { trackingUrl, contactsNotified: contacts.length };
}
