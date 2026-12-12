import { prisma } from '../db.js';
import { config } from '../config.js';
import { randomOtp, hashSecret, compareSecret } from '../utils/crypto.js';
import { sendSms } from './sms.js';

export async function requestOtp(phone) {
  const now = new Date();
  const recent = await prisma.otpChallenge.count({ where: { phone, createdAt: { gte: new Date(now.getTime() - 15 * 60_000) } } });
  if (recent >= 5) { const e = new Error('Too many OTP requests. Try again later.'); e.status = 429; throw e; }
  const code = config.otpDevMode ? config.otpDevFixedCode : randomOtp();
  const codeHash = await hashSecret(code);
  const challenge = await prisma.$transaction(async (tx) => {
    await tx.otpChallenge.updateMany({ where: { phone, consumedAt: null }, data: { consumedAt: now } });
    return tx.otpChallenge.create({ data: { phone, codeHash, expiresAt: new Date(now.getTime() + config.otpTtlSeconds * 1000) } });
  });
  try { await sendSms(phone, `Your Suraksha verification code is ${code}. It expires in ${Math.ceil(config.otpTtlSeconds / 60)} minutes.`); }
  catch (error) { await prisma.otpChallenge.delete({ where: { id: challenge.id } }); throw error; }
  return { challengeId: challenge.id, expiresIn: config.otpTtlSeconds, ...(config.otpDevMode ? { developmentOtp: code } : {}) };
}

export async function verifyOtp(phone, challengeId, code) {
  const challenge = await prisma.otpChallenge.findFirst({ where: { id: challengeId, phone, consumedAt: null }, orderBy: { createdAt: 'desc' } });
  if (!challenge || challenge.expiresAt < new Date() || challenge.attempts >= config.otpMaxAttempts) {
    const e = new Error('OTP is invalid or expired'); e.status = 400; throw e;
  }
  const valid = await compareSecret(code, challenge.codeHash);
  if (!valid) {
    await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
    const e = new Error('OTP is invalid or expired'); e.status = 400; throw e;
  }
  await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
  return prisma.user.upsert({ where: { phone }, create: { phone }, update: {} });
}
