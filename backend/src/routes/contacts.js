import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { prisma } from '../db.js';
import { parse, phoneSchema } from '../utils/validation.js';
import { randomToken, sha256 } from '../utils/crypto.js';
import { sendSms } from '../services/sms.js';
const router = Router(); router.use(authenticate);
router.get('/', async (req, res) => res.json({ contacts: await prisma.emergencyContact.findMany({ where: { userId: req.user.id }, orderBy: { priority: 'asc' } }) }));
router.post('/', async (req, res, next) => {
  try {
    const body = parse(z.object({ name: z.string().min(1).max(80), phone: phoneSchema, priority: z.number().int().min(1).max(5).default(1) }), req.body);
    const count = await prisma.emergencyContact.count({ where: { userId: req.user.id } });
    if (count >= 5) return res.status(409).json({ error: 'A maximum of five emergency contacts is allowed' });
    const consentToken = randomToken(24);
    const contact = await prisma.emergencyContact.create({ data: { ...body, userId: req.user.id, consentedAt: null } });
    // Store only a digest of the opt-in token; never store the bearer token itself.
    await prisma.contactConsentChallenge.create({ data: { contactId: contact.id, tokenHash: sha256(consentToken), expiresAt: new Date(Date.now() + 24 * 3600_000) } });
    const origin = process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 8080}`;
    try { await sendSms(contact.phone, `You have been added as an emergency contact in Suraksha. To consent, open: ${origin}/api/contacts/consent/${consentToken}`); }
    catch (error) { await prisma.emergencyContact.delete({ where: { id: contact.id } }); throw error; }
    res.status(201).json({ contact: { ...contact, consentedAt: null }, consent: 'pending' });
  } catch (e) { next(e); }
});
router.delete('/:id', async (req, res, next) => {
  try { const result = await prisma.emergencyContact.deleteMany({ where: { id: req.params.id, userId: req.user.id } }); if (!result.count) return res.status(404).json({ error: 'Contact not found' }); res.json({ ok: true }); }
  catch (e) { next(e); }
});
export const contactConsentRouter = Router();
contactConsentRouter.get('/:token', async (req, res, next) => {
  try {
    const tokenHash = req.params.token;
    const matched = await prisma.contactConsentChallenge.findFirst({ where: { tokenHash: sha256(tokenHash), usedAt: null, expiresAt: { gt: new Date() } } });
    if (!matched) return res.status(404).send('This consent link is invalid or expired.');
    await prisma.$transaction([
      prisma.emergencyContact.updateMany({ where: { id: matched.contactId, consentedAt: null }, data: { consentedAt: new Date() } }),
      prisma.contactConsentChallenge.update({ where: { id: matched.id }, data: { usedAt: new Date() } })
    ]);
    res.send('Thank you. Your emergency-contact consent has been recorded. You may close this page.');
  } catch (e) { next(e); }
});
export default router;
