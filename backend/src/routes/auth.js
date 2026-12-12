import { Router } from 'express';
import { z } from 'zod';
import { requestOtp, verifyOtp } from '../services/otp.js';
import { signAccessToken, authenticate } from '../middleware/auth.js';
import { parse, phoneSchema } from '../utils/validation.js';
import { prisma } from '../db.js';
const router = Router();

router.post('/otp/request', async (req, res, next) => {
  try { const { phone } = parse(z.object({ phone: phoneSchema }), req.body); res.json({ ok: true, ...await requestOtp(phone) }); }
  catch (e) { next(e); }
});
router.post('/otp/verify', async (req, res, next) => {
  try {
    const body = parse(z.object({ phone: phoneSchema, challengeId: z.string().min(1), code: z.string().regex(/^\d{6}$/) }), req.body);
    const user = await verifyOtp(body.phone, body.challengeId, body.code);
    res.json({ ok: true, accessToken: signAccessToken(user), tokenType: 'Bearer', expiresIn: process.env.JWT_EXPIRES_IN || '12h', user: { id: user.id, phone: user.phone, role: user.role } });
  } catch (e) { next(e); }
});
router.get('/me', authenticate, async (req, res) => res.json({ user: req.user }));
router.post('/devices', authenticate, async (req, res, next) => {
  try {
    const body = parse(z.object({ token: z.string().min(20), platform: z.enum(['android', 'ios', 'web']).default('android') }), req.body);
    await prisma.deviceToken.upsert({ where: { token: body.token }, create: { ...body, userId: req.user.id }, update: { userId: req.user.id, platform: body.platform } });
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});
router.post('/admin/login', async (req, res, next) => {
  try {
    const body = parse(z.object({ phone: phoneSchema, challengeId: z.string().min(1), code: z.string().regex(/^\d{6}$/) }), req.body);
    const user = await verifyOtp(body.phone, body.challengeId, body.code);
    if (!['ADMIN', 'MODERATOR'].includes(user.role)) return res.status(403).json({ error: 'This account does not have admin access' });
    res.json({ accessToken: signAccessToken(user), tokenType: 'Bearer', user: { id: user.id, phone: user.phone, role: user.role } });
  } catch (e) { next(e); }
});
export default router;
